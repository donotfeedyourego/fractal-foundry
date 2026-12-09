"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Field, FormActions, MoneyInput, NumberInput, Select, TextArea, TextInput, useToast } from "./ui";
import { Icon } from "./Icon";
import { CustomerPicker } from "./CustomerPicker";
import { createJob, updateJob } from "@/lib/repo";
import { useAll, useSettings } from "@/lib/hooks";
import { markup } from "@/lib/calc";
import { money, uuid } from "@/lib/format";
import { CUSTOMER_CATEGORIES, JOB_STATUSES, JOB_TYPES, type Customer, type Job, type JobMaterial, type JobStatus, type JobType, type Vehicle } from "@/lib/types";

export type JobDraft = Omit<Job, "id" | "created_at" | "updated_at" | "job_number"> & Partial<Job>;

export function JobForm({ initial, onCompleted }: { initial: JobDraft; onCompleted?: (j: Job) => void }) {
  const router = useRouter();
  const toast = useToast();
  const s = useSettings();
  const allVehicles = useAll<Vehicle>("vehicles") || [];
  const [j, setJ] = useState<JobDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof JobDraft>(k: K, v: JobDraft[K]) => setJ((x) => ({ ...x, [k]: v }));
  const custVehicles = allVehicles.filter((v) => v.customer_id === j.customer_id);
  const isBus = j.sector === "bus" || custVehicles.length > 0;

  function pickCustomer(c: Customer) {
    setJ((x) => ({
      ...x,
      customer_id: c.id,
      sector: c.category,
      site_address: x.site_address || c.physical_address || "",
      po_number: x.po_number || c.default_po_number || "",
      vehicle_id: null,
    }));
  }

  async function save() {
    const e: Record<string, string> = {};
    if (!j.customer_id) e.customer = "Choose a customer.";
    if (!j.title.trim()) e.title = "Give the job a short title.";
    if (j.scheduled_date && j.scheduled_date < j.date_received) e.scheduled = "Scheduled date is before the date received.";
    setErrors(e);
    if (Object.keys(e).length) return toast(Object.values(e)[0], "error");
    setBusy(true);
    const wasCompleted = initial.status === "Completed";
    const saved = j.id ? await updateJob(j as Job) : await createJob({ ...j, title: j.title.trim() });
    toast(j.id ? "Job updated" : `Job ${saved.job_number} created`);
    if (saved.status === "Completed" && !wasCompleted && onCompleted) onCompleted(saved);
    else router.replace(`/jobs/view/?id=${saved.id}${saved.status === "Completed" && !wasCompleted ? "&completed=1" : ""}`);
  }

  return (
    <div className="space-y-4">
      <Card title="Job">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <CustomerPicker value={j.customer_id} onChange={pickCustomer} error={errors.customer} />
          </div>
          <Field label="Job title *" htmlFor="title" error={errors.title} className="sm:col-span-2">
            <TextInput id="title" value={j.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Replace tripping DB breaker – Block C" />
          </Field>
          <Field label="Type of work" htmlFor="type">
            <Select id="type" value={j.job_type} onChange={(e) => set("job_type", e.target.value as JobType)} options={JOB_TYPES} />
          </Field>
          <Field label="Sector" htmlFor="sector">
            <Select id="sector" value={j.sector} onChange={(e) => set("sector", e.target.value as Job["sector"])} options={CUSTOMER_CATEGORIES} />
          </Field>
          <Field label="Status" htmlFor="status">
            <Select id="status" value={j.status} onChange={(e) => set("status", e.target.value as JobStatus)} options={JOB_STATUSES} />
          </Field>
          <Field label="Technician" htmlFor="tech">
            {s.technicians.length ? (
              <Select id="tech" value={j.technician || ""} onChange={(e) => set("technician", e.target.value)} options={["", ...s.technicians]} />
            ) : (
              <TextInput id="tech" value={j.technician || ""} onChange={(e) => set("technician", e.target.value)} placeholder="Name" />
            )}
          </Field>
          <Field label="Description of work" htmlFor="desc" className="sm:col-span-2">
            <TextArea id="desc" rows={3} value={j.description || ""} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label="Site address" htmlFor="site" className="sm:col-span-2">
            <TextArea id="site" rows={2} className="!min-h-0" value={j.site_address || ""} onChange={(e) => set("site_address", e.target.value)} />
          </Field>
          <Field label="Purchase order number" htmlFor="po">
            <TextInput id="po" value={j.po_number || ""} onChange={(e) => set("po_number", e.target.value)} />
          </Field>
        </div>
      </Card>

      {isBus && (
        <Card title="Vehicle">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bus / vehicle" htmlFor="vehicle" hint={custVehicles.length ? undefined : "Add buses from the customer profile."}>
              <Select
                id="vehicle"
                value={j.vehicle_id || ""}
                onChange={(e) => set("vehicle_id", e.target.value || null)}
                options={[{ value: "", label: "— none —" }, ...custVehicles.map((v) => ({ value: v.id, label: `${v.registration}${v.fleet_number ? ` (Fleet ${v.fleet_number})` : ""}` }))]}
              />
            </Field>
            <Field label="Odometer at job (km)" htmlFor="odo">
              <NumberInput id="odo" value={j.odometer || 0} onChange={(n) => set("odometer", n || null)} />
            </Field>
            <Field label="Fault reported" htmlFor="fault" className="sm:col-span-2">
              <TextArea id="fault" rows={2} className="!min-h-0" value={j.fault_reported || ""} onChange={(e) => set("fault_reported", e.target.value)} />
            </Field>
            <Field label="Diagnostic findings" htmlFor="diag" className="sm:col-span-2">
              <TextArea id="diag" rows={2} className="!min-h-0" value={j.diagnostic_findings || ""} onChange={(e) => set("diagnostic_findings", e.target.value)} />
            </Field>
          </div>
        </Card>
      )}

      <Card title="Dates">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Received" htmlFor="recv">
            <TextInput id="recv" type="date" value={j.date_received} onChange={(e) => set("date_received", e.target.value)} />
          </Field>
          <Field label="Scheduled" htmlFor="sched" error={errors.scheduled}>
            <TextInput id="sched" type="date" value={j.scheduled_date || ""} onChange={(e) => set("scheduled_date", e.target.value || null)} />
          </Field>
          <Field label="Time" htmlFor="time">
            <TextInput id="time" type="time" value={j.scheduled_time || ""} onChange={(e) => set("scheduled_time", e.target.value || null)} />
          </Field>
          <Field label="Completed" htmlFor="done">
            <TextInput id="done" type="date" value={j.completion_date || ""} onChange={(e) => set("completion_date", e.target.value || null)} />
          </Field>
        </div>
      </Card>

      <Card title="Labour">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Hours worked" htmlFor="hours">
            <NumberInput id="hours" value={j.labour_hours} onChange={(n) => set("labour_hours", Math.max(0, n))} />
          </Field>
          <Field label="Rate / hour" htmlFor="rate">
            <MoneyInput id="rate" value={j.labour_rate} onChange={(v) => set("labour_rate", v)} />
          </Field>
          <Field label="Call-out fee" htmlFor="callout">
            <MoneyInput id="callout" value={j.call_out_fee} onChange={(v) => set("call_out_fee", v)} />
          </Field>
          <div className="flex flex-col justify-end pb-3 text-sm">
            <span className="text-slate-500">Labour charge</span>
            <span className="tabular text-lg font-bold">{money(Math.round(j.labour_hours * j.labour_rate) + (j.call_out_fee || 0))}</span>
          </div>
        </div>
      </Card>

      <Card title="Materials">
        <MaterialsEditor materials={j.materials} onChange={(m) => set("materials", m)} markupPct={s.material_markup} />
      </Card>

      <Card title="Technician notes">
        <TextArea aria-label="Technician notes" rows={4} value={j.technician_notes || ""} onChange={(e) => set("technician_notes", e.target.value)} placeholder="What you found, what you did, anything to follow up…" />
      </Card>

      <FormActions>
        <Button variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={save} busy={busy}>
          {j.id ? "Save job" : "Create job"}
        </Button>
      </FormActions>
    </div>
  );
}

export function MaterialsEditor({ materials, onChange, markupPct }: { materials: JobMaterial[]; onChange: (m: JobMaterial[]) => void; markupPct: number }) {
  const upd = (id: string, patch: Partial<JobMaterial>) => onChange(materials.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  return (
    <div>
      {materials.length === 0 && <p className="mb-3 text-sm text-slate-500">List materials required for the job, then tick them off as used.</p>}
      <div className="space-y-3">
        {materials.map((m) => (
          <div key={m.id} className="rounded-2xl border border-slate-200 p-3" data-testid="material-row">
            <div className="flex items-center gap-2">
              <TextInput aria-label="Material description" placeholder="e.g. 2.5mm² surfix cable" value={m.description} onChange={(e) => upd(m.id, { description: e.target.value })} />
              <button type="button" aria-label="Remove material" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-red-600 hover:bg-red-50" onClick={() => onChange(materials.filter((x) => x.id !== m.id))}>
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Field label="Qty">
                <NumberInput aria-label="Material quantity" value={m.qty} onChange={(n) => upd(m.id, { qty: n })} />
              </Field>
              <Field label="Unit">
                <TextInput aria-label="Material unit" value={m.unit} onChange={(e) => upd(m.id, { unit: e.target.value })} />
              </Field>
              <Field label="Cost / unit">
                <MoneyInput
                  aria-label="Material unit cost"
                  value={m.unit_cost}
                  onChange={(v) => {
                    // keep auto-calculated selling prices in step with the cost; never overwrite a price typed by hand
                    const auto = !m.unit_price || m.unit_price === markup(m.unit_cost, markupPct);
                    upd(m.id, { unit_cost: v, unit_price: auto ? markup(v, markupPct) : m.unit_price });
                  }}
                />
              </Field>
            </div>
            <div className="mt-2 grid grid-cols-[1fr_auto] items-end gap-3">
              <Field label={`Sell / unit (cost + ${markupPct}% by default)`}>
                <MoneyInput aria-label="Material unit price" value={m.unit_price} onChange={(v) => upd(m.id, { unit_price: v })} />
              </Field>
              <label className="flex h-12 items-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-medium">
                <input type="checkbox" className="h-5 w-5" checked={m.used} onChange={(e) => upd(m.id, { used: e.target.checked })} aria-label="Material used" />
                Used
              </label>
            </div>
          </div>
        ))}
      </div>
      <Button variant="secondary" icon="plus" className="mt-3 w-full" onClick={() => onChange([...materials, { id: uuid(), description: "", qty: 1, unit: "each", unit_cost: 0, unit_price: 0, used: false }])}>
        Add material
      </Button>
    </div>
  );
}
