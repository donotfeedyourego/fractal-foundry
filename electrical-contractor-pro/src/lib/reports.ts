// Report builders (pure functions) shared by the Reports screen and exports.
import { daysOverdue, docTotals, expenseNet, invoiceBalance, invoiceStatus, jobCosting, jobProfit, jobValue, monthlySummary, paidAmount } from "./calc.ts";
import type { Customer, Expense, Invoice, Job, Payment, Quote } from "./types.ts";

export interface Period {
  from: string; // inclusive YYYY-MM-DD
  to: string; // inclusive YYYY-MM-DD
  label: string;
}

export const inPeriod = (d: string | null | undefined, p: Period) => !!d && d >= p.from && d <= p.to;

/** Months (YYYY-MM) covered by a period. */
export function monthsIn(p: Period): string[] {
  const out: string[] = [];
  let [y, m] = p.from.split("-").map(Number);
  const [ty, tm] = p.to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** South African tax year: 1 March to end of February. */
export function taxYear(today: string): Period {
  const [y, m] = today.split("-").map(Number);
  const start = m >= 3 ? y : y - 1;
  const end = start + 1;
  const leap = (end % 4 === 0 && end % 100 !== 0) || end % 400 === 0;
  return { from: `${start}-03-01`, to: `${end}-02-${leap ? 29 : 28}`, label: `Tax year ${start}/${String(end).slice(2)}` };
}

export interface Data {
  customers: Customer[];
  jobs: Job[];
  quotes: Quote[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  vatRegistered: boolean;
}

export function profitAndLoss(d: Data, p: Period) {
  const invs = d.invoices.filter((i) => !i.cancelled && inPeriod(i.issue_date, p));
  const income = invs.reduce((s, i) => s + docTotals(i).net, 0);
  const outputVat = invs.reduce((s, i) => s + docTotals(i).vat, 0);
  const exps = d.expenses.filter((e) => inPeriod(e.date, p));
  const byCategory: Record<string, number> = {};
  let inputVat = 0;
  for (const e of exps) {
    byCategory[e.category] = (byCategory[e.category] || 0) + expenseNet(e, d.vatRegistered);
    if (d.vatRegistered) inputVat += e.vat_amount || 0;
  }
  const expenses = Object.values(byCategory).reduce((a, b) => a + b, 0);
  const received = d.payments.filter((x) => inPeriod(x.date, p)).reduce((s, x) => s + x.amount, 0);
  return { income, expenses, profit: income - expenses, byCategory, outputVat, inputVat, vatPayable: outputVat - inputVat, received, invoiceCount: invs.length };
}

export function monthly(d: Data, p: Period) {
  return monthlySummary(monthsIn(p), d.invoices, d.payments, d.expenses, d.vatRegistered);
}

export interface DebtorRow {
  customer: Customer | undefined;
  current: number;
  d30: number;
  d60: number;
  d90: number;
  d90plus: number;
  total: number;
}

/** Aged debtors as at `today` (by days past due date). */
export function agedDebtors(d: Data, today: string): DebtorRow[] {
  const map = new Map<string, DebtorRow>();
  for (const inv of d.invoices) {
    const bal = invoiceBalance(inv, d.payments);
    if (bal <= 0) continue;
    const row = map.get(inv.customer_id) || {
      customer: d.customers.find((c) => c.id === inv.customer_id),
      current: 0,
      d30: 0,
      d60: 0,
      d90: 0,
      d90plus: 0,
      total: 0,
    };
    const late = inv.due_date < today ? daysOverdue(inv, today) : 0;
    if (late === 0) row.current += bal;
    else if (late <= 30) row.d30 += bal;
    else if (late <= 60) row.d60 += bal;
    else if (late <= 90) row.d90 += bal;
    else row.d90plus += bal;
    row.total += bal;
    map.set(inv.customer_id, row);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export function invoiceRows(d: Data, p: Period, today: string) {
  return d.invoices
    .filter((i) => inPeriod(i.issue_date, p))
    .sort((a, b) => a.issue_date.localeCompare(b.issue_date))
    .map((i) => {
      const t = docTotals(i);
      return {
        number: i.invoice_number,
        date: i.issue_date,
        due: i.due_date,
        customer: d.customers.find((c) => c.id === i.customer_id)?.name || "",
        status: invoiceStatus(i, d.payments, today),
        net: i.cancelled ? 0 : t.net,
        vat: i.cancelled ? 0 : t.vat,
        total: i.cancelled ? 0 : t.total,
        paid: paidAmount(i.id, d.payments),
        balance: invoiceBalance(i, d.payments),
      };
    });
}

export function jobRows(d: Data, p: Period) {
  return d.jobs
    .filter((j) => inPeriod(j.completion_date || j.date_received, p))
    .sort((a, b) => (a.completion_date || a.date_received).localeCompare(b.completion_date || b.date_received))
    .map((j) => {
      const c = jobCosting(j, d.expenses, d.vatRegistered);
      const v = jobValue(j, d.invoices, d.quotes, c);
      return {
        number: j.job_number,
        title: j.title,
        customer: d.customers.find((x) => x.id === j.customer_id)?.name || "",
        sector: j.sector,
        type: j.job_type,
        status: j.status,
        received: j.date_received,
        completed: j.completion_date || "",
        hours: j.labour_hours,
        value: v.value,
        valueSource: v.source,
        materialsCost: c.materialsCost,
        labourCost: c.labourCost,
        expenses: c.expenses,
        profit: jobProfit(v.value, c),
      };
    });
}

export function groupSum<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const out: Record<string, { count: number; total: number }> = {};
  for (const r of rows) {
    const k = key(r) || "—";
    out[k] = out[k] || { count: 0, total: 0 };
    out[k].count++;
    out[k].total += val(r);
  }
  return Object.entries(out)
    .map(([label, v]) => ({ label, ...v }))
    .sort((a, b) => b.total - a.total);
}
