import { instalmentProgress, salePlanTotals } from "./sales";
import { salePlanSchema } from "./index";

const plan = [
  { id: "down", dueDate: "2026-10-01", amountMinor: 300, sortOrder: 0 },
  { id: "second", dueDate: "2026-11-10", amountMinor: 300, sortOrder: 1 },
  { id: "third", dueDate: "2027-06-01", amountMinor: 400, sortOrder: 2 },
];

describe("sale payment plans", () => {
  it("fills instalments earliest first and marks late ones overdue", () => {
    const p = instalmentProgress(plan, 450, "2026-11-20");
    expect(p).toEqual([
      { id: "down", paidMinor: 300, remainingMinor: 0, status: "PAID" },
      { id: "second", paidMinor: 150, remainingMinor: 150, status: "OVERDUE" },
      { id: "third", paidMinor: 0, remainingMinor: 400, status: "UPCOMING" },
    ]);
  });

  it("shows instalments due within 30 days as due, and partly paid ones as partial", () => {
    expect(instalmentProgress(plan, 300, "2026-10-20").map((p) => p.status)).toEqual(["PAID", "DUE", "UPCOMING"]);
    expect(instalmentProgress(plan, 350, "2026-10-20").map((p) => p.status)).toEqual(["PAID", "PARTIAL", "UPCOMING"]);
  });

  it("works out the totals", () => {
    expect(salePlanTotals(plan, 450, "2026-11-20")).toEqual({
      priceMinor: 1000,
      paidMinor: 450,
      balanceMinor: 550,
      overdueMinor: 150,
      nextDueDate: "2026-11-10",
      nextDueMinor: 150,
      oldestOverdueDate: "2026-11-10",
      fullyPaid: false,
    });
    expect(salePlanTotals(plan, 1000, "2027-07-01")).toMatchObject({ balanceMinor: 0, overdueMinor: 0, nextDueDate: null, fullyPaid: true });
  });

  it("requires the instalments to add up to the price", () => {
    const base = { unitId: "00000000-0000-4000-8000-000000000000", priceMinor: 1000 };
    expect(salePlanSchema.safeParse({ ...base, instalments: [{ label: "Down payment", dueDate: "2026-10-01", amountMinor: 1000 }] }).success).toBe(true);
    expect(salePlanSchema.safeParse({ ...base, instalments: [{ label: "Down payment", dueDate: "2026-10-01", amountMinor: 900 }] }).success).toBe(false);
  });
});
