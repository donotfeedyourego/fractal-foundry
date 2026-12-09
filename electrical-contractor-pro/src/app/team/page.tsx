"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, Card, cx, EmptyState, LoadingList, PageHeader, TextInput, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { useSession } from "@/components/AppShell";
import { useAll, useSettings, useToday } from "@/lib/hooks";
import { can } from "@/lib/auth";
import { saveSettings } from "@/lib/settings";
import { addDays, fmtDate } from "@/lib/format";
import { isActiveJob } from "@/lib/insights";
import type { Job } from "@/lib/types";

/** Staff who do the work, with their workload drawn from the work orders assigned to them. */
export default function TeamPage() {
  const s = useSettings();
  const jobs = useAll<Job>("jobs");
  const today = useToday();
  const toast = useToast();
  const { session } = useSession();
  const canEdit = can(session?.role, "settings");
  const [name, setName] = useState("");
  const month = today.slice(0, 7);
  const week = addDays(today, 7);

  const stats = useMemo(() => {
    const people = [...s.technicians];
    for (const j of jobs || []) if (j.technician && !people.includes(j.technician)) people.push(j.technician);
    return people.map((p) => {
      const mine = (jobs || []).filter((j) => j.technician === p);
      const active = mine.filter(isActiveJob);
      const next = active.filter((j) => j.scheduled_date && j.scheduled_date >= today).sort((a, b) => (a.scheduled_date! + (a.scheduled_time || "")).localeCompare(b.scheduled_date! + (b.scheduled_time || "")));
      return {
        name: p,
        onList: s.technicians.includes(p),
        active: active.length,
        thisWeek: next.filter((j) => j.scheduled_date! <= week).length,
        done: mine.filter((j) => (j.completion_date || "").startsWith(month)).length,
        hours: mine.filter((j) => (j.completion_date || "").startsWith(month)).reduce((a, j) => a + (j.labour_hours || 0), 0),
        next: next[0] as Job | undefined,
      };
    });
  }, [s.technicians, jobs, today, month, week]);
  const unassigned = (jobs || []).filter((j) => isActiveJob(j) && !j.technician);

  async function add() {
    const n = name.trim();
    if (!n) return;
    if (s.technicians.includes(n)) return toast(`${n} is already on the team.`, "error");
    await saveSettings({ technicians: [...s.technicians, n] });
    setName("");
    toast(`${n} added to the team`);
  }
  async function remove(n: string) {
    if (!confirm(`Remove ${n} from the team list? Work orders already assigned to them keep their name.`)) return;
    await saveSettings({ technicians: s.technicians.filter((t) => t !== n) });
  }

  return (
    <div>
      <PageHeader title="Teams & Staff" subtitle="Who is doing the work, and how busy they are" />
      {canEdit && (
        <Card className="mb-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a technician or staff member…" aria-label="Staff member name" />
            <Button type="submit" icon="plus" disabled={!name.trim()}>
              Add
            </Button>
          </form>
          <p className="mt-2 text-xs text-slate-500">Names added here can be chosen as the technician on a work order. Staff who need their own login are set up with cloud sync (see Help).</p>
        </Card>
      )}
      {!jobs ? (
        <LoadingList />
      ) : stats.length === 0 ? (
        <EmptyState icon="team" title="No staff yet">
          Add the people who do the work. Assign them on work orders and their workload shows here.
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {stats.map((p) => (
            <div key={p.name} className="card p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(145deg,#6b5a4e,#3a302a)] text-base font-semibold text-white">
                  {p.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase())
                    .join("")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-semibold text-ink">{p.name}</p>
                  <p className="text-xs text-slate-500">{p.onList ? "Technician" : "Named on work orders (not on the team list)"}</p>
                </div>
                {canEdit && p.onList && (
                  <button type="button" onClick={() => remove(p.name)} aria-label={`Remove ${p.name}`} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-red-50 hover:text-red-700">
                    <Icon name="trash" className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[
                  ["Active", p.active],
                  ["Next 7 days", p.thisWeek],
                  ["Done (month)", p.done],
                  ["Hours (month)", p.hours],
                ].map(([l, v]) => (
                  <div key={l as string} className="rounded-2xl border border-slate-200 bg-slate-50 px-1 py-2">
                    <p className="tabular text-lg font-semibold text-ink">{v}</p>
                    <p className="text-[10px] leading-tight text-slate-500">{l}</p>
                  </div>
                ))}
              </div>
              {p.next && (
                <Link href={`/jobs/view/?id=${p.next.id}`} className="mt-3 flex items-center gap-2 rounded-2xl px-1 text-sm text-slate-600 hover:text-ink">
                  <Icon name="calendar" className="h-4 w-4 text-electric-600" />
                  <span className="truncate">
                    Next: {p.next.title} · {fmtDate(p.next.scheduled_date!)}
                    {p.next.scheduled_time ? ` ${p.next.scheduled_time}` : ""}
                  </span>
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
      {unassigned.length > 0 && (
        <Card title={`Open work orders with no technician (${unassigned.length})`} className="mt-4">
          <ul className="divide-y divide-slate-100">
            {unassigned.slice(0, 10).map((j) => (
              <li key={j.id}>
                <Link href={`/jobs/edit/?id=${j.id}`} className={cx("flex items-center justify-between gap-3 py-2.5 text-sm hover:text-ink")}>
                  <span className="truncate">
                    {j.job_number} · {j.title}
                  </span>
                  <span className="shrink-0 font-semibold text-electric-600">Assign</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
