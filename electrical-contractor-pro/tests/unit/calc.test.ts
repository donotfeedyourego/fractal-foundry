import { test } from "node:test";
import assert from "node:assert/strict";
import {
  customerStatement,
  daysOverdue,
  discountAmount,
  docTotals,
  expenseNet,
  invoiceBalance,
  invoiceStatus,
  jobCosting,
  jobProfit,
  jobValue,
  lastMonths,
  lineTotal,
  linesFromJob,
  markup,
  monthlySummary,
  quoteStatus,
} from "../../src/lib/calc.ts";
import { agedDebtors, monthsIn, profitAndLoss, taxYear } from "../../src/lib/reports.ts";
import type { Expense, Invoice, Job, LineItem, Payment, Quote } from "../../src/lib/types.ts";

const base = { created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
const line = (type: LineItem["type"], qty: number, unit_price: number): LineItem => ({ id: Math.random().toString(), type, description: "x", qty, unit: "each", unit_price });

function inv(over: Partial<Invoice> = {}): Invoice {
  return {
    ...base,
    id: "inv1",
    invoice_number: "INV-0001",
    customer_id: "c1",
    issue_date: "2026-12-01",
    due_date: "2026-12-31",
    lines: [line("labour", 2, 45000), line("material", 3, 10050)],
    discount: { type: "amount", value: 0 },
    vat_applicable: true,
    vat_rate: 15,
    cancelled: false,
    ...over,
  };
}
const pay = (amount: number, over: Partial<Payment> = {}): Payment => ({ ...base, id: Math.random().toString(), invoice_id: "inv1", customer_id: "c1", date: "2026-12-05", amount, method: "EFT", kind: "Deposit", ...over });

test("line totals use cents and support fractional quantities", () => {
  assert.equal(lineTotal({ qty: 2.5, unit_price: 45000 }), 112500);
  assert.equal(lineTotal({ qty: 3, unit_price: 3333 }), 9999);
  assert.equal(lineTotal({ qty: 0.333, unit_price: 100 }), 33);
  assert.equal(lineTotal({ qty: NaN, unit_price: 100 }), 0);
});

test("document totals with VAT at 15%", () => {
  const t = docTotals(inv());
  assert.equal(t.labour, 90000);
  assert.equal(t.materials, 30150);
  assert.equal(t.subtotal, 120150);
  assert.equal(t.vat, 18023); // 120150 * 0.15 = 18022.5 -> 18023
  assert.equal(t.total, 138173);
});

test("no VAT when the business is not VAT registered", () => {
  const t = docTotals(inv({ vat_applicable: false }));
  assert.equal(t.vat, 0);
  assert.equal(t.total, 120150);
});

test("discounts: amount, percent, clamped", () => {
  assert.equal(discountAmount(10000, { type: "percent", value: 10 }), 1000);
  assert.equal(discountAmount(10000, { type: "amount", value: 2500 }), 2500);
  assert.equal(discountAmount(10000, { type: "amount", value: 20000 }), 10000);
  assert.equal(discountAmount(10000, { type: "percent", value: 150 }), 10000);
  const t = docTotals(inv({ discount: { type: "percent", value: 10 } }));
  assert.equal(t.discount, 12015);
  assert.equal(t.net, 108135);
  assert.equal(t.vat, 16220); // 16220.25
  assert.equal(t.total, 124355);
});

test("invoice status and balance follow payments and due date", () => {
  const i = inv();
  const total = docTotals(i).total;
  assert.equal(invoiceStatus(i, [], "2026-12-10"), "Unpaid");
  assert.equal(invoiceStatus(i, [pay(5000)], "2026-12-10"), "Partially Paid");
  assert.equal(invoiceBalance(i, [pay(5000)]), total - 5000);
  assert.equal(invoiceStatus(i, [pay(5000)], "2027-01-01"), "Overdue");
  assert.equal(invoiceStatus(i, [pay(5000), pay(total - 5000)], "2027-01-01"), "Paid");
  assert.equal(invoiceBalance(i, [pay(total + 100)]), 0);
  assert.equal(invoiceStatus(inv({ cancelled: true }), [], "2027-01-01"), "Cancelled");
  assert.equal(invoiceBalance(inv({ cancelled: true }), []), 0);
  // deleted payments do not count
  assert.equal(invoiceStatus(i, [pay(total, { deleted_at: "2026-12-06" })], "2026-12-10"), "Unpaid");
  assert.equal(daysOverdue(i, "2027-01-10"), 10);
});

test("quotes expire automatically unless decided", () => {
  const q = { ...inv(), quote_number: "Q1", expiry_date: "2026-12-15", status: "Sent" } as unknown as Quote;
  assert.equal(quoteStatus(q, "2026-12-15"), "Sent");
  assert.equal(quoteStatus(q, "2026-12-16"), "Expired");
  assert.equal(quoteStatus({ ...q, status: "Accepted" }, "2027-01-01"), "Accepted");
});

const job = (over: Partial<Job> = {}): Job => ({
  ...base,
  id: "j1",
  job_number: "JOB-0001",
  customer_id: "c1",
  sector: "residential",
  job_type: "Repair",
  title: "Plugs",
  date_received: "2026-12-01",
  status: "In Progress",
  labour_hours: 4,
  labour_rate: 45000,
  labour_cost_rate: 15000,
  call_out_fee: 35000,
  materials: [
    { id: "m1", description: "Plug", qty: 2, unit: "each", unit_cost: 6500, unit_price: 7800, used: true },
    { id: "m2", description: "Spare", qty: 1, unit: "each", unit_cost: 1000, unit_price: 1200, used: false },
  ],
  ...over,
});
const exp = (amount: number, vat = 0, over: Partial<Expense> = {}): Expense => ({ ...base, id: Math.random().toString(), date: "2026-12-03", description: "e", category: "Fuel", amount, vat_amount: vat, payment_method: "Card", job_id: "j1", ...over });

test("job costing, value and profit", () => {
  const c = jobCosting(job(), [exp(11500, 1500)], true);
  assert.equal(c.labourCharge, 180000);
  assert.equal(c.labourCost, 60000);
  assert.equal(c.materialsCharge, 15600);
  assert.equal(c.materialsCost, 13000);
  assert.equal(c.plannedMaterialsCost, 1000);
  assert.equal(c.expenses, 10000); // VAT reclaimable when registered
  assert.equal(c.estimate, 180000 + 15600 + 35000);
  const v = jobValue(job(), [], [], c);
  assert.deepEqual(v, { value: 230600, source: "estimate" });
  assert.equal(jobProfit(v.value, c), 230600 - 13000 - 60000 - 10000);
  // invoice takes precedence
  const i = inv({ job_id: "j1", vat_applicable: true });
  assert.equal(jobValue(job(), [i], [], c).source, "invoice");
  assert.equal(jobValue(job(), [i], [], c).value, docTotals(i).net);
  // not VAT registered: full expense is a cost
  assert.equal(expenseNet(exp(11500, 1500), false), 11500);
});

test("invoice lines generated from job records", () => {
  let n = 0;
  const lines = linesFromJob(job(), () => String(++n));
  assert.equal(lines.length, 3); // call-out, labour, 1 used material
  assert.equal(lines[0].unit_price, 35000);
  assert.equal(lines[1].qty, 4);
  assert.equal(lines[2].description, "Plug");
});

test("markup", () => {
  assert.equal(markup(10000, 20), 12000);
  assert.equal(markup(999, 15), 1149);
});

test("monthly summary and profit and loss", () => {
  const invs = [inv(), inv({ id: "inv2", issue_date: "2026-11-15", cancelled: true })];
  const m = monthlySummary(["2026-11", "2026-12"], invs, [pay(10000)], [exp(11500, 1500)], true);
  assert.equal(m[0].invoiced, 0);
  assert.equal(m[1].invoiced, 120150);
  assert.equal(m[1].outputVat, 18023);
  assert.equal(m[1].inputVat, 1500);
  assert.equal(m[1].expenses, 10000);
  assert.equal(m[1].profit, 110150);
  assert.equal(m[1].received, 10000);
  const pl = profitAndLoss({ customers: [], jobs: [], quotes: [], invoices: invs, payments: [pay(10000)], expenses: [exp(11500, 1500)], vatRegistered: true }, { from: "2026-12-01", to: "2026-12-31", label: "" });
  assert.equal(pl.income, 120150);
  assert.equal(pl.vatPayable, 18023 - 1500);
});

test("period helpers", () => {
  assert.deepEqual(lastMonths("2026-02-10", 3), ["2025-12", "2026-01", "2026-02"]);
  assert.deepEqual(monthsIn({ from: "2026-11-01", to: "2027-02-28", label: "" }), ["2026-11", "2026-12", "2027-01", "2027-02"]);
  assert.deepEqual(taxYear("2026-12-09"), { from: "2026-03-01", to: "2027-02-28", label: "Tax year 2026/27" });
  assert.deepEqual(taxYear("2028-01-15"), { from: "2027-03-01", to: "2028-02-29", label: "Tax year 2027/28" });
});

test("aged debtors buckets", () => {
  const rows = agedDebtors(
    {
      customers: [{ ...base, id: "c1", ref_no: "C1", name: "A", category: "school" }],
      jobs: [],
      quotes: [],
      invoices: [inv({ due_date: "2026-12-31" }), inv({ id: "inv2", due_date: "2026-10-01" })],
      payments: [],
      expenses: [],
      vatRegistered: true,
    },
    "2026-12-09",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].current, 138173);
  assert.equal(rows[0].d90, 138173); // 69 days late
  assert.equal(rows[0].total, 276346);
});

test("customer statement running balance", () => {
  const s = customerStatement([inv()], [pay(38173, { date: "2026-12-02" })]);
  assert.equal(s.length, 2);
  assert.equal(s[0].balance, 138173);
  assert.equal(s[1].balance, 100000);
});
