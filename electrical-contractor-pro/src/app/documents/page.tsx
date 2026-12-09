"use client";
import { useMemo, useState } from "react";
import { Badge, Chips, EmptyState, LinkButton, List, ListRow, PageHeader, SearchBox } from "@/components/ui";
import { useAll, useToday } from "@/lib/hooks";
import { addDays, fmtDate } from "@/lib/format";
import type { Customer, DocumentRecord } from "@/lib/types";

export default function DocumentsPage() {
  const today = useToday();
  const docs = useAll<DocumentRecord>("documents");
  const customers = useAll<Customer>("customers") || [];
  const cust = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const [q, setQ] = useState("");
  const [f, setF] = useState("all");
  const expiry = (d: DocumentRecord) => (!d.expiry_date ? null : d.expiry_date < today ? "Expired" : d.expiry_date <= addDays(today, 30) ? "Expiring soon" : null);
  const list = (docs || [])
    .filter((d) => f === "all" || (f === "expiring" ? !!expiry(d) : d.category === f))
    .filter((d) => `${d.title} ${d.category} ${d.notes || ""} ${d.issued_by || ""} ${d.customer_id ? cust.get(d.customer_id)?.name : ""}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.issue_date || b.created_at).localeCompare(a.issue_date || a.created_at));
  const cats = Array.from(new Set((docs || []).map((d) => d.category)));
  return (
    <div>
      <PageHeader title="Documents" back="/more/" actions={<LinkButton href="/documents/edit/" icon="plus">Upload</LinkButton>} />
      <SearchBox value={q} onChange={setQ} placeholder="Search documents…" />
      <Chips
        value={f}
        onChange={setF}
        options={[
          { value: "all", label: "All", count: docs?.length || 0 },
          { value: "expiring", label: "Expiring / expired", count: (docs || []).filter((d) => expiry(d)).length },
          ...cats.map((c) => ({ value: c, label: c })),
        ]}
      />
      {docs && list.length === 0 ? (
        <EmptyState icon="shield" title="No documents" action={<LinkButton href="/documents/edit/" icon="plus">Upload document</LinkButton>}>
          Store CoCs, insurance, registrations, qualifications, POs and supplier invoices, with expiry reminders.
        </EmptyState>
      ) : (
        <List>
          {list.map((d) => {
            const e = expiry(d);
            return (
              <ListRow
                key={d.id}
                href={`/documents/edit/?id=${d.id}`}
                title={d.title}
                subtitle={[d.category, d.customer_id && cust.get(d.customer_id)?.name, d.expiry_date && `expires ${fmtDate(d.expiry_date)}`].filter(Boolean).join(" · ")}
                right={e ? <Badge color={e === "Expired" ? "red" : "amber"}>{e}</Badge> : undefined}
              />
            );
          })}
        </List>
      )}
    </div>
  );
}
