"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Chips, cx, EmptyState, LinkButton, LoadingList, Money, PageHeader } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { useSession } from "@/components/AppShell";
import { useBizData, useSettings } from "@/lib/hooks";
import { can } from "@/lib/auth";
import { jobCosting, jobProfit, jobValue } from "@/lib/calc";
import { fmtDate, money } from "@/lib/format";
import { isActiveJob } from "@/lib/insights";

// Where a job is in its life cycle, for the progress bar.
const STAGES = [
  { label: "Request", statuses: ["New Request", "Site Inspection Required"] },
  { label: "Quoted", statuses: ["Quotation Pending", "Awaiting Customer Approval"] },
  { label: "Approved", statuses: ["Approved", "Scheduled"] },
  { label: "On site", statuses: ["In Progress", "Awaiting Materials", "Awaiting Inspection"] },
  { label: "Done", statuses: ["Completed", "Invoiced", "Paid"] },
];
const stageOf = (status: string) => Math.max(0, STAGES.findIndex((s) => s.statuses.includes(status)));

type View = "active" | "done" | "all";

/** Projects = work orders tracked from request to payment, with their money. */
export default function ProjectsPage() {
  const data = useBizData();
  const s = useSettings();
  const { session } = useSession();
  const finance = can(session?.role, "finance");
  const [view, setView] = useState<View>("active");
  const rows = useMemo(() => {
    if (!data) return null;
    const cust = new Map(data.customers.map((c) => [c.id, c.name]));
    return data.jobs
      .filter((j) => j.status !== "Cancelled")
      .map((j) => {
        const costing = jobCosting(j, data.expenses, s.vat_registered);
        const value = jobValue(j, data.invoices, data.quotes, costing);
        return { j, client: cust.get(j.customer_id) || "", value: value.value, source: value.source, profit: jobProfit(value.value, costing), cost: costing.labourCost + costing.materialsCost + costing.expenses };
      })
      .sort((a, b) => b.j.updated_at.localeCompare(a.j.updated_at));
  }, [data, s.vat_registered]);
  const shown = (rows || []).filter((r) => (view === "all" ? true : view === "active" ? isActiveJob(r.j) : !isActiveJob(r.j)));
  const activeValue = (rows || []).filter((r) => isActiveJob(r.j)).reduce((a, r) => a + r.value, 0);

  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle={rows && finance ? `${rows.filter((r) => isActiveJob(r.j)).length} active · ${money(activeValue)} in progress` : "Work from request to payment"}
        actions={<LinkButton href="/jobs/new/" icon="plus">New</LinkButton>}
      />
      <Chips
        value={view}
        onChange={setView}
        options={[
          { value: "active", label: "Active", count: rows?.filter((r) => isActiveJob(r.j)).length },
          { value: "done", label: "Finished", count: rows?.filter((r) => !isActiveJob(r.j)).length },
          { value: "all", label: "All", count: rows?.length },
        ]}
      />
      {!rows ? (
        <LoadingList />
      ) : shown.length === 0 ? (
        <EmptyState icon="layers" title={view === "active" ? "No active projects" : "Nothing here yet"} action={<LinkButton href="/jobs/new/" icon="plus">Create work order</LinkButton>}>
          Every work order is tracked here as a project, from the first request through quotation, the work on site and payment.
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map(({ j, client, value, profit, cost }) => {
            const stage = stageOf(j.status);
            return (
              <Link key={j.id} href={`/jobs/view/?id=${j.id}`} className="card press block p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{j.job_number} · {j.job_type}</p>
                    <p className="truncate text-[16px] font-semibold text-ink">{j.title}</p>
                    <p className="truncate text-sm text-slate-500">{client}</p>
                  </div>
                  <Badge>{j.status}</Badge>
                </div>
                <div className="mt-4">
                  <div className="flex gap-1">
                    {STAGES.map((st, i) => (
                      <span key={st.label} className={cx("h-1.5 flex-1 rounded-full", i <= stage ? "bg-electric-500" : "bg-slate-200")} />
                    ))}
                  </div>
                  <div className="mt-1.5 flex justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {STAGES.map((st, i) => (
                      <span key={st.label} className={i === stage ? "text-electric-600" : ""}>
                        {st.label}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  {finance ? (
                    <>
                      <div>
                        <p className="text-slate-500">Value</p>
                        <Money cents={value} className="font-semibold text-ink" />
                      </div>
                      <div>
                        <p className="text-slate-500">Costs</p>
                        <Money cents={cost} className="font-semibold text-ink" />
                      </div>
                      <div>
                        <p className="text-slate-500">Profit</p>
                        <Money cents={profit} className={cx("font-semibold", profit >= 0 ? "text-emerald-700" : "text-red-600")} />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="col-span-2">
                        <p className="text-slate-500">Technician</p>
                        <p className="font-semibold text-ink">{j.technician || "Not assigned"}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Hours</p>
                        <p className="font-semibold text-ink">{j.labour_hours || 0}</p>
                      </div>
                    </>
                  )}
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                  <Icon name="calendar" className="h-3.5 w-3.5" />
                  {j.scheduled_date ? `Booked ${fmtDate(j.scheduled_date)}${j.scheduled_time ? ` ${j.scheduled_time}` : ""}` : `Received ${fmtDate(j.date_received)}`}
                  {j.technician && finance ? ` · ${j.technician}` : ""}
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
