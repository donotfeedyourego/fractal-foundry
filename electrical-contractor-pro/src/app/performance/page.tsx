"use client";
import { useMemo, useState } from "react";
import { Card, EmptyState, LoadingList, PageHeader, cx } from "@/components/ui";
import { BarList } from "@/components/Charts";
import { useSession } from "@/components/AppShell";
import { useBizData, useSettings, useToday } from "@/lib/hooks";
import { can } from "@/lib/auth";
import { docTotals, expenseNet, invoiceBalance, lastMonths, quoteStatus } from "@/lib/calc";
import { fmtMonth, money } from "@/lib/format";
import { CUSTOMER_CATEGORIES } from "@/lib/types";

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Key ratios worked out from the quotations, invoices, payments, expenses and work orders on record. */
export default function PerformancePage() {
  const { session } = useSession();
  const d = useBizData();
  const s = useSettings();
  const today = useToday();
  const [range, setRange] = useState<"6" | "12" | "all">("12");

  const r = useMemo(() => {
    if (!d) return null;
    const months = range === "all" ? null : lastMonths(today, Number(range));
    const from = months ? `${months[0]}-01` : "";
    const inRange = (date?: string | null) => !!date && date >= from;
    const quotes = d.quotes.filter((q) => inRange(q.issue_date));
    const decided = quotes.map((q) => quoteStatus(q, today)).filter((st) => st === "Accepted" || st === "Rejected" || st === "Expired");
    const accepted = decided.filter((st) => st === "Accepted").length;
    const invoices = d.invoices.filter((i) => !i.cancelled && inRange(i.issue_date));
    const totals = invoices.map((i) => ({ i, t: docTotals(i) }));
    const revenue = totals.reduce((a, x) => a + x.t.net, 0);
    const expenses = d.expenses.filter((e) => inRange(e.date)).reduce((a, e) => a + expenseNet(e, s.vat_registered), 0);

    // Payment speed: invoices fully paid, date of the payment that cleared them.
    const paidStats = invoices
      .filter((i) => invoiceBalance(i, d.payments) <= 0)
      .map((i) => {
        const ps = d.payments.filter((p) => p.invoice_id === i.id).sort((a, b) => a.date.localeCompare(b.date));
        const last = ps[ps.length - 1]?.date;
        return last ? { daysToPay: days(i.issue_date, last), onTime: last <= i.due_date } : null;
      })
      .filter(Boolean) as { daysToPay: number; onTime: boolean }[];

    const done = d.jobs.filter((j) => j.completion_date && inRange(j.completion_date));
    const monthsShown = months || [...new Set(d.jobs.map((j) => j.completion_date?.slice(0, 7)).filter(Boolean) as string[])].sort();
    const jobsPerMonth = monthsShown.map((m) => ({ label: fmtMonth(m), value: done.filter((j) => j.completion_date!.startsWith(m)).length }));

    const cat = new Map<string, number>();
    const client = new Map<string, number>();
    const custById = new Map(d.customers.map((c) => [c.id, c]));
    for (const { i, t } of totals) {
      const c = custById.get(i.customer_id);
      const label = CUSTOMER_CATEGORIES.find((x) => x.value === c?.category)?.label || "Other";
      cat.set(label, (cat.get(label) || 0) + t.net);
      client.set(c?.name || "Deleted client", (client.get(c?.name || "Deleted client") || 0) + t.net);
    }
    const sortBars = (m: Map<string, number>) => [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);

    return {
      quotesSent: quotes.length,
      conversion: decided.length ? Math.round((accepted / decided.length) * 100) : null,
      accepted,
      decided: decided.length,
      avgInvoice: invoices.length ? Math.round(revenue / invoices.length) : null,
      avgDays: paidStats.length ? Math.round(paidStats.reduce((a, x) => a + x.daysToPay, 0) / paidStats.length) : null,
      onTime: paidStats.length ? Math.round((paidStats.filter((x) => x.onTime).length / paidStats.length) * 100) : null,
      paidCount: paidStats.length,
      margin: revenue ? Math.round(((revenue - expenses) / revenue) * 100) : null,
      revenue,
      expenses,
      jobsDone: done.length,
      jobsPerMonth,
      byCategory: sortBars(cat),
      topClients: sortBars(client).slice(0, 8),
    };
  }, [d, range, today, s.vat_registered]);

  if (!can(session?.role, "finance"))
    return (
      <EmptyState icon="lock" title="Not available for your role">
        Business performance figures are not shown to technician accounts.
      </EmptyState>
    );

  const kpis: { label: string; value: string; hint: string }[] = r
    ? [
        { label: "Quote conversion", value: r.conversion === null ? "–" : `${r.conversion}%`, hint: r.decided ? `${r.accepted} of ${r.decided} decided quotations accepted` : "No quotations accepted or declined yet" },
        { label: "Average invoice", value: r.avgInvoice === null ? "–" : money(r.avgInvoice), hint: "Excluding VAT" },
        { label: "Days to get paid", value: r.avgDays === null ? "–" : `${r.avgDays}`, hint: r.paidCount ? `Average over ${r.paidCount} paid invoice${r.paidCount === 1 ? "" : "s"}` : "No fully paid invoices yet" },
        { label: "Paid on time", value: r.onTime === null ? "–" : `${r.onTime}%`, hint: "Settled on or before the due date" },
        { label: "Gross margin", value: r.margin === null ? "–" : `${r.margin}%`, hint: `${money(r.revenue)} invoiced less ${money(r.expenses)} expenses` },
        { label: "Jobs completed", value: `${r.jobsDone}`, hint: `${r.quotesSent} quotation${r.quotesSent === 1 ? "" : "s"} issued in the same period` },
      ]
    : [];

  return (
    <div>
      <PageHeader title="Business Performance" subtitle="How well quoting, invoicing and getting paid are going" />
      <div className="mb-4 flex gap-2 text-sm">
        {([
          ["6", "Last 6 months"],
          ["12", "Last 12 months"],
          ["all", "All time"],
        ] as const).map(([v, l]) => (
          <button key={v} type="button" onClick={() => setRange(v)} className={cx("rounded-full border px-3 py-1.5", range === v ? "border-electric-400 bg-electric-100 text-ink" : "border-slate-300 text-slate-600")}>
            {l}
          </button>
        ))}
      </div>
      {!r ? (
        <LoadingList />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {kpis.map((k) => (
              <div key={k.label} className="card p-4" data-testid={`kpi-${k.label.toLowerCase().replace(/\s+/g, "-")}`}>
                <p className="eyebrow">{k.label}</p>
                <p className="tabular mt-1 text-2xl font-semibold text-ink">{k.value}</p>
                <p className="mt-1 text-xs text-slate-500">{k.hint}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card title="Revenue by client type">{r.byCategory.length ? <BarList items={r.byCategory} /> : <p className="text-sm text-slate-500">No invoices in this period.</p>}</Card>
            <Card title="Top clients">{r.topClients.length ? <BarList items={r.topClients} /> : <p className="text-sm text-slate-500">No invoices in this period.</p>}</Card>
          </div>
          <Card title="Jobs completed per month" className="mt-4">
            {r.jobsPerMonth.some((x) => x.value) ? (
              <div className="flex h-40 items-end gap-1.5">
                {r.jobsPerMonth.map((m) => {
                  const max = Math.max(1, ...r.jobsPerMonth.map((x) => x.value));
                  return (
                    <div key={m.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                      <span className="tabular text-[11px] text-slate-600">{m.value || ""}</span>
                      <div className="w-full rounded-t-lg bg-[linear-gradient(180deg,var(--color-electric-600),var(--color-electric-500))]" style={{ height: `${(m.value / max) * 100}px` }} />
                      <span className="w-full truncate text-center text-[10px] text-slate-500">{m.label.split(" ")[0]}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-slate-500">Jobs marked completed show here month by month.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
