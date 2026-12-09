"use client";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Chips, EmptyState, Field, LoadingList, Modal, PageHeader, SearchBox, Select, TextArea, TextInput, cx, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { useBizData, useSettings, useToday } from "@/lib/hooks";
import { emailLink, whatsappLink } from "@/lib/files";
import { saveRecord } from "@/lib/repo";
import { invoiceBalance, quoteStatus } from "@/lib/calc";
import { fmtDate, fmtDateTime, money, nowISO } from "@/lib/format";
import { MESSAGE_CHANNELS, type Customer, type MessageChannel, type MessageLog } from "@/lib/types";

type Template = "custom" | "quote" | "payment" | "appointment" | "thanks";
const TEMPLATES: { value: Template; label: string }[] = [
  { value: "custom", label: "Write my own" },
  { value: "quote", label: "Quotation follow-up" },
  { value: "payment", label: "Payment reminder" },
  { value: "appointment", label: "Appointment confirmation" },
  { value: "thanks", label: "Thank you / job complete" },
];

export default function MessagesPage() {
  return (
    <Suspense fallback={<LoadingList />}>
      <Messages />
    </Suspense>
  );
}

/** Client communication log. Sending opens the phone's own WhatsApp, email or SMS app and records what was sent. */
function Messages() {
  const params = useSearchParams();
  const d = useBizData();
  const [q, setQ] = useState("");
  const [dir, setDir] = useState<"all" | "out" | "in">("all");
  const [compose, setCompose] = useState<null | { customer?: string; direction: "out" | "in" }>(params.get("customer") ? { customer: params.get("customer")!, direction: "out" } : null);

  const byId = useMemo(() => new Map((d?.customers || []).map((c) => [c.id, c])), [d]);
  const list = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (d?.messages || [])
      .filter((m) => dir === "all" || m.direction === dir)
      .filter((m) => {
        const t = `${byId.get(m.customer_id)?.name || ""} ${m.subject || ""} ${m.body} ${m.channel}`.toLowerCase();
        return terms.every((x) => t.includes(x));
      })
      .sort((a, b) => b.sent_at.localeCompare(a.sent_at));
  }, [d, q, dir, byId]);
  const groups = useMemo(() => {
    const g = new Map<string, MessageLog[]>();
    for (const m of list) g.set(m.customer_id, [...(g.get(m.customer_id) || []), m]);
    return [...g.entries()];
  }, [list]);

  return (
    <div>
      <PageHeader
        title="Messages"
        subtitle="Every WhatsApp, email, SMS and call with your clients in one place"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" icon="plus" onClick={() => setCompose({ direction: "in" })}>
              Log incoming
            </Button>
            <Button icon="send" onClick={() => setCompose({ direction: "out" })}>
              New message
            </Button>
          </div>
        }
      />
      <Chips
        value={dir}
        onChange={setDir}
        options={[
          { value: "all", label: "All", count: d?.messages.length },
          { value: "out", label: "Sent", count: d?.messages.filter((m) => m.direction === "out").length },
          { value: "in", label: "Received", count: d?.messages.filter((m) => m.direction === "in").length },
        ]}
      />
      <SearchBox value={q} onChange={setQ} placeholder="Search messages…" />
      {!d ? (
        <LoadingList />
      ) : groups.length === 0 ? (
        <EmptyState icon="message" title={d.messages.length ? "No messages match" : "No messages yet"} action={<Button icon="send" onClick={() => setCompose({ direction: "out" })}>Send a message</Button>}>
          Messages you send from here open in WhatsApp, your email app or SMS, and a copy is kept against the client. You can also log calls and messages you receive.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {groups.map(([cid, msgs]) => {
            const c = byId.get(cid);
            return (
              <section key={cid} className="card p-0">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
                  <Link href={`/customers/view/?id=${cid}`} className="min-w-0 truncate font-semibold text-ink hover:text-electric-600">
                    {c?.name || "Deleted client"}
                  </Link>
                  {c && (
                    <button type="button" className="shrink-0 text-sm font-semibold text-electric-600" onClick={() => setCompose({ customer: cid, direction: "out" })}>
                      Message
                    </button>
                  )}
                </div>
                <ul className="divide-y divide-slate-100">
                  {msgs.map((m) => (
                    <li key={m.id} className={cx("flex gap-3 px-5 py-3", m.direction === "in" && "bg-slate-50")}>
                      <span className={cx("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", m.direction === "out" ? "bg-electric-100 text-electric-600" : "bg-emerald-50 text-emerald-700")}>
                        <Icon name={m.channel === "Phone call" ? "phone" : m.direction === "out" ? "send" : "message"} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-slate-500">
                          {m.direction === "out" ? "Sent" : "Received"} · {m.channel} · {fmtDateTime(m.sent_at)}
                        </p>
                        {m.subject && <p className="mt-0.5 text-sm font-semibold text-ink">{m.subject}</p>}
                        <p className="mt-0.5 whitespace-pre-line break-words text-sm text-slate-700">{m.body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {compose && d && <Compose key={`${compose.customer}-${compose.direction}`} customers={d.customers} initialCustomer={compose.customer} direction={compose.direction} onClose={() => setCompose(null)} />}
    </div>
  );
}

function Compose({ customers, initialCustomer, direction, onClose }: { customers: Customer[]; initialCustomer?: string; direction: "out" | "in"; onClose: () => void }) {
  const d = useBizData();
  const s = useSettings();
  const today = useToday();
  const toast = useToast();
  const [customerId, setCustomerId] = useState(initialCustomer || "");
  const [channel, setChannel] = useState<MessageChannel>("WhatsApp");
  const [template, setTemplate] = useState<Template>("custom");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const c = customers.find((x) => x.id === customerId);
  const sorted = [...customers].sort((a, b) => a.name.localeCompare(b.name));
  const sign = `\n\n${s.contact_person || ""}${s.contact_person ? "\n" : ""}${s.business_name}${s.phone ? `\n${s.phone}` : ""}`;

  function fill(t: Template, cust = c) {
    setTemplate(t);
    if (t === "custom" || !d) return;
    const hi = `Hi ${cust?.contact_person || cust?.name || ""},`.replace(" ,", ",");
    if (t === "quote") {
      const open = d.quotes.filter((x) => x.customer_id === cust?.id && ["Sent", "Viewed"].includes(quoteStatus(x, today))).sort((a, b) => b.issue_date.localeCompare(a.issue_date))[0];
      setSubject(open ? `Quotation ${open.quote_number}` : "Your quotation");
      setBody(`${hi}\n\nI'm following up on ${open ? `quotation ${open.quote_number} sent on ${fmtDate(open.issue_date)}, valid until ${fmtDate(open.expiry_date)}` : "the quotation we sent you"}. Please let me know if you have any questions or would like us to go ahead.${sign}`);
    } else if (t === "payment") {
      const owing = d.invoices.filter((i) => i.customer_id === cust?.id && !i.cancelled).map((i) => ({ i, bal: invoiceBalance(i, d.payments) })).filter((x) => x.bal > 0);
      const total = owing.reduce((a, x) => a + x.bal, 0);
      setSubject(owing.length ? `Payment reminder: ${owing.map((x) => x.i.invoice_number).join(", ")}` : "Payment reminder");
      setBody(
        `${hi}\n\nThis is a friendly reminder that ${owing.length ? `${money(total)} is outstanding on ${owing.map((x) => `invoice ${x.i.invoice_number} (due ${fmtDate(x.i.due_date)})`).join(", ")}` : "payment on your account is outstanding"}.${s.bank_name ? `\n\nBank: ${s.bank_name}\nAccount name: ${s.bank_account_name || s.business_name}\nAccount no: ${s.bank_account_number || ""}\nBranch code: ${s.bank_branch_code || ""}` : ""}\n\nThank you.${sign}`,
      );
    } else if (t === "appointment") {
      const next = d.jobs.filter((j) => j.customer_id === cust?.id && j.scheduled_date && j.scheduled_date >= today).sort((a, b) => (a.scheduled_date || "").localeCompare(b.scheduled_date || ""))[0];
      setSubject(next ? `Appointment ${fmtDate(next.scheduled_date)}` : "Appointment confirmation");
      setBody(`${hi}\n\nThis confirms our appointment${next ? ` on ${fmtDate(next.scheduled_date)}${next.scheduled_time ? ` at ${next.scheduled_time}` : ""} for ${next.title}${next.site_address ? ` at ${next.site_address}` : ""}` : ""}. Please let me know if the time no longer suits you.${sign}`);
    } else if (t === "thanks") {
      setSubject("Thank you");
      setBody(`${hi}\n\nThank you for choosing ${s.business_name}. The work is complete — please don't hesitate to contact us if you need anything else.${sign}`);
    }
  }

  const target = c ? (channel === "Email" ? c.email : c.phone) : undefined;
  const sendable = direction === "out" && (channel === "WhatsApp" || channel === "Email" || channel === "SMS");
  const href = !c
    ? undefined
    : channel === "WhatsApp"
      ? whatsappLink(c.phone, body)
      : channel === "Email"
        ? emailLink(c.email, subject, body)
        : channel === "SMS"
          ? `sms:${encodeURIComponent(c.phone || "")}?body=${encodeURIComponent(body)}`
          : undefined;

  async function save(open: boolean) {
    if (!c || !body.trim()) return;
    setSaving(true);
    await saveRecord<MessageLog>("messages", { customer_id: c.id, channel, direction, subject: subject.trim() || undefined, body: body.trim(), sent_at: nowISO(), related_type: null, related_id: null } as MessageLog);
    if (open && href) window.open(href, channel === "WhatsApp" ? "_blank" : "_self");
    toast(direction === "out" ? (open ? `Opening ${channel}… a copy is saved` : "Saved to the log") : "Logged");
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={direction === "out" ? "New message" : "Log an incoming message or call"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {sendable && (
            <Button variant="secondary" disabled={!c || !body.trim() || saving} onClick={() => save(false)}>
              Log only
            </Button>
          )}
          <Button icon={sendable ? "send" : "check"} disabled={!c || !body.trim() || saving || (sendable && !target)} onClick={() => save(sendable)}>
            {sendable ? `Send via ${channel}` : "Save"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Client" htmlFor="msg-client">
          <Select
            id="msg-client"
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              if (template !== "custom") fill(template, customers.find((x) => x.id === e.target.value));
            }}
            options={[{ value: "", label: "Choose a client…" }, ...sorted.map((x) => ({ value: x.id, label: x.name }))]}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={direction === "out" ? "Send by" : "Received by"} htmlFor="msg-channel">
            <Select id="msg-channel" value={channel} onChange={(e) => setChannel(e.target.value as MessageChannel)} options={MESSAGE_CHANNELS} />
          </Field>
          {direction === "out" && (
            <Field label="Template" htmlFor="msg-template">
              <Select id="msg-template" value={template} onChange={(e) => fill(e.target.value as Template)} options={TEMPLATES} />
            </Field>
          )}
        </div>
        {c && sendable && !target && <p className="rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-800">This client has no {channel === "Email" ? "email address" : "phone number"} saved. Add it on the client&apos;s profile first.</p>}
        {(channel === "Email" || direction === "in") && (
          <Field label="Subject" htmlFor="msg-subject">
            <TextInput id="msg-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
        )}
        <Field label={direction === "out" ? "Message" : "What was said"} htmlFor="msg-body">
          <TextArea id="msg-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
