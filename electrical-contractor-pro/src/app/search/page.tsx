"use client";
import { useEffect, useMemo, useState } from "react";
import { LITE } from "@/lib/deploy";
import { Badge, EmptyState, List, ListRow, PageHeader, SearchBox } from "@/components/ui";
import { useAll, useToday } from "@/lib/hooks";
import { docTotals, invoiceStatus, quoteStatus } from "@/lib/calc";
import { fmtDate, money } from "@/lib/format";
import type { Customer, DocumentRecord, Expense, Invoice, Job, Payment, Quote, Vehicle } from "@/lib/types";

interface Hit {
  key: string;
  kind: string;
  href: string;
  title: string;
  subtitle: string;
  badge?: string;
  date: string;
}

export default function SearchPage() {
  const today = useToday();
  const customers = useAll<Customer>("customers") || [];
  const jobs = useAll<Job>("jobs") || [];
  const quotes = useAll<Quote>("quotes") || [];
  const invoices = useAll<Invoice>("invoices") || [];
  const payments = useAll<Payment>("payments") || [];
  const vehicles = useAll<Vehicle>("vehicles") || [];
  const docs = useAll<DocumentRecord>("documents") || [];
  const expenses = useAll<Expense>("expenses") || [];
  const [q, setQ] = useState("");
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("q");
    if (initial) setQ(initial);
  }, []);
  const cust = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const hits = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const match = (...fields: (string | undefined | null)[]) => {
      const hay = fields.filter(Boolean).join(" ").toLowerCase();
      return terms.every((t) => hay.includes(t));
    };
    const out: Hit[] = [];
    for (const c of customers)
      if (match(c.name, c.ref_no, c.contact_person, c.phone, c.email, c.physical_address, c.notes, c.principal, c.facilities_manager, c.fleet_manager))
        out.push({ key: c.id, kind: "Customer", href: `/customers/view/?id=${c.id}`, title: c.name, subtitle: [c.ref_no, c.phone].filter(Boolean).join(" · "), date: c.created_at });
    for (const j of jobs) {
      const c = cust.get(j.customer_id);
      if (match(j.job_number, j.title, j.description, j.site_address, j.po_number, j.technician_notes, j.fault_reported, j.technician, c?.name))
        out.push({ key: j.id, kind: "Job", href: `/jobs/view/?id=${j.id}`, title: `${j.job_number} · ${j.title}`, subtitle: `${c?.name || ""} · ${fmtDate(j.scheduled_date || j.date_received)}`, badge: j.status, date: j.date_received });
    }
    for (const x of quotes) {
      const c = cust.get(x.customer_id);
      if (match(x.quote_number, x.description, x.po_number, c?.name, ...x.lines.map((l) => l.description)))
        out.push({ key: x.id, kind: "Quote", href: `/quotes/view/?id=${x.id}`, title: `${x.quote_number} · ${c?.name || ""}`, subtitle: `${fmtDate(x.issue_date)} · ${money(docTotals(x).total)}`, badge: quoteStatus(x, today), date: x.issue_date });
    }
    for (const x of invoices) {
      const c = cust.get(x.customer_id);
      if (match(x.invoice_number, x.description, x.po_number, c?.name, ...x.lines.map((l) => l.description)))
        out.push({ key: x.id, kind: "Invoice", href: `/invoices/view/?id=${x.id}`, title: `${x.invoice_number} · ${c?.name || ""}`, subtitle: `${fmtDate(x.issue_date)} · ${money(docTotals(x).total)}`, badge: invoiceStatus(x, payments, today), date: x.issue_date });
    }
    for (const v of vehicles)
      if (match(v.registration, v.fleet_number, v.make, v.model, v.vin, cust.get(v.customer_id)?.name))
        out.push({ key: v.id, kind: "Vehicle", href: `/vehicles/view/?id=${v.id}`, title: `${v.registration}${v.fleet_number ? ` · Fleet ${v.fleet_number}` : ""}`, subtitle: `${[v.make, v.model].filter(Boolean).join(" ")} · ${cust.get(v.customer_id)?.name || ""}`, date: v.created_at });
    for (const d of docs)
      if (match(d.title, d.category, d.notes, d.issued_by, d.customer_id ? cust.get(d.customer_id)?.name : ""))
        out.push({ key: d.id, kind: "Document", href: `/documents/edit/?id=${d.id}`, title: d.title, subtitle: d.category, date: d.issue_date || d.created_at });
    for (const e of expenses)
      if (match(e.description, e.supplier, e.category, e.notes))
        out.push({ key: e.id, kind: "Expense", href: `/expenses/edit/?id=${e.id}`, title: e.description, subtitle: `${fmtDate(e.date)} · ${e.supplier || e.category} · ${money(e.amount)}`, date: e.date });
    return out
      .filter((h) => !LITE || ["Customer", "Quote", "Invoice"].includes(h.kind))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 100);
  }, [q, customers, jobs, quotes, invoices, payments, vehicles, docs, expenses, cust, today]);

  return (
    <div>
      <PageHeader title="Search" back />
      <SearchBox value={q} onChange={setQ} placeholder={LITE ? "Client, quote no., invoice no., PO…" : "Customer, job no., invoice, bus reg, document…"} />
      {q && hits.length === 0 ? (
        <EmptyState icon="search" title="Nothing found">Try fewer or different words.</EmptyState>
      ) : (
        hits.length > 0 && (
          <List>
            {hits.map((h) => (
              <ListRow key={h.kind + h.key} href={h.href} title={h.title} subtitle={h.subtitle} badge={<Badge color="gray">{h.kind}</Badge>} right={h.badge ? <Badge>{h.badge}</Badge> : undefined} />
            ))}
          </List>
        )
      )}
    </div>
  );
}
