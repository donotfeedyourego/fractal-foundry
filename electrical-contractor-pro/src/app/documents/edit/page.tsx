"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Field, FormActions, PageHeader, Select, TextArea, TextInput, useToast } from "@/components/ui";
import { AttachmentSection } from "@/components/Attachments";
import { NotFound, Page } from "@/components/Page";
import { db } from "@/lib/db";
import { useAll, useParam } from "@/lib/hooks";
import { saveRecord, softDelete } from "@/lib/repo";
import { uuid } from "@/lib/format";
import { DOCUMENT_CATEGORIES, type Customer, type DocumentRecord, type Job } from "@/lib/types";

type Draft = Omit<DocumentRecord, "created_at" | "updated_at"> & Partial<DocumentRecord>;

function Editor({ initial, isNew }: { initial: Draft; isNew: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const customers = (useAll<Customer>("customers") || []).sort((a, b) => a.name.localeCompare(b.name));
  const jobs = (useAll<Job>("jobs") || []).sort((a, b) => b.date_received.localeCompare(a.date_received));
  const files = useLiveQuery(() => db.attachments.where("entity_id").equals(initial.id).filter((a) => !a.deleted_at).count(), [initial.id]) || 0;
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const isCoc = d.category.startsWith("Certificate of Compliance");
  return (
    <div className="space-y-4">
      <Card title="File">
        <AttachmentSection entityType="document" entityId={d.id} kind="document" title="Document file(s)" accept="image/*,application/pdf" capture={false} />
      </Card>
      <Card title="Details">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title *" htmlFor="title" error={error} className="sm:col-span-2">
            <TextInput id="title" value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Public liability insurance 2026" />
          </Field>
          <Field label="Category" htmlFor="cat">
            <Select id="cat" value={d.category} onChange={(e) => set("category", e.target.value)} options={DOCUMENT_CATEGORIES} />
          </Field>
          <Field label="Customer" htmlFor="cust">
            <Select id="cust" value={d.customer_id || ""} onChange={(e) => set("customer_id", e.target.value || null)} options={[{ value: "", label: "— business document —" }, ...customers.map((c) => ({ value: c.id, label: c.name }))]} />
          </Field>
          <Field label="Job" htmlFor="job">
            <Select id="job" value={d.job_id || ""} onChange={(e) => set("job_id", e.target.value || null)} options={[{ value: "", label: "— none —" }, ...jobs.map((j) => ({ value: j.id, label: `${j.job_number} · ${j.title}` }))]} />
          </Field>
          <Field label="Issue date" htmlFor="issue">
            <TextInput id="issue" type="date" value={d.issue_date || ""} onChange={(e) => set("issue_date", e.target.value || null)} />
          </Field>
          <Field label="Expiry / renewal date" htmlFor="exp" hint="Shown as a reminder 30 days before">
            <TextInput id="exp" type="date" value={d.expiry_date || ""} onChange={(e) => set("expiry_date", e.target.value || null)} />
          </Field>
          <Field label={isCoc ? "Issued by (registered person) *" : "Issued by"} htmlFor="by">
            <TextInput id="by" value={d.issued_by || ""} onChange={(e) => set("issued_by", e.target.value)} />
          </Field>
          {isCoc && (
            <Field label="Issuer registration number *" htmlFor="reg" hint="Registration with the Department of Employment and Labour">
              <TextInput id="reg" value={d.issuer_registration || ""} onChange={(e) => set("issuer_registration", e.target.value)} />
            </Field>
          )}
          <Field label="Notes" htmlFor="notes" className="sm:col-span-2">
            <TextArea id="notes" rows={2} className="!min-h-0" value={d.notes || ""} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>
        {isCoc && (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            This app stores Certificates of Compliance; it does not create or validate them. Only a registered person may issue a CoC. Record who issued it.
          </p>
        )}
      </Card>
      {!isNew && (
        <Button
          variant="danger"
          icon="trash"
          className="w-full"
          onClick={async () => {
            if (!confirm("Delete this document?")) return;
            await softDelete("documents", d.id);
            router.replace("/documents/");
          }}
        >
          Delete document
        </Button>
      )}
      <FormActions>
        <Button
          variant="secondary"
          onClick={async () => {
            if (isNew) {
              const orphans = await db.attachments.where("entity_id").equals(d.id).toArray();
              await Promise.all(orphans.map((a) => db.attachments.delete(a.id)));
            }
            router.back();
          }}
        >
          Cancel
        </Button>
        <Button
          className="flex-1"
          onClick={async () => {
            if (!d.title.trim()) return setError("Give the document a title.");
            if (isCoc && (!d.issued_by?.trim() || !d.issuer_registration?.trim())) return setError("For a CoC, record the registered person who issued it and their registration number.");
            if (!files) return setError("Add the document file first.");
            await saveRecord("documents", { ...d, title: d.title.trim() });
            toast("Document saved");
            router.replace("/documents/");
          }}
        >
          Save document
        </Button>
      </FormActions>
    </div>
  );
}

function Inner() {
  const id = useParam("id");
  const customerId = useParam("customerId");
  const jobId = useParam("jobId");
  const draft = useLiveQuery(async () => {
    if (id) return (await db.documents.get(id)) || null;
    return { id: uuid(), title: "", category: "Other", customer_id: customerId, job_id: jobId } as Draft;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (draft === undefined) return null;
  if (draft === null || draft.deleted_at) return <NotFound what="document" />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={id ? "Document" : "Upload document"} back="/documents/" />
      <Editor initial={draft} isNew={!id} />
    </div>
  );
}
export default function DocumentEditPage() {
  return <Page><Inner /></Page>;
}
