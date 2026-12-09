"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, EmptyState, LinkButton, LoadingList, PageHeader, SearchBox } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { useAll } from "@/lib/hooks";
import { fmtDate } from "@/lib/format";
import { isActiveJob } from "@/lib/insights";
import type { Customer, Job } from "@/lib/types";

interface Site {
  key: string;
  address: string;
  customer?: Customer;
  jobs: Job[];
  access?: string;
}

const norm = (a: string) => a.toLowerCase().replace(/\s+/g, " ").replace(/[.,]/g, "").trim();

/** Every place work happens: client addresses plus the site address on each work order. */
export default function SitesPage() {
  const customers = useAll<Customer>("customers");
  const jobs = useAll<Job>("jobs");
  const [q, setQ] = useState("");
  const sites = useMemo(() => {
    if (!customers || !jobs) return null;
    const map = new Map<string, Site>();
    const add = (address: string | undefined, customer: Customer | undefined, job?: Job) => {
      if (!address?.trim()) return;
      const key = `${customer?.id || ""}|${norm(address)}`;
      const s = map.get(key) || { key, address: address.trim(), customer, jobs: [], access: customer?.site_access };
      if (job) s.jobs.push(job);
      map.set(key, s);
    };
    const byId = new Map(customers.map((c) => [c.id, c]));
    for (const c of customers) add(c.physical_address, c);
    for (const j of jobs) add(j.site_address || byId.get(j.customer_id)?.physical_address, byId.get(j.customer_id), j);
    return [...map.values()].sort((a, b) => b.jobs.length - a.jobs.length || a.address.localeCompare(b.address));
  }, [customers, jobs]);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (sites || []).filter((s) => terms.every((t) => `${s.address} ${s.customer?.name || ""}`.toLowerCase().includes(t)));

  return (
    <div>
      <PageHeader title="Sites & Locations" subtitle={sites ? `${sites.length} location${sites.length === 1 ? "" : "s"} from your clients and work orders` : undefined} />
      <SearchBox value={q} onChange={setQ} placeholder="Search address or client…" />
      {!sites ? (
        <LoadingList />
      ) : shown.length === 0 ? (
        <EmptyState icon="map" title={sites.length ? "No matching sites" : "No sites yet"} action={!sites.length && <LinkButton href="/customers/new/" icon="plus">Add a client</LinkButton>}>
          Sites come from each client&apos;s physical address and the site address on work orders.
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((s) => {
            const open = s.jobs.filter(isActiveJob);
            const last = s.jobs.map((j) => j.completion_date || j.scheduled_date || j.date_received).filter(Boolean).sort().pop();
            return (
              <div key={s.key} className="card p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-electric-50 text-electric-600">
                    <Icon name="map" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-line font-semibold leading-snug text-ink">{s.address}</p>
                    {s.customer && (
                      <Link href={`/customers/view/?id=${s.customer.id}`} className="text-sm text-electric-600">
                        {s.customer.name}
                      </Link>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <Badge color="gray">{s.jobs.length} work order{s.jobs.length === 1 ? "" : "s"}</Badge>
                  {open.length > 0 && <Badge color="amber">{open.length} open</Badge>}
                  {last && <Badge color="gray">Last: {fmtDate(last)}</Badge>}
                </div>
                {s.access && <p className="mt-2 text-xs text-slate-500">Access: {s.access}</p>}
                <div className="mt-4 flex gap-2">
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address.replace(/\n/g, ", "))}`}
                    target="_blank"
                    rel="noreferrer"
                    className="press inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-3.5 py-2 text-sm font-semibold text-ink hover:bg-slate-200"
                  >
                    <Icon name="map" className="h-4 w-4" /> Directions
                  </a>
                  <Link
                    href={`/jobs/new/?${s.customer ? `customerId=${s.customer.id}` : ""}`}
                    className="press inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-3.5 py-2 text-sm font-semibold text-ink hover:bg-slate-200"
                  >
                    <Icon name="plus" className="h-4 w-4" /> Work order
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
