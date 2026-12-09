"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Field, FormActions, PageHeader, TextArea, TextInput, useToast } from "@/components/ui";
import { NotFound, Page } from "@/components/Page";
import { useParam, useRecord } from "@/lib/hooks";
import { saveRecord, softDelete } from "@/lib/repo";
import { uuid } from "@/lib/format";
import type { Supplier } from "@/lib/types";

const blank = (): Supplier => ({ id: uuid(), created_at: "", updated_at: "", name: "", category: "", contact_person: "", phone: "", email: "", account_number: "", address: "", notes: "" });

function Inner() {
  const id = useParam("id");
  const existing = useRecord<Supplier>("suppliers", id);
  const [s, setS] = useState<Supplier | null>(id ? null : blank());
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  useEffect(() => {
    if (existing && !s) setS(existing);
  }, [existing, s]);
  if (id && existing === null) return <NotFound what="Supplier" />;
  if (!s) return null;
  const set = <K extends keyof Supplier>(k: K, v: Supplier[K]) => setS((c) => (c ? { ...c, [k]: v } : c));
  async function save() {
    if (!s!.name.trim()) return toast("Enter the supplier's name.", "error");
    setBusy(true);
    const saved = await saveRecord("suppliers", { ...s!, name: s!.name.trim(), created_at: s!.created_at || new Date().toISOString() });
    toast("Supplier saved");
    router.replace(`/suppliers/view/?id=${saved.id}`);
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={id ? "Edit supplier" : "New supplier"} back />
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier name *" htmlFor="sn" className="sm:col-span-2">
            <TextInput id="sn" value={s.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. your electrical wholesaler" />
          </Field>
          <Field label="What you buy from them" htmlFor="sc" hint="e.g. Cable & DB boards, Lighting, Fuel">
            <TextInput id="sc" value={s.category || ""} onChange={(e) => set("category", e.target.value)} />
          </Field>
          <Field label="Your account number with them" htmlFor="sa">
            <TextInput id="sa" value={s.account_number || ""} onChange={(e) => set("account_number", e.target.value)} />
          </Field>
          <Field label="Contact person" htmlFor="scp">
            <TextInput id="scp" value={s.contact_person || ""} onChange={(e) => set("contact_person", e.target.value)} />
          </Field>
          <Field label="Phone" htmlFor="sp">
            <TextInput id="sp" type="tel" value={s.phone || ""} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Email" htmlFor="se" className="sm:col-span-2">
            <TextInput id="se" type="email" value={s.email || ""} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Address" htmlFor="sad" className="sm:col-span-2">
            <TextArea id="sad" rows={2} value={s.address || ""} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field label="Notes" htmlFor="sno" className="sm:col-span-2">
            <TextArea id="sno" rows={2} value={s.notes || ""} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>
      </Card>
      <FormActions>
        {id && (
          <Button
            variant="danger"
            onClick={async () => {
              if (!confirm("Delete this supplier? Expenses that name them are kept.")) return;
              await softDelete("suppliers", s.id);
              router.replace("/suppliers/");
            }}
          >
            Delete
          </Button>
        )}
        <Button className="flex-1" busy={busy} onClick={save}>
          Save supplier
        </Button>
      </FormActions>
    </div>
  );
}
export default function EditSupplierPage() {
  return (
    <Page>
      <Inner />
    </Page>
  );
}
