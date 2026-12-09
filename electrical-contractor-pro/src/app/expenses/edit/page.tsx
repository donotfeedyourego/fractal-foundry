"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Field, FormActions, MoneyInput, PageHeader, Select, SyncBadge, TextArea, TextInput, Toggle, useToast } from "@/components/ui";
import { AttachmentSection } from "@/components/Attachments";
import { NotFound, Page } from "@/components/Page";
import { db } from "@/lib/db";
import { useAll, useParam, useSettings } from "@/lib/hooks";
import { saveRecord, softDelete } from "@/lib/repo";
import { money, todayISO, uuid } from "@/lib/format";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, type Customer, type Expense, type Job, type Supplier } from "@/lib/types";

type Draft = Omit<Expense, "created_at" | "updated_at"> & Partial<Expense>;

function Editor({ initial, isNew }: { initial: Draft; isNew: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const s = useSettings();
  const jobs = (useAll<Job>("jobs") || []).sort((a, b) => b.date_received.localeCompare(a.date_received));
  const customers = useAll<Customer>("customers") || [];
  const suppliers = useAll<Supplier>("suppliers") || [];
  const pastExpenses = useAll<Expense>("expenses") || [];
  const supplierNames = [...new Set([...suppliers.map((x) => x.name), ...pastExpenses.map((x) => x.supplier || "")].filter(Boolean))].sort();
  const [e, setE] = useState<Draft>(initial);
  const [inclVat, setInclVat] = useState(initial.vat_amount > 0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setE((x) => ({ ...x, [k]: v }));
  const vatFor = (amount: number, on: boolean) => (on ? Math.round((amount * s.vat_rate) / (100 + s.vat_rate)) : 0);
  const custName = (id: string) => customers.find((c) => c.id === id)?.name || "";

  async function save() {
    if (!e.description.trim()) return setError("Describe what was bought.");
    if (e.amount <= 0) return setError("Enter the amount paid.");
    setBusy(true);
    await saveRecord("expenses", { ...e, description: e.description.trim(), vat_amount: s.vat_registered ? e.vat_amount : 0 });
    toast("Expense saved");
    if (e.job_id) router.replace(`/jobs/view/?id=${e.job_id}`);
    else router.replace("/expenses/");
  }

  return (
    <div className="space-y-4">
      <Card title="Receipt">
        <AttachmentSection entityType="expense" entityId={e.id} kind="receipt" title="Receipt photo or PDF" accept="image/*,application/pdf" capture={false} />
        <p className="mt-2 text-xs text-slate-500">Tip: on a phone, “Add” lets you take a photo with the camera or choose a PDF.</p>
      </Card>
      <Card title="Expense">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount paid *" htmlFor="amount" error={error}>
            <MoneyInput
              id="amount"
              value={e.amount}
              onChange={(v) => setE((x) => ({ ...x, amount: v, vat_amount: vatFor(v, inclVat) }))}
            />
          </Field>
          <Field label="Date" htmlFor="date">
            <TextInput id="date" type="date" value={e.date} onChange={(ev) => set("date", ev.target.value)} />
          </Field>
          <Field label="What was it for? *" htmlFor="desc" className="sm:col-span-2">
            <TextInput id="desc" value={e.description} onChange={(ev) => set("description", ev.target.value)} placeholder="e.g. 3 × 20A breakers, fuel for Durban trip" />
          </Field>
          <Field label="Category" htmlFor="cat">
            <Select id="cat" value={e.category} onChange={(ev) => set("category", ev.target.value)} options={EXPENSE_CATEGORIES} />
          </Field>
          <Field label="Supplier" htmlFor="supplier">
            <TextInput id="supplier" value={e.supplier || ""} onChange={(ev) => set("supplier", ev.target.value)} placeholder="e.g. ACDC Dynamics, Engen" list="suppliers" />
            <datalist id="suppliers">
              {supplierNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
          <Field label="Payment method" htmlFor="method">
            <Select id="method" value={e.payment_method} onChange={(ev) => set("payment_method", ev.target.value)} options={PAYMENT_METHODS} />
          </Field>
          <Field label="Linked job" htmlFor="job" hint="Linking updates that job's profitability">
            <Select
              id="job"
              value={e.job_id || ""}
              onChange={(ev) => set("job_id", ev.target.value || null)}
              options={[{ value: "", label: "— general business expense —" }, ...jobs.map((j) => ({ value: j.id, label: `${j.job_number} · ${j.title} (${custName(j.customer_id)})` }))]}
            />
          </Field>
          {s.vat_registered && (
            <div className="sm:col-span-2">
              <Toggle
                checked={inclVat}
                onChange={(on) => {
                  setInclVat(on);
                  set("vat_amount", vatFor(e.amount, on));
                }}
                label="Amount includes VAT (valid tax invoice received)"
                hint={inclVat ? `Input VAT: ${money(e.vat_amount)}` : "No VAT claimed on this expense"}
              />
              {inclVat && (
                <Field label="VAT amount (adjust if the slip differs)" htmlFor="vat" className="mt-2">
                  <MoneyInput id="vat" value={e.vat_amount} onChange={(v) => set("vat_amount", Math.min(v, e.amount))} />
                </Field>
              )}
            </div>
          )}
          <Field label="Notes" htmlFor="notes" className="sm:col-span-2">
            <TextArea id="notes" rows={2} className="!min-h-0" value={e.notes || ""} onChange={(ev) => set("notes", ev.target.value)} />
          </Field>
        </div>
      </Card>
      {!isNew && (
        <Button
          variant="danger"
          icon="trash"
          className="w-full"
          onClick={async () => {
            if (!confirm("Delete this expense?")) return;
            await softDelete("expenses", e.id);
            router.replace("/expenses/");
          }}
        >
          Delete expense
        </Button>
      )}
      <FormActions>
        <Button
          variant="secondary"
          onClick={async () => {
            if (isNew) {
              // remove receipt photos taken for an expense that was never saved
              const orphans = await db.attachments.where("entity_id").equals(e.id).toArray();
              await Promise.all(orphans.map((a) => db.attachments.delete(a.id)));
            }
            router.back();
          }}
        >
          Cancel
        </Button>
        <Button className="flex-1" onClick={save} busy={busy}>
          Save expense
        </Button>
      </FormActions>
    </div>
  );
}

function Inner() {
  const id = useParam("id");
  const jobId = useParam("jobId");
  const supplierParam = useParam("supplier");
  const draft = useLiveQuery(async () => {
    if (id) return (await db.expenses.get(id)) || null;
    return {
      id: uuid(),
      date: todayISO(),
      description: "",
      category: jobId ? "Electrical materials" : "Fuel",
      amount: 0,
      vat_amount: 0,
      payment_method: "Card",
      job_id: jobId || null,
      supplier: supplierParam || "",
      notes: "",
    } as Draft;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (draft === undefined) return null;
  if (draft === null || draft.deleted_at) return <NotFound what="expense" />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={id ? "Edit expense" : "Record expense"} back subtitle={id ? <SyncBadge state={draft._sync} /> : undefined} />
      <Editor initial={draft} isNew={!id} />
    </div>
  );
}
export default function ExpenseEditPage() {
  return <Page><Inner /></Page>;
}
