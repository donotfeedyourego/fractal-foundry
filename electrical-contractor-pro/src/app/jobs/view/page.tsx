"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge, Button, Card, KV, LinkButton, Modal, Select, SyncBadge, TextArea, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { AttachmentSection } from "@/components/Attachments";
import { SignatureModal } from "@/components/SignaturePad";
import { NotFound, Page } from "@/components/Page";
import { useSession } from "@/components/AppShell";
import { attachmentDataUrl, useAll, useAttachments, useBlobUrl, useParam, useRecord, useSettings, useToday } from "@/lib/hooks";
import { docTotals, invoiceStatus, jobCosting, jobProfit, jobValue, quoteStatus } from "@/lib/calc";
import { fmtDate, fmtDateTime, fmtQty, money, nowISO } from "@/lib/format";
import { addAttachment, saveRecord, softDelete, updateJob } from "@/lib/repo";
import { jobReportPdf } from "@/lib/pdf";
import { getBranding } from "@/lib/branding";
import { safeFileName, shareFile, whatsappLink } from "@/lib/files";
import { can } from "@/lib/auth";
import { JOB_STATUSES, type Customer, type Expense, type Invoice, type Job, type JobStatus, type Payment, type Quote, type Vehicle } from "@/lib/types";

const NEXT: Partial<Record<JobStatus, JobStatus>> = {
  "New Request": "Scheduled",
  "Site Inspection Required": "Quotation Pending",
  Approved: "Scheduled",
  Scheduled: "In Progress",
  "Awaiting Materials": "In Progress",
  "In Progress": "Completed",
  "Awaiting Inspection": "Completed",
};

function Inner() {
  const id = useParam("id");
  const justCompleted = useParam("completed");
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const s = useSettings();
  const { session } = useSession();
  const job = useRecord<Job>("jobs", id);
  const customer = useRecord<Customer>("customers", job?.customer_id);
  const vehicle = useRecord<Vehicle>("vehicles", job?.vehicle_id);
  const quotes = useAll<Quote>("quotes") || [];
  const invoices = useAll<Invoice>("invoices") || [];
  const payments = useAll<Payment>("payments") || [];
  const expenses = useAll<Expense>("expenses") || [];
  const atts = useAttachments("job", id);
  const sig = atts.find((a) => a.id === job?.signature_id) || null;
  const sigUrl = useBlobUrl(sig);
  const [signing, setSigning] = useState(false);
  const [invoicePrompt, setInvoicePrompt] = useState(false);
  const [note, setNote] = useState("");
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const finance = can(session?.role, "finance");

  useEffect(() => {
    if (justCompleted && finance) setInvoicePrompt(true);
  }, [justCompleted, finance]);

  if (job === undefined) return null;
  if (!job || job.deleted_at) return <NotFound what="job" />;

  const jobQuotes = quotes.filter((q) => q.job_id === job.id || q.id === job.quote_id);
  const jobInvoices = invoices.filter((i) => i.job_id === job.id);
  const jobExpenses = expenses.filter((e) => e.job_id === job.id);
  const costing = jobCosting(job, expenses, s.vat_registered);
  const value = jobValue(job, invoices, quotes, costing);
  const profit = jobProfit(value.value, costing);

  async function setStatus(status: JobStatus) {
    const saved = await updateJob({ ...job!, status });
    toast(`Status: ${status}`);
    if (status === "Completed" && finance && !jobInvoices.some((i) => !i.cancelled)) setInvoicePrompt(true);
    return saved;
  }

  async function pdf(kind: "card" | "completion") {
    setPdfBusy(kind);
    try {
      const photos = atts.filter((a) => a.mime.startsWith("image/"));
      const load = async (k: string) =>
        (await Promise.all(photos.filter((a) => a.kind === k).map(async (a) => ({ dataUrl: (await attachmentDataUrl(a)) || "", caption: a.caption })))).filter((p) => p.dataUrl);
      const blob = await jobReportPdf(
        {
          job: job!,
          customer: customer || undefined,
          vehicle: vehicle || undefined,
          before: await load("photo_before"),
          after: kind === "completion" ? await load("photo_after") : [],
          signature: sig ? await attachmentDataUrl(sig) : null,
          kind,
        },
        await getBranding(),
      );
      const name = safeFileName(`${kind === "card" ? "JobCard" : "CompletionReport"}_${job!.job_number}.pdf`);
      const r = await shareFile(blob, name, `${job!.job_number} ${job!.title}`, `${kind === "card" ? "Job card" : "Job completion report"} ${job!.job_number}`);
      if (r === "downloaded") toast("PDF downloaded");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not create PDF", "error");
    } finally {
      setPdfBusy(null);
    }
  }

  const next = NEXT[job.status];

  return (
    <div>
      <div className="mb-4 flex items-start gap-2">
        <button type="button" aria-label="Back" onClick={() => router.push("/jobs/")} className="-ml-2 mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-slate-200">
          <Icon name="back" className="h-6 w-6" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-slate-500">{job.job_number}</div>
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">{job.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge>{job.status}</Badge>
            <Badge color="gray">{job.job_type}</Badge>
            <SyncBadge state={job._sync} />
          </div>
        </div>
        <Link href={`/jobs/edit/?id=${job.id}`} aria-label="Edit job" className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white">
          <Icon name="edit" />
        </Link>
      </div>

      {/* Status actions */}
      <div className="mb-4 flex gap-2">
        {next && (
          <Button className="flex-1" variant={next === "Completed" ? "success" : "primary"} icon={next === "Completed" ? "check" : "chevron"} onClick={() => void setStatus(next)}>
            {next === "In Progress" ? "Start job" : next === "Completed" ? "Mark completed" : `Move to ${next}`}
          </Button>
        )}
        <Select aria-label="Change status" className={next ? "!w-44" : ""} value={job.status} onChange={(e) => void setStatus(e.target.value as JobStatus)} options={JOB_STATUSES} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Customer & site">
          <Link href={`/customers/view/?id=${job.customer_id}`} className="text-lg font-semibold text-electric-700">
            {customer?.name}
          </Link>
          <dl className="mt-1 divide-y divide-slate-100">
            <KV label="Contact">{customer?.contact_person}</KV>
            <KV label="Site">{job.site_address}</KV>
            <KV label="Order no.">{job.po_number}</KV>
            <KV label="Site access">{customer?.site_access}</KV>
          </dl>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <a href={customer?.phone ? `tel:${customer.phone}` : undefined} className="flex flex-col items-center gap-1 rounded-xl bg-slate-100 py-2 text-xs font-semibold">
              <Icon name="phone" /> Call
            </a>
            <a
              target="_blank"
              rel="noreferrer"
              href={whatsappLink(customer?.phone, `Hi ${customer?.contact_person || customer?.name || ""}, regarding job ${job.job_number} (${job.title}): `)}
              className="flex flex-col items-center gap-1 rounded-xl bg-emerald-50 py-2 text-xs font-semibold text-emerald-700"
            >
              <Icon name="chat" /> WhatsApp
            </a>
            <a
              target="_blank"
              rel="noreferrer"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.site_address || customer?.physical_address || "")}`}
              className="flex flex-col items-center gap-1 rounded-xl bg-slate-100 py-2 text-xs font-semibold"
            >
              <Icon name="map" /> Directions
            </a>
          </div>
        </Card>

        <Card title="Details">
          <dl className="divide-y divide-slate-100">
            <KV label="Received">{fmtDate(job.date_received)}</KV>
            <KV label="Scheduled">{job.scheduled_date ? `${fmtDate(job.scheduled_date)} ${job.scheduled_time || ""}` : "Not scheduled"}</KV>
            <KV label="Completed">{job.completion_date ? fmtDate(job.completion_date) : undefined}</KV>
            <KV label="Technician">{job.technician}</KV>
            <KV label="Labour">{`${fmtQty(job.labour_hours)} h`}</KV>
            <KV label="Description">{job.description}</KV>
          </dl>
        </Card>

        {vehicle && (
          <Card title="Vehicle">
            <Link href={`/vehicles/view/?id=${vehicle.id}`} className="font-semibold text-electric-700">
              {vehicle.registration} {vehicle.fleet_number ? `· Fleet ${vehicle.fleet_number}` : ""}
            </Link>
            <dl className="divide-y divide-slate-100">
              <KV label="Make / model">{[vehicle.make, vehicle.model].filter(Boolean).join(" ")}</KV>
              <KV label="VIN">{vehicle.vin}</KV>
              <KV label="Odometer">{job.odometer ? `${job.odometer} km` : undefined}</KV>
              <KV label="Fault reported">{job.fault_reported}</KV>
              <KV label="Diagnosis">{job.diagnostic_findings}</KV>
            </dl>
          </Card>
        )}

        <Card title="Materials" action={<Link href={`/jobs/edit/?id=${job.id}`} className="text-sm font-semibold text-electric-600">Edit</Link>}>
          {job.materials.length === 0 ? (
            <p className="text-sm text-slate-500">No materials listed.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {job.materials.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={m.used}
                    aria-label={`${m.description} used`}
                    onChange={(e) => void saveRecord("jobs", { ...job, materials: job.materials.map((x) => (x.id === m.id ? { ...x, used: e.target.checked } : x)) })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{m.description || "(no description)"}</span>
                    <span className="text-xs text-slate-500">
                      {fmtQty(m.qty)} {m.unit} {m.used ? "· used" : "· required"}
                    </span>
                  </span>
                  {finance && <span className="tabular text-sm">{money(Math.round(m.qty * m.unit_price))}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Notes">
          {job.technician_notes ? <p className="mb-3 whitespace-pre-line text-[15px]">{job.technician_notes}</p> : <p className="mb-3 text-sm text-slate-500">No notes yet.</p>}
          <TextArea aria-label="Add a note" rows={2} className="!min-h-0" placeholder="Add a note (saved even offline)" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button
            variant="secondary"
            className="mt-2 w-full"
            disabled={!note.trim()}
            onClick={async () => {
              const stamp = fmtDateTime(nowISO());
              await saveRecord("jobs", { ...job, technician_notes: `${job.technician_notes ? job.technician_notes + "\n" : ""}[${stamp}] ${note.trim()}` });
              setNote("");
              toast("Note saved");
            }}
          >
            Add note
          </Button>
        </Card>

        <Card title="Photos" className="lg:col-span-2">
          <div className="space-y-5">
            <AttachmentSection entityType="job" entityId={job.id} kind="photo_before" title="Before" />
            <AttachmentSection entityType="job" entityId={job.id} kind="photo_after" title="After" />
            <AttachmentSection entityType="job" entityId={job.id} kind="document" title="Other files" accept="image/*,application/pdf" capture={false} />
          </div>
        </Card>

        <Card title="Customer sign-off">
          {job.signed_at ? (
            <div>
              {sigUrl && <img src={sigUrl} alt="Customer signature" className="h-24 rounded-xl border border-slate-200 bg-white p-2" />}
              <p className="mt-2 text-sm">
                Signed by <b>{job.signed_by}</b> on {fmtDateTime(job.signed_at)}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Not signed yet. Ask the customer to sign the job card on your phone.</p>
          )}
          <Button variant="secondary" icon="pen" className="mt-3 w-full" onClick={() => setSigning(true)}>
            {job.signed_at ? "Capture new signature" : "Capture signature"}
          </Button>
        </Card>

        <Card title="Reports">
          <div className="grid gap-2">
            <Button variant="secondary" icon="file" busy={pdfBusy === "card"} onClick={() => void pdf("card")}>
              Job card PDF
            </Button>
            <Button variant="secondary" icon="share" busy={pdfBusy === "completion"} onClick={() => void pdf("completion")}>
              Completion report PDF
            </Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Reports include photos and the customer signature. They are work records, not Certificates of Compliance.</p>
        </Card>

        {finance && (
          <Card title="Money" className="lg:col-span-2">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Mini label={`Job value (${value.source})`} value={money(value.value)} testid="job-value" />
              <Mini label="Materials cost" value={money(costing.materialsCost)} />
              <Mini label="Labour cost" value={money(costing.labourCost)} />
              <Mini label="Linked expenses" value={money(costing.expenses)} />
              <Mini label="Profit" value={money(profit)} tone={profit < 0 ? "red" : "green"} testid="job-profit" />
            </div>
            {costing.materialsCost > 0 && costing.expenses > 0 && (
              <p className="mt-2 text-xs text-amber-700">Tip: if a material purchase is both listed on the job and recorded as an expense against it, it is counted twice. Record it in one place.</p>
            )}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <LinkButton variant="secondary" icon="quote" href={`/quotes/edit/?jobId=${job.id}`}>
                Create quote
              </LinkButton>
              <LinkButton variant={job.status === "Completed" ? "primary" : "secondary"} icon="receipt" href={`/invoices/edit/?jobId=${job.id}`}>
                Create invoice
              </LinkButton>
              <LinkButton variant="secondary" icon="wallet" href={`/expenses/edit/?jobId=${job.id}`}>
                Record expense
              </LinkButton>
            </div>
            {(jobQuotes.length > 0 || jobInvoices.length > 0 || jobExpenses.length > 0) && (
              <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                {jobQuotes.map((q) => (
                  <LinkedRow key={q.id} href={`/quotes/view/?id=${q.id}`} label={`Quote ${q.quote_number}`} amount={docTotals(q).total} badge={quoteStatus(q, today)} />
                ))}
                {jobInvoices.map((i) => (
                  <LinkedRow key={i.id} href={`/invoices/view/?id=${i.id}`} label={`Invoice ${i.invoice_number}`} amount={docTotals(i).total} badge={invoiceStatus(i, payments, today)} />
                ))}
                {jobExpenses.map((e) => (
                  <LinkedRow key={e.id} href={`/expenses/edit/?id=${e.id}`} label={`Expense: ${e.description}`} amount={e.amount} badge={e.category} />
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {can(session?.role, "delete") && (
        <Button
          variant="danger"
          icon="trash"
          className="mt-6 w-full"
          onClick={async () => {
            if (jobInvoices.some((i) => !i.cancelled)) return toast("This job has invoices. Cancel them first.", "error");
            if (!confirm(`Delete job ${job.job_number}?`)) return;
            await softDelete("jobs", job.id);
            toast("Job deleted");
            router.replace("/jobs/");
          }}
        >
          Delete job
        </Button>
      )}

      <SignatureModal
        open={signing}
        onClose={() => setSigning(false)}
        defaultName={customer?.contact_person || ""}
        statement={`I confirm the work on job ${job.job_number} (${job.title}) ${["Completed", "Invoiced", "Paid"].includes(job.status) ? "has been completed" : "is authorised"}.`}
        onSave={async ({ name, blob }) => {
          const a = await addAttachment({ entity_type: "job", entity_id: job.id, kind: "signature", blob, file_name: `signature-${job.job_number}.png` });
          await saveRecord("jobs", { ...job, signed_by: name, signed_at: nowISO(), signature_id: a.id });
          setSigning(false);
          toast("Signature saved");
        }}
      />

      <Modal
        open={invoicePrompt}
        onClose={() => setInvoicePrompt(false)}
        title="Job completed 🎉"
        footer={
          <>
            <Button variant="secondary" onClick={() => setInvoicePrompt(false)}>
              Later
            </Button>
            <LinkButton href={`/invoices/edit/?jobId=${job.id}`} icon="receipt" className="flex-1">
              Create invoice now
            </LinkButton>
          </>
        }
      >
        <p className="text-[15px] text-slate-700">
          Generate the invoice for <b>{job.job_number}</b> now? It will be filled in from {job.quote_id ? "the accepted quotation" : "the labour and materials recorded on this job"} – no re-typing.
        </p>
      </Modal>
    </div>
  );
}

function Mini({ label, value, tone, testid }: { label: string; value: string; tone?: "red" | "green"; testid?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <div className="text-[11px] font-medium capitalize text-slate-500">{label}</div>
      <div data-testid={testid} className={`tabular mt-0.5 font-bold ${tone === "red" ? "text-red-600" : tone === "green" ? "text-emerald-700" : "text-navy-900"}`}>
        {value}
      </div>
    </div>
  );
}

function LinkedRow({ href, label, amount, badge }: { href: string; label: string; amount: number; badge: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center justify-between gap-2 py-2.5">
        <span className="truncate font-medium">{label}</span>
        <span className="flex items-center gap-2">
          <span className="tabular text-sm">{money(amount)}</span>
          <Badge>{badge}</Badge>
        </span>
      </Link>
    </li>
  );
}

export default function JobViewPage() {
  return (
    <Page>
      <Inner />
    </Page>
  );
}
