"use client";
import { useState } from "react";
import { Button, Field, Modal, Select, TextInput, cx } from "./ui";
import { Icon } from "./Icon";
import { useAll } from "@/lib/hooks";
import { createCustomer } from "@/lib/repo";
import { CUSTOMER_CATEGORIES, type Customer, type CustomerCategory } from "@/lib/types";

/** Pick an existing customer or add one on the spot (automation 6). */
export function CustomerPicker({ value, onChange, error }: { value: string; onChange: (c: Customer) => void; error?: string | null }) {
  const customers = useAll<Customer>("customers") || [];
  const selected = customers.find((c) => c.id === value);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<CustomerCategory>("residential");
  const [phone, setPhone] = useState("");
  const list = customers
    .filter((c) => `${c.name} ${c.contact_person || ""} ${c.phone || ""} ${c.ref_no}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <Field label="Customer *" error={error}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-testid="customer-picker"
          className={cx("input flex items-center justify-between text-left", !selected && "text-slate-400")}
        >
          <span className="truncate">{selected ? `${selected.name} (${selected.ref_no})` : "Choose customer…"}</span>
          <Icon name="chevron" className="h-4 w-4 text-slate-400" />
        </button>
      </Field>
      <Modal open={open} onClose={() => setOpen(false)} title={adding ? "New customer" : "Choose customer"}>
        {adding ? (
          <div className="space-y-3">
            <Field label="Customer or company name" htmlFor="qc-name">
              <TextInput id="qc-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </Field>
            <Field label="Category" htmlFor="qc-cat">
              <Select id="qc-cat" value={category} onChange={(e) => setCategory(e.target.value as CustomerCategory)} options={CUSTOMER_CATEGORIES} />
            </Field>
            <Field label="Phone" htmlFor="qc-phone">
              <TextInput id="qc-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <div className="flex gap-2 pt-2">
              <Button variant="secondary" onClick={() => setAdding(false)}>
                Back
              </Button>
              <Button
                className="flex-1"
                disabled={!name.trim()}
                onClick={async () => {
                  const c = await createCustomer({ name: name.trim(), category, phone });
                  onChange(c);
                  setAdding(false);
                  setOpen(false);
                  setName("");
                  setPhone("");
                }}
              >
                Add customer
              </Button>
            </div>
            <p className="text-xs text-slate-500">You can complete the full profile later from Customers.</p>
          </div>
        ) : (
          <>
            <TextInput placeholder="Search by name, phone or ref" value={q} onChange={(e) => setQ(e.target.value)} className="mb-3" aria-label="Search customers" />
            <Button variant="secondary" icon="plus" className="mb-3 w-full" onClick={() => {
              setName(q);
              setAdding(true);
            }}>
              Add new customer
            </Button>
            <div className="divide-y divide-slate-100">
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="flex w-full items-center justify-between py-3 text-left"
                  onClick={() => {
                    onChange(c);
                    setOpen(false);
                  }}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-navy-900">{c.name}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {c.ref_no} · {CUSTOMER_CATEGORIES.find((x) => x.value === c.category)?.label} {c.phone ? `· ${c.phone}` : ""}
                    </span>
                  </span>
                  {c.id === value && <Icon name="check" className="text-electric-600" />}
                </button>
              ))}
              {list.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No customers found.</p>}
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
