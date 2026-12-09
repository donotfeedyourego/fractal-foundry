// Excel workbooks of the business records. They open in Microsoft Excel, Google Sheets, Apple Numbers and
// LibreOffice. Everything is read from this device, so exports work offline.
import { db } from "./db";
import { docTotals, quoteStatus } from "./calc";
import { invoiceRows, jobRows, type Data } from "./reports";
import { loadSettings } from "./settings";
import { downloadXlsx, colLetter, type Sheet } from "./exporter";
import { CUSTOMER_CATEGORIES, type Customer, type Expense, type Invoice, type Job, type Payment, type Quote } from "./types";

export type ListKind = "clients" | "quotes" | "invoices" | "payments" | "expenses" | "jobs";

const LABELS: Record<ListKind, string> = {
  clients: "Clients",
  quotes: "Quotations",
  invoices: "Invoices",
  payments: "Payments",
  expenses: "Expenses",
  jobs: "Jobs",
};

async function all<T extends { deleted_at?: string | null }>(table: string): Promise<T[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (await (db as any)[table].toArray()) as T[];
  return rows.filter((r) => !r.deleted_at);
}

async function loadData(vatRegistered: boolean): Promise<Data> {
  const [customers, jobs, quotes, invoices, payments, expenses] = await Promise.all([
    all<Customer>("customers"),
    all<Job>("jobs"),
    all<Quote>("quotes"),
    all<Invoice>("invoices"),
    all<Payment>("payments"),
    all<Expense>("expenses"),
  ]);
  return { customers, jobs, quotes, invoices, payments, expenses, vatRegistered };
}

const EVER = { from: "0000-01-01", to: "9999-12-31", label: "All records" };

function sheetFor(kind: ListKind, d: Data, today: string): Sheet {
  const name = (id?: string | null) => (id ? d.customers.find((c) => c.id === id)?.name || "" : "");
  const byDate = <T,>(rows: T[], key: (r: T) => string) => [...rows].sort((a, b) => key(a).localeCompare(key(b)));
  switch (kind) {
    case "clients":
      return {
        name: "Clients",
        title: "Client list",
        columns: [
          { header: "Ref", key: "ref_no" },
          { header: "Name", key: "name", width: 30 },
          { header: "Type", key: "type", width: 16 },
          { header: "Contact person", key: "contact_person", width: 22 },
          { header: "Phone", key: "phone", width: 16 },
          { header: "Email", key: "email", width: 28 },
          { header: "Address", key: "address", width: 40 },
          { header: "VAT no.", key: "vat_number", width: 14 },
          { header: "Owes", key: "owes", type: "money" },
        ],
        rows: byDate(d.customers, (c) => c.name.toLowerCase()).map((c) => ({
          ...c,
          type: CUSTOMER_CATEGORIES.find((x) => x.value === c.category)?.label || c.category,
          address: (c.physical_address || c.billing_address || "").replace(/\n/g, ", "),
          owes: invoiceRows({ ...d, invoices: d.invoices.filter((i) => i.customer_id === c.id) }, EVER, today).reduce((a, r) => a + r.balance, 0),
        })),
        totals: true,
      };
    case "quotes":
      return {
        name: "Quotations",
        title: "Quotations",
        columns: [
          { header: "Quote no.", key: "number" },
          { header: "Date", key: "date", type: "date" },
          { header: "Valid until", key: "expiry", type: "date" },
          { header: "Client", key: "customer", width: 28 },
          { header: "Description", key: "description", width: 40 },
          { header: "Status", key: "status", width: 12 },
          { header: "Excl. VAT", key: "net", type: "money" },
          { header: "VAT", key: "vat", type: "money" },
          { header: "Total", key: "total", type: "money" },
        ],
        rows: byDate(d.quotes, (q) => q.issue_date).map((q) => {
          const t = docTotals(q);
          return {
            number: q.quote_number,
            date: q.issue_date,
            expiry: q.expiry_date,
            customer: name(q.customer_id),
            description: (q.description || "").split("\n")[0],
            status: quoteStatus(q, today),
            net: t.net,
            vat: t.vat,
            total: t.total,
          };
        }),
        totals: true,
      };
    case "invoices":
      return {
        name: "Invoices",
        title: "Invoices",
        columns: [
          { header: "Invoice no.", key: "number" },
          { header: "Date", key: "date", type: "date" },
          { header: "Due", key: "due", type: "date" },
          { header: "Client", key: "customer", width: 28 },
          { header: "Status", key: "status", width: 14 },
          { header: "Excl. VAT", key: "net", type: "money" },
          { header: "VAT", key: "vat", type: "money" },
          { header: "Total", key: "total", type: "money" },
          { header: "Paid", key: "paid", type: "money" },
          { header: "Balance", key: "balance", type: "money" },
        ],
        rows: invoiceRows(d, EVER, today),
        totals: true,
        formulas: [{ key: "balance", formula: (n) => `MAX(0,${colLetter(7)}${n}-${colLetter(8)}${n})` }],
      };
    case "payments":
      return {
        name: "Payments",
        title: "Payments received",
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Client", key: "customer", width: 28 },
          { header: "Invoice", key: "invoice" },
          { header: "Type", key: "kind", width: 16 },
          { header: "Method", key: "method" },
          { header: "Reference", key: "reference", width: 18 },
          { header: "Amount", key: "amount", type: "money" },
        ],
        rows: byDate(d.payments, (p) => p.date).map((p) => ({
          ...p,
          customer: name(p.customer_id),
          invoice: d.invoices.find((i) => i.id === p.invoice_id)?.invoice_number || "",
        })),
        totals: true,
      };
    case "expenses":
      return {
        name: "Expenses",
        title: "Expenses",
        columns: [
          { header: "Date", key: "date", type: "date" },
          { header: "Supplier", key: "supplier", width: 22 },
          { header: "Description", key: "description", width: 34 },
          { header: "Category", key: "category", width: 24 },
          { header: "Payment method", key: "payment_method", width: 14 },
          { header: "Amount paid", key: "amount", type: "money" },
          { header: "VAT included", key: "vat_amount", type: "money" },
        ],
        rows: byDate(d.expenses, (e) => e.date).map((e) => ({ ...e, vat_amount: d.vatRegistered ? e.vat_amount : 0 })),
        totals: true,
      };
    case "jobs":
      return {
        name: "Jobs",
        title: "Jobs",
        columns: [
          { header: "Job no.", key: "number" },
          { header: "Title", key: "title", width: 30 },
          { header: "Client", key: "customer", width: 26 },
          { header: "Status", key: "status", width: 16 },
          { header: "Received", key: "received", type: "date" },
          { header: "Completed", key: "completed", type: "date" },
          { header: "Hours", key: "hours", type: "number" },
          { header: "Value (excl. VAT)", key: "value", type: "money", width: 18 },
          { header: "Profit", key: "profit", type: "money" },
        ],
        rows: jobRows(d, EVER),
        totals: true,
      };
  }
}

/** Download one or more lists as an Excel workbook (one sheet each). */
export async function exportExcel(kinds: ListKind[], today: string): Promise<void> {
  const s = await loadSettings();
  const d = await loadData(s.vat_registered);
  const sheets = kinds.map((k) => sheetFor(k, d, today));
  const who = (s.business_name || "Business").replace(/\W+/g, "_").replace(/_+$/, "");
  const what = kinds.length === 1 ? LABELS[kinds[0]] : "All_records";
  await downloadXlsx(sheets, `${who}_${what}_${today}.xlsx`, s.business_name);
}
