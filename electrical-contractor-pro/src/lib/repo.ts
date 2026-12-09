// All writes go through here so that every change is timestamped, flagged for
// sync and the business automations run consistently.
import { DEMO, STORAGE_PREFIX } from "./deploy";
import { db, type SyncTable } from "./db";
import { loadSettings } from "./settings";
import { addDays, nowISO, todayISO, uuid } from "./format";
import { docTotals, formatNumber, invoiceStatus, linesFromJob, paidAmount } from "./calc";
import type {
  Attachment,
  AttachmentKind,
  BaseRecord,
  Customer,
  EntityType,
  Invoice,
  Job,
  JobMaterial,
  LineItem,
  Quote,
  Settings,
} from "./types";

type Listener = () => void;
const listeners = new Set<Listener>();
export function onLocalChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function changed() {
  listeners.forEach((fn) => fn());
}

export function stamp<T extends object>(rec: T & Partial<BaseRecord>): T & BaseRecord {
  const now = nowISO();
  return {
    ...rec,
    id: rec.id || uuid(),
    created_at: rec.created_at || now,
    updated_at: now,
    _sync: "pending",
    _error: null,
  } as T & BaseRecord;
}

// Dexie's typings make a generic table accessor awkward; keep it in one place.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (t: SyncTable) => (db as any)[t] as import("dexie").Table<any, string>;

export async function saveRecord<T extends object>(t: SyncTable, rec: T & Partial<BaseRecord>): Promise<T & BaseRecord> {
  const row = stamp(rec);
  await table(t).put(row);
  changed();
  return row;
}

export async function softDelete(t: SyncTable, id: string): Promise<void> {
  const row = await table(t).get(id);
  if (!row) return;
  await table(t).put({ ...row, deleted_at: nowISO(), updated_at: nowISO(), _sync: "pending", _error: null });
  changed();
}

type Counter = "invoice" | "quote" | "job" | "customer";

/** Reserves the next document number atomically (per device). */
export async function nextNumber(kind: Counter): Promise<string> {
  return db.transaction("rw", db.settings, async () => {
    const s = await loadSettings();
    const prefix = s[`${kind}_prefix` as const] as string;
    const n = s[`${kind}_next` as const] as number;
    const patch: Partial<Settings> = { [`${kind}_next`]: n + 1 } as Partial<Settings>;
    await db.settings.put({ ...s, ...patch, updated_at: nowISO(), _sync: "pending" });
    return formatNumber(prefix, n, s.number_padding);
  });
}

export async function peekNumber(kind: Counter): Promise<string> {
  const s = await loadSettings();
  return formatNumber(s[`${kind}_prefix` as const] as string, s[`${kind}_next` as const] as number, s.number_padding);
}

// ---------------------------------------------------------------- customers
export async function createCustomer(data: Omit<Customer, keyof BaseRecord | "ref_no"> & { id?: string }): Promise<Customer> {
  const ref_no = await nextNumber("customer");
  return saveRecord("customers", { ...data, ref_no });
}

// ---------------------------------------------------------------- jobs
export function blankJob(s: Settings, customer?: Customer): Omit<Job, keyof BaseRecord | "job_number"> {
  return {
    customer_id: customer?.id || "",
    vehicle_id: null,
    quote_id: null,
    sector: customer?.category || "residential",
    job_type: "Repair",
    title: "",
    description: "",
    site_address: customer?.physical_address || "",
    po_number: customer?.default_po_number || "",
    date_received: todayISO(),
    scheduled_date: null,
    scheduled_time: null,
    completion_date: null,
    technician: s.technicians[0] || "",
    status: "New Request",
    labour_hours: 0,
    labour_rate: s.labour_rate,
    labour_cost_rate: s.labour_cost_rate,
    call_out_fee: 0,
    materials: [],
    technician_notes: "",
  };
}

export async function createJob(data: Omit<Job, keyof BaseRecord | "job_number"> & { id?: string }): Promise<Job> {
  const job_number = await nextNumber("job");
  return saveRecord("jobs", { ...data, job_number });
}

/** Updates a job and applies status side effects (completion date). */
export async function updateJob(job: Job): Promise<Job> {
  const next = { ...job };
  if ((next.status === "Completed" || next.status === "Invoiced" || next.status === "Paid") && !next.completion_date) {
    next.completion_date = todayISO();
  }
  return saveRecord("jobs", next);
}

// ---------------------------------------------------------------- quotes
export async function blankQuote(s: Settings, customer?: Customer, job?: Job): Promise<Omit<Quote, keyof BaseRecord>> {
  const issue = todayISO();
  return {
    quote_number: await peekNumber("quote"),
    customer_id: customer?.id || job?.customer_id || "",
    job_id: job?.id || null,
    issue_date: issue,
    expiry_date: addDays(issue, s.quote_validity_days),
    description: job ? job.title + (job.description ? `\n${job.description}` : "") : "",
    lines: job ? linesFromJob({ ...job, materials: job.materials.map((m) => ({ ...m, used: true })) }, uuid) : [],
    discount: { type: "amount", value: 0 },
    vat_applicable: s.vat_registered,
    vat_rate: s.vat_rate,
    terms: s.quote_terms,
    payment_terms: s.payment_terms_text,
    notes: "",
    po_number: job?.po_number || customer?.default_po_number || "",
    status: "Draft",
  };
}

export async function saveQuote(q: Omit<Quote, keyof BaseRecord> & Partial<BaseRecord>): Promise<Quote> {
  let quote_number = q.quote_number;
  if (!q.id) quote_number = await nextNumber("quote");
  const saved = await saveRecord("quotes", { ...q, quote_number });
  if (saved.job_id) {
    const job = await db.jobs.get(saved.job_id);
    if (job && (job.status === "New Request" || job.status === "Site Inspection Required")) {
      await saveRecord("jobs", { ...job, status: "Quotation Pending", quote_id: job.quote_id || saved.id });
    }
  }
  return saved;
}

/** Automation 1: an accepted quotation becomes an active job (no re-entry). */
export async function acceptQuote(quoteId: string, signature?: { name: string; attachmentId: string }): Promise<Job> {
  const q = await db.quotes.get(quoteId);
  if (!q) throw new Error("Quotation not found");
  const s = await loadSettings();
  const now = nowISO();
  let job: Job | undefined = q.job_id ? await db.jobs.get(q.job_id) : undefined;
  const materials: JobMaterial[] = q.lines
    .filter((l) => l.type === "material")
    .map((l) => ({ id: uuid(), description: l.description, qty: l.qty, unit: l.unit, unit_cost: 0, unit_price: l.unit_price, used: false }));
  const labourLine = q.lines.find((l) => l.type === "labour" && /h(ou)?r/i.test(l.unit));
  if (!job || job.deleted_at) {
    const customer = await db.customers.get(q.customer_id);
    const base = blankJob(s, customer);
    job = await createJob({
      ...base,
      quote_id: q.id,
      title: (q.description || `Work per quotation ${q.quote_number}`).split("\n")[0].slice(0, 120),
      description: q.description || "",
      po_number: q.po_number || base.po_number,
      status: "Approved",
      materials,
      labour_hours: 0,
      labour_rate: labourLine?.unit_price ?? s.labour_rate,
    });
  } else {
    job = await saveRecord("jobs", {
      ...job,
      quote_id: q.id,
      status: ["New Request", "Site Inspection Required", "Quotation Pending", "Awaiting Customer Approval"].includes(job.status) ? "Approved" : job.status,
      materials: job.materials.length ? job.materials : materials,
      labour_rate: labourLine?.unit_price ?? job.labour_rate,
    });
  }
  // Planned labour hours stay on the quote; actual hours are recorded on the job.
  await saveRecord("quotes", {
    ...q,
    status: "Accepted",
    accepted_at: q.accepted_at || now,
    job_id: job.id,
    ...(signature ? { signed_by: signature.name, signed_at: now, signature_id: signature.attachmentId } : {}),
  });
  return job;
}

// ---------------------------------------------------------------- invoices
export async function blankInvoice(
  s: Settings,
  opts: { customer?: Customer; job?: Job; quote?: Quote; source?: "job" | "quote" } = {},
): Promise<Omit<Invoice, keyof BaseRecord>> {
  const issue = todayISO();
  const { job, quote } = opts;
  const customer = opts.customer || (job ? await db.customers.get(job.customer_id) : quote ? await db.customers.get(quote.customer_id) : undefined);
  const useQuote = quote && (opts.source === "quote" || (!opts.source && quote));
  let lines: LineItem[] = [];
  if (useQuote) lines = quote!.lines.map((l) => ({ ...l, id: uuid() }));
  else if (job) lines = linesFromJob(job, uuid);
  return {
    invoice_number: await peekNumber("invoice"),
    customer_id: customer?.id || "",
    job_id: job?.id || quote?.job_id || null,
    quote_id: quote?.id || job?.quote_id || null,
    issue_date: issue,
    due_date: addDays(issue, s.payment_terms_days),
    description: useQuote ? quote!.description : job ? job.title + (job.description ? `\n${job.description}` : "") : "",
    lines,
    discount: useQuote ? { ...quote!.discount } : { type: "amount", value: 0 },
    vat_applicable: s.vat_registered,
    vat_rate: s.vat_rate,
    terms: s.invoice_terms,
    payment_terms: s.payment_terms_text,
    notes: "",
    po_number: job?.po_number || quote?.po_number || customer?.default_po_number || "",
    cancelled: false,
  };
}

/** Saves an invoice; a linked job moves to "Invoiced" (automation 2/8). */
export async function saveInvoice(inv: Omit<Invoice, keyof BaseRecord> & Partial<BaseRecord>): Promise<Invoice> {
  let invoice_number = inv.invoice_number;
  if (!inv.id) invoice_number = await nextNumber("invoice");
  const saved = await saveRecord("invoices", { ...inv, invoice_number });
  await refreshJobFromInvoices(saved.job_id);
  return saved;
}

/** Keeps the linked job's status in step with invoicing and payments (automation 7). */
export async function refreshJobFromInvoices(jobId?: string | null) {
  if (!jobId) return;
  const job = await db.jobs.get(jobId);
  if (!job || job.deleted_at || job.status === "Cancelled") return;
  const invs = (await db.invoices.where("job_id").equals(jobId).toArray()).filter((i) => !i.deleted_at && !i.cancelled);
  if (!invs.length) return;
  const pays = await db.payments.toArray();
  const today = todayISO();
  const allPaid = invs.every((i) => invoiceStatus(i, pays, today) === "Paid");
  const target = allPaid ? "Paid" : "Invoiced";
  if (job.status !== target) await updateJob({ ...job, status: target });
}

export async function recordPayment(p: {
  invoice_id: string;
  date: string;
  amount: number;
  method: string;
  kind: string;
  reference?: string;
  notes?: string;
}) {
  const inv = await db.invoices.get(p.invoice_id);
  if (!inv) throw new Error("Invoice not found");
  if (p.amount <= 0) throw new Error("Payment amount must be more than zero");
  const saved = await saveRecord("payments", { ...p, customer_id: inv.customer_id });
  await refreshJobFromInvoices(inv.job_id);
  return saved;
}

export async function deletePayment(id: string) {
  const p = await db.payments.get(id);
  await softDelete("payments", id);
  if (p) {
    const inv = await db.invoices.get(p.invoice_id);
    if (inv?.job_id) {
      const job = await db.jobs.get(inv.job_id);
      if (job?.status === "Paid") await updateJob({ ...job, status: "Invoiced" });
    }
  }
}

export async function invoiceBalanceNow(inv: Invoice) {
  const pays = await db.payments.where("invoice_id").equals(inv.id).toArray();
  return docTotals(inv).total - paidAmount(inv.id, pays);
}

// ---------------------------------------------------------------- attachments
export async function addAttachment(a: {
  entity_type: EntityType;
  entity_id: string;
  kind: AttachmentKind;
  blob: Blob;
  file_name: string;
  caption?: string;
}): Promise<Attachment> {
  const rec = await saveRecord("attachments", {
    entity_type: a.entity_type,
    entity_id: a.entity_id,
    kind: a.kind,
    blob: a.blob,
    file_name: a.file_name,
    mime: a.blob.type || "application/octet-stream",
    size: a.blob.size,
    caption: a.caption || "",
    storage_path: null,
  });
  return rec as Attachment;
}

export async function attachmentsFor(entity_type: EntityType, entity_id: string): Promise<Attachment[]> {
  const rows = await db.attachments.where("[entity_type+entity_id]").equals([entity_type, entity_id]).toArray();
  return rows.filter((r) => !r.deleted_at).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Completely removes local data (used by "erase this device"). */
export async function eraseLocalData() {
  await db.delete();
  // Only this app's keys: other apps may share the same web address (e.g. GitHub Pages).
  for (const store of [globalThis.localStorage, globalThis.sessionStorage]) {
    if (!store) continue;
    Object.keys(store)
      .filter((k) => k.startsWith(STORAGE_PREFIX + "_") || (!DEMO && k.startsWith("sb-")))
      .forEach((k) => store.removeItem(k));
  }
}
