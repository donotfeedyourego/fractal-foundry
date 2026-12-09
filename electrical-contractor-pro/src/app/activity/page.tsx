"use client";
import { useMemo, useState } from "react";
import { Chips, EmptyState, LoadingList, PageHeader } from "@/components/ui";
import { ActivityList } from "@/components/Feed";
import { useBizData } from "@/lib/hooks";
import { buildActivity, type ActivityEvent } from "@/lib/insights";
import { fmtDate } from "@/lib/format";

type Filter = "all" | ActivityEvent["kind"];
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "quote", label: "Quotations" },
  { value: "invoice", label: "Invoices" },
  { value: "payment", label: "Payments" },
  { value: "client", label: "Clients" },
  { value: "job", label: "Work orders" },
  { value: "expense", label: "Expenses" },
  { value: "message", label: "Messages" },
];

export default function ActivityPage() {
  const data = useBizData();
  const [filter, setFilter] = useState<Filter>("all");
  const events = useMemo(() => (data ? buildActivity(data) : null), [data]);
  const shown = (events || []).filter((e) => filter === "all" || e.kind === filter);
  const days = useMemo(() => {
    const m = new Map<string, ActivityEvent[]>();
    for (const e of shown.slice(0, 300)) {
      const day = e.at.slice(0, 10);
      m.set(day, [...(m.get(day) || []), e]);
    }
    return [...m.entries()];
  }, [shown]);
  return (
    <div>
      <PageHeader title="Activity" subtitle="Everything that has happened in the business, newest first" />
      <Chips
        value={filter}
        onChange={setFilter}
        options={FILTERS.map((f) => ({ ...f, count: events ? (f.value === "all" ? events.length : events.filter((e) => e.kind === f.value).length) : undefined }))}
      />
      {!events ? (
        <LoadingList />
      ) : shown.length === 0 ? (
        <EmptyState icon="activity" title="No activity yet">
          Quotations, invoices, payments, new clients, work orders, expenses and messages appear here as soon as they are added.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {days.map(([day, list]) => (
            <section key={day}>
              <h2 className="eyebrow mb-2 px-2">{fmtDate(day)}</h2>
              <div className="card p-2">
                <ActivityList events={list} />
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
