"use client";
import { useMemo, useState } from "react";
import { Badge, Button, Card, Chips, PageHeader, TextInput, useToast } from "@/components/ui";
import { BarList } from "@/components/Charts";
import { useAll, useSettings, useToday } from "@/lib/hooks";
import { fmtDate, fmtMonth, money } from "@/lib/format";
import { agedDebtors, groupSum, invoiceRows, jobRows, monthly, profitAndLoss, taxYear, type Data, type Period } from "@/lib/reports";
import { colLetter, downloadCsv, downloadXlsx, type Sheet } from "@/lib/exporter";
import { reportPdf } from "@/lib/pdf";
import { getBranding } from "@/lib/branding";
import { downloadBlob } from "@/lib/files";
import { CUSTOMER_CATEGORIES, type Customer, type Expense, type Invoice, type Job, type Payment, type Quote } from "@/lib/types";

type Mode = "month" | "year" | "tax" | "custom";

export default function ReportsPage() {
  const today = useToday();
  const s = useSettings();
  const toast = useToast();
  const customers = useAll<Customer>("customers");
  const jobs = useAll<Job>("jobs");
  const quotes = useAll<Quote>("quotes");
  const invoices = useAll<Invoice>("invoices");
  const payments = useAll<Payment>("payments");
  const expenses = useAll<Expense>("expenses");
  const [mode, setMode] = useState<Mode>("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(today.slice(0, 4));
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState<string | null>(null);

  const period: Period = useMemo(() => {
    if (mode === "month") {
      const [y, m] = month.split("-").map(Number);
      const last = new Date(y, m, 0).getDate();
      return { from: `${month}-01`, to: `${month}-${last}`, label: fmtMonth(month) };
    }
    if (mode === "year") return { from: `${year}-01-01`, to: `${year}-12-31`, label: year };
    if (mode === "tax") return taxYear(today);
    return { from, to, label: `${fmtDate(from)} – ${fmtDate(to)}` };
  }, [mode, month, year, from, to, today]);

  const data: Data | null =
    customers && jobs && quotes && invoices && payments && expenses ? { customers, jobs, quotes, invoices, payments, expenses, vatRegistered: s.vat_registered } : null;

  const r = useMemo(() => {
    if (!data) return null;
    const pl = profitAndLoss(data, period);
    const months = monthly(data, period);
    const debtors = agedDebtors(data, today);
    const inv = invoiceRows(data, period, today);
    const jr = jobRows(data, period);
    const exps = data.expenses.filter((e) => e.date >= period.from && e.date <= period.to).sort((a, b) => a.date.localeCompare(b.date));
    const pays = data.payments.filter((p) => p.date >= period.from && p.date <= period.to).sort((a, b) => a.date.localeCompare(b.date));
    const completed = jr.filter((j) => ["Completed", "Invoiced", "Paid"].includes(j.status));
    const outstanding = data.jobs.filter((j) => !["Completed", "Invoiced", "Paid", "Cancelled"].includes(j.status));
    return {
      pl,
      months,
      debtors,
      inv,
      jr,
      exps,
      pays,
      completed,
      outstanding,
      bySector: groupSum(completed, (j) => CUSTOMER_CATEGORIES.find((c) => c.value === j.sector)?.label || j.sector, (j) => j.value),
      byCustomer: groupSum(completed, (j) => j.customer, (j) => j.value),
      bySupplier: groupSum(exps, (e) => e.supplier || "—", (e) => e.amount),
      avgJob: completed.length ? Math.round(completed.reduce((a, j) => a + j.value, 0) / completed.length) : 0,
    };
  }, [data, period, today]);

  if (!r || !data) return <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />;
  const custName = (id: string) => data.customers.find((c) => c.id === id)?.name || "";
  const jobNo = (id?: string | null) => (id ? data.jobs.find((j) => j.id === id)?.job_number || "" : "");
  const invNo = (id: string) => data.invoices.find((i) => i.id === id)?.invoice_number || "";
  const fileBase = `${(s.business_name || "Business").replace(/\W+/g, "_")}_${period.label.replace(/\W+/g, "_")}`;

  function sheets(): Sheet[] {
    const monthSheet: Sheet = {
      name: "Monthly summary",
      title: `Income vs expenditure – ${period.label}`,
      columns: [
        { header: "Month", key: "month", width: 12 },
        { header: "Invoiced (excl. VAT)", key: "invoiced", type: "money", width: 20 },
        { header: "Expenses", key: "expenses", type: "money", width: 16 },
        { header: "Profit", key: "profit", type: "money", width: 16 },
        { header: "Cash received", key: "received", type: "money", width: 16 },
        ...(s.vat_registered
          ? [
              { header: "Output VAT", key: "outputVat", type: "money" as const, width: 14 },
              { header: "Input VAT", key: "inputVat", type: "money" as const, width: 14 },
              { header: "VAT payable", key: "vatPayable", type: "money" as const, width: 14 },
            ]
          : []),
      ],
      rows: r!.months.map((m) => ({ ...m, month: fmtMonth(m.month) })),
      totals: true,
      formulas: [
        { key: "profit", formula: (n) => `${colLetter(1)}${n}-${colLetter(2)}${n}` },
        ...(s.vat_registered ? [{ key: "vatPayable", formula: (n: number) => `${colLetter(5)}${n}-${colLetter(6)}${n}` }] : []),
      ],
    };
    return [
      monthSheet,
      {
        name: "Invoices",
        title: `Invoices – ${period.label}`,
        columns: [
          { header: "Invoice no.", key: "number" },
          { header: "Date", key: "date", type: "date" },
          { header: "Due", key: "due", type: "date" },
          { header: "Customer", key: "customer", width: 28 },
          { header: "Status", key: "status", width: 14 },
          { header: "Excl. VAT", key: "net", type: "money" },
          { header: "VAT", key: "vat", type: "money" },
          { header: "Total", key: "total", type: "money" },
          { header: "Paid", key: "paid", type: "money" },
          { header: "Balance", key: "balance", type: "money" },
        ],
        rows: r!.inv,
        totals: true,
        formulas: [{ key: "balance", formula: (n) => `MAX(0,${colLetter(7)}${n}-${colLetter(8)}${n})` }],
      },
      {
        name: "Payments",
        title: `Payments received – ${period.label}`,
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Customer", key: "customer", width: 28 },
          { header: "Invoice", key: "invoice" },
          { header: "Type", key: "kind", width: 16 },
          { header: "Method", key: "method" },
          { header: "Reference", key: "reference", width: 18 },
          { header: "Amount", key: "amount", type: "money" },
        ],
        rows: r!.pays.map((p) => ({ ...p, customer: custName(p.customer_id), invoice: invNo(p.invoice_id) })),
        totals: true,
      },
      {
        name: "Expenses",
        title: `Expenses – ${period.label}`,
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Supplier", key: "supplier", width: 22 },
          { header: "Description", key: "description", width: 34 },
          { header: "Category", key: "category", width: 24 },
          { header: "Payment method", key: "payment_method", width: 14 },
          { header: "Job", key: "job" },
          { header: "Amount paid", key: "amount", type: "money" },
          { header: "VAT included", key: "vat_amount", type: "money" },
          { header: "Cost excl. VAT", key: "net", type: "money" },
        ],
        rows: r!.exps.map((e) => ({ ...e, job: jobNo(e.job_id), vat_amount: s.vat_registered ? e.vat_amount : 0, net: 0 })),
        totals: true,
        formulas: [{ key: "net", formula: (n) => `${colLetter(6)}${n}-${colLetter(7)}${n}` }],
      },
      {
        name: "Jobs",
        title: `Jobs and profitability – ${period.label}`,
        columns: [
          { header: "Job no.", key: "number" },
          { header: "Title", key: "title", width: 30 },
          { header: "Customer", key: "customer", width: 26 },
          { header: "Sector", key: "sector" },
          { header: "Type", key: "type", width: 16 },
          { header: "Status", key: "status", width: 16 },
          { header: "Received", key: "received", type: "date" },
          { header: "Completed", key: "completed", type: "date" },
          { header: "Hours", key: "hours", type: "number" },
          { header: "Value (excl. VAT)", key: "value", type: "money", width: 18 },
          { header: "Materials cost", key: "materialsCost", type: "money" },
          { header: "Labour cost", key: "labourCost", type: "money" },
          { header: "Expenses", key: "expenses", type: "money" },
          { header: "Profit", key: "profit", type: "money" },
        ],
        rows: r!.jr,
        totals: true,
        formulas: [{ key: "profit", formula: (n) => `${colLetter(9)}${n}-${colLetter(10)}${n}-${colLetter(11)}${n}-${colLetter(12)}${n}` }],
      },
      {
        name: "Debtors",
        title: `Aged debtors as at ${fmtDate(today)}`,
        columns: [
          { header: "Customer", key: "name", width: 28 },
          { header: "Current", key: "current", type: "money" },
          { header: "1-30 days", key: "d30", type: "money" },
          { header: "31-60 days", key: "d60", type: "money" },
          { header: "61-90 days", key: "d90", type: "money" },
          { header: "90+ days", key: "d90plus", type: "money" },
          { header: "Total", key: "total", type: "money" },
        ],
        rows: r!.debtors.map((d) => ({ ...d, name: d.customer?.name || "" })),
        totals: true,
        formulas: [{ key: "total", formula: (n) => `SUM(B${n}:F${n})` }],
      },
    ];
  }

  async function run(kind: string, fn: () => Promise<void> | void) {
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Export failed", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader title="Reports" back="/finance/" subtitle={period.label} />
      <Chips
        value={mode}
        onChange={setMode}
        options={[
          { value: "month", label: "Month" },
          { value: "year", label: "Calendar year" },
          { value: "tax", label: "Tax year" },
          { value: "custom", label: "Custom" },
        ]}
      />
      <div className="mb-4">
        {mode === "month" && <TextInput type="month" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value || today.slice(0, 7))} />}
        {mode === "year" && <TextInput type="number" aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)} min="2000" max="2100" />}
        {mode === "custom" && (
          <div className="grid grid-cols-2 gap-2">
            <TextInput type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
            <TextInput type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        )}
      </div>

      <Card title="Export" className="mb-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button icon="download" busy={busy === "xlsx"} onClick={() => run("xlsx", () => downloadXlsx(sheets(), `${fileBase}.xlsx`, s.business_name))}>
            Excel workbook
          </Button>
          <Button
            variant="secondary"
            icon="file"
            busy={busy === "pdf"}
            onClick={() =>
              run("pdf", async () => {
                const blob = await reportPdf(
                  "Business summary",
                  period.label,
                  [
                    {
                      title: "Profit and loss",
                      head: ["Item", "Amount"],
                      rows: [
                        ["Income (invoiced, excl. VAT)", money(r.pl.income)],
                        ...Object.entries(r.pl.byCategory).map(([k, v]) => [`Expense: ${k}`, money(v)]),
                        ["Total expenses", money(r.pl.expenses)],
                        ["Net operating profit", money(r.pl.profit)],
                        ["Cash received", money(r.pl.received)],
                      ],
                      rightAlign: [1],
                    },
                    ...(s.vat_registered
                      ? [{ title: "VAT summary (for your VAT201 – verify before submitting)", head: ["Item", "Amount"], rows: [["Output VAT", money(r.pl.outputVat)], ["Input VAT", money(r.pl.inputVat)], ["Net VAT payable", money(r.pl.vatPayable)]], rightAlign: [1] }]
                      : []),
                    {
                      title: "Monthly",
                      head: ["Month", "Invoiced", "Expenses", "Profit", "Received"],
                      rows: r.months.map((m) => [fmtMonth(m.month), money(m.invoiced), money(m.expenses), money(m.profit), money(m.received)]),
                      rightAlign: [1, 2, 3, 4],
                    },
                    {
                      title: `Aged debtors at ${fmtDate(today)}`,
                      head: ["Customer", "Current", "1-30", "31-60", "61-90", "90+", "Total"],
                      rows: r.debtors.map((d) => [d.customer?.name || "", money(d.current), money(d.d30), money(d.d60), money(d.d90), money(d.d90plus), money(d.total)]),
                      rightAlign: [1, 2, 3, 4, 5, 6],
                    },
                    {
                      title: "Jobs",
                      head: ["Job", "Customer", "Status", "Value", "Profit"],
                      rows: r.jr.map((j) => [`${j.number} ${j.title}`, j.customer, j.status, money(j.value), money(j.profit)]),
                      rightAlign: [3, 4],
                    },
                  ],
                  await getBranding(),
                );
                downloadBlob(blob, `${fileBase}.pdf`);
              })
            }
          >
            PDF summary
          </Button>
          <details className="relative">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 font-semibold text-navy-900">
              CSV files ▾
            </summary>
            <div className="absolute z-10 mt-1 w-full rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
              {sheets().map((sh) => (
                <button
                  key={sh.name}
                  type="button"
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-50"
                  onClick={() => downloadCsv(sh, `${fileBase}_${sh.name.replace(/\W+/g, "_")}.csv`)}
                >
                  {sh.name}
                </button>
              ))}
            </div>
          </details>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Profit and loss">
          <dl className="text-[15px]">
            <Row label="Income (invoiced, excl. VAT)" v={r.pl.income} testid="pl-income" />
            {Object.entries(r.pl.byCategory)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => (
                <Row key={k} label={k} v={-v} muted />
              ))}
            <Row label="Total expenses" v={-r.pl.expenses} testid="pl-expenses" />
            <Row label="Net operating profit" v={r.pl.profit} bold testid="pl-profit" />
            <Row label="Cash received in period" v={r.pl.received} muted />
          </dl>
        </Card>
        {s.vat_registered && (
          <Card title="VAT summary">
            <dl className="text-[15px]">
              <Row label="Output VAT (on invoices)" v={r.pl.outputVat} />
              <Row label="Input VAT (on expenses)" v={-r.pl.inputVat} />
              <Row label="Net VAT payable" v={r.pl.vatPayable} bold />
            </dl>
            <p className="mt-2 text-xs text-slate-500">Invoice-basis summary to help prepare your VAT201. Confirm with your accountant before submitting to SARS.</p>
          </Card>
        )}
        <Card title="Aged debtors (today)">
          {r.debtors.length === 0 ? (
            <p className="text-sm text-slate-500">Nobody owes you money. 👍</p>
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-slate-500">
                    <th className="px-4 py-2">Customer</th>
                    <th className="text-right">Current</th>
                    <th className="text-right">1–30</th>
                    <th className="text-right">31–60</th>
                    <th className="text-right">61–90</th>
                    <th className="text-right">90+</th>
                    <th className="px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {r.debtors.map((d, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="px-4 py-2 font-medium">{d.customer?.name}</td>
                      <td className="text-right">{money(d.current, { symbol: false })}</td>
                      <td className="text-right">{money(d.d30, { symbol: false })}</td>
                      <td className="text-right">{money(d.d60, { symbol: false })}</td>
                      <td className="text-right">{money(d.d90, { symbol: false })}</td>
                      <td className="text-right text-red-600">{money(d.d90plus, { symbol: false })}</td>
                      <td className="px-4 text-right font-bold">{money(d.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Operations">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-2xl font-bold">{r.completed.length}</div>
              <div className="text-xs text-slate-500">Jobs completed</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{r.outstanding.length}</div>
              <div className="text-xs text-slate-500">Jobs outstanding</div>
            </div>
            <div>
              <div className="tabular text-lg font-bold">{money(r.avgJob)}</div>
              <div className="text-xs text-slate-500">Average job value</div>
            </div>
          </div>
          {r.bySector.length > 0 && (
            <>
              <h3 className="mb-2 mt-4 text-sm font-semibold text-slate-600">Completed work by sector</h3>
              <BarList items={r.bySector.map((x) => ({ label: `${x.label} (${x.count})`, value: x.total }))} />
            </>
          )}
        </Card>
        {r.byCustomer.length > 0 && (
          <Card title="Top customers">
            <BarList items={r.byCustomer.slice(0, 8).map((x) => ({ label: `${x.label} (${x.count} jobs)`, value: x.total }))} />
          </Card>
        )}
        {r.bySupplier.length > 0 && (
          <Card title="Spend by supplier">
            <BarList items={r.bySupplier.slice(0, 8).map((x) => ({ label: x.label, value: x.total }))} />
          </Card>
        )}
        {r.jr.length > 0 && (
          <Card title="Project profitability" className="lg:col-span-2">
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-slate-500">
                    <th className="px-4 py-2">Job</th>
                    <th>Status</th>
                    <th className="text-right">Value</th>
                    <th className="text-right">Costs</th>
                    <th className="px-4 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {r.jr.map((j) => (
                    <tr key={j.number} className="border-b border-slate-100">
                      <td className="px-4 py-2">
                        <div className="font-medium">{j.number}</div>
                        <div className="text-xs text-slate-500">
                          {j.title} · {j.customer}
                        </div>
                      </td>
                      <td>
                        <Badge>{j.status}</Badge>
                      </td>
                      <td className="text-right">{money(j.value)}</td>
                      <td className="text-right">{money(j.materialsCost + j.labourCost + j.expenses)}</td>
                      <td className={`px-4 text-right font-semibold ${j.profit < 0 ? "text-red-600" : "text-emerald-700"}`}>{money(j.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function Row({ label, v, bold, muted, testid }: { label: string; v: number; bold?: boolean; muted?: boolean; testid?: string }) {
  return (
    <div className={`flex justify-between gap-3 py-1.5 ${bold ? "mt-1 border-t border-slate-200 pt-2 text-lg font-bold" : ""} ${muted ? "pl-3 text-sm text-slate-500" : ""}`}>
      <dt>{label}</dt>
      <dd className={`tabular ${v < 0 && !muted ? "text-red-600" : ""}`} data-testid={testid}>
        {money(v)}
      </dd>
    </div>
  );
}
