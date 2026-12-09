// Earlier versions could load practice records labelled "[SAMPLE]". That option is gone;
// this only finds and removes any such records still on a device.
import { db, getMeta, setMeta } from "./db";

const KEY = "sample_ids";

export async function hasSampleData() {
  return ((await getMeta<{ table: string; id: string }[]>(KEY)) || []).length > 0;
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
