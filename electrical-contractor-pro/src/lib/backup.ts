// Full data export / restore (POPIA: the owner can take all their data with them).
import { db, SYNC_TABLES, setMeta } from "./db";
import { blobToDataURL, dataURLToBlob } from "./files";

const FORMAT = "electrical-contractor-pro-backup";

export async function exportBackup(): Promise<Blob> {
  const data: Record<string, unknown[]> = {};
  for (const t of SYNC_TABLES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await (db as any)[t].toArray();
    if (t === "attachments") {
      data[t] = await Promise.all(
        rows.map(async (a: { blob?: Blob | null }) => ({ ...a, blob: a.blob ? await blobToDataURL(a.blob) : null })),
      );
    } else data[t] = rows;
  }
  data.settings = await db.settings.toArray();
  const payload = { format: FORMAT, version: 1, exported_at: new Date().toISOString(), data };
  await setMeta("last_backup_at", payload.exported_at);
  return new Blob([JSON.stringify(payload)], { type: "application/json" });
}

export interface RestoreResult {
  tables: Record<string, number>;
}

/** Restores a backup. Records are merged by id: newer edits win, nothing is duplicated. */
export async function restoreBackup(file: Blob): Promise<RestoreResult> {
  const text = await file.text();
  const payload = JSON.parse(text);
  if (payload?.format !== FORMAT || !payload.data) throw new Error("This file is not an Electrical Contractor Pro backup.");
  const result: RestoreResult = { tables: {} };
  await db.transaction("rw", [...SYNC_TABLES.map((t) => (db as unknown as Record<string, import("dexie").Table>)[t]), db.settings], async () => {
    for (const t of SYNC_TABLES) {
      const rows = (payload.data[t] || []) as Record<string, unknown>[];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const table = (db as any)[t] as import("dexie").Table<any, string>;
      let n = 0;
      for (const r of rows) {
        const existing = await table.get(r.id as string);
        if (existing && existing.updated_at >= (r.updated_at as string)) continue;
        const row = { ...r, _sync: "pending", _error: null } as Record<string, unknown>;
        if (t === "attachments") row.blob = typeof r.blob === "string" ? dataURLToBlob(r.blob) : existing?.blob ?? null;
        await table.put(row);
        n++;
      }
      result.tables[t] = n;
    }
    const s = (payload.data.settings || [])[0];
    if (s) {
      const cur = await db.settings.get("business");
      if (!cur || cur.updated_at < s.updated_at || !cur.onboarded) await db.settings.put({ ...s, _sync: "pending" });
    }
  });
  return result;
}
