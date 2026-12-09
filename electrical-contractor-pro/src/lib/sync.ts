// Offline-first synchronisation with Supabase.
//
// * Every local write is marked `_sync: "pending"`.
// * push(): upserts pending rows by their client-generated UUID, so retrying a
//   push can never create duplicates. Files are uploaded to Supabase Storage
//   before their attachment row is written.
// * pull(): fetches rows changed on the server since the last pull, using the
//   server-assigned `synced_at` column (immune to phone clock differences).
//   A local row with unsent changes that is newer than the server row wins.
import { db, getMeta, setMeta, SYNC_TABLES, type SyncTable } from "./db";
import { cloudEnabled, STORAGE_BUCKET, supabase } from "./supabase";
import { onLocalChange } from "./repo";
import type { Attachment, Settings } from "./types";

export type SyncPhase = "local-only" | "idle" | "syncing" | "offline" | "error";
export interface SyncStatus {
  phase: SyncPhase;
  pending: number;
  failed: number;
  lastSync?: string;
  message?: string;
}

const LOCAL_FIELDS = ["_sync", "_error", "blob"];
let status: SyncStatus = { phase: cloudEnabled ? "idle" : "local-only", pending: 0, failed: 0 };
const subs = new Set<(s: SyncStatus) => void>();

export function subscribeSync(fn: (s: SyncStatus) => void) {
  subs.add(fn);
  fn(status);
  return () => {
    subs.delete(fn);
  };
}
function emit(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  subs.forEach((fn) => fn(status));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tbl = (t: SyncTable) => (db as any)[t] as import("dexie").Table<any, string>;

export async function countUnsynced() {
  let pending = 0;
  let failed = 0;
  for (const t of SYNC_TABLES) {
    pending += await tbl(t).where("_sync").equals("pending").count();
    failed += await tbl(t).where("_sync").equals("failed").count();
  }
  const s = await db.settings.get("business");
  if (s?._sync === "pending") pending++;
  if (s?._sync === "failed") failed++;
  return { pending, failed };
}

async function refreshCounts() {
  const c = await countUnsynced();
  emit(c);
}

function strip<T extends object>(row: T, businessId: string) {
  const out: Record<string, unknown> = { business_id: businessId };
  for (const [k, v] of Object.entries(row)) if (!LOCAL_FIELDS.includes(k)) out[k] = v === undefined ? null : v;
  return out;
}

async function pushTable(t: SyncTable, businessId: string) {
  const rows = await tbl(t).where("_sync").anyOf("pending", "failed").toArray();
  if (!rows.length) return;
  const sb = supabase();
  if (t === "attachments") {
    for (const a of rows as Attachment[]) {
      try {
        let storage_path = a.storage_path;
        if (a.blob && !storage_path && !a.deleted_at) {
          storage_path = `${businessId}/${a.entity_type}/${a.id}`;
          const up = await sb.storage.from(STORAGE_BUCKET).upload(storage_path, a.blob, { upsert: true, contentType: a.mime });
          if (up.error) throw up.error;
        }
        const rec = { ...a, storage_path };
        const { error } = await sb.from("attachments").upsert(strip(rec, businessId));
        if (error) throw error;
        await tbl(t).update(a.id, { storage_path, _sync: "synced", _error: null });
      } catch (e) {
        await tbl(t).update(a.id, { _sync: "failed", _error: errMsg(e) });
      }
    }
    return;
  }
  // Batch upsert; on failure retry row by row so one bad row doesn't block others.
  const { error } = await sb.from(t).upsert(rows.map((r) => strip(r, businessId)));
  if (!error) {
    await db.transaction("rw", tbl(t), async () => {
      for (const r of rows) {
        const cur = await tbl(t).get(r.id);
        if (cur && cur.updated_at === r.updated_at) await tbl(t).update(r.id, { _sync: "synced", _error: null });
      }
    });
    return;
  }
  for (const r of rows) {
    const { error: e1 } = await sb.from(t).upsert(strip(r, businessId));
    const cur = await tbl(t).get(r.id);
    if (cur && cur.updated_at === r.updated_at) {
      await tbl(t).update(r.id, e1 ? { _sync: "failed", _error: e1.message } : { _sync: "synced", _error: null });
    }
  }
}

async function pushSettings(businessId: string) {
  const s = await db.settings.get("business");
  if (!s || s._sync === "synced" || !s._sync) return;
  const { _sync, _error, ...data } = s;
  void _sync;
  void _error;
  const { error } = await supabase().from("business_settings").upsert({ business_id: businessId, data, updated_at: s.updated_at });
  const cur = await db.settings.get("business");
  if (cur?.updated_at === s.updated_at) await db.settings.put({ ...cur, _sync: error ? "failed" : "synced", _error: error?.message || null });
}

async function pullTable(t: SyncTable) {
  const cursorKey = `pull_cursor_${t}`;
  let cursor = (await getMeta<string>(cursorKey)) || "1970-01-01T00:00:00Z";
  const sb = supabase();
  for (;;) {
    const { data, error } = await sb.from(t).select("*").gt("synced_at", cursor).order("synced_at").limit(500);
    if (error) throw error;
    if (!data?.length) break;
    await db.transaction("rw", tbl(t), async () => {
      for (const remote of data) {
        const local = await tbl(t).get(remote.id);
        if (local && local._sync !== "synced" && local.updated_at > remote.updated_at) continue; // local newer, will be pushed
        const { business_id, synced_at, ...rest } = remote;
        void business_id;
        void synced_at;
        const merged = t === "attachments" ? { ...rest, blob: local?.blob ?? null } : rest;
        await tbl(t).put({ ...merged, _sync: "synced", _error: null });
      }
    });
    cursor = data[data.length - 1].synced_at;
    await setMeta(cursorKey, cursor);
    if (data.length < 500) break;
  }
}

async function pullSettings() {
  const { data, error } = await supabase().from("business_settings").select("data, updated_at").maybeSingle();
  if (error || !data) return;
  const local = await db.settings.get("business");
  if (local && local._sync !== "synced" && local.updated_at > data.updated_at) return;
  // Never move document counters backwards (protects numbers reserved offline).
  const remote = data.data as Settings;
  const merged: Settings = { ...remote, id: "business", _sync: "synced", _error: null };
  if (local) {
    for (const k of ["invoice_next", "quote_next", "job_next", "customer_next"] as const) merged[k] = Math.max(local[k] || 1, remote[k] || 1);
  }
  await db.settings.put(merged);
}

let running = false;
let again = false;

export async function syncNow(): Promise<void> {
  if (!cloudEnabled) {
    await refreshCounts();
    return;
  }
  if (running) {
    again = true;
    return;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await refreshCounts();
    emit({ phase: "offline" });
    return;
  }
  running = true;
  emit({ phase: "syncing", message: undefined });
  try {
    const profile = await getMeta<{ businessId?: string }>("cloud_profile");
    const { data } = await supabase().auth.getSession();
    if (!data.session || !profile?.businessId) throw new Error("Sign in to sync");
    const bid = profile.businessId;
    await pushSettings(bid);
    for (const t of SYNC_TABLES) await pushTable(t, bid);
    await pullSettings();
    for (const t of SYNC_TABLES) await pullTable(t);
    const c = await countUnsynced();
    emit({ ...c, phase: c.failed ? "error" : "idle", lastSync: new Date().toISOString(), message: c.failed ? `${c.failed} item(s) failed to sync` : undefined });
  } catch (e) {
    await refreshCounts();
    emit({ phase: navigator.onLine ? "error" : "offline", message: errMsg(e) });
  } finally {
    running = false;
    if (again) {
      again = false;
      setTimeout(syncNow, 500);
    }
  }
}

/** Downloads an attachment's file from storage when only metadata is local. */
export async function ensureBlob(a: Attachment): Promise<Blob | null> {
  if (a.blob) return a.blob;
  if (!cloudEnabled || !a.storage_path) return null;
  const { data, error } = await supabase().storage.from(STORAGE_BUCKET).download(a.storage_path);
  if (error || !data) return null;
  await db.attachments.update(a.id, { blob: data });
  return data;
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

let started = false;
export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), cloudEnabled ? 1500 : 200);
  };
  onLocalChange(schedule);
  window.addEventListener("online", () => void syncNow());
  window.addEventListener("offline", () => emit({ phase: cloudEnabled ? "offline" : "local-only" }));
  if (cloudEnabled) setInterval(() => void syncNow(), 5 * 60_000);
  void syncNow();
}
