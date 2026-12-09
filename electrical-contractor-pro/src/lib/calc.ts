// Pure business calculations. No browser APIs here so they can be unit tested.
import type {
  Discount,
  Expense,
  Invoice,
  InvoiceStatus,
  Job,
  LineItem,
  Payment,
  Quote,
  QuoteStatus,
} from "./types.ts";

export const round = (n: number) => Math.round(n);

/** Line total in cents. Quantities may be fractional (e.g. 2.5 hours, 12.5 m). */
export function lineTotal(l: Pick<LineItem, "qty" | "unit_price">): number {
  const qty = Number.isFinite(l.qty) ? l.qty : 0;
  const price = Number.isFinite(l.unit_price) ? l.unit_price : 0;
  return round(qty * price);
}

export interface Totals {
  labour: number;
  materials: number;
  services: number;
  other: number;
  subtotal: number;
  discount: number;
  net: number; // subtotal less discount, excl. VAT
  vat: number;
  total: number;
}

export function discountAmount(subtotal: number, d: Discount | undefined): number {
  if (!d || !d.value) return 0;
  const raw = d.type === "percent" ? round((subtotal * Math.min(Math.max(d.value, 0), 100)) / 100) : round(d.value);
  return Math.min(Math.max(raw, 0), Math.max(subtotal, 0));
}

export function docTotals(doc: { lines: LineItem[]; discount: Discount; vat_applicable: boolean; vat_rate: number }): Totals {
  const t = { labour: 0, materials: 0, services: 0, other: 0 };
  for (const l of doc.lines) {
    const v = lineTotal(l);
    if (l.type === "labour") t.labour += v;
    else if (l.type === "material") t.materials += v;
    else if (l.type === "service") t.services += v;
    else t.other += v;
  }
  const subtotal = t.labour + t.materials + t.services + t.other;
  const discount = discountAmount(subtotal, doc.discount);
  const net = subtotal - discount;
  const vat = doc.vat_applicable ? round((net * (doc.vat_rate || 0)) / 100) : 0;
  return { ...t, subtotal, discount, net, vat, total: net + vat };
}

export function paidAmount(invoiceId: string, payments: Payment[]): number {
  return payments.filter((p) => p.invoice_id === invoiceId && !p.deleted_at).reduce((s, p) => s + p.amount, 0);
}

export function invoiceBalance(inv: Invoice, payments: Payment[]): number {
  if (inv.cancelled) return 0;
  return Math.max(docTotals(inv).total - paidAmount(inv.id, payments), 0);
}

export function invoiceStatus(inv: Invoice, payments: Payment[], today: string): InvoiceStatus {
  if (inv.cancelled) return "Cancelled";
  const total = docTotals(inv).total;
  const paid = paidAmount(inv.id, payments);
  if (paid >= total && total > 0) return "Paid";
  if (total === 0 && paid === 0) return "Unpaid";
  if (inv.due_date < today) return "Overdue";
  if (paid > 0) return "Partially Paid";
  return "Unpaid";
}

export function daysOverdue(inv: Invoice, today: string): number {
  const ms = Date.parse(today) - Date.parse(inv.due_date);
  return Math.max(Math.floor(ms / 86400000), 0);
}

/** Quotes past expiry that were never accepted/rejected count as Expired. */
export function quoteStatus(q: Quote, today: string): QuoteStatus {
  if ((q.status === "Draft" || q.status === "Sent" || q.status === "Viewed") && q.expiry_date && q.expiry_date < today) {
    return "Expired";
  }
  return q.status;
}

export interface JobCosting {
  labourCharge: number;
  labourCost: number;
  materialsCharge: number; // used materials at selling price
  materialsCost: number; // used materials at cost
  plannedMaterialsCost: number; // required (not yet used) at cost
  callOut: number;
  estimate: number; // what the job is worth from its own records (excl. VAT)
  expenses: number; // expenses linked to this job (excl. claimable VAT)
}

export function jobCosting(job: Job, expenses: Expense[], vatRegistered: boolean): JobCosting {
  const labourCharge = round(job.labour_hours * job.labour_rate);
  const labourCost = round(job.labour_hours * job.labour_cost_rate);
  let materialsCharge = 0;
  let materialsCost = 0;
  let plannedMaterialsCost = 0;
  for (const m of job.materials) {
    if (m.used) {
      materialsCharge += round(m.qty * m.unit_price);
      materialsCost += round(m.qty * m.unit_cost);
    } else {
      plannedMaterialsCost += round(m.qty * m.unit_cost);
    }
  }
  const exp = expenses
    .filter((e) => e.job_id === job.id && !e.deleted_at)
    .reduce((s, e) => s + expenseNet(e, vatRegistered), 0);
  return {
    labourCharge,
    labourCost,
    materialsCharge,
    materialsCost,
    plannedMaterialsCost,
    callOut: job.call_out_fee || 0,
    estimate: labourCharge + materialsCharge + (job.call_out_fee || 0),
    expenses: exp,
  };
}

/** Expense cost to the business: VAT is only recoverable when VAT registered. */
export function expenseNet(e: Expense, vatRegistered: boolean): number {
  return vatRegistered ? e.amount - (e.vat_amount || 0) : e.amount;
}

export interface JobValue {
  value: number; // excl. VAT
  source: "invoice" | "quote" | "estimate";
}

export function jobValue(job: Job, invoices: Invoice[], quotes: Quote[], costing: JobCosting): JobValue {
  const inv = invoices.filter((i) => i.job_id === job.id && !i.cancelled && !i.deleted_at);
  if (inv.length) return { value: inv.reduce((s, i) => s + docTotals(i).net, 0), source: "invoice" };
  const q = quotes.find((x) => (x.id === job.quote_id || x.job_id === job.id) && !x.deleted_at && x.status !== "Rejected");
  if (q) return { value: docTotals(q).net, source: "quote" };
  return { value: costing.estimate, source: "estimate" };
}

/** Profit = value excl. VAT − material cost − labour cost − linked expenses.
 * Materials bought via a linked expense are typically also listed on the job, so
 * the UI warns that the owner should record them in one place only. */
export function jobProfit(value: number, c: JobCosting): number {
  return value - c.materialsCost - c.labourCost - c.expenses;
}

/** Converts job records into invoice/quote lines. */
export function linesFromJob(job: Job, newId: () => string): LineItem[] {
  const lines: LineItem[] = [];
  if (job.call_out_fee) {
    lines.push({ id: newId(), type: "service", description: "Call-out fee", qty: 1, unit: "each", unit_price: job.call_out_fee });
  }
  if (job.labour_hours > 0) {
    lines.push({
      id: newId(),
      type: "labour",
      description: `Labour: ${job.title}`,
      qty: job.labour_hours,
      unit: "hour",
      unit_price: job.labour_rate,
    });
  }
  for (const m of job.materials.filter((m) => m.used)) {
    lines.push({ id: newId(), type: "material", description: m.description, qty: m.qty, unit: m.unit || "each", unit_price: m.unit_price });
  }
  return lines;
}

/** Selling price from cost and markup percent. */
export function markup(costCents: number, percent: number): number {
  return round(costCents * (1 + (percent || 0) / 100));
}

export function formatNumber(prefix: string, n: number, pad: number): string {
  return `${prefix}${String(n).padStart(pad, "0")}`;
}

export interface MonthSummary {
  month: string; // YYYY-MM
  invoiced: number; // excl. VAT
  outputVat: number;
  received: number; // cash received
  expenses: number; // excl. claimable VAT
  inputVat: number;
  profit: number; // invoiced - expenses
}

export function monthlySummary(
  months: string[],
  invoices: Invoice[],
  payments: Payment[],
  expenses: Expense[],
  vatRegistered: boolean,
): MonthSummary[] {
  return months.map((month) => {
    let invoiced = 0;
    let outputVat = 0;
    for (const i of invoices) {
      if (i.cancelled || i.deleted_at || !i.issue_date.startsWith(month)) continue;
      const t = docTotals(i);
      invoiced += t.net;
      outputVat += t.vat;
    }
    const received = payments.filter((p) => !p.deleted_at && p.date.startsWith(month)).reduce((s, p) => s + p.amount, 0);
    let exp = 0;
    let inputVat = 0;
    for (const e of expenses) {
      if (e.deleted_at || !e.date.startsWith(month)) continue;
      exp += expenseNet(e, vatRegistered);
      if (vatRegistered) inputVat += e.vat_amount || 0;
    }
    return { month, invoiced, outputVat, received, expenses: exp, inputVat, profit: invoiced - exp };
  });
}

/** Last n months ending with the month of `today`, oldest first. */
export function lastMonths(today: string, n: number): string[] {
  const [y, m] = today.split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export interface StatementLine {
  date: string;
  type: "Invoice" | "Payment";
  reference: string;
  debit: number;
  credit: number;
  balance: number;
}

export function customerStatement(invoices: Invoice[], payments: Payment[]): StatementLine[] {
  const rows: Omit<StatementLine, "balance">[] = [];
  const live = invoices.filter((i) => !i.cancelled && !i.deleted_at);
  const ids = new Set(live.map((i) => i.id));
  for (const i of live) rows.push({ date: i.issue_date, type: "Invoice", reference: i.invoice_number, debit: docTotals(i).total, credit: 0 });
  for (const p of payments) {
    if (p.deleted_at || !ids.has(p.invoice_id)) continue;
    const inv = live.find((i) => i.id === p.invoice_id);
    rows.push({ date: p.date, type: "Payment", reference: `${p.method}${p.reference ? " " + p.reference : ""} (${inv?.invoice_number})`, debit: 0, credit: p.amount });
  }
  rows.sort((a, b) => (a.date === b.date ? (a.type === "Invoice" ? -1 : 1) : a.date < b.date ? -1 : 1));
  let bal = 0;
  return rows.map((r) => {
    bal += r.debit - r.credit;
    return { ...r, balance: bal };
  });
}
