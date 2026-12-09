"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, PageHeader, useToast } from "@/components/ui";
import { useSession } from "@/components/AppShell";
import { db, getMeta, SYNC_TABLES } from "@/lib/db";
import { exportBackup, restoreBackup } from "@/lib/backup";
import { downloadBlob } from "@/lib/files";
import { fmtDateTime, todayISO } from "@/lib/format";
import { cloudEnabled } from "@/lib/supabase";
import { subscribeSync, syncNow, type SyncStatus } from "@/lib/sync";
import { addSampleData, hasSampleData, removeSampleData } from "@/lib/sample";
import { eraseLocalData } from "@/lib/repo";
import { can } from "@/lib/auth";

export default function DataPage() {
  const toast = useToast();
  const router = useRouter();
  const { session } = useSession();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => subscribeSync(setStatus), []);
  const lastBackup = useLiveQuery(() => getMeta<string>("last_backup_at"), []);
  const sample = useLiveQuery(() => hasSampleData(), []);
  const failed = useLiveQuery(async () => {
    const out: { table: string; id: string; error?: string | null }[] = [];
    for (const t of SYNC_TABLES) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await (db as any)[t].where("_sync").equals("failed").toArray();
      rows.forEach((r: { id: string; _error?: string | null }) => out.push({ table: t, id: r.id, error: r._error }));
    }
    return out;
  }, []);
  const counts = useLiveQuery(async () => {
    const out: Record<string, number> = {};
    for (const t of SYNC_TABLES) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      out[t] = (await (db as any)[t].toArray()).filter((r: { deleted_at?: string }) => !r.deleted_at).length;
    }
    return out;
  }, []);
  const owner = can(session?.role, "settings");

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader title="Data, backup & sync" back="/more/" />

      <Card title="Sync status">
        {cloudEnabled ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge color={status?.phase === "error" ? "red" : status?.phase === "offline" ? "amber" : status?.pending ? "amber" : "green"}>
                {status?.phase === "syncing" ? "Syncing…" : status?.phase === "offline" ? "Offline" : status?.phase === "error" ? "Error" : status?.pending ? "Pending" : "Synchronised"}
              </Badge>
              <span className="text-sm text-slate-600">
                {status?.pending || 0} pending · {status?.failed || 0} failed {status?.lastSync ? `· last sync ${fmtDateTime(status.lastSync)}` : ""}
              </span>
            </div>
            {status?.message && <p className="mt-2 text-sm text-red-700">{status.message}</p>}
            <Button variant="secondary" icon="refresh" className="mt-3 w-full" busy={status?.phase === "syncing"} onClick={() => void syncNow()}>
              Sync now
            </Button>
            {failed && failed.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-red-700">
                {failed.slice(0, 10).map((f) => (
                  <li key={f.id}>
                    {f.table}: {f.error}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-slate-500">Changes are saved on this phone first and sent to the cloud automatically when there is signal. Records are matched by a unique ID, so nothing is duplicated.</p>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Badge color="green">Saved on this device</Badge>
              <span className="text-sm text-slate-600">{status?.pending || 0} changes not yet backed up to a cloud</span>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Device mode: your data is stored in this browser only and works fully offline. Connect Supabase (see the README) for cloud backup, sign-in from several devices and staff
              accounts. Until then, export a backup regularly.
            </p>
          </>
        )}
      </Card>

      <Card title="Backup and export">
        <p className="text-sm text-slate-600">
          Download all your records, photos, receipts and settings in one file. {lastBackup ? `Last backup: ${fmtDateTime(lastBackup)}.` : "No backup made from this device yet."}
        </p>
        {counts && (
          <p className="mt-1 text-xs text-slate-500">
            {counts.customers} customers · {counts.jobs} jobs · {counts.quotes} quotes · {counts.invoices} invoices · {counts.payments} payments · {counts.expenses} expenses · {counts.attachments} files
          </p>
        )}
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Button
            icon="download"
            busy={busy === "backup"}
            onClick={async () => {
              setBusy("backup");
              downloadBlob(await exportBackup(), `contractor-pro-backup-${todayISO()}.json`);
              setBusy(null);
              toast("Backup downloaded – keep it somewhere safe (it contains customer information)");
            }}
          >
            Download full backup
          </Button>
          {owner && (
            <Button variant="secondary" icon="refresh" busy={busy === "restore"} onClick={() => fileRef.current?.click()}>
              Restore from backup
            </Button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          data-testid="restore-input"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy("restore");
            try {
              const r = await restoreBackup(f);
              const n = Object.values(r.tables).reduce((a, b) => a + b, 0);
              toast(`Restored ${n} records`);
            } catch (err) {
              toast(err instanceof Error ? err.message : "Restore failed", "error");
            } finally {
              setBusy(null);
            }
          }}
        />
        <p className="mt-3 text-xs text-slate-500">Spreadsheet exports (Excel / CSV) are under Finance → Reports.</p>
      </Card>

      {owner && (
        <Card title="Sample data">
          <p className="text-sm text-slate-600">
            Load a few demonstration customers, jobs, quotes and invoices to try the app. Every sample record is labelled <b>[SAMPLE]</b> and can be removed in one tap. Sample data uses
            your real document numbers.
          </p>
          {sample ? (
            <Button
              variant="danger"
              className="mt-3 w-full"
              busy={busy === "sample"}
              onClick={async () => {
                setBusy("sample");
                const n = await removeSampleData();
                setBusy(null);
                toast(`Removed ${n} sample records`);
              }}
            >
              Remove sample data
            </Button>
          ) : (
            <Button
              variant="secondary"
              className="mt-3 w-full"
              busy={busy === "sample"}
              onClick={async () => {
                setBusy("sample");
                try {
                  const n = await addSampleData();
                  toast(`Added ${n} sample records`);
                } catch (err) {
                  toast(err instanceof Error ? err.message : String(err), "error");
                } finally {
                  setBusy(null);
                }
              }}
            >
              Add sample data
            </Button>
          )}
        </Card>
      )}

      <Card title="Privacy (POPIA)">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Customer information is used only to run your business: quotes, invoices, job records and communication.</li>
          <li>Access requires a sign-in; the app locks after a period of inactivity.</li>
          <li>{cloudEnabled ? "Cloud data is separated per business with row-level security and private file storage." : "In device mode nothing is sent to any server."}</li>
          <li>You can export everything (above) and delete a customer who asks to be removed, once their invoices are settled and retention periods allow.</li>
        </ul>
      </Card>

      {owner && (
        <Card title="Erase this device">
          <p className="text-sm text-slate-600">Removes all business data and the login from this phone or browser. {cloudEnabled ? "Synced data remains in the cloud." : "Download a backup first – this cannot be undone."}</p>
          <Button
            variant="danger"
            className="mt-3 w-full"
            onClick={async () => {
              if (!cloudEnabled && (status?.pending || 0) > 0 && !lastBackup) {
                if (!confirm("You have never downloaded a backup on this device. Erase anyway?")) return;
              }
              if (!confirm("Erase ALL data on this device? This cannot be undone.")) return;
              await eraseLocalData();
              router.replace("/login/");
              location.reload();
            }}
          >
            Erase all data on this device
          </Button>
        </Card>
      )}
    </div>
  );
}
