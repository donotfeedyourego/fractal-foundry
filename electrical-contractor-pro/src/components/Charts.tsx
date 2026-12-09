"use client";
import { useState } from "react";
import { fmtMonth, money } from "@/lib/format";

/** Grouped bars: invoiced income vs expenses per month, with net profit shown on tap. */
export function IncomeExpenseChart({ data }: { data: { month: string; income: number; expenses: number }[] }) {
  const [active, setActive] = useState<number | null>(data.length - 1);
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expenses]));
  const W = 320;
  const H = 150;
  const pad = 18;
  const group = (W - pad) / data.length;
  const bw = Math.min(16, group / 3);
  const sel = active !== null ? data[active] : null;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-electric-500" /> Invoiced (excl. VAT)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Expenses
        </span>
        {sel && (
          <span className="w-full font-medium text-ink sm:ml-auto sm:w-auto">
            {fmtMonth(sel.month)}: {money(sel.income)} in · {money(sel.expenses)} out · <b className={sel.income - sel.expenses < 0 ? "text-red-600" : "text-emerald-700"}>{money(sel.income - sel.expenses)}</b>
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full" role="img" aria-label="Income and expenses by month">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={pad} x2={W} y1={H - f * (H - 8)} y2={H - f * (H - 8)} stroke="var(--color-slate-200)" strokeWidth="0.6" />
        ))}
        <line x1={pad} x2={W} y1={H} y2={H} stroke="var(--color-slate-300)" strokeWidth="0.8" />
        {data.map((d, i) => {
          const x = pad + i * group + group / 2;
          const hi = (d.income / max) * (H - 8);
          const he = (d.expenses / max) * (H - 8);
          return (
            <g key={d.month} onClick={() => setActive(i)} className="cursor-pointer">
              <rect x={pad + i * group} y={0} width={group} height={H + 18} fill={active === i ? "var(--color-slate-100)" : "transparent"} />
              <rect x={x - bw - 1} y={H - hi} width={bw} height={hi} rx="2" fill="var(--color-electric-500)" />
              <rect x={x + 1} y={H - he} width={bw} height={he} rx="2" fill="var(--color-slate-400)" />
              <text x={x} y={H + 12} textAnchor="middle" fontSize="9" fill="var(--color-slate-500)">
                {fmtMonth(d.month).slice(0, 3)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function BarList({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-2.5">
      {items.map((i) => (
        <div key={i.label}>
          <div className="mb-1 flex justify-between text-sm">
            <span className="truncate text-slate-700">{i.label}</span>
            <span className="tabular font-semibold text-ink">{money(i.value)}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full bg-electric-500" style={{ width: `${(i.value / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
