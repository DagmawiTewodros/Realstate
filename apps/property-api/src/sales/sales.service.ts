import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { addisDateString, instalmentProgress, salePlanTotals, type salePaymentCreateSchema, type salePlanSchema } from "@platform/shared";
import {
  AppError,
  AuditService,
  CLOCK,
  CounterService,
  DB,
  EXTENSION,
  MB,
  MIME,
  StorageService,
  conflict,
  formatReceiptNumber,
  notFound,
  validateUpload,
  type AuthUser,
  type Clock,
  type Database,
  type Executor,
  type UploadedFile,
} from "@platform/nest-common";
import { activities, customers, leads, saleInstalments, salePayments, salePlans, units, users } from "../db/schema";
import { LeadsService } from "../leads/leads.service";
import { isBroker } from "../access";

export const SALE_SLIP_MAX_BYTES = 5 * MB;

/** A payment plan can be set once the buyer has made an offer, and kept after the sale is signed. */
const PLAN_LEAD_STATUSES = ["OFFER", "SIGNED"];

type Plan = typeof salePlans.$inferSelect;
type Instalment = typeof saleInstalments.$inferSelect;
type SalePayment = typeof salePayments.$inferSelect;

/**
 * Sales payment plans: the agreed price of a sold unit split into a down payment and instalments, and the
 * buyer's payments against it (bank transfer, CPO, cheque, recorded by staff with the bank reference).
 * Payments are not tied to one instalment: the total paid fills the instalments earliest first.
 */
@Injectable()
export class SalesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly leads: LeadsService,
    private readonly counters: CounterService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  private today(): string {
    return addisDateString(this.clock.now());
  }

  private async paidTotal(tx: Executor, planId: string): Promise<number> {
    const [row] = await tx
      .select({ total: sql<string>`coalesce(sum(${salePayments.amountMinor}), 0)` })
      .from(salePayments)
      .where(and(eq(salePayments.planId, planId), eq(salePayments.status, "VALID")));
    return Number(row.total);
  }

  private note(tx: Executor, user: AuthUser, leadId: string, notes: string) {
    return tx.insert(activities).values({ leadId, type: "NOTE", notes, isSystem: true, createdById: user.id, occurredAt: this.clock.now() });
  }

  /** The plan for a lead with each instalment's progress, the payments and the totals; plan is null when none is set. */
  async detail(user: AuthUser, leadId: string) {
    await this.leads.get(user, leadId);
    const [row] = await this.db
      .select({ plan: salePlans, unit: { id: units.id, code: units.code } })
      .from(salePlans)
      .innerJoin(units, eq(units.id, salePlans.unitId))
      .where(eq(salePlans.leadId, leadId));
    if (!row) return { plan: null, instalments: [], payments: [], totals: null };
    const instalments = await this.db.select().from(saleInstalments).where(eq(saleInstalments.planId, row.plan.id)).orderBy(asc(saleInstalments.dueDate), asc(saleInstalments.sortOrder));
    const payments = await this.db
      .select({ payment: salePayments, recordedBy: { id: users.id, name: users.name } })
      .from(salePayments)
      .leftJoin(users, eq(users.id, salePayments.recordedById))
      .where(eq(salePayments.planId, row.plan.id))
      .orderBy(desc(salePayments.paidAt), desc(salePayments.createdAt));
    const paid = payments.filter((p) => p.payment.status === "VALID").reduce((a, p) => a + p.payment.amountMinor, 0);
    const today = this.today();
    const progress = instalmentProgress(instalments, paid, today);
    return {
      plan: { ...row.plan, unit: row.unit },
      instalments: instalments.map((i, n) => ({ ...i, ...progress[n] })),
      payments: payments.map((p) => ({ ...p.payment, recordedBy: p.recordedBy?.id ? p.recordedBy : null })),
      totals: salePlanTotals(instalments, paid, today),
    };
  }

  /**
   * Sets the plan, or replaces its instalments when the buyer and seller agree a new schedule. Once money has
   * been received the unit cannot change and the price cannot drop below what has been paid.
   */
  async setPlan(user: AuthUser, leadId: string, input: z.infer<typeof salePlanSchema>) {
    const lead = await this.leads.get(user, leadId);
    if (!PLAN_LEAD_STATUSES.includes(lead.status)) {
      throw conflict("LEAD_NOT_READY", "Move the lead to Offer or Signed before setting a payment plan");
    }
    const [unit] = await this.db.select({ id: units.id, code: units.code }).from(units).where(eq(units.id, input.unitId));
    if (!unit) throw new AppError(400, "UNIT_NOT_FOUND", "That unit does not exist");
    await this.db.transaction(async (raw) => {
      const tx = raw as unknown as Executor;
      const [existing] = await tx.select().from(salePlans).where(eq(salePlans.leadId, leadId)).for("update");
      let plan: Plan;
      if (existing) {
        const paid = await this.paidTotal(tx, existing.id);
        if (paid > 0 && existing.unitId !== input.unitId) throw conflict("UNIT_LOCKED", "Payments have been received for this unit; void them before changing the unit");
        if (input.priceMinor < paid) throw conflict("PRICE_BELOW_PAID", "The price cannot be less than what the buyer has already paid");
        [plan] = await tx
          .update(salePlans)
          .set({ unitId: input.unitId, priceMinor: input.priceMinor, notes: input.notes ?? null, updatedAt: this.clock.now() })
          .where(eq(salePlans.id, existing.id))
          .returning();
        await tx.delete(saleInstalments).where(eq(saleInstalments.planId, plan.id));
      } else {
        [plan] = await tx
          .insert(salePlans)
          .values({ leadId, customerId: lead.customerId, unitId: input.unitId, priceMinor: input.priceMinor, notes: input.notes ?? null, createdById: user.id })
          .returning();
      }
      await tx.insert(saleInstalments).values(input.instalments.map((i, n) => ({ planId: plan.id, label: i.label, dueDate: i.dueDate, amountMinor: i.amountMinor, sortOrder: n })));
      await this.note(tx, user, leadId, `${existing ? "Payment plan updated" : "Payment plan set"}: ${unit.code}, ${input.instalments.length} instalment(s)`);
      await this.audit.log(
        { userId: user.id, action: existing ? "sale_plan.updated" : "sale_plan.created", entityType: "lead", entityId: leadId, metadata: { planId: plan.id, priceMinor: input.priceMinor, instalments: input.instalments.length } },
        tx,
      );
    });
    return this.detail(user, leadId);
  }

  /** Records a buyer's payment with a numbered receipt (S-YYYY-000001). More than the balance is refused. */
  async recordPayment(user: AuthUser, leadId: string, input: z.infer<typeof salePaymentCreateSchema>, slip?: UploadedFile) {
    await this.leads.get(user, leadId);
    if (input.paidAt > this.today()) throw new AppError(400, "FUTURE_DATE", "The payment date cannot be in the future");
    const [found] = await this.db.select({ id: salePlans.id }).from(salePlans).where(eq(salePlans.leadId, leadId));
    if (!found) throw notFound("SALE_PLAN_NOT_FOUND", "Set a payment plan before recording payments");
    let slipKey: string | null = null;
    if (slip) {
      const kind = validateUpload(slip, ["jpeg", "png", "webp", "pdf"], SALE_SLIP_MAX_BYTES);
      slipKey = this.storage.newKey(`sales/${found.id}/slips`, EXTENSION[kind]);
      await this.storage.put(slipKey, slip.buffer, MIME[kind]);
    }
    return this.db.transaction(async (raw) => {
      const tx = raw as unknown as Executor;
      // Locking the plan makes two payments for one buyer check the balance one after the other.
      const [plan] = await tx.select().from(salePlans).where(eq(salePlans.id, found.id)).for("update");
      const balance = plan.priceMinor - (await this.paidTotal(tx, plan.id));
      if (input.amountMinor > balance) throw conflict("MORE_THAN_BALANCE", "The amount is more than the buyer still owes");
      const year = Number(input.paidAt.slice(0, 4));
      const receiptNumber = formatReceiptNumber("S", year, await this.counters.next(tx, "property-sale-receipt", year));
      const [payment] = await tx
        .insert(salePayments)
        .values({ planId: plan.id, amountMinor: input.amountMinor, paidAt: input.paidAt, method: input.method, reference: input.reference ?? null, receiptNumber, slipKey, recordedById: user.id })
        .returning();
      await this.note(tx, user, leadId, `Payment ${receiptNumber} recorded`);
      await this.audit.log({ userId: user.id, action: "sale_payment.recorded", entityType: "lead", entityId: leadId, metadata: { paymentId: payment.id, amountMinor: input.amountMinor } }, tx);
      return payment;
    });
  }

  /** Voids a payment (it stays on record with the reason); the instalments are recalculated from what is left. */
  async voidPayment(user: AuthUser, paymentId: string, reason: string) {
    const { plan } = await this.paymentFor(user, paymentId);
    return this.db.transaction(async (raw) => {
      const tx = raw as unknown as Executor;
      await tx.select({ id: salePlans.id }).from(salePlans).where(eq(salePlans.id, plan.id)).for("update");
      const [locked] = await tx.select().from(salePayments).where(eq(salePayments.id, paymentId)).for("update");
      if (locked.status === "VOIDED") throw conflict("ALREADY_VOIDED", "This payment is already voided");
      const [voided] = await tx
        .update(salePayments)
        .set({ status: "VOIDED", voidReason: reason, voidedAt: this.clock.now(), voidedById: user.id })
        .where(eq(salePayments.id, paymentId))
        .returning();
      await this.note(tx, user, plan.leadId, `Payment ${locked.receiptNumber} voided: ${reason}`);
      await this.audit.log({ userId: user.id, action: "sale_payment.voided", entityType: "lead", entityId: plan.leadId, metadata: { paymentId, reason, amountMinor: locked.amountMinor } }, tx);
      return voided;
    });
  }

  /** A payment with its plan, if the user may see the lead (brokers only their own). */
  async paymentFor(user: AuthUser, paymentId: string): Promise<{ payment: SalePayment; plan: Plan }> {
    const [row] = await this.db.select({ payment: salePayments, plan: salePlans }).from(salePayments).innerJoin(salePlans, eq(salePlans.id, salePayments.planId)).where(eq(salePayments.id, paymentId));
    if (!row) throw notFound("PAYMENT_NOT_FOUND");
    await this.leads.get(user, row.plan.leadId);
    return row;
  }

  async slip(user: AuthUser, paymentId: string) {
    const { payment } = await this.paymentFor(user, paymentId);
    if (!payment.slipKey) throw notFound("SLIP_NOT_FOUND");
    const ext = payment.slipKey.split(".").pop() ?? "";
    const contentType = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
    return { body: await this.storage.get(payment.slipKey), contentType };
  }

  /** Every plan with its totals, most overdue first. Brokers see only plans on their leads. */
  async list(user: AuthUser) {
    const rows = await this.db
      .select({
        plan: salePlans,
        leadStatus: leads.status,
        customer: { id: customers.id, name: customers.name, phone: customers.phone },
        unit: { id: units.id, code: units.code },
        broker: { id: users.id, name: users.name },
      })
      .from(salePlans)
      .innerJoin(leads, eq(leads.id, salePlans.leadId))
      .innerJoin(customers, eq(customers.id, salePlans.customerId))
      .innerJoin(units, eq(units.id, salePlans.unitId))
      .leftJoin(users, eq(users.id, leads.assignedToId))
      .where(isBroker(user) ? eq(leads.assignedToId, user.id) : undefined);
    if (!rows.length) return { items: [], totals: { priceMinor: 0, paidMinor: 0, balanceMinor: 0, overdueMinor: 0 } };
    const ids = rows.map((r) => r.plan.id);
    const instalments = await this.db.select().from(saleInstalments).where(inArray(saleInstalments.planId, ids));
    const paidRows = await this.db
      .select({ planId: salePayments.planId, total: sql<string>`sum(${salePayments.amountMinor})` })
      .from(salePayments)
      .where(and(inArray(salePayments.planId, ids), eq(salePayments.status, "VALID")))
      .groupBy(salePayments.planId);
    const paidBy = new Map(paidRows.map((p) => [p.planId, Number(p.total)]));
    const today = this.today();
    const items = rows
      .map((r) => ({
        planId: r.plan.id,
        leadId: r.plan.leadId,
        leadStatus: r.leadStatus,
        customer: r.customer,
        unit: r.unit,
        broker: r.broker?.id ? r.broker : null,
        ...salePlanTotals(
          instalments.filter((i: Instalment) => i.planId === r.plan.id),
          paidBy.get(r.plan.id) ?? 0,
          today,
        ),
      }))
      .sort((a, b) => b.overdueMinor - a.overdueMinor || (a.nextDueDate ?? "9999").localeCompare(b.nextDueDate ?? "9999"));
    const sum = (k: "priceMinor" | "paidMinor" | "balanceMinor" | "overdueMinor") => items.reduce((a, i) => a + i[k], 0);
    return { items, totals: { priceMinor: sum("priceMinor"), paidMinor: sum("paidMinor"), balanceMinor: sum("balanceMinor"), overdueMinor: sum("overdueMinor") } };
  }
}
