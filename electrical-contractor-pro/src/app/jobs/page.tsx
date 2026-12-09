"use client";
import { ExcelButton } from "@/components/ExcelButton";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Chips, EmptyState, LinkButton, List, ListRow, PageHeader, SearchBox } from "@/components/ui";
import { Page } from "@/components/Page";
import { useAll, useToday } from "@/lib/hooks";
import { addDays, fmtDate } from "@/lib/format";
import { JOB_STATUSES, type Customer, type Job, type Vehicle } from "@/lib/types";

const FILTERS: { value: string; label: string; test: (j: Job, today: string) => boolean }[] = [
  { value: "active", label: "Active", test: (j) => !["Completed", "Invoiced", "Paid", "Cancelled"].includes(j.status) },
  { value: "today", label: "Today", test: (j, t) => j.scheduled_date === t },
  { value: "week", label: "Next 7 days", test: (j, t) => !!j.scheduled_date && j.scheduled_date >= t && j.scheduled_date <= addDays(t, 7) },
  { value: "requests", label: "Requests", test: (j) => ["New Request", "Site Inspection Required"].includes(j.status) },
  { value: "maintenance", label: "Maintenance", test: (j) => j.job_type === "Maintenance" && !["Cancelled", "Paid"].includes(j.status) },
  { value: "done", label: "Done", test: (j) => ["Completed", "Invoiced", "Paid"].includes(j.status) },
  { value: "all", label: "All", test: () => true },
  ...JOB_STATUSES.map((s) => ({ value: s, label: s, test: (j: Job) => j.status === s })),
];

function Inner() {
  const params = useSearchParams();
  const router = useRouter();
  const today = useToday();
  const jobs = useAll<Job>("jobs");
  const customers = useAll<Customer>("customers") || [];
  const vehicles = useAll<Vehicle>("vehicles") || [];
  const [q, setQ] = useState("");
  const filter = params.get("status") || "active";
  const f = FILTERS.find((x) => x.value === filter) || FILTERS[0];
  const cust = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const veh = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const list = (jobs || [])
    .filter((j) => f.test(j, today))
    .filter((j) => {
      if (!q) return true;
      const c = cust.get(j.customer_id);
      const v = j.vehicle_id ? veh.get(j.vehicle_id) : undefined;
      return `${j.job_number} ${j.title} ${j.description || ""} ${c?.name || ""} ${j.site_address || ""} ${v?.registration || ""} ${v?.fleet_number || ""} ${j.po_number || ""}`
        .toLowerCase()
        .includes(q.toLowerCase());
    })
    .sort((a, b) => {
      const ka = a.scheduled_date || "9999";
      const kb = b.scheduled_date || "9999";
      if (filter === "done" || filter === "all") return (b.completion_date || b.date_received).localeCompare(a.completion_date || a.date_received);
      return ka === kb ? b.date_received.localeCompare(a.date_received) : ka.localeCompare(kb);
    });

  const primary = FILTERS.slice(0, 7);
  const options = primary.some((p) => p.value === filter) ? primary : [...primary, f];

  return (
    <div>
      <PageHeader title="Jobs" actions={<><ExcelButton kind="jobs" /><LinkButton href="/jobs/new/" icon="plus">New</LinkButton></>} />
      <SearchBox value={q} onChange={setQ} placeholder="Search job no., customer, address, bus reg…" />
      <Chips
        value={f.value}
        onChange={(v) => router.replace(`/jobs/?status=${encodeURIComponent(v)}`)}
        options={options.map((o) => ({ value: o.value, label: o.label, count: (jobs || []).filter((j) => o.test(j, today)).length }))}
      />
      {jobs && list.length === 0 ? (
        <EmptyState icon="jobs" title={jobs.length ? "No jobs in this view" : "No jobs yet"} action={<LinkButton href="/jobs/new/" icon="plus">New job</LinkButton>}>
          Record call-outs, installations, repairs and bus work here.
        </EmptyState>
      ) : (
        <List>
          {list.map((j) => {
            const v = j.vehicle_id ? veh.get(j.vehicle_id) : undefined;
            const overdue = j.scheduled_date && j.scheduled_date < today && !["Completed", "Invoiced", "Paid", "Cancelled"].includes(j.status);
            return (
              <ListRow
                key={j.id}
                href={`/jobs/view/?id=${j.id}`}
                title={j.title}
                subtitle={[j.job_number, cust.get(j.customer_id)?.name, v?.registration, j.scheduled_date ? `${fmtDate(j.scheduled_date)}${j.scheduled_time ? " " + j.scheduled_time : ""}` : "Not scheduled"]
                  .filter(Boolean)
                  .join(" · ")}
                right={
                  <div className="flex flex-col items-end gap-1">
                    <Badge>{j.status}</Badge>
                    {overdue && <span className="text-[11px] font-semibold text-red-600">Past schedule</span>}
                  </div>
                }
              />
            );
          })}
        </List>
      )}
    </div>
  );
}
export default function JobsPage() {
  return <Page><Inner /></Page>;
}
