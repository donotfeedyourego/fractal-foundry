"use client";
import { STORAGE_PREFIX } from "@/lib/deploy";
import { useLiveQuery } from "dexie-react-hooks";
import { PageHeader } from "@/components/ui";
import { DocEditor } from "@/components/DocEditor";
import { NotFound, Page } from "@/components/Page";
import { db } from "@/lib/db";
import { blankQuote } from "@/lib/repo";
import { loadSettings } from "@/lib/settings";
import { useParam } from "@/lib/hooks";
import type { Quote } from "@/lib/types";

function Inner() {
  const id = useParam("id");
  const customerId = useParam("customerId");
  const jobId = useParam("jobId");
  const duplicate = useParam("duplicate");
  const draft = useLiveQuery(async () => {
    if (id) return (await db.quotes.get(id)) || null;
    const s = await loadSettings();
    const job = jobId ? await db.jobs.get(jobId) : undefined;
    const c = customerId ? await db.customers.get(customerId) : job ? await db.customers.get(job.customer_id) : undefined;
    const blank = await blankQuote(s, c, job);
    const dup = duplicate ? sessionStorage.getItem(`${STORAGE_PREFIX}_duplicate_quote`) : null;
    if (dup) {
      const src = JSON.parse(dup) as Quote;
      return { ...blank, description: src.description, lines: src.lines, discount: src.discount, terms: src.terms, payment_terms: src.payment_terms, notes: src.notes, po_number: src.po_number };
    }
    return blank;
    // Only build the draft once: later edits live in the editor's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (draft === undefined) return null;
  if (draft === null || ("deleted_at" in draft && draft.deleted_at)) return <NotFound what="quotation" />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={id ? `Edit ${draft.quote_number}` : "New quotation"} back />
      <DocEditor kind="quote" initial={draft} />
    </div>
  );
}
export default function QuoteEditPage() {
  return <Page><Inner /></Page>;
}
