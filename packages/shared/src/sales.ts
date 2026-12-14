import type { InstalmentStatus } from "./enums";
import { addDays } from "./dates";

export interface PlannedInstalment {
  id: string;
  dueDate: string;
  amountMinor: number;
  sortOrder: number;
}

export interface InstalmentProgress {
  id: string;
  paidMinor: number;
  remainingMinor: number;
  status: InstalmentStatus;
}

/** Days before its due date that an unpaid instalment shows as DUE rather than UPCOMING. */
export const INSTALMENT_DUE_SOON_DAYS = 30;

/**
 * Spreads the buyer's total valid payments over the instalments, earliest due first (then plan order),
 * and works out each instalment's status on `today` ("YYYY-MM-DD"). Payments are not tied to one
 * instalment, so voiding a payment simply lowers the total and the statuses follow.
 */
export function instalmentProgress(instalments: PlannedInstalment[], totalPaidMinor: number, today: string): InstalmentProgress[] {
  const ordered = [...instalments].sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.sortOrder - b.sortOrder));
  const soon = addDays(today, INSTALMENT_DUE_SOON_DAYS);
  let left = Math.max(0, totalPaidMinor);
  const byId = new Map<string, InstalmentProgress>();
  for (const i of ordered) {
    const paidMinor = Math.min(left, i.amountMinor);
    left -= paidMinor;
    const remainingMinor = i.amountMinor - paidMinor;
    let status: InstalmentStatus;
    if (remainingMinor === 0) status = "PAID";
    else if (i.dueDate < today) status = "OVERDUE";
    else if (paidMinor > 0) status = "PARTIAL";
    else if (i.dueDate <= soon) status = "DUE";
    else status = "UPCOMING";
    byId.set(i.id, { id: i.id, paidMinor, remainingMinor, status });
  }
  // Keep the caller's order.
  return instalments.map((i) => byId.get(i.id)!);
}

/** Totals for a plan: what is paid, what is left, and what is already late. */
export function salePlanTotals(instalments: PlannedInstalment[], totalPaidMinor: number, today: string) {
  const progress = instalmentProgress(instalments, totalPaidMinor, today);
  const priceMinor = instalments.reduce((a, i) => a + i.amountMinor, 0);
  const paidMinor = Math.min(priceMinor, Math.max(0, totalPaidMinor));
  const overdueMinor = progress.filter((p) => p.status === "OVERDUE").reduce((a, p) => a + p.remainingMinor, 0);
  const next = [...instalments]
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.sortOrder - b.sortOrder))
    .find((i) => progress.find((p) => p.id === i.id)!.remainingMinor > 0);
  const oldestOverdue = instalments
    .filter((i) => progress.find((p) => p.id === i.id)!.status === "OVERDUE")
    .map((i) => i.dueDate)
    .sort()[0];
  return {
    priceMinor,
    paidMinor,
    balanceMinor: priceMinor - paidMinor,
    overdueMinor,
    nextDueDate: next?.dueDate ?? null,
    nextDueMinor: next ? progress.find((p) => p.id === next.id)!.remainingMinor : 0,
    oldestOverdueDate: oldestOverdue ?? null,
    fullyPaid: priceMinor > 0 && paidMinor >= priceMinor,
  };
}

