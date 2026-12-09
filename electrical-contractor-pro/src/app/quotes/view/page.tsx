"use client";
import { STORAGE_PREFIX } from "@/lib/deploy";
import { LITE } from "@/lib/deploy";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, KV, LinkButton, Modal, SyncBadge, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { TotalsSummary } from "@/components/LineItems";
import { AttachmentSection } from "@/components/Attachments";
import { SignatureModal } from "@/components/SignaturePad";
import { NotFound, Page } from "@/components/Page";
import { attachmentDataUrl, useAll, useAttachments, useBlobUrl, useParam, useRecord, useSettings, useToday } from "@/lib/hooks";
import { docTotals, lineTotal, quoteStatus } from "@/lib/calc";
import { fmtDate, fmtDateTime, fmtQty, money, nowISO, uuid } from "@/lib/format";
import { acceptQuote, addAttachment, saveRecord, softDelete } from "@/lib/repo";
import { quotePdf } from "@/lib/pdf";
import { getBranding } from "@/lib/branding";
import { downloadBlob, emailLink, safeFileName, shareFile, whatsappLink } from "@/lib/files";
import type { Customer, Invoice, Job, Quote, QuoteStatus } from "@/lib/types";

function Inner() {
  const id = useParam("id");
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const s = useSettings();
  const q = useRecord<Quote>("quotes", id);
  const c = useRecord<Customer>("customers", q?.customer_id);
  const job = useRecord<Job>("jobs", q?.job_id);
  const invoices = (useAll<Invoice>("invoices") || []).filter((i) => i.quote_id === id && !i.cancelled);
  const atts = useAttachments("quote", id);
  const sig = atts.find((a) => a.id === q?.signature_id) || null;
  const sigUrl = useBlobUrl(sig);
  const [busy, setBusy] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [acceptOpen, setAcceptOpen] = useState(false);

  if (q === undefined) return null;
  if (!q || q.deleted_at) return <NotFound what="quotation" />;
  const status = quoteStatus(q, today);
  const total = docTotals(q).total;
  const message = `Good day ${c?.contact_person || c?.name || ""},\n\nPlease find our quotation ${q.quote_number}${q.description ? ` for ${q.description.split("\n")[0]}` : ""}. Total: ${money(total)}${q.vat_applicable ? " incl. VAT" : ""}. Valid until ${fmtDate(q.expiry_date)}.\n\nRegards,\n${s.business_name}${s.phone ? `\n${s.phone}` : ""}`;

  async function makePdf() {
    return quotePdf(q!, c || undefined, await getBranding(), sig ? await attachmentDataUrl(sig) : null);
  }
  async function markSent() {
    if (q!.status === "Draft") await saveRecord("quotes", { ...q!, status: "Sent", sent_at: nowISO() });
  }
  async function setStatus(st: QuoteStatus) {
    await saveRecord("quotes", { ...q!, status: st, ...(st === "Sent" && !q!.sent_at ? { sent_at: nowISO() } : {}) });
    toast(`Marked as ${st}`);
  }
  async function accept(signature?: { name: string; blob: Blob }) {
    let sigInfo: { name: string; attachmentId: string } | undefined;
    if (signature) {
      const a = await addAttachment({ entity_type: "quote", entity_id: q!.id, kind: "signature", blob: signature.blob, file_name: `acceptance-${q!.quote_number}.png` });
      sigInfo = { name: signature.name, attachmentId: a.id };
    }
    const j = await acceptQuote(q!.id, sigInfo);
    setAcceptOpen(false);
    setSigning(false);
    toast(LITE ? "Accepted · ready to invoice" : `Accepted · job ${j.job_number} is ready`);
  }

  return (
    <div>
      <div className="mb-4 flex items-start gap-2">
        <button type="button" aria-label="Back" onClick={() => router.push("/quotes/")} className="-ml-2 mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-slate-200">
          <Icon name="back" className="h-6 w-6" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-slate-500">Quotation</div>
          <h1 className="text-2xl font-bold text-ink">{q.quote_number}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge>{status}</Badge>
            <SyncBadge state={q._sync} />
          </div>
        </div>
        {!["Accepted"].includes(q.status) && (
          <Link href={`/quotes/edit/?id=${q.id}`} aria-label="Edit quotation" className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-glass">
            <Icon name="edit" />
          </Link>
        )}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Button
          className="col-span-2 sm:col-span-1"
          icon="share"
          busy={busy === "share"}
          onClick={async () => {
            setBusy("share");
            const blob = await makePdf();
            const r = await shareFile(blob, safeFileName(`Quotation_${q.quote_number}.pdf`), `Quotation ${q.quote_number}`, message);
            if (r !== "cancelled") await markSent();
            if (r === "downloaded") toast("PDF downloaded – attach it to WhatsApp or email");
            setBusy(null);
          }}
        >
          Share PDF
        </Button>
        <Button
          variant="secondary"
          icon="download"
          busy={busy === "pdf"}
          onClick={async () => {
            setBusy("pdf");
            downloadBlob(await makePdf(), safeFileName(`Quotation_${q.quote_number}.pdf`));
            setBusy(null);
          }}
        >
          Download PDF
        </Button>
        <Button
          variant="secondary"
          icon="file"
          busy={busy === "word"}
          onClick={async () => {
            setBusy("word");
            const { quoteDocx } = await import("@/lib/word");
            downloadBlob(await quoteDocx(q!, c || undefined, await getBranding()), safeFileName(`Quotation_${q.quote_number}.docx`));
            setBusy(null);
          }}
        >
          Word
        </Button>
        <a
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-glass px-4 font-semibold text-emerald-700"
          href={whatsappLink(c?.phone, message)}
          target="_blank"
          rel="noreferrer"
          onClick={() => void markSent()}
        >
          <Icon name="chat" /> WhatsApp
        </a>
        <a
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-glass px-4 font-semibold text-ink"
          href={emailLink(c?.email, `Quotation ${q.quote_number} from ${s.business_name}`, message)}
          onClick={() => void markSent()}
        >
          <Icon name="mail" /> Email
        </a>
      </div>

      {/* Workflow */}
      <Card className="mb-4">
        {q.status === "Accepted" ? (
          <div className="space-y-3">
            <p className="text-sm text-emerald-800">
              Accepted {q.accepted_at ? `on ${fmtDateTime(q.accepted_at)}` : ""}
              {q.signed_by ? ` · signed by ${q.signed_by}` : ""}.
            </p>
            {sigUrl && <img src={sigUrl} alt="Acceptance signature" className="h-20 rounded-xl border border-slate-200 p-2" />}
            <div className="grid gap-2 sm:grid-cols-2">
              {LITE ? null : job ? (
                <LinkButton href={`/jobs/view/?id=${job.id}`} variant="secondary" icon="jobs">
                  Open job {job.job_number}
                </LinkButton>
              ) : (
                <Button variant="secondary" icon="jobs" onClick={() => void accept()}>
                  Convert to job
                </Button>
              )}
              {invoices.length ? (
                <LinkButton href={`/invoices/view/?id=${invoices[0].id}`} variant="secondary" icon="receipt">
                  Open invoice {invoices[0].invoice_number}
                </LinkButton>
              ) : (
                <LinkButton href={`/invoices/edit/?quoteId=${q.id}${q.job_id ? `&jobId=${q.job_id}` : ""}`} icon="receipt">
                  Create invoice
                </LinkButton>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-slate-600">
              {status === "Expired" ? "This quotation has expired. Edit the dates to re-issue it, or mark the outcome." : LITE ? "When the customer accepts, turn this quotation into an invoice in one tap – no re-typing." : "When the customer accepts, a job is created automatically – no re-typing."}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Button variant="success" icon="check" onClick={() => setAcceptOpen(true)}>
                Accepted
              </Button>
              <Button variant="danger" onClick={() => void setStatus("Rejected")} disabled={q.status === "Rejected"}>
                Rejected
              </Button>
              <Button variant="secondary" onClick={() => void setStatus("Sent")} disabled={q.status !== "Draft"}>
                Mark sent
              </Button>
              <Button variant="secondary" onClick={() => void setStatus("Viewed")} disabled={!["Draft", "Sent"].includes(q.status)}>
                Mark viewed
              </Button>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Details">
          <dl className="divide-y divide-slate-100">
            <KV label="Customer">
              <Link className="text-electric-700" href={`/customers/view/?id=${q.customer_id}`}>
                {c?.name}
              </Link>
            </KV>
            <KV label="Issued">{fmtDate(q.issue_date)}</KV>
            <KV label="Valid until">{fmtDate(q.expiry_date)}</KV>
            <KV label="Sent">{q.sent_at ? fmtDateTime(q.sent_at) : undefined}</KV>
            <KV label="Order no.">{q.po_number}</KV>
            <KV label="Job">{!LITE && job ? <Link className="text-electric-700" href={`/jobs/view/?id=${job.id}`}>{job.job_number}</Link> : undefined}</KV>
            <KV label="Scope">{q.description}</KV>
          </dl>
        </Card>
        <Card title="Items">
          <ul className="mb-3 divide-y divide-slate-100">
            {q.lines.map((l) => (
              <li key={l.id} className="flex justify-between gap-3 py-2 text-[15px]">
                <span className="min-w-0">
                  <span className="block whitespace-pre-line">{l.description}</span>
                  <span className="text-xs text-slate-500">
                    {fmtQty(l.qty)} {l.unit} × {money(l.unit_price)}
                  </span>
                </span>
                <span className="tabular font-medium">{money(lineTotal(l))}</span>
              </li>
            ))}
          </ul>
          <TotalsSummary doc={q} />
        </Card>
        <Card title="Supporting photos" className="lg:col-span-2">
          <AttachmentSection entityType="quote" entityId={q.id} kind="photo" title="Photos" />
        </Card>
      </div>

      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <Button
          variant="secondary"
          icon="copy"
          onClick={async () => {
            sessionStorage.setItem(`${STORAGE_PREFIX}_duplicate_quote`, JSON.stringify({ ...q, lines: q.lines.map((l) => ({ ...l, id: uuid() })) }));
            router.push(`/quotes/edit/?customerId=${q.customer_id}&duplicate=1`);
          }}
        >
          Duplicate
        </Button>
        <Button
          variant="danger"
          icon="trash"
          onClick={async () => {
            if (q.status === "Accepted") return toast("Accepted quotations cannot be deleted.", "error");
            if (!confirm(`Delete quotation ${q.quote_number}?`)) return;
            await softDelete("quotes", q.id);
            router.replace("/quotes/");
          }}
        >
          Delete
        </Button>
      </div>

      <Modal
        open={acceptOpen}
        onClose={() => setAcceptOpen(false)}
        title="Quotation accepted"
        footer={
          <>
            <Button variant="secondary" onClick={() => void accept()}>
              Accept without signature
            </Button>
            <Button className="flex-1" icon="pen" onClick={() => setSigning(true)}>
              Customer signs
            </Button>
          </>
        }
      >
        <p className="text-[15px] text-slate-700">
          A job will be created from this quotation{job ? ` (linked to ${job.job_number})` : ""}. Would the customer like to sign the acceptance on your phone?
        </p>
      </Modal>
      <SignatureModal
        open={signing}
        onClose={() => setSigning(false)}
        defaultName={c?.contact_person || ""}
        statement={`I accept quotation ${q.quote_number} for ${money(total)}${q.vat_applicable ? " incl. VAT" : ""} and its terms and conditions.`}
        onSave={(r) => accept(r)}
      />
    </div>
  );
}

export default function QuoteViewPage() {
  return (
    <Page>
      <Inner />
    </Page>
  );
}
