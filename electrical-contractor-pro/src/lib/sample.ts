// Clearly labelled demonstration data. Every record name starts with "[SAMPLE]"
// and its id is remembered so it can be removed completely in one tap.
import { db, getMeta, setMeta } from "./db";
import { addDays, todayISO, uuid } from "./format";
import { createCustomer, createJob, saveInvoice, saveQuote, saveRecord, recordPayment, blankQuote, blankInvoice } from "./repo";
import { loadSettings } from "./settings";
import type { Job } from "./types";

const KEY = "sample_ids";

export async function hasSampleData() {
  return ((await getMeta<{ table: string; id: string }[]>(KEY)) || []).length > 0;
}

export async function addSampleData() {
  if (await hasSampleData()) throw new Error("Sample data is already loaded.");
  const ids: { table: string; id: string }[] = [];
  const track = <T extends { id: string }>(table: string, r: T) => {
    ids.push({ table, id: r.id });
    return r;
  };
  const s = await loadSettings();
  const t = todayISO();

  const school = track("customers", await createCustomer({ name: "[SAMPLE] Greenfield Primary School", category: "school", contact_person: "Mrs N. Dlamini", phone: "082 000 0001", email: "sample-school@example.com", physical_address: "1 Sample Street\nPietermaritzburg\n3201", principal: "Mr T. Mokoena", facilities_manager: "Mrs N. Dlamini", default_po_number: "PO-SAMPLE-17", site_access: "Sign in at the gate; work after 14:00 on school days." }));
  const bus = track("customers", await createCustomer({ name: "[SAMPLE] Metro Shuttle Coaches", category: "bus", contact_person: "Sipho", phone: "082 000 0002", fleet_manager: "Sipho Ndlovu", physical_address: "Depot, 5 Example Road, Durban" }));
  const home = track("customers", await createCustomer({ name: "[SAMPLE] J. van der Merwe", category: "residential", phone: "082 000 0003", physical_address: "14 Demo Avenue, Hillcrest" }));
  const v1 = track("vehicles", await saveRecord("vehicles", { customer_id: bus.id, registration: "SAMPLE 001 ZN", fleet_number: "B12", make: "Mercedes-Benz", model: "Sprinter 515", odometer: 184500 }));

  const mk = (o: Partial<Job>) => ({
    customer_id: home.id, vehicle_id: null, quote_id: null, sector: "residential" as const, job_type: "Repair" as const, title: "", description: "", site_address: "",
    date_received: addDays(t, -10), status: "New Request" as const, labour_hours: 0, labour_rate: s.labour_rate, labour_cost_rate: s.labour_cost_rate,
    call_out_fee: 0, materials: [], technician_notes: "", technician: "", ...o,
  });

  const j1 = track("jobs", await createJob(mk({ customer_id: school.id, sector: "school", job_type: "Fault finding", title: "[SAMPLE] DB board tripping – Block C", site_address: school.physical_address, po_number: "PO-SAMPLE-17", status: "In Progress", scheduled_date: t, scheduled_time: "14:00", labour_hours: 3, materials: [{ id: uuid(), description: "20A circuit breaker", qty: 2, unit: "each", unit_cost: 8500, unit_price: 10200, used: true }] })));
  track("jobs", await createJob(mk({ customer_id: bus.id, sector: "bus", vehicle_id: v1.id, job_type: "Vehicle diagnostics", title: "[SAMPLE] Headlights flickering – B12", status: "Scheduled", scheduled_date: addDays(t, 2), scheduled_time: "08:00", fault_reported: "Headlights flicker at idle", odometer: 184500 })));
  const j3 = track("jobs", await createJob(mk({ title: "[SAMPLE] Install 2 double plug points – kitchen", status: "Completed", completion_date: addDays(t, -3), labour_hours: 4, call_out_fee: 35000, materials: [{ id: uuid(), description: "Double plug point", qty: 2, unit: "each", unit_cost: 6500, unit_price: 7800, used: true }, { id: uuid(), description: "2.5mm surfix cable", qty: 15, unit: "m", unit_cost: 1200, unit_price: 1440, used: true }] })));
  track("jobs", await createJob(mk({ customer_id: school.id, sector: "school", job_type: "Maintenance", title: "[SAMPLE] Term maintenance – lighting check", status: "Scheduled", scheduled_date: addDays(t, 12) })));

  const qd = await blankQuote(s, school);
  const q1 = track("quotes", await saveQuote({ ...qd, description: "[SAMPLE] Replace 12 classroom light fittings with LED", lines: [{ id: uuid(), type: "material", description: "LED batten 1200mm 36W", qty: 12, unit: "each", unit_price: 32000 }, { id: uuid(), type: "labour", description: "Labour", qty: 6, unit: "hour", unit_price: s.labour_rate }], status: "Sent", sent_at: new Date().toISOString() }));
  void q1;

  const idraft = await blankInvoice(s, { job: j3 });
  const inv1 = track("invoices", await saveInvoice({ ...idraft, issue_date: addDays(t, -3), due_date: addDays(t, 27) }));
  const idraft2 = await blankInvoice(s, { job: j1 });
  const inv2 = track("invoices", await saveInvoice({ ...idraft2, issue_date: addDays(t, -45), due_date: addDays(t, -15), description: "[SAMPLE] Emergency call-out (overdue example)" }));
  track("payments", await recordPayment({ invoice_id: inv1.id, amount: 50000, date: addDays(t, -2), method: "EFT", kind: "Deposit", reference: "SAMPLE" }));
  void inv2;
  // The overdue sample invoice belongs to a job still in progress; put the job back.
  await saveRecord("jobs", { ...(await db.jobs.get(j1.id))!, status: "In Progress" });

  track("expenses", await saveRecord("expenses", { date: addDays(t, -3), supplier: "[SAMPLE] Electrical wholesaler", description: "[SAMPLE] Plug points and cable", category: "Electrical materials", amount: 31000, vat_amount: 0, payment_method: "Card", job_id: j3.id }));
  track("expenses", await saveRecord("expenses", { date: addDays(t, -1), supplier: "[SAMPLE] Fuel station", description: "[SAMPLE] Diesel", category: "Fuel", amount: 85000, vat_amount: 0, payment_method: "Card", job_id: null }));
  track("services", await saveRecord("services", { name: "[SAMPLE] Install double plug point", type: "service", description: "Supply and install double plug point, including up to 5 m cable", unit: "each", unit_price: 65000 }));

  await setMeta(KEY, ids);
  return ids.length;
}

export async function removeSampleData() {
  const ids = (await getMeta<{ table: string; id: string }[]>(KEY)) || [];
  for (const { table, id } of ids) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tbl = (db as any)[table] as import("dexie").Table<any, string>;
    const row = await tbl.get(id);
    if (row) await tbl.put({ ...row, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString(), _sync: "pending" });
  }
  // payments are linked to sample invoices
  const sampleInvoices = new Set(ids.filter((x) => x.table === "invoices").map((x) => x.id));
  for (const p of await db.payments.toArray()) {
    if (sampleInvoices.has(p.invoice_id) && !p.deleted_at) await db.payments.put({ ...p, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString(), _sync: "pending" });
  }
  await setMeta(KEY, []);
  return ids.length;
}
