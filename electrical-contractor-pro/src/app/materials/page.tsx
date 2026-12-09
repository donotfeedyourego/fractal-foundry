"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, Chips, EmptyState, LinkButton, List, ListRow, LoadingList, Money, PageHeader, SearchBox } from "@/components/ui";
import { useSession } from "@/components/AppShell";
import { useAll, useSettings, useToday } from "@/lib/hooks";
import { can } from "@/lib/auth";
import { expenseNet } from "@/lib/calc";
import { fmtDate, fmtQty } from "@/lib/format";
import type { Expense, Job, SavedService } from "@/lib/types";

type Tab = "used" | "price" | "equipment";

/** Materials used on jobs, the price list, and tools & equipment bought. */
export default function MaterialsPage() {
  const { session } = useSession();
  const finance = can(session?.role, "finance");
  const s = useSettings();
  const today = useToday();
  const jobs = useAll<Job>("jobs");
  const services = useAll<SavedService>("services");
  const expenses = useAll<Expense>("expenses");
  const [tab, setTab] = useState<Tab>("used");
  const [period, setPeriod] = useState<"month" | "year" | "all">("year");
  const [q, setQ] = useState("");
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (t: string) => terms.every((x) => t.toLowerCase().includes(x));

  const used = useMemo(() => {
    const from = period === "month" ? today.slice(0, 7) : period === "year" ? today.slice(0, 4) : "";
    const m = new Map<string, { description: string; unit: string; qty: number; cost: number; charged: number; jobs: Set<string>; planned: number }>();
    for (const j of jobs || []) {
      if (j.status === "Cancelled" || !(j.completion_date || j.date_received).startsWith(from)) continue;
      for (const mat of j.materials || []) {
        const k = `${mat.description.trim().toLowerCase()}|${mat.unit}`;
        const row = m.get(k) || { description: mat.description.trim(), unit: mat.unit, qty: 0, cost: 0, charged: 0, jobs: new Set<string>(), planned: 0 };
        if (mat.used) {
          row.qty += mat.qty;
          row.cost += Math.round(mat.qty * mat.unit_cost);
          row.charged += Math.round(mat.qty * mat.unit_price);
        } else row.planned += mat.qty;
        row.jobs.add(j.id);
        m.set(k, row);
      }
    }
    return [...m.values()].sort((a, b) => b.cost - a.cost || b.qty - a.qty);
  }, [jobs, period, today]);
  const equipment = (expenses || []).filter((e) => e.category === "Tools and equipment").sort((a, b) => b.date.localeCompare(a.date));
  const priceList = (services || []).filter((x) => x.type === "material" || x.type === "service" || x.type === "labour" || x.type === "other").sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div>
      <PageHeader title="Equipment & Materials" subtitle="What you use on jobs, what you charge, and the tools you own" />
      <Chips
        value={tab}
        onChange={setTab}
        options={[
          { value: "used", label: "Materials used", count: used.length },
          ...(finance ? [{ value: "price" as Tab, label: "Price list", count: priceList.length }, { value: "equipment" as Tab, label: "Tools & equipment", count: equipment.length }] : []),
        ]}
      />
      <SearchBox value={q} onChange={setQ} placeholder="Search materials…" />
      {!jobs || !services || !expenses ? (
        <LoadingList />
      ) : tab === "used" ? (
        <>
          <div className="mb-3 flex gap-2 text-sm">
            {(["month", "year", "all"] as const).map((p) => (
              <button key={p} type="button" onClick={() => setPeriod(p)} className={`rounded-full border px-3 py-1.5 ${period === p ? "border-electric-400 bg-electric-100 text-ink" : "border-slate-300 text-slate-600"}`}>
                {p === "month" ? "This month" : p === "year" ? "This year" : "All time"}
              </button>
            ))}
          </div>
          {used.filter((u) => match(u.description)).length === 0 ? (
            <EmptyState icon="box" title="No materials recorded">
              Materials added to work orders (with what you paid and what you charge) are totalled here.
            </EmptyState>
          ) : (
            <Card className="!p-0 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500">
                      <th className="px-5 py-3 font-semibold">Material</th>
                      <th className="px-3 py-3 text-right font-semibold">Used</th>
                      <th className="px-3 py-3 text-right font-semibold">Still needed</th>
                      {finance && <th className="px-3 py-3 text-right font-semibold">Cost</th>}
                      {finance && <th className="px-5 py-3 text-right font-semibold">Charged</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {used
                      .filter((u) => match(u.description))
                      .map((u) => (
                        <tr key={u.description + u.unit} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <p className="font-medium text-ink">{u.description}</p>
                            <p className="text-xs text-slate-500">
                              {u.jobs.size} work order{u.jobs.size === 1 ? "" : "s"}
                            </p>
                          </td>
                          <td className="tabular px-3 py-3 text-right text-ink">{fmtQty(u.qty)} {u.unit}</td>
                          <td className="tabular px-3 py-3 text-right text-slate-500">{u.planned ? `${fmtQty(u.planned)} ${u.unit}` : "–"}</td>
                          {finance && <td className="px-3 py-3 text-right"><Money cents={u.cost} /></td>}
                          {finance && <td className="px-5 py-3 text-right"><Money cents={u.charged} className="font-semibold text-ink" /></td>}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      ) : tab === "price" ? (
        <>
          <div className="mb-3 flex justify-end">
            <LinkButton href="/services/" variant="secondary" icon="edit">Manage price list</LinkButton>
          </div>
          {priceList.filter((p) => match(`${p.name} ${p.description}`)).length === 0 ? (
            <EmptyState icon="star" title="Price list is empty" action={<LinkButton href="/services/" icon="plus">Add items</LinkButton>}>
              Save materials, labour and services you quote often, then add them to quotations and invoices in one tap.
            </EmptyState>
          ) : (
            <List>
              {priceList
                .filter((p) => match(`${p.name} ${p.description}`))
                .map((p) => (
                  <ListRow key={p.id} href="/services/" title={p.name} subtitle={`${p.type} · per ${p.unit}`} right={<Money cents={p.unit_price} className="font-semibold text-ink" />} />
                ))}
            </List>
          )}
        </>
      ) : equipment.filter((e) => match(`${e.description} ${e.supplier || ""}`)).length === 0 ? (
        <EmptyState icon="tool" title="No tools or equipment recorded" action={<LinkButton href="/expenses/edit/" icon="plus">Record a purchase</LinkButton>}>
          Expenses in the &ldquo;Tools and equipment&rdquo; category are listed here as your equipment register.
        </EmptyState>
      ) : (
        <List>
          {equipment
            .filter((e) => match(`${e.description} ${e.supplier || ""}`))
            .map((e) => (
              <ListRow key={e.id} href={`/expenses/edit/?id=${e.id}`} title={e.description} subtitle={[fmtDate(e.date), e.supplier].filter(Boolean).join(" · ")} right={<Money cents={expenseNet(e, s.vat_registered)} className="font-semibold text-ink" />} />
            ))}
        </List>
      )}
      <p className="mt-4 px-1 text-xs text-slate-500">
        Need something on a job? Add it under <Link href="/jobs/" className="text-electric-600">Jobs</Link> → materials; mark it used when it is installed.
      </p>
    </div>
  );
}
