"use client";
import { ExcelButton } from "@/components/ExcelButton";
import { useMemo, useState } from "react";
import { LITE } from "@/lib/deploy";
import { Badge, Chips, EmptyState, LinkButton, List, ListRow, PageHeader, SearchBox } from "@/components/ui";
import { useAll, useToday } from "@/lib/hooks";
import { invoiceBalance } from "@/lib/calc";
import { money } from "@/lib/format";
import { CUSTOMER_CATEGORIES, type Customer, type Invoice, type Job, type Payment } from "@/lib/types";

export default function CustomersPage() {
  const customers = useAll<Customer>("customers");
  const jobs = useAll<Job>("jobs") || [];
  const invoices = useAll<Invoice>("invoices") || [];
  const payments = useAll<Payment>("payments") || [];
  useToday();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");

  const rows = useMemo(() => {
    const list = (customers || [])
      .filter((c) => cat === "all" || c.category === cat)
      .filter((c) => `${c.name} ${c.contact_person || ""} ${c.phone || ""} ${c.email || ""} ${c.ref_no}`.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => a.name.localeCompare(b.name));
    return list.map((c) => ({
      c,
      jobs: jobs.filter((j) => j.customer_id === c.id).length,
      owing: invoices.filter((i) => i.customer_id === c.id).reduce((s, i) => s + invoiceBalance(i, payments), 0),
    }));
  }, [customers, jobs, invoices, payments, q, cat]);

  const counts = (v: string) => (customers || []).filter((c) => v === "all" || c.category === v).length;

  return (
    <div>
      <PageHeader title="Customers" actions={<>{!LITE && <ExcelButton kind="clients" />}<LinkButton href="/customers/new/" icon="plus">New</LinkButton></>} />
      <SearchBox value={q} onChange={setQ} placeholder="Search name, contact, phone, ref…" />
      <Chips
        value={cat}
        onChange={setCat}
        options={[{ value: "all", label: "All", count: counts("all") }, ...CUSTOMER_CATEGORIES.map((c) => ({ value: c.value, label: c.label, count: counts(c.value) }))]}
      />
      {customers && rows.length === 0 ? (
        <EmptyState icon="users" title={customers.length ? "No matching customers" : "No customers yet"} action={<LinkButton href="/customers/new/" icon="plus">Add customer</LinkButton>}>
          Schools, bus companies, homeowners and businesses you work for.
        </EmptyState>
      ) : (
        <List>
          {rows.map(({ c, jobs, owing }) => (
            <ListRow
              key={c.id}
              href={`/customers/view/?id=${c.id}`}
              title={c.name}
              badge={<Badge color="gray">{CUSTOMER_CATEGORIES.find((x) => x.value === c.category)?.label.split(" ")[0]}</Badge>}
              subtitle={[c.ref_no, c.contact_person, c.phone].filter(Boolean).join(" · ")}
              right={
                <div className="text-xs text-slate-500">
                  {!LITE && <div>{jobs} job{jobs === 1 ? "" : "s"}</div>}
                  {owing > 0 && <div className="tabular font-semibold text-amber-700">{money(owing)} due</div>}
                </div>
              }
            />
          ))}
        </List>
      )}
    </div>
  );
}
