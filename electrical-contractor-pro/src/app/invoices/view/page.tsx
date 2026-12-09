"use client";
import Link from "next/link";
import { LITE } from "@/lib/deploy";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, Field, KV, Modal, MoneyInput, Select, SyncBadge, TextInput, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { TotalsSummary } from "@/components/LineItems";
import { NotFound, Page } from "@/components/Page";
import { useAll, useParam, useRecord, useSettings, useToday } from "@/lib/hooks";
import { daysOverdue, docTotals, invoiceBalance, invoiceStatus, lineTotal, paidAmount } from "@/lib/calc";
import { fmtDate, fmtDateTime, fmtQty, money, nowISO } from "@/lib/format";
import { deletePayment, recordPayment, refreshJobFromInvoices, saveRecord, softDelete } from "@/lib/repo";
import { invoicePdf } from "@/lib/pdf";
import { getBranding } from "@/lib/branding";
import { downloadBlob, emailLink, safeFileName, shareFile, whatsappLink } from "@/lib/files";
import { PAYMENT_KINDS, PAYMENT_METHODS, type Customer, type Invoice, type Job, type Payment } from "@/lib/types";

function Inner() {
  const id = useParam("id");
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const s = useSettings();
  const inv = useRecord<Invoice>("invoices", id);
  const c = useRecord<Customer>("customers", inv?.customer_id);
  const job = useRecord<Job>("jobs", inv?.job_id);
  const payments = (useAll<Payment>("payments") || []).filter((p) => p.invoice_id === id).sort((a, b) => a.date.localeCompare(b.date));
  const [busy, setBusy] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);

  if (inv === undefined) return null;
  if (!inv || inv.deleted_at) return <NotFound what="invoice" />;
  const status = invoiceStatus(inv, payments, today);
  const total = docTotals(inv).total;
  const paid = paidAmount(inv.id, payments);
  const balance = invoiceBalance(inv, payments);
  const late = daysOverdue(inv, today);
  const title = inv.vat_applicable ? "Tax invoice" : "Invoice";
  const sendMsg = `Good day ${c?.contact_person || c?.name || ""},\n\nPlease find ${title.toLowerCase()} ${inv.invoice_number} for ${money(total)}, due ${fmtDate(inv.due_date)}.${s.bank_account_number ? `\n\nBanking details: ${s.bank_name || ""}, acc ${s.bank_account_number}${s.bank_branch_code ? `, branch ${s.bank_branch_code}` : ""}. Reference: ${inv.invoice_number}` : ""}\n\nThank you for your business.\n${s.business_name}`;
  const reminderMsg = `Good day ${c?.contact_person || c?.name || ""},\n\nFriendly reminder: invoice ${inv.invoice_number} (${fmtDate(inv.issue_date)}) has an outstanding balance of ${money(balance)}${late ? `, ${late} day${late === 1 ? "" : "s"} overdue` : `, due ${fmtDate(inv.due_date)}`}.${s.bank_account_number ? `\n\nPlease pay to ${s.bank_name || ""} acc ${s.bank_account_number}${s.bank_branch_code ? `, branch ${s.bank_branch_code}` : ""}, reference ${inv.invoice_number}.` : ""}\n\nIf you have already paid, please ignore this message. Thank you.\n${s.business_name}`;

  const makePdf = async () => invoicePdf(inv, c || undefined, await getBranding(), payments, job?.job_number);
  const markSent = async () => {
    if (!inv.sent_at) await saveRecord("invoices", { ...inv, sent_at: nowISO() });
  };
  const markReminded = async () => saveRecord("invoices", { ...inv, last_reminder_at: nowISO() });

  return (
    <div>
      <div className="mb-4 flex items-start gap-2">
        <button type="button" aria-label="Back" onClick={() => router.push("/invoices/")} className="-ml-2 mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-slate-200">
          <Icon name="back" className="h-6 w-6" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-slate-500">{title}</div>
          <h1 className="text-2xl font-bold text-ink">{inv.invoice_number}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge>{status}</Badge>
            {status === "Overdue" && <span className="text-xs font-semibold text-red-600">{late} days overdue</span>}
            <SyncBadge state={inv._sync} />
          </div>
        </div>
        {!inv.cancelled && (
          <Link href={`/invoices/edit/?id=${inv.id}`} aria-label="Edit invoice" className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-glass">
            <Icon name="edit" />
          </Link>
        )}
      </div>

      <Card className="mb-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-xs text-slate-500">Total</div>
            <div className="tabular font-bold">{money(total)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Paid</div>
            <div className="tabular font-bold text-emerald-700" data-testid="invoice-paid">
              {money(paid)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Balance</div>
            <div className={`tabular font-bold ${balance > 0 ? "text-amber-700" : ""}`} data-testid="invoice-balance">
              {money(balance)}
            </div>
          </div>
        </div>
        {!inv.cancelled && balance > 0 && (
          <Button variant="success" icon="plus" className="mt-4 w-full" onClick={() => setPayOpen(true)}>
            Record payment
          </Button>
        )}
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Button
          className="col-span-2 sm:col-span-1"
          icon="share"
          busy={busy === "share"}
          onClick={async () => {
            setBusy("share");
            const r = await shareFile(await makePdf(), safeFileName(`Invoice_${inv.invoice_number}.pdf`), `Invoice ${inv.invoice_number}`, sendMsg);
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
            downloadBlob(await makePdf(), safeFileName(`Invoice_${inv.invoice_number}.pdf`));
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
            const { invoiceDocx } = await import("@/lib/word");
            downloadBlob(await invoiceDocx(inv, c || undefined, await getBranding(), payments, LITE ? undefined : job?.job_number), safeFileName(`Invoice_${inv.invoice_number}.docx`));
            setBusy(null);
          }}
        >
          Word
        </Button>
        <a
          href={whatsappLink(c?.phone, sendMsg)}
          target="_blank"
          rel="noreferrer"
          onClick={() => void markSent()}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-glass px-4 font-semibold text-emerald-700"
        >
          <Icon name="chat" /> WhatsApp
        </a>
        <a
          href={emailLink(c?.email, `${title} ${inv.invoice_number} from ${s.business_name}`, sendMsg)}
          onClick={() => void markSent()}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-glass px-4 font-semibold text-ink"
        >
          <Icon name="mail" /> Email
        </a>
      </div>

      {!inv.cancelled && balance > 0 && (
        <Card title="Payment reminder" className="mb-4">
          <p className="text-sm text-slate-600">
            {inv.last_reminder_at ? `Last reminder sent ${fmtDateTime(inv.last_reminder_at)}.` : "No reminder sent yet."} Send a polite reminder with the balance and banking details.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a
              href={whatsappLink(c?.phone, reminderMsg)}
              target="_blank"
              rel="noreferrer"
              onClick={() => void markReminded()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 font-semibold text-white"
            >
              <Icon name="chat" /> WhatsApp reminder
            </a>
            <a
              href={emailLink(c?.email, `Reminder: invoice ${inv.invoice_number}`, reminderMsg)}
              onClick={() => void markReminded()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-glass px-4 font-semibold"
            >
              <Icon name="mail" /> Email reminder
            </a>
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Details">
          <dl className="divide-y divide-slate-100">
            <KV label="Customer">
              <Link className="text-electric-700" href={`/customers/view/?id=${inv.customer_id}`}>
                {c?.name}
              </Link>
            </KV>
            <KV label="Invoice date">{fmtDate(inv.issue_date)}</KV>
            <KV label="Due date">{fmtDate(inv.due_date)}</KV>
            <KV label="Job">{!LITE && job ? <Link className="text-electric-700" href={`/jobs/view/?id=${job.id}`}>{job.job_number}</Link> : undefined}</KV>
            <KV label="Quotation">{inv.quote_id ? <Link className="text-electric-700" href={`/quotes/view/?id=${inv.quote_id}`}>View</Link> : undefined}</KV>
            <KV label="Order no.">{inv.po_number}</KV>
            <KV label="Sent">{inv.sent_at ? fmtDateTime(inv.sent_at) : undefined}</KV>
            <KV label="Description">{inv.description}</KV>
          </dl>
        </Card>
        <Card title="Items">
          <ul className="mb-3 divide-y divide-slate-100">
            {inv.lines.map((l) => (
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
          <TotalsSummary doc={inv} paid={paid} />
        </Card>
        <Card title="Payments" className="lg:col-span-2">
          {payments.length === 0 ? (
            <p className="text-sm text-slate-500">No payments recorded.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2.5" data-testid="payment-row">
                  <span>
                    <span className="block font-medium">
                      {p.kind} · {p.method}
                    </span>
                    <span className="text-xs text-slate-500">
                      {fmtDate(p.date)} {p.reference ? `· ref ${p.reference}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular font-semibold text-emerald-700">{money(p.amount)}</span>
                    <button
                      type="button"
                      aria-label="Delete payment"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-red-600 hover:bg-red-50"
                      onClick={async () => {
                        if (!confirm(`Delete payment of ${money(p.amount)}?`)) return;
                        await deletePayment(p.id);
                        toast("Payment deleted");
                      }}
                    >
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        {!inv.cancelled ? (
          <Button
            variant="danger"
            onClick={async () => {
              if (paid > 0) return toast("This invoice has payments. Delete them first or issue a credit.", "error");
              if (!confirm(`Cancel invoice ${inv.invoice_number}? It stays on record, marked cancelled.`)) return;
              await saveRecord("invoices", { ...inv, cancelled: true });
              if (inv.job_id) {
                const remaining = await (await import("@/lib/db")).db.invoices.where("job_id").equals(inv.job_id).toArray();
                if (!remaining.some((x) => !x.cancelled && !x.deleted_at && x.id !== inv.id) && job && ["Invoiced", "Paid"].includes(job.status)) {
                  await saveRecord("jobs", { ...job, status: "Completed" });
                }
              }
              toast("Invoice cancelled");
            }}
          >
            Cancel invoice
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={async () => {
              await saveRecord("invoices", { ...inv, cancelled: false });
              await refreshJobFromInvoices(inv.job_id);
              toast("Invoice reinstated");
            }}
          >
            Reinstate invoice
          </Button>
        )}
        {inv.cancelled && (
          <Button
            variant="danger"
            icon="trash"
            onClick={async () => {
              if (!confirm("Delete this cancelled invoice permanently? Its number will not be reused.")) return;
              await softDelete("invoices", inv.id);
              router.replace("/invoices/");
            }}
          >
            Delete
          </Button>
        )}
      </div>

      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} invoice={inv} balance={balance} paidSoFar={paid} today={today} />
    </div>
  );
}

function PaymentModal({ open, onClose, invoice, balance, paidSoFar, today }: { open: boolean; onClose: () => void; invoice: Invoice; balance: number; paidSoFar: number; today: string }) {
  const toast = useToast();
  const [amount, setAmount] = useState(balance);
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<string>("EFT");
  const [reference, setReference] = useState("");
  const [kindTouched, setKindTouched] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  if (open && !opened) {
    setOpened(true);
    setAmount(balance);
    setDate(today);
    setReference("");
    setKindTouched(null);
  }
  if (!open && opened) setOpened(false);
  const autoKind = amount >= balance ? "Final payment" : paidSoFar === 0 ? "Deposit" : "Partial payment";
  const kind = kindTouched || autoKind;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record payment"
      footer={
        <Button
          className="flex-1"
          busy={busy}
          onClick={async () => {
            if (amount <= 0) return toast("Enter the amount received", "error");
            if (amount > balance && !confirm(`${money(amount)} is more than the balance of ${money(balance)}. Record anyway?`)) return;
            setBusy(true);
            try {
              await recordPayment({ invoice_id: invoice.id, amount, date, method, kind, reference });
              toast(`Payment of ${money(amount)} recorded`);
              onClose();
            } catch (e) {
              toast(e instanceof Error ? e.message : String(e), "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          Save payment
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Balance due on {invoice.invoice_number}: <b>{money(balance)}</b>
        </p>
        <Field label="Amount received" htmlFor="pay-amount">
          <MoneyInput id="pay-amount" value={amount} onChange={setAmount} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" htmlFor="pay-date">
            <TextInput id="pay-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Method" htmlFor="pay-method">
            <Select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)} options={PAYMENT_METHODS} />
          </Field>
        </div>
        <Field label="Type" htmlFor="pay-kind">
          <Select id="pay-kind" value={kind} onChange={(e) => setKindTouched(e.target.value)} options={PAYMENT_KINDS} />
        </Field>
        <Field label="Reference" htmlFor="pay-ref" hint="e.g. bank reference or receipt number">
          <TextInput id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

export default function InvoiceViewPage() {
  return (
    <Page>
      <Inner />
    </Page>
  );
}
