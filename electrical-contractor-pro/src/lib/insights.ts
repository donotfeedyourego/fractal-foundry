// Activity feed, notification centre and navigation badges.
// Everything here is derived from the records on the device: nothing is invented.
import { addDays, money } from "./format";
import { docTotals, invoiceBalance, invoiceStatus, quoteStatus } from "./calc";
import type { Customer, DocumentRecord, Expense, Invoice, Job, MessageLog, Payment, Quote, Supplier } from "./types";
import type { IconName } from "@/components/Icon";

export interface BizData {
  customers: Customer[];
  jobs: Job[];
  quotes: Quote[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  documents: DocumentRecord[];
  messages: MessageLog[];
  suppliers: Supplier[];
}

const live = <T extends { deleted_at?: string | null }>(rows: T[]) => rows.filter((r) => !r.deleted_at);

export const CLOSED_JOB = new Set(["Completed", "Invoiced", "Paid", "Cancelled"]);
export const isActiveJob = (j: Job) => !CLOSED_JOB.has(j.status);

// ------------------------------------------------------------------ activity
export interface ActivityEvent {
  id: string;
  at: string; // ISO timestamp
  icon: IconName;
  tone: "amber" | "green" | "blue" | "gray" | "red";
  kind: "quote" | "invoice" | "payment" | "client" | "job" | "expense" | "message";
  title: string;
  detail?: string;
  amount?: number;
  href: string;
}

export function buildActivity(d: BizData): ActivityEvent[] {
  const name = new Map(d.customers.map((c) => [c.id, c.name]));
  const ev: ActivityEvent[] = [];
  for (const c of live(d.customers))
    ev.push({ id: "c" + c.id, at: c.created_at, icon: "users", tone: "blue", kind: "client", title: `New client: ${c.name}`, detail: c.ref_no, href: `/customers/view/?id=${c.id}` });
  for (const q of live(d.quotes)) {
    const total = docTotals(q).total;
    ev.push({ id: "q" + q.id, at: q.created_at, icon: "quote", tone: "amber", kind: "quote", title: `Quotation ${q.quote_number} created`, detail: name.get(q.customer_id), amount: total, href: `/quotes/view/?id=${q.id}` });
    if (q.sent_at) ev.push({ id: "qs" + q.id, at: q.sent_at, icon: "send", tone: "amber", kind: "quote", title: `Quotation ${q.quote_number} sent`, detail: name.get(q.customer_id), amount: total, href: `/quotes/view/?id=${q.id}` });
    if (q.accepted_at) ev.push({ id: "qa" + q.id, at: q.accepted_at, icon: "check", tone: "green", kind: "quote", title: `Quotation ${q.quote_number} accepted`, detail: name.get(q.customer_id), amount: total, href: `/quotes/view/?id=${q.id}` });
  }
  for (const i of live(d.invoices)) {
    const total = docTotals(i).total;
    ev.push({ id: "i" + i.id, at: i.created_at, icon: "receipt", tone: "amber", kind: "invoice", title: `Invoice ${i.invoice_number} generated`, detail: name.get(i.customer_id), amount: total, href: `/invoices/view/?id=${i.id}` });
    if (i.sent_at) ev.push({ id: "is" + i.id, at: i.sent_at, icon: "send", tone: "amber", kind: "invoice", title: `Invoice ${i.invoice_number} sent`, detail: name.get(i.customer_id), amount: total, href: `/invoices/view/?id=${i.id}` });
  }
  for (const p of live(d.payments)) {
    const inv = d.invoices.find((i) => i.id === p.invoice_id);
    ev.push({ id: "p" + p.id, at: p.created_at, icon: "card", tone: "green", kind: "payment", title: `Payment received${inv ? ` for ${inv.invoice_number}` : ""}`, detail: [name.get(p.customer_id), p.method].filter(Boolean).join(" · "), amount: p.amount, href: inv ? `/invoices/view/?id=${inv.id}` : "/payments/" });
  }
  for (const j of live(d.jobs)) {
    ev.push({ id: "j" + j.id, at: j.created_at, icon: "jobs", tone: "blue", kind: "job", title: `Work order ${j.job_number} created`, detail: `${j.title} · ${name.get(j.customer_id) || ""}`, href: `/jobs/view/?id=${j.id}` });
    if (j.updated_at !== j.created_at && Date.parse(j.updated_at) - Date.parse(j.created_at) > 60_000)
      ev.push({
        id: "ju" + j.id,
        at: j.updated_at,
        icon: j.status === "Completed" ? "check" : "refresh",
        tone: j.status === "Completed" ? "green" : "gray",
        kind: "job",
        title: j.status === "Completed" ? `Work order ${j.job_number} completed` : `Work order ${j.job_number} updated · ${j.status}`,
        detail: j.title,
        href: `/jobs/view/?id=${j.id}`,
      });
  }
  for (const e of live(d.expenses))
    ev.push({ id: "e" + e.id, at: e.created_at, icon: "wallet", tone: "gray", kind: "expense", title: `Expense recorded: ${e.category}`, detail: e.supplier || e.description, amount: e.amount, href: `/expenses/edit/?id=${e.id}` });
  for (const m of live(d.messages))
    ev.push({ id: "m" + m.id, at: m.sent_at, icon: "message", tone: "blue", kind: "message", title: `${m.direction === "out" ? "Message sent to" : "Message from"} ${name.get(m.customer_id) || "client"}`, detail: `${m.channel} · ${m.body.slice(0, 80)}`, href: "/messages/" });
  return ev.sort((a, b) => b.at.localeCompare(a.at));
}

// ------------------------------------------------------------------ alerts
export interface Alert {
  id: string;
  tone: "red" | "amber" | "blue";
  icon: IconName;
  title: string;
  detail: string;
  href: string;
}

export function buildAlerts(d: BizData, today: string): Alert[] {
  const name = new Map(d.customers.map((c) => [c.id, c.name]));
  const out: Alert[] = [];
  const payments = live(d.payments);
  for (const i of live(d.invoices)) {
    if (invoiceStatus(i, payments, today) === "Overdue")
      out.push({ id: `overdue:${i.id}`, tone: "red", icon: "alert", title: `${i.invoice_number} is overdue`, detail: `${name.get(i.customer_id) || ""} · ${money(invoiceBalance(i, payments))} due since ${i.due_date}`, href: `/invoices/view/?id=${i.id}` });
  }
  const soon = addDays(today, 7);
  for (const q of live(d.quotes)) {
    const st = quoteStatus(q, today);
    if ((st === "Sent" || st === "Viewed" || st === "Draft") && q.expiry_date >= today && q.expiry_date <= soon)
      out.push({ id: `quote:${q.id}:${q.expiry_date}`, tone: "amber", icon: "quote", title: `${q.quote_number} expires ${q.expiry_date === today ? "today" : q.expiry_date}`, detail: name.get(q.customer_id) || "", href: `/quotes/view/?id=${q.id}` });
  }
  const tomorrow = addDays(today, 1);
  for (const j of live(d.jobs)) {
    if (isActiveJob(j) && (j.scheduled_date === today || j.scheduled_date === tomorrow))
      out.push({ id: `job:${j.id}:${j.scheduled_date}`, tone: "blue", icon: "calendar", title: `${j.title} ${j.scheduled_date === today ? "today" : "tomorrow"}${j.scheduled_time ? ` at ${j.scheduled_time}` : ""}`, detail: [name.get(j.customer_id), j.site_address, j.technician].filter(Boolean).join(" · "), href: `/jobs/view/?id=${j.id}` });
  }
  const in30 = addDays(today, 30);
  for (const doc of live(d.documents)) {
    if (doc.expiry_date && doc.expiry_date <= in30)
      out.push({ id: `doc:${doc.id}:${doc.expiry_date}`, tone: doc.expiry_date < today ? "red" : "amber", icon: "shield", title: `${doc.title} ${doc.expiry_date < today ? "has expired" : "expires soon"}`, detail: `Expiry date ${doc.expiry_date}`, href: `/documents/edit/?id=${doc.id}` });
  }
  return out;
}

// Which alerts the user has already opened (per device).
const SEEN_KEY = "ecp_alerts_seen";
export function seenAlerts(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"));
  } catch {
    return new Set();
  }
}
export function markAlertsSeen(ids: string[]) {
  localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-500)));
}
