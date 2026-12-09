"use client";
import { useState } from "react";
import { Button, Field, Modal, MoneyInput, NumberInput, Select, TextArea, TextInput, useToast, cx } from "./ui";
import { Icon } from "./Icon";
import { docTotals, lineTotal } from "@/lib/calc";
import { money, uuid } from "@/lib/format";
import { saveRecord } from "@/lib/repo";
import { useAll } from "@/lib/hooks";
import type { Discount, LineItem, LineType, SavedService } from "@/lib/types";

const TYPES: { value: LineType; label: string }[] = [
  { value: "labour", label: "Labour" },
  { value: "material", label: "Material" },
  { value: "service", label: "Service" },
  { value: "other", label: "Additional charge" },
];

const UNITS = ["each", "hour", "m", "day", "set", "roll", "box", "km", "lot"];

export function LineItemsEditor({
  lines,
  onChange,
  defaults,
}: {
  lines: LineItem[];
  onChange: (l: LineItem[]) => void;
  defaults: { labourRate: number; callOut: number };
}) {
  const [picker, setPicker] = useState(false);
  const toast = useToast();
  const update = (id: string, patch: Partial<LineItem>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const add = (l: Partial<LineItem>) =>
    onChange([...lines, { id: uuid(), type: "material", description: "", qty: 1, unit: "each", unit_price: 0, ...l }]);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= lines.length) return;
    const copy = [...lines];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    onChange(copy);
  };

  return (
    <div>
      <div className="space-y-3">
        {lines.map((l, i) => (
          <div key={l.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3" data-testid="line-item">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white">{i + 1}</span>
              <Select
                aria-label="Line type"
                className="!w-auto !py-2 text-sm"
                value={l.type}
                onChange={(e) => update(l.id, { type: e.target.value as LineType })}
                options={TYPES}
              />
              <div className="ml-auto flex items-center">
                <button type="button" aria-label="Move up" className="h-9 w-9 rounded-full text-slate-500 hover:bg-slate-200" onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button type="button" aria-label="Move down" className="h-9 w-9 rounded-full text-slate-500 hover:bg-slate-200" onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button
                  type="button"
                  aria-label="Save as frequently used service"
                  title="Save as frequently used service"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200"
                  onClick={async () => {
                    if (!l.description.trim()) return toast("Add a description first", "error");
                    await saveRecord("services", {
                      name: l.description.split("\n")[0].slice(0, 60),
                      type: l.type,
                      description: l.description,
                      unit: l.unit,
                      unit_price: l.unit_price,
                    });
                    toast("Saved to your services list");
                  }}
                >
                  <Icon name="star" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Remove line"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-red-600 hover:bg-red-50"
                  onClick={() => onChange(lines.filter((x) => x.id !== l.id))}
                >
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
            </div>
            <TextArea
              aria-label="Description"
              rows={2}
              className="!min-h-0"
              placeholder="Description, e.g. Supply and install 20A plug point"
              value={l.description}
              onChange={(e) => update(l.id, { description: e.target.value })}
            />
            <div className="mt-2 grid grid-cols-[1fr_1fr_1.4fr] gap-2">
              <NumberInput aria-label="Quantity" value={l.qty} onChange={(v) => update(l.id, { qty: v })} placeholder="Qty" />
              <Select aria-label="Unit" value={UNITS.includes(l.unit) ? l.unit : l.unit} onChange={(e) => update(l.id, { unit: e.target.value })} options={Array.from(new Set([...UNITS, l.unit]))} />
              <MoneyInput aria-label="Unit price" value={l.unit_price} onChange={(v) => update(l.id, { unit_price: v })} />
            </div>
            <div className="mt-2 text-right text-sm text-slate-500">
              Line total <span className="tabular font-semibold text-navy-900">{money(lineTotal(l))}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Button variant="secondary" icon="plus" onClick={() => add({ type: "labour", unit: "hour", unit_price: defaults.labourRate, description: "Labour" })}>
          Labour
        </Button>
        <Button variant="secondary" icon="plus" onClick={() => add({ type: "material" })}>
          Material
        </Button>
        <Button variant="secondary" icon="plus" onClick={() => add({ type: "other", description: "Call-out fee", unit_price: defaults.callOut })}>
          Charge
        </Button>
        <Button variant="secondary" icon="star" onClick={() => setPicker(true)}>
          Saved
        </Button>
      </div>
      <ServicePicker
        open={picker}
        onClose={() => setPicker(false)}
        onPick={(s) => {
          add({ type: s.type, description: s.description, unit: s.unit, unit_price: s.unit_price });
          setPicker(false);
        }}
      />
    </div>
  );
}

function ServicePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (s: SavedService) => void }) {
  const services = useAll<SavedService>("services") || [];
  const [q, setQ] = useState("");
  const list = services.filter((s) => (s.name + s.description).toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Modal open={open} onClose={onClose} title="Frequently used services">
      <TextInput placeholder="Search services" value={q} onChange={(e) => setQ(e.target.value)} className="mb-3" />
      {list.length === 0 && (
        <p className="py-6 text-center text-sm text-slate-500">
          No saved services yet. Tap the ☆ on any line to save it, or manage the list under More → Services.
        </p>
      )}
      <div className="divide-y divide-slate-100">
        {list.map((s) => (
          <button key={s.id} type="button" onClick={() => onPick(s)} className="flex w-full items-center justify-between gap-3 py-3 text-left">
            <span className="min-w-0">
              <span className="block truncate font-medium text-navy-900">{s.name}</span>
              <span className="block truncate text-xs capitalize text-slate-500">
                {s.type} · per {s.unit}
              </span>
            </span>
            <span className="tabular font-semibold">{money(s.unit_price)}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function TotalsEditor({
  doc,
  onDiscount,
}: {
  doc: { lines: LineItem[]; discount: Discount; vat_applicable: boolean; vat_rate: number };
  onDiscount: (d: Discount) => void;
}) {
  const t = docTotals(doc);
  return (
    <div>
      <Field label="Discount" htmlFor="discount">
        <div className="flex gap-2">
          <Select
            aria-label="Discount type"
            className="!w-28"
            value={doc.discount.type}
            onChange={(e) => onDiscount({ type: e.target.value as Discount["type"], value: 0 })}
            options={[
              { value: "amount", label: "Rand" },
              { value: "percent", label: "%" },
            ]}
          />
          {doc.discount.type === "amount" ? (
            <MoneyInput id="discount" value={doc.discount.value} onChange={(v) => onDiscount({ type: "amount", value: v })} />
          ) : (
            <NumberInput id="discount" value={doc.discount.value} onChange={(v) => onDiscount({ type: "percent", value: Math.min(100, Math.max(0, v)) })} placeholder="0" />
          )}
        </div>
      </Field>
      <TotalsSummary doc={doc} className="mt-4" />
      {!doc.vat_applicable && <p className="mt-2 text-xs text-slate-500">VAT is not charged: the business is not set up as VAT registered.</p>}
      {t.total < 0 && <p className="text-sm text-red-600">Total cannot be negative.</p>}
    </div>
  );
}

export function TotalsSummary({ doc, className, paid }: { doc: { lines: LineItem[]; discount: Discount; vat_applicable: boolean; vat_rate: number }; className?: string; paid?: number }) {
  const t = docTotals(doc);
  const row = (label: string, v: string, bold?: boolean, testid?: string) => (
    <div className={cx("flex justify-between py-1", bold && "border-t border-slate-200 pt-2 text-lg font-bold text-navy-900")}>
      <span className={bold ? "" : "text-slate-600"}>{label}</span>
      <span className="tabular" data-testid={testid}>
        {v}
      </span>
    </div>
  );
  return (
    <div className={cx("rounded-2xl bg-slate-50 p-4 text-[15px]", className)}>
      {t.labour > 0 && row("Labour", money(t.labour))}
      {t.materials > 0 && row("Materials", money(t.materials))}
      {t.services > 0 && row("Services", money(t.services))}
      {t.other > 0 && row("Additional charges", money(t.other))}
      {row("Subtotal", money(t.subtotal), false, "subtotal")}
      {t.discount > 0 && row(doc.discount.type === "percent" ? `Discount (${doc.discount.value}%)` : "Discount", `-${money(t.discount)}`)}
      {doc.vat_applicable && row(`VAT (${doc.vat_rate}%)`, money(t.vat), false, "vat")}
      {row(doc.vat_applicable ? "Total incl. VAT" : "Total", money(t.total), true, "total")}
      {paid !== undefined && paid > 0 && (
        <>
          {row("Paid", `-${money(Math.min(paid, t.total))}`)}
          {row("Balance due", money(Math.max(t.total - paid, 0)), true, "balance")}
        </>
      )}
    </div>
  );
}
