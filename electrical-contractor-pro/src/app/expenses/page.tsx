"use client";
import { ExcelButton } from "@/components/ExcelButton";
import { useMemo, useState } from "react";
import { Card, Chips, EmptyState, LinkButton, List, ListRow, PageHeader, SearchBox, TextInput } from "@/components/ui";
import { BarList } from "@/components/Charts";
import { useAll, useSettings, useToday } from "@/lib/hooks";
import { expenseNet } from "@/lib/calc";
import { fmtDate, fmtMonth, money } from "@/lib/format";
import type { Expense, Job } from "@/lib/types";

export default function ExpensesPage() {
  const today = useToday();
  const s = useSettings();
  const expenses = useAll<Expense>("expenses");
  const jobs = useAll<Job>("jobs") || [];
  const jobMap = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);
  const [period, setPeriod] = useState<"day" | "month" | "year" | "all">("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [q, setQ] = useState("");
  const inPeriod = (e: Expense) =>
    period === "all" ? true : period === "day" ? e.date === today : period === "year" ? e.date.startsWith(month.slice(0, 4)) : e.date.startsWith(month);
  const list = (expenses || [])
    .filter(inPeriod)
    .filter((e) => `${e.description} ${e.supplier || ""} ${e.category} ${e.notes || ""}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const total = list.reduce((sum, e) => sum + e.amount, 0);
  const net = list.reduce((sum, e) => sum + expenseNet(e, s.vat_registered), 0);
  const byCat = Object.entries(list.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.category]: (acc[e.category] || 0) + expenseNet(e, s.vat_registered) }), {}))
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  const label = period === "day" ? `Today (${fmtDate(today)})` : period === "year" ? month.slice(0, 4) : period === "all" ? "All time" : fmtMonth(month);

  return (
    <div>
      <PageHeader title="Expenses" back="/finance/" actions={<><ExcelButton kind="expenses" /><LinkButton href="/expenses/edit/" icon="plus">Add</LinkButton></>} />
      <Chips
        value={period}
        onChange={setPeriod}
        options={[
          { value: "day", label: "Today" },
          { value: "month", label: "Month" },
          { value: "year", label: "Year" },
          { value: "all", label: "All" },
        ]}
      />
      {(period === "month" || period === "year") && (
        <TextInput type="month" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value || today.slice(0, 7))} className="mb-3" />
      )}
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Card>
          <div className="text-xs text-slate-500">{label}</div>
          <div className="tabular text-2xl font-bold text-ink" data-testid="expenses-total">
            {money(total)}
          </div>
          <div className="text-xs text-slate-500">
            {list.length} expense{list.length === 1 ? "" : "s"}
            {s.vat_registered ? ` · ${money(net)} excl. claimable VAT` : ""}
          </div>
        </Card>
        {byCat.length > 0 && (
          <Card title="By category">
            <BarList items={byCat.slice(0, 6)} />
          </Card>
        )}
      </div>
      <SearchBox value={q} onChange={setQ} placeholder="Search description, supplier…" />
      {expenses && list.length === 0 ? (
        <EmptyState icon="wallet" title="No expenses in this period" action={<LinkButton href="/expenses/edit/" icon="plus">Record expense</LinkButton>}>
          Snap a receipt as soon as you pay – it takes 20 seconds.
        </EmptyState>
      ) : (
        <List>
          {list.map((e) => (
            <ListRow
              key={e.id}
              href={`/expenses/edit/?id=${e.id}`}
              title={e.description}
              subtitle={[fmtDate(e.date), e.category, e.supplier, e.job_id ? jobMap.get(e.job_id)?.job_number : null].filter(Boolean).join(" · ")}
              right={<span className="tabular font-semibold">{money(e.amount)}</span>}
            />
          ))}
        </List>
      )}
    </div>
  );
}
