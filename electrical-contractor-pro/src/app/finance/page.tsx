"use client";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { Icon, type IconName } from "@/components/Icon";
import { IncomeExpenseChart } from "@/components/Charts";
import { useAll, useSettings, useToday } from "@/lib/hooks";
import { docTotals, invoiceBalance, invoiceStatus, lastMonths, monthlySummary, quoteStatus } from "@/lib/calc";
import { fmtMonth, money } from "@/lib/format";
import type { Expense, Invoice, Payment, Quote } from "@/lib/types";

export default function FinancePage() {
  const today = useToday();
  const s = useSettings();
  const invoices = useAll<Invoice>("invoices") || [];
  const payments = useAll<Payment>("payments") || [];
  const expenses = useAll<Expense>("expenses") || [];
  const quotes = useAll<Quote>("quotes") || [];
  const [m] = monthlySummary([today.slice(0, 7)], invoices, payments, expenses, s.vat_registered);
  const outstanding = invoices.reduce((sum, i) => sum + invoiceBalance(i, payments), 0);
  const overdue = invoices.filter((i) => invoiceStatus(i, payments, today) === "Overdue");
  const openQuotes = quotes.filter((q) => ["Draft", "Sent", "Viewed"].includes(quoteStatus(q, today)));
  const chart = monthlySummary(lastMonths(today, 12), invoices, payments, expenses, s.vat_registered).map((x) => ({ month: x.month, income: x.invoiced, expenses: x.expenses }));
  const tiles: { href: string; icon: IconName; label: string; sub: string }[] = [
    { href: "/invoices/", icon: "receipt", label: "Invoices", sub: `${money(outstanding)} outstanding · ${overdue.length} overdue` },
    { href: "/quotes/", icon: "quote", label: "Quotations", sub: `${openQuotes.length} open · ${money(openQuotes.reduce((a, q) => a + docTotals(q).total, 0))}` },
    { href: "/expenses/", icon: "wallet", label: "Expenses", sub: `${money(m.expenses)} this month` },
    { href: "/payments/", icon: "check", label: "Payments received", sub: `${money(m.received)} this month` },
    { href: "/reports/", icon: "chart", label: "Reports & exports", sub: "Profit & loss, debtors, VAT, Excel/CSV/PDF" },
    { href: "/services/", icon: "star", label: "Saved services", sub: "Frequently used items and prices" },
  ];
  return (
    <div>
      <PageHeader title="Financial Overview" subtitle="Money in, money out, and what is owed" />
      <div className="mb-4 grid grid-cols-3 gap-2">
        <Card className="!p-3">
          <div className="text-[11px] text-slate-500">Invoiced {fmtMonth(m.month)}</div>
          <div className="tabular font-bold">{money(m.invoiced)}</div>
        </Card>
        <Card className="!p-3">
          <div className="text-[11px] text-slate-500">Expenses</div>
          <div className="tabular font-bold">{money(m.expenses)}</div>
        </Card>
        <Card className="!p-3">
          <div className="text-[11px] text-slate-500">Profit</div>
          <div className={`tabular font-bold ${m.profit < 0 ? "text-red-600" : "text-emerald-700"}`}>{money(m.profit)}</div>
        </Card>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {tiles.map((t) => (
          <Link key={t.href} href={t.href} className="card flex items-center gap-3 p-4 hover:border-electric-400">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-electric-50 text-electric-600">
              <Icon name={t.icon} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{t.label}</span>
              <span className="block truncate text-sm text-slate-500">{t.sub}</span>
            </span>
            <Icon name="chevron" className="h-4 w-4 text-slate-400" />
          </Link>
        ))}
      </div>
      <Card title="Last 12 months" className="mt-4">
        <IncomeExpenseChart data={chart} />
      </Card>
    </div>
  );
}
