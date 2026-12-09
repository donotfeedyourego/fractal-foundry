"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Field, FormActions, NumberInput, PageHeader, TextArea, TextInput, useToast } from "@/components/ui";
import { NotFound, Page } from "@/components/Page";
import { useParam, useRecord } from "@/lib/hooks";
import { saveRecord } from "@/lib/repo";
import type { Customer, Vehicle } from "@/lib/types";

type Draft = Omit<Vehicle, "id" | "created_at" | "updated_at"> & Partial<Vehicle>;

function Inner() {
  const id = useParam("id");
  const customerId = useParam("customerId");
  const router = useRouter();
  const toast = useToast();
  const existing = useRecord<Vehicle>("vehicles", id);
  const [v, setV] = useState<Draft | null>(null);
  const customer = useRecord<Customer>("customers", v?.customer_id || customerId);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (v) return;
    if (id && existing) setV(existing);
    else if (!id && customerId) setV({ customer_id: customerId, registration: "" });
  }, [id, existing, customerId, v]);

  if (id && existing === null) return <NotFound what="vehicle" />;
  if (!v) return null;
  const set = <K extends keyof Draft>(k: K, val: Draft[K]) => setV((x) => ({ ...x!, [k]: val }));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={id ? "Edit vehicle" : "Add bus / vehicle"} subtitle={customer?.name} back />
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Registration number *" htmlFor="reg" error={error}>
            <TextInput id="reg" value={v.registration} onChange={(e) => set("registration", e.target.value.toUpperCase())} placeholder="e.g. CA 123-456" />
          </Field>
          <Field label="Fleet number" htmlFor="fleet">
            <TextInput id="fleet" value={v.fleet_number || ""} onChange={(e) => set("fleet_number", e.target.value)} />
          </Field>
          <Field label="Make" htmlFor="make">
            <TextInput id="make" value={v.make || ""} onChange={(e) => set("make", e.target.value)} placeholder="e.g. Mercedes-Benz" />
          </Field>
          <Field label="Model" htmlFor="model">
            <TextInput id="model" value={v.model || ""} onChange={(e) => set("model", e.target.value)} />
          </Field>
          <Field label="VIN" htmlFor="vin">
            <TextInput id="vin" value={v.vin || ""} onChange={(e) => set("vin", e.target.value.toUpperCase())} />
          </Field>
          <Field label="Odometer (km)" htmlFor="odo">
            <NumberInput id="odo" value={v.odometer || 0} onChange={(n) => set("odometer", n || null)} />
          </Field>
          <Field label="Notes" htmlFor="vnotes" className="sm:col-span-2">
            <TextArea id="vnotes" rows={3} value={v.notes || ""} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>
      </Card>
      <FormActions>
        <Button variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button
          className="flex-1"
          onClick={async () => {
            if (!v.registration.trim()) return setError("Enter the registration number.");
            const saved = await saveRecord("vehicles", { ...v, registration: v.registration.trim() });
            toast("Vehicle saved");
            router.replace(`/vehicles/view/?id=${saved.id}`);
          }}
        >
          Save vehicle
        </Button>
      </FormActions>
    </div>
  );
}
export default function VehicleEditPage() {
  return <Page><Inner /></Page>;
}
