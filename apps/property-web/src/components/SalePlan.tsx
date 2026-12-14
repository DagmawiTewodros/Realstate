"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SALE_PAYMENT_METHODS, addDays, addMonths, addisDateString, formatMoney, parseBirrToMinor } from "@platform/shared";
import { Alert, Badge, Button, Card, DataList, LocalDate, Loading, Money, SelectField, Stat, TextArea, TextField } from "@platform/ui";
import { api, useApi } from "@/lib/api";
import { birr, minorToInput, text, useAction } from "@/lib/forms";
import type { SaleInstalment, SalePayment, SalePlanDetail } from "@/lib/types";
import { UnitPicker } from "./Pickers";

const STATUS_TONE: Record<SaleInstalment["status"], "ok" | "warn" | "danger" | "brand" | undefined> = {
  PAID: "ok",
  PARTIAL: "warn",
  OVERDUE: "danger",
  DUE: "brand",
  UPCOMING: undefined,
};

interface Row {
  key: number;
  label: string;
  dueDate: string;
  amount: string;
}

let rowKey = 0;
const newRow = (label = "", dueDate = "", amount = ""): Row => ({ key: ++rowKey, label, dueDate, amount });

/**
 * The buyer's payment plan on a lead: price, instalments with what is paid and what is late, the payments
 * with receipts, and (for sales managers) forms to set the plan and record or void payments.
 */
export function SalePlanCard({
  leadId,
  interestedUnit,
  canManage,
  onChange,
}: {
  leadId: string;
  interestedUnit: { id: string; code: string } | null;
  canManage: boolean;
  /** Called after a save, so the lead's timeline can show the new entry. */
  onChange?: () => void;
}) {
  const t = useTranslations("sales");
  const c = useTranslations("common");
  const e = useTranslations("enums");
  const locale = useLocale() as "am" | "en";
  const detail = useApi<SalePlanDetail>(`/leads/${leadId}/sale-plan`);
  const action = useAction();
  const [editing, setEditing] = useState(false);
  const [voiding, setVoiding] = useState<SalePayment | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (detail.error) return <Alert kind="error">{detail.error.message}</Alert>;
  if (!detail.data) return <Loading label={c("loading")} />;
  const { plan, instalments, payments, totals } = detail.data;

  const refresh = async (message: string) => {
    setNotice(message);
    setEditing(false);
    setVoiding(null);
    await detail.reload();
    onChange?.();
  };

  const recordPayment = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const f = new FormData(form);
    const amountMinor = birr(f, "amount");
    if (!amountMinor || amountMinor <= 0) return action.setError(t("amountInvalid"));
    const fd = new FormData();
    fd.append("amountMinor", String(amountMinor));
    fd.append("method", String(f.get("method")));
    fd.append("paidAt", String(f.get("paidAt")));
    if (text(f, "reference")) fd.append("reference", text(f, "reference")!);
    const slip = f.get("slip");
    if (slip instanceof File && slip.size > 0) fd.append("slip", slip);
    const res = await action.run(() => api<{ payment: SalePayment }>(`/leads/${leadId}/sale-payments`, { method: "POST", body: fd }));
    if (res) {
      form.reset();
      await refresh(t("paymentRecorded", { number: res.payment.receiptNumber }));
    }
  };

  const voidPayment = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!voiding) return;
    const reason = text(new FormData(ev.currentTarget), "reason") ?? "";
    const ok = await action.run(() => api(`/sale-payments/${voiding.id}/void`, { method: "POST", json: { reason } }));
    if (ok) await refresh(t("voided"));
  };

  if (!plan || editing) {
    if (!canManage) {
      return (
        <Card title={t("title")}>
          <p className="muted">{t("noPlan")}</p>
        </Card>
      );
    }
    if (!plan && !editing) {
      return (
        <Card title={t("title")}>
          <div className="stack">
            <p className="muted">{t("noPlan")}</p>
            <div>
              <Button onClick={() => setEditing(true)}>{t("setPlan")}</Button>
            </div>
          </div>
        </Card>
      );
    }
    return (
      <Card title={plan ? t("editPlan") : t("setPlan")}>
        {action.error ? <Alert kind="error">{action.error}</Alert> : null}
        <PlanEditor
          initial={plan ? { unit: plan.unit, priceMinor: plan.priceMinor, notes: plan.notes, instalments } : { unit: interestedUnit, priceMinor: null, notes: null, instalments: [] }}
          busy={action.busy}
          onSave={async (body) => {
            const ok = await action.run(() => api<SalePlanDetail>(`/leads/${leadId}/sale-plan`, { method: "PUT", json: body }));
            if (ok) await refresh(t("planSaved"));
          }}
          onCancel={() => setEditing(false)}
          setError={action.setError}
        />
      </Card>
    );
  }

  return (
    <div className="stack">
      {notice ? <Alert kind="ok">{notice}</Alert> : null}
      {action.error ? <Alert kind="error">{action.error}</Alert> : null}
      <Card title={`${t("title")} · ${plan.unit.code}`}>
        <div className="stack">
          <div className="grid cols-3">
            <Stat label={t("price")} icon="tag" value={<Money minor={totals!.priceMinor} locale={locale} />} />
            <Stat label={t("paid")} icon="check" tone="ok" value={<Money minor={totals!.paidMinor} locale={locale} />} />
            <Stat label={t("balance")} icon="receipt" value={totals!.fullyPaid ? t("fullyPaid") : <Money minor={totals!.balanceMinor} locale={locale} />} />
          </div>
          {totals!.overdueMinor > 0 ? (
            <Alert kind="warn">{t("overdueNotice", { amount: formatMoney(totals!.overdueMinor, locale) })}</Alert>
          ) : totals!.nextDueDate ? (
            <p className="muted small">
              {t("nextDue")}: <Money minor={totals!.nextDueMinor} locale={locale} /> · <LocalDate value={totals!.nextDueDate} locale={locale} />
            </p>
          ) : null}
          <div className="progress" role="progressbar" aria-label={t("paid")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((totals!.paidMinor / totals!.priceMinor) * 100)}>
            <span style={{ width: `${Math.min(100, (totals!.paidMinor / totals!.priceMinor) * 100)}%` }} />
          </div>
          <DataList
            caption={t("instalments")}
            rows={instalments}
            rowKey={(i) => i.id}
            columns={[
              { key: "label", label: t("label"), render: (i) => i.label },
              { key: "due", label: t("dueDate"), render: (i) => <LocalDate value={i.dueDate} locale={locale} /> },
              { key: "amount", label: t("amount"), render: (i) => <Money minor={i.amountMinor} locale={locale} /> },
              { key: "paid", label: t("paid"), render: (i) => <Money minor={i.paidMinor} locale={locale} /> },
              { key: "status", label: c("status"), render: (i) => <Badge tone={STATUS_TONE[i.status]}>{e(`INSTALMENT_STATUS.${i.status}`)}</Badge> },
            ]}
          />
          {plan.notes ? <p className="small" style={{ whiteSpace: "pre-line" }}>{plan.notes}</p> : null}
          {canManage ? (
            <div>
              <Button variant="secondary" size="small" onClick={() => setEditing(true)}>
                {t("editPlan")}
              </Button>
            </div>
          ) : null}
        </div>
      </Card>

      {canManage && !totals!.fullyPaid ? (
        <Card title={t("recordPayment")}>
          <form className="stack" onSubmit={(ev) => void recordPayment(ev)} noValidate>
            <div className="grid cols-2">
              <TextField label={t("amount")} name="amount" inputMode="decimal" required defaultValue={minorToInput(totals!.overdueMinor || totals!.nextDueMinor)} />
              <SelectField label={t("method")} name="method" defaultValue="BANK_TRANSFER" options={SALE_PAYMENT_METHODS.map((m) => ({ value: m, label: e(`SALE_PAYMENT_METHOD.${m}`) }))} />
              <TextField label={t("paidOn")} name="paidAt" type="date" required defaultValue={addisDateString(new Date())} max={addisDateString(new Date())} />
              <TextField label={t("reference")} name="reference" hint={t("referenceHint")} />
            </div>
            <div className="field">
              <label htmlFor="sale-slip">{t("slip")}</label>
              <input id="sale-slip" name="slip" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" />
              <span className="hint">{t("slipHint")}</span>
            </div>
            <div>
              <Button type="submit" disabled={action.busy}>
                {action.busy ? c("saving") : t("savePayment")}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card title={t("payments")}>
        <div className="stack">
          {payments.length ? (
            <DataList
              caption={t("payments")}
              rows={payments}
              rowKey={(p) => p.id}
              columns={[
                { key: "number", label: t("receiptNumber"), render: (p) => p.receiptNumber },
                { key: "date", label: t("paidOn"), render: (p) => <LocalDate value={p.paidAt} locale={locale} /> },
                { key: "amount", label: t("amount"), render: (p) => <Money minor={p.amountMinor} locale={locale} /> },
                { key: "method", label: t("method"), render: (p) => `${e(`SALE_PAYMENT_METHOD.${p.method}`)}${p.reference ? ` · ${p.reference}` : ""}` },
                {
                  key: "status",
                  label: c("status"),
                  render: (p) =>
                    p.status === "VOIDED" ? (
                      <span title={p.voidReason ?? ""}>
                        <Badge tone="danger">{e("PAYMENT_STATUS.VOIDED")}</Badge>
                      </span>
                    ) : (
                      <Badge tone="ok">{e("PAYMENT_STATUS.VALID")}</Badge>
                    ),
                },
                {
                  key: "actions",
                  label: c("actions"),
                  render: (p) => (
                    <span className="row" style={{ gap: 4 }}>
                      <a className="btn secondary small" href={`/api/sale-payments/${p.id}/receipt.pdf`} target="_blank" rel="noopener">
                        {t("receipt")}
                      </a>
                      {p.slipKey ? (
                        <a className="btn secondary small" href={`/api/sale-payments/${p.id}/slip`} target="_blank" rel="noopener">
                          {t("slipShort")}
                        </a>
                      ) : null}
                      {canManage && p.status === "VALID" ? (
                        <button type="button" className="btn danger small" onClick={() => setVoiding(p)}>
                          {t("void")}
                        </button>
                      ) : null}
                    </span>
                  ),
                },
              ]}
            />
          ) : (
            <p className="muted">{t("noPayments")}</p>
          )}
          {voiding ? (
            <form className="stack card" onSubmit={(ev) => void voidPayment(ev)}>
              <strong>{t("voidTitle", { number: voiding.receiptNumber })}</strong>
              <p className="small muted">{t("voidHint")}</p>
              <TextArea label={t("voidReason")} name="reason" required rows={2} error={action.fieldErrors.reason} />
              <div className="row">
                <Button type="submit" variant="danger" disabled={action.busy}>
                  {t("confirmVoid")}
                </Button>
                <Button variant="secondary" onClick={() => setVoiding(null)}>
                  {c("cancel")}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

interface PlanBody {
  unitId: string;
  priceMinor: number;
  notes: string | null;
  instalments: Array<{ label: string; dueDate: string; amountMinor: number }>;
}

/** Form to set or change a plan. A quick split fills a down payment and equal instalments that the user can adjust. */
function PlanEditor({
  initial,
  busy,
  onSave,
  onCancel,
  setError,
}: {
  initial: { unit: { id: string; code: string } | null; priceMinor: number | null; notes: string | null; instalments: Array<{ label: string; dueDate: string; amountMinor: number }> };
  busy: boolean;
  onSave: (body: PlanBody) => Promise<void>;
  onCancel: () => void;
  setError: (message: string | null) => void;
}) {
  const t = useTranslations("sales");
  const c = useTranslations("common");
  const locale = useLocale() as "am" | "en";
  const [unit, setUnit] = useState(initial.unit);
  const [price, setPrice] = useState(minorToInput(initial.priceMinor));
  const [rows, setRows] = useState<Row[]>(() => initial.instalments.map((i) => newRow(i.label, i.dueDate, minorToInput(i.amountMinor))));
  const [downPercent, setDownPercent] = useState("30");
  const [count, setCount] = useState("3");
  const [every, setEvery] = useState("3");

  // A new plan starts from the unit's list price, which the agreed price usually adjusts. An entered price is kept.
  useEffect(() => {
    if (!unit) return;
    let cancelled = false;
    api<{ unit: { priceMinor: number } }>(`/units/${unit.id}`)
      .then((r) => {
        if (!cancelled) setPrice((p) => p || minorToInput(r.unit.priceMinor));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [unit]);

  const priceMinor = parseBirrToMinor(price);
  const amounts = rows.map((r) => parseBirrToMinor(r.amount));
  const total = amounts.reduce<number>((a, m) => a + (m ?? 0), 0);
  const matches = priceMinor !== null && priceMinor > 0 && total === priceMinor;

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const quickSplit = () => {
    if (!priceMinor || priceMinor <= 0) return setError(t("priceInvalid"));
    const n = Math.max(0, Math.min(36, Math.trunc(Number(count) || 0)));
    const months = Math.max(1, Math.min(24, Math.trunc(Number(every) || 1)));
    const pct = Math.max(0, Math.min(100, Number(downPercent) || 0));
    const today = addisDateString(new Date());
    const down = n === 0 ? priceMinor : Math.round((priceMinor * pct) / 100);
    const rest = priceMinor - down;
    const each = n ? Math.floor(rest / n) : 0;
    const next: Row[] = [];
    if (down > 0) next.push(newRow(t("downPayment"), today, minorToInput(down)));
    for (let k = 1; k <= n; k++) {
      // The last instalment takes the rounding remainder, so the plan always adds up to the price.
      const amount = k === n ? rest - each * (n - 1) : each;
      next.push(newRow(t("instalmentN", { n: k }), addMonths(today, months * k), minorToInput(amount)));
    }
    setError(null);
    setRows(next);
  };

  const submit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!unit) return setError(t("unitRequired"));
    if (!priceMinor || priceMinor <= 0) return setError(t("priceInvalid"));
    if (!rows.length || rows.some((r, n) => !r.label.trim() || !r.dueDate || !amounts[n] || amounts[n]! <= 0)) return setError(t("instalmentsInvalid"));
    if (!matches) return setError(t("totalMismatch", { total: formatMoney(total, locale), price: formatMoney(priceMinor, locale) }));
    const notes = text(new FormData(ev.currentTarget), "notes");
    await onSave({ unitId: unit.id, priceMinor, notes, instalments: rows.map((r, n) => ({ label: r.label.trim(), dueDate: r.dueDate, amountMinor: amounts[n]! })) });
  };

  return (
    <form className="stack" onSubmit={(ev) => void submit(ev)} noValidate>
      <div className="grid cols-2">
        <UnitPicker label={t("unit")} name="unitId" initial={initial.unit} onPick={setUnit} />
        <TextField label={t("price")} name="price" inputMode="decimal" required value={price} onChange={(ev) => setPrice(ev.target.value)} />
      </div>

      <div className="stack card">
        <strong>{t("quickSplit")}</strong>
        <span className="small muted">{t("quickSplitHint")}</span>
        <div className="grid cols-3">
          <TextField label={t("downPercent")} name="downPercent" inputMode="numeric" value={downPercent} onChange={(ev) => setDownPercent(ev.target.value)} />
          <TextField label={t("count")} name="count" inputMode="numeric" value={count} onChange={(ev) => setCount(ev.target.value)} />
          <TextField label={t("every")} name="every" inputMode="numeric" value={every} onChange={(ev) => setEvery(ev.target.value)} />
        </div>
        <div>
          <Button variant="secondary" size="small" onClick={quickSplit}>
            {t("fill")}
          </Button>
        </div>
      </div>

      <strong>{t("instalments")}</strong>
      {rows.map((r, n) => (
        <div key={r.key} className="stack card" style={{ gap: 8 }}>
          <div className="grid cols-3">
            <TextField label={t("label")} name={`label-${r.key}`} value={r.label} onChange={(ev) => update(r.key, { label: ev.target.value })} />
            <TextField label={t("dueDate")} name={`due-${r.key}`} type="date" value={r.dueDate} onChange={(ev) => update(r.key, { dueDate: ev.target.value })} />
            <TextField label={t("amount")} name={`amount-${r.key}`} inputMode="decimal" value={r.amount} onChange={(ev) => update(r.key, { amount: ev.target.value })} />
          </div>
          <div>
            <Button variant="secondary" size="small" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`${t("remove")} ${n + 1}`}>
              {t("remove")}
            </Button>
          </div>
        </div>
      ))}
      <div className="row">
        <Button
          variant="secondary"
          size="small"
          onClick={() => setRows((rs) => [...rs, newRow("", rs.length ? addDays(rs[rs.length - 1].dueDate || addisDateString(new Date()), 30) : addisDateString(new Date()), "")])}
        >
          {t("addInstalment")}
        </Button>
      </div>
      <p className={matches ? "small" : "small muted"} aria-live="polite">
        {t("total", { total: formatMoney(total, locale) })}
        {priceMinor && !matches && rows.length ? ` · ${t("difference", { amount: formatMoney(priceMinor - total, locale) })}` : ""}
      </p>

      <TextArea label={c("notes")} name="notes" rows={2} defaultValue={initial.notes ?? ""} />
      <div className="row">
        <Button type="submit" disabled={busy}>
          {busy ? c("saving") : t("savePlan")}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {c("cancel")}
        </Button>
      </div>
    </form>
  );
}
