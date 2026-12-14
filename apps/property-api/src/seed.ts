import bcrypt from "bcryptjs";
import { count, eq, sql } from "drizzle-orm";
import { addDays, addisDateString } from "@platform/shared";
import { createDatabase, formatReceiptNumber, loadDotEnv, users } from "@platform/nest-common";
import { activities, buildings, customers, landlords, leads, projects, saleInstalments, salePayments, salePlans, units } from "./db/schema";

/**
 * Seeds one user per role and a small demo data set. Safe to run twice: users are matched by email and the
 * demo data is only added to an empty database. The password comes from SEED_PASSWORD and is never stored
 * in the repository.
 */
export async function seed(databaseUrl: string, password: string): Promise<void> {
  if (password.length < 10) throw new Error("SEED_PASSWORD must be at least 10 characters");
  const { pool, db } = createDatabase(databaseUrl, 1);
  try {
    const hash = await bcrypt.hash(password, 12);
    const [project] = await db.select({ n: count() }).from(projects);
    const isEmpty = Number(project.n) === 0;

    let landlordId: string | null = null;
    let tenantId: string | null = null;
    if (isEmpty) {
      const [l] = await db.insert(landlords).values({ name: "Demo Owner", email: "landlord@example.com", phone: "+251911000101" }).returning();
      landlordId = l.id;
      const [tenant] = await db.insert(customers).values({ name: "Demo Tenant", email: "tenant@example.com", phone: "+251911000102", locale: "am", source: "OTHER" }).returning();
      tenantId = tenant.id;
    } else {
      landlordId = (await db.select({ id: landlords.id }).from(landlords).where(eq(landlords.email, "landlord@example.com")))[0]?.id ?? null;
      tenantId = (await db.select({ id: customers.id }).from(customers).where(eq(customers.email, "tenant@example.com")))[0]?.id ?? null;
    }

    const people: Array<{ name: string; email: string; role: string; linkedEntityId?: string | null }> = [
      { name: "Owner", email: "owner@example.com", role: "OWNER" },
      { name: "Sales Manager", email: "sales.manager@example.com", role: "SALES_MANAGER" },
      { name: "Broker", email: "broker@example.com", role: "BROKER" },
      { name: "Property Manager", email: "property.manager@example.com", role: "PROPERTY_MANAGER" },
      { name: "Demo Owner", email: "landlord@example.com", role: "LANDLORD", linkedEntityId: landlordId },
      { name: "Demo Tenant", email: "tenant@example.com", role: "TENANT", linkedEntityId: tenantId },
    ];
    for (const p of people) {
      await db
        .insert(users)
        .values({ ...p, linkedEntityId: p.linkedEntityId ?? null, passwordHash: hash, locale: "am" })
        .onConflictDoNothing(); // the only unique rule on users is the case-insensitive email
    }

    if (isEmpty) {
      const [sunrise] = await db.insert(projects).values({ name: "Sunrise Residences", area: "Bole", description: "Apartments near Bole Medhanialem", isPublished: true }).returning();
      const [garden] = await db.insert(projects).values({ name: "Garden View", area: "CMC", description: "Family homes and shops", isPublished: true }).returning();
      const [blockA] = await db.insert(buildings).values({ projectId: sunrise.id, name: "Block A" }).returning();
      const now = new Date();
      const [, a201] = await db
        .insert(units)
        .values([
          { projectId: sunrise.id, buildingId: blockA.id, code: "A-101", type: "APARTMENT", purpose: "SALE", bedrooms: 2, areaSqm: 98, floor: 1, priceMinor: 1_530_000_000, isPublished: true, publishedAt: now, description: "Two-bedroom apartment with a balcony." },
          { projectId: sunrise.id, buildingId: blockA.id, code: "A-201", type: "APARTMENT", purpose: "SALE", bedrooms: 3, areaSqm: 132, floor: 2, priceMinor: 2_150_000_000, isPublished: true, publishedAt: now, description: "Three bedrooms, two bathrooms." },
          { projectId: sunrise.id, buildingId: blockA.id, code: "A-301", type: "APARTMENT", purpose: "RENT", bedrooms: 2, areaSqm: 95, floor: 3, priceMinor: 4_500_000, isPublished: true, publishedAt: now, landlordId, description: "Furnished, available now." },
          { projectId: garden.id, code: "G-1", type: "HOUSE", purpose: "SALE", bedrooms: 4, areaSqm: 250, priceMinor: 3_800_000_000, isPublished: true, publishedAt: now, description: "Family house with a garden." },
          { projectId: garden.id, code: "S-1", type: "SHOP", purpose: "RENT", bedrooms: 0, areaSqm: 40, priceMinor: 6_000_000, landlordId },
        ])
        .returning();
      const [buyer] = await db.insert(customers).values({ name: "Abebe Kebede", phone: "+251911000201", locale: "am", source: "PHONE" }).returning();
      const [broker] = await db.select({ id: users.id }).from(users).where(eq(users.email, "broker@example.com"));
      await db.insert(leads).values({ customerId: buyer.id, source: "PHONE", assignedToId: broker?.id ?? null, interestedUnitNote: "Two bedrooms in Bole" });

      // A signed sale paid in instalments, with the down payment received, so the payment plan screens have data.
      const today = addisDateString(now);
      const [seller] = await db.select({ id: users.id }).from(users).where(eq(users.email, "sales.manager@example.com"));
      const [buyer2] = await db.insert(customers).values({ name: "Meron Tadesse", phone: "+251911000202", locale: "am", source: "REFERRAL" }).returning();
      const [sold] = await db
        .insert(leads)
        .values({ customerId: buyer2.id, source: "REFERRAL", status: "SIGNED", assignedToId: broker?.id ?? null, interestedUnitId: a201.id, firstContactAt: now, closedAt: now })
        .returning();
      await db.update(units).set({ status: "SOLD", isPublished: false, statusChangedAt: now }).where(eq(units.id, a201.id));
      const [plan] = await db.insert(salePlans).values({ leadId: sold.id, customerId: buyer2.id, unitId: a201.id, priceMinor: a201.priceMinor, createdById: seller?.id ?? null }).returning();
      const down = Math.round(a201.priceMinor * 0.3);
      const middle = Math.round(a201.priceMinor * 0.4);
      await db.insert(saleInstalments).values([
        { planId: plan.id, label: "Down payment", dueDate: addDays(today, -45), amountMinor: down, sortOrder: 0 },
        { planId: plan.id, label: "Structure complete", dueDate: addDays(today, -5), amountMinor: middle, sortOrder: 1 },
        { planId: plan.id, label: "Handover", dueDate: addDays(today, 120), amountMinor: a201.priceMinor - down - middle, sortOrder: 2 },
      ]);
      const paidAt = addDays(today, -44);
      const year = Number(paidAt.slice(0, 4));
      const counter = await db.execute(
        sql`INSERT INTO counters (scope, year, last_value) VALUES ('property-sale-receipt', ${year}, 1)
            ON CONFLICT (scope, year) DO UPDATE SET last_value = counters.last_value + 1 RETURNING last_value`,
      );
      const receiptNumber = formatReceiptNumber("S", year, Number((counter.rows[0] as { last_value: number }).last_value));
      await db.insert(salePayments).values({ planId: plan.id, amountMinor: down, paidAt, method: "CPO", reference: "CBE CPO 004512", receiptNumber, recordedById: seller?.id ?? null });
      await db.insert(activities).values({ leadId: sold.id, type: "NOTE", notes: `Payment ${receiptNumber} recorded`, isSystem: true, createdById: seller?.id ?? null });
    }
    console.warn(`Seed complete. Users: ${people.map((p) => p.email).join(", ")}`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  loadDotEnv();
  const url = process.env.DATABASE_URL;
  const password = process.env.SEED_PASSWORD;
  if (!url || !password) {
    console.error("DATABASE_URL and SEED_PASSWORD are required");
    process.exit(1);
  }
  seed(url, password).catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
