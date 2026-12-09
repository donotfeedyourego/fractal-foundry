"use client";
import { ExcelButton } from "@/components/ExcelButton";
import { LITE } from "@/lib/deploy";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Chips, EmptyState, LinkButton, List, ListRow, PageHeader, SearchBox } from "@/components/ui";
import { Page } from "@/components/Page";
import { useAll, useToday } from "@/lib/hooks";
import { docTotals, invoiceBalance, invoiceStatus } from "@/lib/calc";
import { fmtDate, money } from "@/lib/format";
import { INVOICE_STATUSES, type Customer, type Invoice, type Payment } from "@/lib/types";

function Inner() {
  const params = useSearchParams();
  const router = useRouter();
  const today = useToday();
  const invoices = useAll<Invoice>("invoices");
  const payments = useAll<Payment>("payments") || [];
  const customers = useAll<Customer>("customers") || [];
  const cust = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const [q, setQ] = useState("");
  const filter = params.get("status") || "all";
  const rows = (invoices || []).map((x) => ({ x, st: invoiceStatus(x, payments, today), bal: invoiceBalance(x, payments) }));
  const test = (r: (typeof rows)[number], f: string) => f === "all" || (f === "open" ? r.bal > 0 : r.st === f);
  const list = rows
    .filter((r) => test(r, filter))
    .filter((r) => `${r.x.invoice_number} ${cust.get(r.x.customer_id)?.name || ""} ${r.x.description || ""} ${r.x.po_number || ""}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.x.issue_date.localeCompare(a.x.issue_date) || b.x.invoice_number.localeCompare(a.x.invoice_number));
  const totalBal = list.reduce((s, r) => s + r.bal, 0);
  const opts = ["all", "open", ...INVOICE_STATUSES].map((v) => ({ value: v, label: v === "all" ? "All" : v === "open" ? "Outstanding" : v, count: rows.filter((r) => test(r, v)).length }));
  return (
    <div>
      <PageHeader title="Invoices" back="/finance/" subtitle={totalBal ? `${money(totalBal)} outstanding in this view` : undefined} actions={<>{!LITE && <ExcelButton kind="invoices" />}<LinkButton href="/invoices/edit/" icon="plus">New</LinkButton></>} />
      <SearchBox value={q} onChange={setQ} placeholder="Search invoice no., customer, PO…" />
      <Chips value={filter} onChange={(v) => router.replace(`/invoices/?status=${encodeURIComponent(v)}`)} options={opts} />
      {invoices && list.length === 0 ? (
        <EmptyState icon="receipt" title="No invoices here" action={<LinkButton href="/invoices/edit/" icon="plus">New invoice</LinkButton>} />
      ) : (
        <List>
          {list.map(({ x, st, bal }) => (
            <ListRow
              key={x.id}
              href={`/invoices/view/?id=${x.id}`}
              title={`${x.invoice_number} · ${cust.get(x.customer_id)?.name || ""}`}
              subtitle={`${fmtDate(x.issue_date)} · due ${fmtDate(x.due_date)}`}
              right={
                <>
                  <div className="tabular font-semibold">{money(docTotals(x).total)}</div>
                  {bal > 0 && st !== "Unpaid" && <div className="tabular text-xs text-amber-700">{money(bal)} due</div>}
                  <Badge>{st}</Badge>
                </>
              }
            />
          ))}
        </List>
      )}
    </div>
  );
}
export default function InvoicesPage() {
  return <Page><Inner /></Page>;
}
