import { eq } from "drizzle-orm";
import { activities } from "../src/db/schema";
import { createTestApp, type Agent, type TestApp } from "./harness";
import { makeProject, makeUnit } from "./fixtures";

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());
beforeEach(() => t.reset());

// The test clock starts on 2026-10-22 (Addis Ababa).
const PRICE = 1_500_000_000; // 15,000,000 birr
const plan = (unitId: string, overrides: Record<string, unknown> = {}) => ({
  unitId,
  priceMinor: PRICE,
  instalments: [
    { label: "Down payment", dueDate: "2026-10-01", amountMinor: 450_000_000 },
    { label: "Structure complete", dueDate: "2026-11-15", amountMinor: 600_000_000 },
    { label: "Handover", dueDate: "2027-06-30", amountMinor: 450_000_000 },
  ],
  ...overrides,
});

async function setup(status: "INQUIRY" | "OFFER" = "OFFER") {
  const { agent: sm } = await t.as("SALES_MANAGER");
  const { agent: broker, user: brokerUser } = await t.as("BROKER");
  const project = await makeProject(sm);
  const unit = await makeUnit(sm, project.id, { priceMinor: PRICE });
  const lead = await sm.post("/leads").send({ source: "PHONE", customer: { name: "Abebe Kebede", phone: "0911000201" }, interestedUnitId: unit.id, assignedToId: brokerUser.id }).expect(201);
  const leadId = lead.body.lead.id as string;
  if (status === "OFFER") {
    await sm.post(`/leads/${leadId}/status`).send({ status: "VIEWING" }).expect(201);
    await sm.post(`/leads/${leadId}/status`).send({ status: "OFFER" }).expect(201);
  }
  return { sm, broker, unitId: unit.id, leadId };
}

const pay = (agent: Agent, leadId: string, amountMinor: number, paidAt = "2026-10-20", method = "CPO") =>
  agent.post(`/leads/${leadId}/sale-payments`).field("amountMinor", String(amountMinor)).field("method", method).field("paidAt", paidAt).field("reference", "CBE-123456");

describe("Sales payment plans", () => {
  it("needs an offer, and instalments that add up to the price", async () => {
    const early = await setup("INQUIRY");
    const res = await early.sm.put(`/leads/${early.leadId}/sale-plan`).send(plan(early.unitId)).expect(409);
    expect(res.body.code).toBe("LEAD_NOT_READY");

    const c = await setup();
    const bad = plan(c.unitId, { priceMinor: PRICE + 1 });
    await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(bad).expect(400);
    const ok = await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(plan(c.unitId)).expect(200);
    expect(ok.body.totals).toMatchObject({ priceMinor: PRICE, paidMinor: 0, balanceMinor: PRICE, overdueMinor: 450_000_000, nextDueDate: "2026-10-01" });
    expect(ok.body.instalments.map((i: { status: string }) => i.status)).toEqual(["OVERDUE", "DUE", "UPCOMING"]);
  });

  it("records payments with S- receipts, fills instalments earliest first and refuses more than the balance", async () => {
    const c = await setup();
    await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(plan(c.unitId)).expect(200);
    const first = await pay(c.sm, c.leadId, 500_000_000).expect(201);
    expect(first.body.payment.receiptNumber).toBe("S-2026-000001");
    const second = await pay(c.sm, c.leadId, 100_000_000, "2026-10-21", "BANK_TRANSFER").expect(201);
    expect(second.body.payment.receiptNumber).toBe("S-2026-000002");

    const detail = await c.sm.get(`/leads/${c.leadId}/sale-plan`).expect(200);
    expect(detail.body.totals).toMatchObject({ paidMinor: 600_000_000, balanceMinor: 900_000_000, overdueMinor: 0, nextDueDate: "2026-11-15", nextDueMinor: 450_000_000 });
    expect(detail.body.instalments.map((i: { status: string; paidMinor: number }) => [i.status, i.paidMinor])).toEqual([
      ["PAID", 450_000_000],
      ["PARTIAL", 150_000_000],
      ["UPCOMING", 0],
    ]);

    const over = await pay(c.sm, c.leadId, 900_000_001).expect(409);
    expect(over.body.code).toBe("MORE_THAN_BALANCE");
    const future = await pay(c.sm, c.leadId, 100, "2026-12-01").expect(400);
    expect(future.body.code).toBe("FUTURE_DATE");

    const pdf = await c.sm.get(`/sale-payments/${first.body.payment.id}/receipt.pdf`).expect(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");

    const notes = await t.db.select().from(activities).where(eq(activities.leadId, c.leadId));
    expect(notes.some((a) => a.notes === "Payment S-2026-000001 recorded")).toBe(true);
  });

  it("voiding a payment keeps it on record and raises the balance again", async () => {
    const c = await setup();
    await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(plan(c.unitId)).expect(200);
    const p = await pay(c.sm, c.leadId, 450_000_000).expect(201);
    await c.sm.post(`/sale-payments/${p.body.payment.id}/void`).send({ reason: "Cheque bounced" }).expect(200);
    const again = await c.sm.post(`/sale-payments/${p.body.payment.id}/void`).send({ reason: "Twice" }).expect(409);
    expect(again.body.code).toBe("ALREADY_VOIDED");
    const detail = await c.sm.get(`/leads/${c.leadId}/sale-plan`).expect(200);
    expect(detail.body.payments).toHaveLength(1);
    expect(detail.body.payments[0]).toMatchObject({ status: "VOIDED", voidReason: "Cheque bounced" });
    expect(detail.body.totals).toMatchObject({ paidMinor: 0, balanceMinor: PRICE });
  });

  it("protects money already received when the plan changes", async () => {
    const c = await setup();
    await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(plan(c.unitId)).expect(200);
    await pay(c.sm, c.leadId, 450_000_000).expect(201);
    const cheaper = await c.sm
      .put(`/leads/${c.leadId}/sale-plan`)
      .send(plan(c.unitId, { priceMinor: 400_000_000, instalments: [{ label: "All", dueDate: "2026-10-01", amountMinor: 400_000_000 }] }))
      .expect(409);
    expect(cheaper.body.code).toBe("PRICE_BELOW_PAID");
    const project = await makeProject(c.sm, "Other", "CMC");
    const other = await makeUnit(c.sm, project.id);
    const moved = await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(plan(other.id)).expect(409);
    expect(moved.body.code).toBe("UNIT_LOCKED");
    // A new schedule for the same price is fine.
    const rescheduled = plan(c.unitId, {
      instalments: [
        { label: "Down payment", dueDate: "2026-10-01", amountMinor: 450_000_000 },
        { label: "Balance", dueDate: "2027-03-01", amountMinor: 1_050_000_000 },
      ],
    });
    const res = await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(rescheduled).expect(200);
    expect(res.body.instalments).toHaveLength(2);
    expect(res.body.totals).toMatchObject({ paidMinor: 450_000_000, overdueMinor: 0 });
  });

  it("brokers see plans on their own leads but cannot record money; others' leads are hidden", async () => {
    const c = await setup();
    await c.sm.put(`/leads/${c.leadId}/sale-plan`).send(plan(c.unitId)).expect(200);
    await c.broker.get(`/leads/${c.leadId}/sale-plan`).expect(200);
    await pay(c.broker, c.leadId, 100).expect(403);
    const list = await c.broker.get("/sale-plans").expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ leadId: c.leadId, balanceMinor: PRICE, overdueMinor: 450_000_000 });

    const { agent: otherBroker } = await t.as("BROKER");
    await otherBroker.get(`/leads/${c.leadId}/sale-plan`).expect(404);
    expect((await otherBroker.get("/sale-plans").expect(200)).body.items).toHaveLength(0);
  });
});
