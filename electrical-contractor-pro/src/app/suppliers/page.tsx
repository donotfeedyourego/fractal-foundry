"use client";
import { useMemo, useState } from "react";
import { EmptyState, List, ListRow, LinkButton, LoadingList, Money, PageHeader, SearchBox } from "@/components/ui";
import { useAll } from "@/lib/hooks";
import type { Expense, Supplier } from "@/lib/types";

const supplierKey = (s: string | undefined) => (s || "").trim().toLowerCase();

export default function SuppliersPage() {
  const suppliers = useAll<Supplier>("suppliers");
  const expenses = useAll<Expense>("expenses");
  const [q, setQ] = useState("");
  const spend = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of expenses || []) m.set(supplierKey(e.supplier), (m.get(supplierKey(e.supplier)) || 0) + e.amount);
    return m;
  }, [expenses]);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (suppliers || [])
    .filter((s) => terms.every((t) => `${s.name} ${s.category || ""} ${s.contact_person || ""}`.toLowerCase().includes(t)))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div>
      <PageHeader title="Suppliers" subtitle="Wholesalers, merchants and subcontractors you buy from" actions={<LinkButton href="/suppliers/edit/" icon="plus">New</LinkButton>} />
      <SearchBox value={q} onChange={setQ} placeholder="Search suppliers…" />
      {!suppliers ? (
        <LoadingList />
      ) : shown.length === 0 ? (
        <EmptyState icon="truck" title={suppliers.length ? "No matching suppliers" : "No suppliers yet"} action={!suppliers.length && <LinkButton href="/suppliers/edit/" icon="plus">Add supplier</LinkButton>}>
          Keep contact and account details for the places you buy materials. Expenses recorded against a supplier add up here.
        </EmptyState>
      ) : (
        <List>
          {shown.map((s) => (
            <ListRow
              key={s.id}
              href={`/suppliers/view/?id=${s.id}`}
              title={s.name}
              subtitle={[s.category, s.contact_person, s.phone].filter(Boolean).join(" · ") || "No contact details"}
              right={
                <div>
                  <Money cents={spend.get(supplierKey(s.name)) || 0} className="text-sm font-semibold text-ink" />
                  <div className="text-xs text-slate-500">spent</div>
                </div>
              }
            />
          ))}
        </List>
      )}
    </div>
  );
}
