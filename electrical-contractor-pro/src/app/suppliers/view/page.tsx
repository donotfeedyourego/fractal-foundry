"use client";
import { useMemo } from "react";
import { Card, EmptyState, KV, LinkButton, List, ListRow, Money, PageHeader } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { NotFound, Page } from "@/components/Page";
import { useAll, useParam, useRecord } from "@/lib/hooks";
import { fmtDate } from "@/lib/format";
import { emailLink } from "@/lib/files";
import type { Expense, Supplier } from "@/lib/types";

const key = (s: string | undefined) => (s || "").trim().toLowerCase();

function Inner() {
  const id = useParam("id");
  const s = useRecord<Supplier>("suppliers", id);
  const expenses = useAll<Expense>("expenses");
  const mine = useMemo(() => (s ? (expenses || []).filter((e) => key(e.supplier) === key(s.name)).sort((a, b) => b.date.localeCompare(a.date)) : []), [expenses, s]);
  if (s === null) return <NotFound what="Supplier" />;
  if (!s) return null;
  const year = new Date().getFullYear().toString();
  const total = mine.reduce((a, e) => a + e.amount, 0);
  const thisYear = mine.filter((e) => e.date.startsWith(year)).reduce((a, e) => a + e.amount, 0);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={s.name} subtitle={s.category} back="/suppliers/" actions={<LinkButton href={`/suppliers/edit/?id=${s.id}`} variant="secondary" icon="edit">Edit</LinkButton>} />
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-xs text-slate-500">Total spent</p>
          <Money cents={total} className="mt-1 block text-2xl font-semibold text-ink" />
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Spent in {year}</p>
          <Money cents={thisYear} className="mt-1 block text-2xl font-semibold text-ink" />
        </Card>
      </div>
      <Card title="Details">
        <dl className="divide-y divide-slate-100">
          <KV label="Contact">{s.contact_person}</KV>
          <KV label="Phone">{s.phone && <a href={`tel:${s.phone}`} className="text-electric-600">{s.phone}</a>}</KV>
          <KV label="Email">{s.email && <a href={emailLink(s.email, "", "")} className="text-electric-600">{s.email}</a>}</KV>
          <KV label="Account no.">{s.account_number}</KV>
          <KV label="Address">{s.address}</KV>
          <KV label="Notes">{s.notes}</KV>
        </dl>
      </Card>
      <div className="flex items-center justify-between px-1">
        <h2 className="eyebrow">Purchases ({mine.length})</h2>
        <LinkButton href={`/expenses/edit/?supplier=${encodeURIComponent(s.name)}`} variant="ghost" icon="plus">Record purchase</LinkButton>
      </div>
      {mine.length === 0 ? (
        <EmptyState icon="wallet" title="No purchases recorded">
          Expenses whose supplier is &ldquo;{s.name}&rdquo; are listed here.
        </EmptyState>
      ) : (
        <List>
          {mine.map((e) => (
            <ListRow key={e.id} href={`/expenses/edit/?id=${e.id}`} title={e.description || e.category} subtitle={`${fmtDate(e.date)} · ${e.category}`} right={<Money cents={e.amount} className="font-semibold text-ink" />} />
          ))}
        </List>
      )}
      <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
        <Icon name="help" className="h-3.5 w-3.5" /> Purchases are matched by the supplier name typed on each expense.
      </p>
    </div>
  );
}
export default function SupplierViewPage() {
  return (
    <Page>
      <Inner />
    </Page>
  );
}
