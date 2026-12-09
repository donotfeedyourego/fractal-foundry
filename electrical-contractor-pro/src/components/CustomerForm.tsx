"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Field, FormActions, Select, TextArea, TextInput, useToast } from "./ui";
import { createCustomer, saveRecord } from "@/lib/repo";
import { CUSTOMER_CATEGORIES, type Customer, type CustomerCategory } from "@/lib/types";

type Draft = Omit<Customer, "id" | "created_at" | "updated_at" | "ref_no"> & Partial<Customer>;

export function CustomerForm({ initial }: { initial?: Customer }) {
  const router = useRouter();
  const toast = useToast();
  const [c, setC] = useState<Draft>(initial || { name: "", category: "residential" });
  const [sameBilling, setSameBilling] = useState(!initial?.billing_address || initial.billing_address === initial.physical_address);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setC((x) => ({ ...x, [k]: v }));
  const isSchool = c.category === "school" || c.category === "government";
  const isBus = c.category === "bus";

  async function save() {
    if (!c.name.trim()) return setError("Enter the customer or company name.");
    if (c.email && !/^\S+@\S+\.\S+$/.test(c.email)) return setError("That email address does not look right.");
    setBusy(true);
    const data = { ...c, name: c.name.trim(), billing_address: sameBilling ? c.physical_address : c.billing_address };
    const saved = initial ? await saveRecord("customers", data as Customer) : await createCustomer(data);
    toast(initial ? "Customer updated" : "Customer added");
    router.replace(`/customers/view/?id=${saved.id}`);
  }

  return (
    <div className="space-y-4">
      <Card title="Customer">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Customer or company name *" htmlFor="name" error={error} className="sm:col-span-2">
            <TextInput id="name" value={c.name} onChange={(e) => set("name", e.target.value)} autoFocus={!initial} />
          </Field>
          <Field label="Category" htmlFor="category">
            <Select id="category" value={c.category} onChange={(e) => set("category", e.target.value as CustomerCategory)} options={CUSTOMER_CATEGORIES} />
          </Field>
          <Field label="Contact person" htmlFor="contact">
            <TextInput id="contact" value={c.contact_person || ""} onChange={(e) => set("contact_person", e.target.value)} />
          </Field>
          <Field label="Phone" htmlFor="phone">
            <TextInput id="phone" type="tel" value={c.phone || ""} onChange={(e) => set("phone", e.target.value)} placeholder="082 123 4567" />
          </Field>
          <Field label="Email" htmlFor="email">
            <TextInput id="email" type="email" value={c.email || ""} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Physical / site address" htmlFor="address" className="sm:col-span-2">
            <TextArea id="address" rows={3} value={c.physical_address || ""} onChange={(e) => set("physical_address", e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="h-5 w-5" checked={sameBilling} onChange={(e) => setSameBilling(e.target.checked)} />
            Billing address is the same
          </label>
          {!sameBilling && (
            <Field label="Billing address" htmlFor="billing" className="sm:col-span-2">
              <TextArea id="billing" rows={3} value={c.billing_address || ""} onChange={(e) => set("billing_address", e.target.value)} />
            </Field>
          )}
          <Field label="Customer VAT number" htmlFor="vat" hint="Needed on tax invoices over R5 000 if the customer is VAT registered">
            <TextInput id="vat" value={c.vat_number || ""} onChange={(e) => set("vat_number", e.target.value)} />
          </Field>
        </div>
      </Card>

      {isSchool && (
        <Card title={c.category === "school" ? "School details" : "Institution details"}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Principal / administrator" htmlFor="principal">
              <TextInput id="principal" value={c.principal || ""} onChange={(e) => set("principal", e.target.value)} />
            </Field>
            <Field label="Facilities manager" htmlFor="fm">
              <TextInput id="fm" value={c.facilities_manager || ""} onChange={(e) => set("facilities_manager", e.target.value)} />
            </Field>
            <Field label="Procurement contact" htmlFor="proc">
              <TextInput id="proc" value={c.procurement_contact || ""} onChange={(e) => set("procurement_contact", e.target.value)} />
            </Field>
            <Field label="Default purchase order number" htmlFor="po" hint="Copied onto new jobs, quotes and invoices">
              <TextInput id="po" value={c.default_po_number || ""} onChange={(e) => set("default_po_number", e.target.value)} />
            </Field>
            <Field label="Site access requirements" htmlFor="access" className="sm:col-span-2">
              <TextArea id="access" rows={2} value={c.site_access || ""} onChange={(e) => set("site_access", e.target.value)} placeholder="e.g. Sign in at security, work only after 14:00 on school days" />
            </Field>
          </div>
        </Card>
      )}

      {isBus && (
        <Card title="Fleet details">
          <Field label="Fleet manager" htmlFor="fleetm">
            <TextInput id="fleetm" value={c.fleet_manager || ""} onChange={(e) => set("fleet_manager", e.target.value)} />
          </Field>
          <p className="mt-3 text-sm text-slate-500">Add each bus (registration, fleet number, make, model, VIN) from the customer profile after saving.</p>
        </Card>
      )}

      <Card title="Notes">
        <TextArea aria-label="Notes" rows={3} value={c.notes || ""} onChange={(e) => set("notes", e.target.value)} />
      </Card>

      <FormActions>
        <Button variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={save} busy={busy}>
          Save customer
        </Button>
      </FormActions>
    </div>
  );
}
