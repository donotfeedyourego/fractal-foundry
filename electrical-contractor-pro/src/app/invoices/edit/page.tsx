"use client";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { PageHeader } from "@/components/ui";
import { DocEditor } from "@/components/DocEditor";
import { NotFound, Page } from "@/components/Page";
import { db } from "@/lib/db";
import { blankInvoice } from "@/lib/repo";
import { loadSettings } from "@/lib/settings";
import { useParam } from "@/lib/hooks";

function Inner() {
  const id = useParam("id");
  const customerId = useParam("customerId");
  const jobId = useParam("jobId");
  const quoteId = useParam("quoteId");
  const source = useParam("source") as "job" | "quote" | null;
  const draft = useLiveQuery(async () => {
    if (id) return (await db.invoices.get(id)) || null;
    const s = await loadSettings();
    const job = jobId ? await db.jobs.get(jobId) : undefined;
    let quote = quoteId ? await db.quotes.get(quoteId) : undefined;
    if (!quote && job?.quote_id) quote = await db.quotes.get(job.quote_id);
    if (quote?.deleted_at || quote?.status === "Rejected") quote = undefined;
    const customer = customerId ? await db.customers.get(customerId) : undefined;
    return blankInvoice(s, { customer, job, quote, source: source || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, source]);
  if (draft === undefined) return null;
  if (draft === null || ("deleted_at" in draft && draft.deleted_at)) return <NotFound what="invoice" />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={id ? `Edit ${draft.invoice_number}` : "New invoice"}
        back
        subtitle={
          !id && jobId && draft.quote_id ? (
            <span>
              Filled in from the accepted quotation ·{" "}
              <Link className="font-medium text-electric-600" href={`/invoices/edit/?jobId=${jobId}&source=job`}>
                use job labour &amp; materials instead
              </Link>
            </span>
          ) : !id && jobId ? (
            "Filled in from the job's labour and materials used"
          ) : undefined
        }
      />
      <DocEditor key={source || "default"} kind="invoice" initial={draft} />
    </div>
  );
}
export default function InvoiceEditPage() {
  return <Page><Inner /></Page>;
}
