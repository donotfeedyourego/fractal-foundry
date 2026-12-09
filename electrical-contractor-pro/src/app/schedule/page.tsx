"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button, Card, cx, LinkButton, PageHeader } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { ScheduleRow } from "@/components/Feed";
import { useAll, useToday } from "@/lib/hooks";
import { fmtDate } from "@/lib/format";
import type { Customer, Job } from "@/lib/types";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export default function SchedulePage() {
  const today = useToday();
  const jobs = useAll<Job>("jobs");
  const customers = useAll<Customer>("customers");
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [tech, setTech] = useState("");

  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("date");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      setSelected(d);
      setMonth(d.slice(0, 7));
    }
  }, []);

  const cust = useMemo(() => new Map((customers || []).map((c) => [c.id, c.name])), [customers]);
  const booked = useMemo(() => (jobs || []).filter((j) => j.scheduled_date && j.status !== "Cancelled" && (!tech || j.technician === tech)), [jobs, tech]);
  const techs = useMemo(() => [...new Set((jobs || []).map((j) => j.technician).filter(Boolean) as string[])].sort(), [jobs]);
  const byDay = useMemo(() => {
    const m = new Map<string, Job[]>();
    for (const j of booked) m.set(j.scheduled_date!, [...(m.get(j.scheduled_date!) || []), j]);
    for (const l of m.values()) l.sort((a, b) => (a.scheduled_time || "99").localeCompare(b.scheduled_time || "99"));
    return m;
  }, [booked]);

  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7; // weeks start on Monday
  const cells = Array.from({ length: Math.ceil((offset + new Date(y, m, 0).getDate()) / 7) * 7 }, (_, i) => new Date(y, m - 1, 1 - offset + i));
  const shift = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };
  const dayJobs = byDay.get(selected) || [];

  return (
    <div>
      <PageHeader
        title="Schedule"
        subtitle="Appointments and booked work orders"
        actions={<LinkButton href={`/jobs/new/?date=${selected}`} icon="plus">Book</LinkButton>}
      />
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <Card
          title={first.toLocaleDateString("en-ZA", { month: "long", year: "numeric" })}
          action={
            <div className="flex items-center gap-1">
              <Button variant="ghost" className="!min-h-10 !px-3" aria-label="Previous month" onClick={() => shift(-1)}>
                <Icon name="back" className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                className="!min-h-10 !px-3 text-sm"
                onClick={() => {
                  setMonth(today.slice(0, 7));
                  setSelected(today);
                }}
              >
                Today
              </Button>
              <Button variant="ghost" className="!min-h-10 !px-3" aria-label="Next month" onClick={() => shift(1)}>
                <Icon name="chevron" className="h-4 w-4" />
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="pb-1">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((d) => {
              const day = iso(d);
              const n = byDay.get(day)?.length || 0;
              const inMonth = d.getMonth() === m - 1;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelected(day)}
                  aria-label={`${fmtDate(day)}${n ? `, ${n} booked` : ""}`}
                  aria-pressed={day === selected}
                  className={cx(
                    "press flex aspect-square flex-col items-center justify-center rounded-2xl border text-sm transition",
                    day === selected ? "border-electric-400 bg-electric-100 font-semibold text-ink" : day === today ? "border-electric-400/60 bg-slate-50" : "border-transparent hover:bg-slate-100",
                    !inMonth && "opacity-35",
                  )}
                >
                  <span className="tabular">{d.getDate()}</span>
                  <span className="mt-0.5 flex h-1.5 gap-0.5">
                    {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                      <span key={i} className="h-1.5 w-1.5 rounded-full bg-electric-500" />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
          {techs.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 text-sm">
              <span className="text-slate-500">Staff:</span>
              {["", ...techs].map((t) => (
                <button key={t || "all"} type="button" onClick={() => setTech(t)} className={cx("rounded-full border px-3 py-1.5", tech === t ? "border-electric-400 bg-electric-100 text-ink" : "border-slate-300 text-slate-600")}>
                  {t || "Everyone"}
                </button>
              ))}
            </div>
          )}
        </Card>
        <Card title={selected === today ? "Today" : fmtDate(selected)} action={<Link href={`/jobs/new/?date=${selected}`} className="text-sm font-semibold text-electric-600">+ Add</Link>}>
          {dayJobs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Nothing booked for this day.</p>
          ) : (
            <ul className="space-y-2">
              {dayJobs.map((j) => (
                <ScheduleRow key={j.id} job={j} client={cust.get(j.customer_id)} today={today} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
