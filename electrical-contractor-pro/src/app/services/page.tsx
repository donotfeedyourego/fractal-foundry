"use client";
import { useState } from "react";
import { Button, EmptyState, Field, List, ListRow, Modal, MoneyInput, PageHeader, Select, TextArea, TextInput, useToast } from "@/components/ui";
import { useAll } from "@/lib/hooks";
import { saveRecord, softDelete } from "@/lib/repo";
import { money } from "@/lib/format";
import type { LineType, SavedService } from "@/lib/types";

type Draft = Partial<SavedService> & { name: string; type: LineType; description: string; unit: string; unit_price: number };
const blank: Draft = { name: "", type: "service", description: "", unit: "each", unit_price: 0 };

export default function ServicesPage() {
  const services = useAll<SavedService>("services");
  const toast = useToast();
  const [edit, setEdit] = useState<Draft | null>(null);
  const list = (services || []).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div>
      <PageHeader title="Saved services" back="/more/" subtitle="Reusable lines for quotes and invoices" actions={<Button icon="plus" onClick={() => setEdit({ ...blank })}>New</Button>} />
      {services && list.length === 0 ? (
        <EmptyState icon="star" title="No saved services" action={<Button icon="plus" onClick={() => setEdit({ ...blank })}>Add service</Button>}>
          e.g. “Install double plug point”, “COC inspection – house”, “Bus battery replacement (labour)”.
        </EmptyState>
      ) : (
        <List>
          {list.map((s) => (
            <ListRow key={s.id} onClick={() => setEdit(s)} title={s.name} subtitle={`${s.type} · per ${s.unit}`} right={<span className="tabular font-semibold">{money(s.unit_price)}</span>} />
          ))}
        </List>
      )}
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? "Edit service" : "New service"}
        footer={
          <>
            {edit?.id && (
              <Button
                variant="danger"
                icon="trash"
                onClick={async () => {
                  await softDelete("services", edit.id!);
                  setEdit(null);
                }}
              >
                Delete
              </Button>
            )}
            <Button
              className="flex-1"
              onClick={async () => {
                if (!edit!.name.trim()) return toast("Enter a name", "error");
                await saveRecord("services", { ...edit!, description: edit!.description || edit!.name });
                setEdit(null);
                toast("Service saved");
              }}
            >
              Save
            </Button>
          </>
        }
      >
        {edit && (
          <div className="space-y-3">
            <Field label="Name" htmlFor="sv-name">
              <TextInput id="sv-name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field label="Description on documents" htmlFor="sv-desc">
              <TextArea id="sv-desc" rows={3} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Type" htmlFor="sv-type">
                <Select id="sv-type" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as LineType })} options={["labour", "material", "service", "other"]} />
              </Field>
              <Field label="Unit" htmlFor="sv-unit">
                <TextInput id="sv-unit" value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} />
              </Field>
              <Field label="Price" htmlFor="sv-price">
                <MoneyInput id="sv-price" value={edit.unit_price} onChange={(v) => setEdit({ ...edit, unit_price: v })} />
              </Field>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
