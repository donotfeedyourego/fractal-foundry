"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { db, type SyncTable } from "./db";
import { DEFAULT_SETTINGS, loadSettings } from "./settings";
import { todayISO } from "./format";
import type { Attachment, BaseRecord, EntityType, Settings } from "./types";
import { blobToDataURL } from "./files";
import { ensureBlob } from "./sync";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tbl = (t: SyncTable) => (db as any)[t] as import("dexie").Table<any, string>;

export function useSettings(): Settings {
  return useLiveQuery(loadSettings, [], DEFAULT_SETTINGS) as Settings;
}

/** All non-deleted rows of a table (undefined while loading). */
export function useAll<T extends BaseRecord>(t: SyncTable): T[] | undefined {
  return useLiveQuery(async () => (await tbl(t).toArray()).filter((r: T) => !r.deleted_at) as T[], [t]);
}

export function useRecord<T extends BaseRecord>(t: SyncTable, id: string | null | undefined): T | null | undefined {
  return useLiveQuery(async () => (id ? ((await tbl(t).get(id)) as T) || null : null), [t, id]);
}

export function useAttachments(entity_type: EntityType, entity_id: string | null | undefined): Attachment[] {
  return (
    useLiveQuery(
      async () =>
        entity_id
          ? (await db.attachments.where("[entity_type+entity_id]").equals([entity_type, entity_id]).toArray())
              .filter((a) => !a.deleted_at)
              .sort((a, b) => a.created_at.localeCompare(b.created_at))
          : [],
      [entity_type, entity_id],
    ) || []
  );
}

/** Object URL for an attachment (downloads from the cloud on demand). */
export function useBlobUrl(a: Attachment | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoke: string | null = null;
    let cancelled = false;
    if (!a) {
      setUrl(null);
      return;
    }
    void ensureBlob(a).then((b) => {
      if (cancelled || !b) return;
      revoke = URL.createObjectURL(b);
      setUrl(revoke);
    });
    return () => {
      cancelled = true;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [a]);
  return url;
}

export async function attachmentDataUrl(a: Attachment | undefined | null): Promise<string | null> {
  if (!a) return null;
  const b = await ensureBlob(a);
  return b ? blobToDataURL(b) : null;
}

export function useParam(name: string): string | null {
  return useSearchParams().get(name);
}

export function useToday(): string {
  const [t, setT] = useState(todayISO());
  useEffect(() => {
    const i = setInterval(() => setT(todayISO()), 60_000);
    return () => clearInterval(i);
  }, []);
  return t;
}

/** Every business table at once (undefined while loading). Used by the dashboard, activity and alerts. */
export function useBizData(): import("./insights").BizData | undefined {
  return useLiveQuery(async () => {
    const all = async (t: SyncTable) => (await tbl(t).toArray()).filter((r: BaseRecord) => !r.deleted_at);
    const [customers, jobs, quotes, invoices, payments, expenses, documents, messages, suppliers] = await Promise.all(
      (["customers", "jobs", "quotes", "invoices", "payments", "expenses", "documents", "messages", "suppliers"] as SyncTable[]).map(all),
    );
    return { customers, jobs, quotes, invoices, payments, expenses, documents, messages, suppliers } as import("./insights").BizData;
  }, []);
}
