"use client";
import Link from "next/link";
import { Icon } from "./Icon";
import { Badge, cx } from "./ui";
import { addDays, fmtDate, fmtDateTime, money } from "@/lib/format";
import type { ActivityEvent } from "@/lib/insights";
import type { Job } from "@/lib/types";

const TONE: Record<ActivityEvent["tone"], string> = {
  amber: "bg-electric-50 text-electric-600",
  green: "bg-emerald-50 text-emerald-700",
  blue: "bg-violet-50 text-violet-700",
  gray: "bg-slate-100 text-slate-600",
  red: "bg-red-50 text-red-700",
};

export function ActivityList({ events }: { events: ActivityEvent[] }) {
  return (
    <ol className="relative space-y-1">
      {events.map((e) => (
        <li key={e.id}>
          <Link href={e.href} className="flex items-start gap-3 rounded-2xl px-2 py-2.5 transition hover:bg-slate-100">
            <span className={cx("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full", TONE[e.tone])}>
              <Icon name={e.icon} className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{e.title}</span>
              <span className="block truncate text-xs text-slate-500">{[e.detail, fmtDateTime(e.at)].filter(Boolean).join(" · ")}</span>
            </span>
            {e.amount !== undefined && <span className={cx("tabular shrink-0 text-sm font-semibold", e.kind === "payment" ? "text-emerald-700" : "text-ink")}>{money(e.amount)}</span>}
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function ScheduleRow({ job, client, today }: { job: Job; client?: string; today: string }) {
  const when = job.scheduled_date === today ? "Today" : job.scheduled_date === addDays(today, 1) ? "Tomorrow" : fmtDate(job.scheduled_date!);
  return (
    <li>
      <Link href={`/jobs/view/?id=${job.id}`} className="flex gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 transition hover:border-electric-400 hover:bg-slate-100">
        <div className="w-16 shrink-0 text-center">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-electric-600">{when}</div>
          <div className="tabular text-sm font-semibold text-ink">{job.scheduled_time || "Any time"}</div>
        </div>
        <div className="min-w-0 flex-1 border-l border-slate-200 pl-3">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-ink">{job.title}</span>
            <Badge>{job.status}</Badge>
          </div>
          <div className="truncate text-xs text-slate-500">{[client, job.site_address].filter(Boolean).join(" · ")}</div>
          <div className="truncate text-xs text-slate-500">
            <Icon name="user" className="mr-1 inline h-3 w-3" />
            {job.technician || "No technician assigned"}
            {job.description ? ` · ${job.description}` : ""}
          </div>
        </div>
      </Link>
    </li>
  );
}
