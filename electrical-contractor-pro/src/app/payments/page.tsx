"use client";
import { ExcelButton } from "@/components/ExcelButton";
import { useMemo, useState } from "react";
import { EmptyState, List, ListRow, PageHeader, TextInput } from "@/components/ui";
import { useAll, useToday } from "@/lib/hooks";
import { fmtDate, fmtMonth, money } from "@/lib/format";
import type { Customer, Invoice, Payment } from "@/lib/types";

export default function PaymentsPage() {
  const today = useToday();
  const payments = useAll<Payment>("payments");
  const invoices = useAll<Invoice>("invoices") || [];
  const customers = useAll<Customer>("customers") || [];
  const inv = useMemo(() => new Map(invoices.map((i) => [i.id, i])), [invoices]);
  const cust = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const list = (payments || []).filter((p) => !month || p.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div>
      <PageHeader title="Payments received" back="/finance/" subtitle={`${money(list.reduce((s, p) => s + p.amount, 0))} in ${month ? fmtMonth(month) : "total"}`} actions={<ExcelButton kind="payments" />} />
      <TextInput type="month" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} className="mb-3" />
      {payments && list.length === 0 ? (
        <EmptyState icon="check" title="No payments in this period" />
      ) : (
        <List>
          {list.map((p) => (
            <ListRow
              key={p.id}
              href={`/invoices/view/?id=${p.invoice_id}`}
              title={cust.get(p.customer_id)?.name || "—"}
              subtitle={`${fmtDate(p.date)} · ${inv.get(p.invoice_id)?.invoice_number || ""} · ${p.kind} · ${p.method}${p.reference ? " · " + p.reference : ""}`}
              right={<span className="tabular font-semibold text-emerald-700">{money(p.amount)}</span>}
            />
          ))}
        </List>
      )}
    </div>
  );
}
