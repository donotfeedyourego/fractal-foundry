"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Field, FormActions, TextArea, TextInput, useToast } from "./ui";
import { CustomerPicker } from "./CustomerPicker";
import { LineItemsEditor, TotalsEditor } from "./LineItems";
import { useSettings } from "@/lib/hooks";
import { docTotals } from "@/lib/calc";
import { saveInvoice, saveQuote } from "@/lib/repo";
import { addDays } from "@/lib/format";
import type { Customer, Invoice, Quote } from "@/lib/types";

type QuoteDraft = Omit<Quote, "id" | "created_at" | "updated_at"> & Partial<Quote>;
type InvoiceDraft = Omit<Invoice, "id" | "created_at" | "updated_at"> & Partial<Invoice>;

export function DocEditor(props: { kind: "quote"; initial: QuoteDraft; extra?: React.ReactNode } | { kind: "invoice"; initial: InvoiceDraft; extra?: React.ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const s = useSettings();
  const [d, setD] = useState<QuoteDraft | InvoiceDraft>(props.initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const isQuote = props.kind === "quote";
  const set = (patch: Partial<QuoteDraft & InvoiceDraft>) => setD((x) => ({ ...x, ...patch }) as QuoteDraft | InvoiceDraft);
  const number = isQuote ? (d as QuoteDraft).quote_number : (d as InvoiceDraft).invoice_number;

  async function save() {
    const e: Record<string, string> = {};
    if (!d.customer_id) e.customer = "Choose a customer.";
    if (!d.lines.length) e.lines = "Add at least one line item.";
    if (d.lines.some((l) => !l.description.trim())) e.lines = "Every line needs a description.";
    if (d.lines.some((l) => l.qty <= 0)) e.lines = "Quantities must be more than zero.";
    const due = isQuote ? (d as QuoteDraft).expiry_date : (d as InvoiceDraft).due_date;
    if (due < d.issue_date) e.dates = isQuote ? "Expiry date is before the issue date." : "Due date is before the invoice date.";
    if (docTotals(d).total <= 0) e.lines = e.lines || "The total must be more than zero.";
    setErrors(e);
    if (Object.keys(e).length) return toast(Object.values(e)[0], "error");
    setBusy(true);
    try {
      if (isQuote) {
        const saved = await saveQuote(d as QuoteDraft);
        toast(d.id ? "Quotation saved" : `Quotation ${saved.quote_number} created`);
        router.replace(`/quotes/view/?id=${saved.id}`);
      } else {
        const saved = await saveInvoice(d as InvoiceDraft);
        toast(d.id ? "Invoice saved" : `Invoice ${saved.invoice_number} created`);
        router.replace(`/invoices/view/?id=${saved.id}`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card title={isQuote ? "Quotation" : d.vat_applicable ? "Tax invoice" : "Invoice"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <CustomerPicker
              value={d.customer_id}
              error={errors.customer}
              onChange={(c: Customer) => set({ customer_id: c.id, po_number: d.po_number || c.default_po_number || "" })}
            />
          </div>
          <Field label={isQuote ? "Quote number" : "Invoice number"} hint={d.id ? undefined : "Assigned when saved"}>
            <TextInput value={number} disabled />
          </Field>
          <Field label="Purchase order no." htmlFor="po">
            <TextInput id="po" value={d.po_number || ""} onChange={(e) => set({ po_number: e.target.value })} />
          </Field>
          <Field label={isQuote ? "Date issued" : "Invoice date"} htmlFor="issue">
            <TextInput
              id="issue"
              type="date"
              value={d.issue_date}
              onChange={(e) =>
                set(
                  isQuote
                    ? { issue_date: e.target.value, expiry_date: addDays(e.target.value, s.quote_validity_days) }
                    : { issue_date: e.target.value, due_date: addDays(e.target.value, s.payment_terms_days) },
                )
              }
            />
          </Field>
          <Field label={isQuote ? "Expiry date" : "Due date"} htmlFor="due" error={errors.dates}>
            <TextInput
              id="due"
              type="date"
              value={isQuote ? (d as QuoteDraft).expiry_date : (d as InvoiceDraft).due_date}
              onChange={(e) => set(isQuote ? { expiry_date: e.target.value } : { due_date: e.target.value })}
            />
          </Field>
          <Field label={isQuote ? "Job description / scope of work" : "Description of work"} htmlFor="desc" className="sm:col-span-2">
            <TextArea id="desc" rows={3} value={d.description || ""} onChange={(e) => set({ description: e.target.value })} />
          </Field>
        </div>
      </Card>

      <Card title="Items" action={errors.lines ? <span className="text-xs font-medium text-red-600">{errors.lines}</span> : undefined}>
        <LineItemsEditor lines={d.lines} onChange={(lines) => set({ lines })} defaults={{ labourRate: s.labour_rate, callOut: s.call_out_fee }} />
      </Card>

      <Card title="Totals">
        <TotalsEditor doc={d} onDiscount={(discount) => set({ discount })} />
      </Card>

      <Card title="Terms">
        <div className="space-y-4">
          <Field label="Payment terms" htmlFor="pterms">
            <TextArea id="pterms" rows={2} className="!min-h-0" value={d.payment_terms || ""} onChange={(e) => set({ payment_terms: e.target.value })} />
          </Field>
          <Field label={isQuote ? "Terms and conditions" : "Terms"} htmlFor="terms">
            <TextArea id="terms" rows={3} value={d.terms || ""} onChange={(e) => set({ terms: e.target.value })} />
          </Field>
          <Field label="Notes to customer" htmlFor="notes">
            <TextArea id="notes" rows={2} className="!min-h-0" value={d.notes || ""} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
        </div>
      </Card>

      {props.extra}

      <FormActions>
        <Button variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={save} busy={busy}>
          {isQuote ? "Save quotation" : "Save invoice"}
        </Button>
      </FormActions>
    </div>
  );
}
