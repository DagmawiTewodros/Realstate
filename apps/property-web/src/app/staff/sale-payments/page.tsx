"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatMoney } from "@platform/shared";
import { Alert, Badge, DataList, EmptyState, LocalDate, Loading, Money, PageHeader, Stat } from "@platform/ui";
import { useApi } from "@/lib/api";
import type { SalePlanTotals } from "@/lib/types";

interface Row extends SalePlanTotals {
  planId: string;
  leadId: string;
  leadStatus: string;
  customer: { id: string; name: string; phone: string | null };
  unit: { id: string; code: string };
  broker: { id: string; name: string } | null;
}

interface Data {
  items: Row[];
  totals: { priceMinor: number; paidMinor: number; balanceMinor: number; overdueMinor: number };
}

/** Every buyer with a payment plan: what they paid, what is left, and who is late (late first). */
export default function SalePaymentsPage() {
  const t = useTranslations("sales");
  const c = useTranslations("common");
  const locale = useLocale() as "am" | "en";
  const { data, error, loading } = useApi<Data>("/sale-plans");

  return (
    <div className="stack">
      <PageHeader title={t("listTitle")} subtitle={data ? t("listSubtitle", { count: data.items.length, amount: formatMoney(data.totals.balanceMinor, locale) }) : null} />
      {error ? <Alert kind="error">{error.message}</Alert> : null}
      {loading && !data ? <Loading label={c("loading")} /> : null}
      {data && data.items.length === 0 ? (
        <EmptyState title={t("noPlans")} icon="receipt">
          <p className="muted">{t("noPlansHint")}</p>
        </EmptyState>
      ) : null}
      {data && data.items.length ? (
        <>
          <div className="grid cols-3">
            <Stat label={t("totalSold")} icon="tag" value={<Money minor={data.totals.priceMinor} locale={locale} />} />
            <Stat label={t("collected")} icon="check" tone="ok" value={<Money minor={data.totals.paidMinor} locale={locale} />} />
            <Stat label={t("overdue")} icon="alert" tone={data.totals.overdueMinor > 0 ? "danger" : undefined} value={<Money minor={data.totals.overdueMinor} locale={locale} />} />
          </div>
          <DataList
            caption={t("listTitle")}
            rows={data.items}
            rowKey={(r) => r.planId}
            columns={[
              { key: "buyer", label: t("buyer"), render: (r) => <Link href={`/staff/leads/${r.leadId}`}>{r.customer.name}</Link> },
              { key: "unit", label: t("unit"), render: (r) => r.unit.code },
              { key: "price", label: t("price"), render: (r) => <Money minor={r.priceMinor} locale={locale} /> },
              { key: "paid", label: t("paid"), render: (r) => <Money minor={r.paidMinor} locale={locale} /> },
              {
                key: "balance",
                label: t("balance"),
                render: (r) => (r.fullyPaid ? <Badge tone="ok">{t("fullyPaid")}</Badge> : <strong>{formatMoney(r.balanceMinor, locale)}</strong>),
              },
              {
                key: "overdue",
                label: t("overdue"),
                render: (r) =>
                  r.overdueMinor > 0 ? (
                    <span className="stack" style={{ gap: 2 }}>
                      <Badge tone="danger">{formatMoney(r.overdueMinor, locale)}</Badge>
                      <span className="small muted">
                        {t("since")} <LocalDate value={r.oldestOverdueDate} locale={locale} />
                      </span>
                    </span>
                  ) : (
                    <span className="muted">-</span>
                  ),
              },
              { key: "next", label: t("nextDue"), render: (r) => (r.nextDueDate ? <LocalDate value={r.nextDueDate} locale={locale} /> : <span className="muted">-</span>) },
              { key: "broker", label: t("broker"), render: (r) => r.broker?.name ?? "-" },
            ]}
          />
        </>
      ) : null}
    </div>
  );
}
