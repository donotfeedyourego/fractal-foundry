"use client";
import { ExcelButton } from "@/components/ExcelButton";
import { LITE } from "@/lib/deploy";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Chips, EmptyState, LinkButton, List, ListRow, PageHeader, SearchBox } from "@/components/ui";
import { Page } from "@/components/Page";
import { useAll, useToday } from "@/lib/hooks";
import { docTotals, quoteStatus } from "@/lib/calc";
import { fmtDate, money } from "@/lib/format";
import { QUOTE_STATUSES, type Customer, type Quote } from "@/lib/types";

function Inner() {
  const params = useSearchParams();
  const router = useRouter();
  const today = useToday();
  const quotes = useAll<Quote>("quotes");
  const customers = useAll<Customer>("customers") || [];
  const cust = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const [q, setQ] = useState("");
  const filter = params.get("status") || "all";
  const rows = (quotes || []).map((x) => ({ x, st: quoteStatus(x, today) }));
  const test = (st: string, f: string) => f === "all" || (f === "pending" ? ["Draft", "Sent", "Viewed"].includes(st) : st === f);
  const list = rows
    .filter((r) => test(r.st, filter))
    .filter((r) => `${r.x.quote_number} ${cust.get(r.x.customer_id)?.name || ""} ${r.x.description || ""}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.x.issue_date.localeCompare(a.x.issue_date) || b.x.quote_number.localeCompare(a.x.quote_number));
  const opts = ["all", "pending", ...QUOTE_STATUSES].map((v) => ({ value: v, label: v === "all" ? "All" : v === "pending" ? "Open" : v, count: rows.filter((r) => test(r.st, v)).length }));
  return (
    <div>
      <PageHeader title="Quotations" back="/finance/" actions={<>{!LITE && <ExcelButton kind="quotes" />}<LinkButton href="/quotes/edit/" icon="plus">New</LinkButton></>} />
      <SearchBox value={q} onChange={setQ} placeholder="Search quote no., customer, description…" />
      <Chips value={filter} onChange={(v) => router.replace(`/quotes/?status=${v}`)} options={opts} />
      {quotes && list.length === 0 ? (
        <EmptyState icon="quote" title="No quotations here" action={<LinkButton href="/quotes/edit/" icon="plus">New quotation</LinkButton>} />
      ) : (
        <List>
          {list.map(({ x, st }) => (
            <ListRow
              key={x.id}
              href={`/quotes/view/?id=${x.id}`}
              title={`${x.quote_number} · ${cust.get(x.customer_id)?.name || ""}`}
              subtitle={`${fmtDate(x.issue_date)} · valid to ${fmtDate(x.expiry_date)}${x.description ? " · " + x.description.split("\n")[0] : ""}`}
              right={<><div className="tabular font-semibold">{money(docTotals(x).total)}</div><Badge>{st}</Badge></>}
            />
          ))}
        </List>
      )}
    </div>
  );
}
export default function QuotesPage() {
  return <Page><Inner /></Page>;
}
