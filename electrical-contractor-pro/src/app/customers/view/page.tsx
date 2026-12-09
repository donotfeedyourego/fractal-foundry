"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, Chips, EmptyState, KV, LinkButton, List, ListRow, PageHeader, SyncBadge, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { AttachmentSection } from "@/components/Attachments";
import { NotFound, Page } from "@/components/Page";
import { useSession } from "@/components/AppShell";
import { useAll, useParam, useRecord, useToday } from "@/lib/hooks";
import { customerStatement, docTotals, invoiceBalance, invoiceStatus, quoteStatus } from "@/lib/calc";
import { fmtDate, money } from "@/lib/format";
import { softDelete } from "@/lib/repo";
import { statementPdf } from "@/lib/pdf";
import { getBranding } from "@/lib/branding";
import { emailLink, safeFileName, shareFile, whatsappLink } from "@/lib/files";
import { can } from "@/lib/auth";
import { LITE } from "@/lib/deploy";
import { CUSTOMER_CATEGORIES, type Customer, type Invoice, type Job, type Payment, type Quote, type Vehicle } from "@/lib/types";

function Inner() {
  const id = useParam("id");
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const { session } = useSession();
  const c = useRecord<Customer>("customers", id);
  const jobs = (useAll<Job>("jobs") || []).filter((j) => j.customer_id === id);
  const quotes = (useAll<Quote>("quotes") || []).filter((q) => q.customer_id === id);
  const invoices = (useAll<Invoice>("invoices") || []).filter((i) => i.customer_id === id);
  const payments = (useAll<Payment>("payments") || []).filter((p) => p.customer_id === id);
  const vehicles = (useAll<Vehicle>("vehicles") || []).filter((v) => v.customer_id === id);
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState(false);
  const finance = can(session?.role, "finance");

  if (c === undefined) return null;
  if (!c || c.deleted_at) return <NotFound what="customer" />;

  const balance = invoices.reduce((s, i) => s + invoiceBalance(i, payments), 0);
  const billed = invoices.filter((i) => !i.cancelled).reduce((s, i) => s + docTotals(i).total, 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const cat = CUSTOMER_CATEGORIES.find((x) => x.value === c.category)?.label;
  const tabs = [
    { value: "overview", label: "Overview" },
    ...(LITE ? [] : [{ value: "jobs", label: "Jobs", count: jobs.length }]),
    ...(!LITE && (c.category === "bus" || vehicles.length) ? [{ value: "vehicles", label: "Buses", count: vehicles.length }] : []),
    ...(finance
      ? [
          { value: "quotes", label: "Quotes", count: quotes.length },
          { value: "invoices", label: "Invoices", count: invoices.length },
          { value: "payments", label: "Payments", count: payments.length },
        ]
      : []),
    { value: "files", label: "Files" },
  ];

  async function statement() {
    setBusy(true);
    try {
      const blob = await statementPdf(c!, invoices, payments, await getBranding(), today);
      const r = await shareFile(blob, safeFileName(`Statement_${c!.name}_${today}.pdf`), `Statement for ${c!.name}`, `Statement of account, balance ${money(balance)}`);
      if (r === "downloaded") toast("Statement downloaded");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title={c.name}
        back="/customers/"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {c.ref_no} <Badge color="gray">{cat}</Badge> <SyncBadge state={c._sync} />
          </span>
        }
        actions={
          <Link href={`/customers/edit/?id=${c.id}`} aria-label="Edit customer" className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-glass">
            <Icon name="edit" />
          </Link>
        }
      />
      <div className={`mb-4 grid gap-2 ${LITE ? "grid-cols-3" : "grid-cols-4"}`}>
        <a href={c.phone ? `tel:${c.phone}` : undefined} className={`card flex flex-col items-center gap-1 py-3 text-xs font-semibold ${c.phone ? "text-ink" : "pointer-events-none text-slate-300"}`}>
          <Icon name="phone" /> Call
        </a>
        <a
          href={c.phone ? whatsappLink(c.phone, `Hi ${c.contact_person || c.name}, `) : undefined}
          target="_blank"
          rel="noreferrer"
          className={`card flex flex-col items-center gap-1 py-3 text-xs font-semibold ${c.phone ? "text-emerald-700" : "pointer-events-none text-slate-300"}`}
        >
          <Icon name="chat" /> WhatsApp
        </a>
        <a href={c.email ? emailLink(c.email, "", "") : undefined} className={`card flex flex-col items-center gap-1 py-3 text-xs font-semibold ${c.email ? "text-ink" : "pointer-events-none text-slate-300"}`}>
          <Icon name="mail" /> Email
        </a>
        {!LITE && <Link href={`/messages/?customer=${c.id}`} className="card flex flex-col items-center gap-1 py-3 text-xs font-semibold text-electric-600">
          <Icon name="message" /> Message
        </Link>}
      </div>
      <div className={`mb-4 grid grid-cols-2 gap-2 ${LITE ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
        {!LITE && (
          <LinkButton href={`/jobs/new/?customerId=${c.id}`} icon="plus">
            Job
          </LinkButton>
        )}
        {finance && (
          <LinkButton href={`/quotes/edit/?customerId=${c.id}`} variant="secondary" icon="quote">
            Quote
          </LinkButton>
        )}
        {finance && (
          <LinkButton href={`/invoices/edit/?customerId=${c.id}`} variant="secondary" icon="receipt">
            Invoice
          </LinkButton>
        )}
        {finance && (
          <Button variant="secondary" icon="file" onClick={statement} busy={busy}>
            Statement
          </Button>
        )}
      </div>

      <Chips value={tab} onChange={setTab} options={tabs} />

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {finance && (
            <Card title="Account">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-xs text-slate-500">Billed</div>
                  <div className="tabular font-bold">{money(billed)}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Paid</div>
                  <div className="tabular font-bold text-emerald-700">{money(paid)}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Balance</div>
                  <div className={`tabular font-bold ${balance > 0 ? "text-amber-700" : ""}`} data-testid="customer-balance">
                    {money(balance)}
                  </div>
                </div>
              </div>
            </Card>
          )}
          <Card title="Contact details">
            <dl className="divide-y divide-slate-100">
              <KV label="Contact person">{c.contact_person}</KV>
              <KV label="Phone">{c.phone}</KV>
              <KV label="Email">{c.email}</KV>
              <KV label="Address">{c.physical_address}</KV>
              <KV label="Billing address">{c.billing_address !== c.physical_address ? c.billing_address : undefined}</KV>
              <KV label="VAT number">{c.vat_number}</KV>
              <KV label="Principal">{c.principal}</KV>
              <KV label="Facilities manager">{c.facilities_manager}</KV>
              <KV label="Procurement">{c.procurement_contact}</KV>
              <KV label="Default PO">{c.default_po_number}</KV>
              <KV label="Site access">{c.site_access}</KV>
              <KV label="Fleet manager">{c.fleet_manager}</KV>
              <KV label="Notes">{c.notes}</KV>
              <KV label="Customer since">{fmtDate(c.created_at)}</KV>
            </dl>
          </Card>
          {!LITE && <Card title="Recent service history">
            {jobs.length === 0 ? (
              <p className="text-sm text-slate-500">No jobs yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {[...jobs]
                  .sort((a, b) => (b.completion_date || b.date_received).localeCompare(a.completion_date || a.date_received))
                  .slice(0, 6)
                  .map((j) => (
                    <li key={j.id}>
                      <Link href={`/jobs/view/?id=${j.id}`} className="flex items-center justify-between gap-2 py-2.5">
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{j.title}</span>
                          <span className="text-xs text-slate-500">
                            {j.job_number} · {fmtDate(j.completion_date || j.scheduled_date || j.date_received)}
                          </span>
                        </span>
                        <Badge>{j.status}</Badge>
                      </Link>
                    </li>
                  ))}
              </ul>
            )}
          </Card>}
          {can(session?.role, "delete") && (
            <Card>
              <Button
                variant="danger"
                icon="trash"
                className="w-full"
                onClick={async () => {
                  if (jobs.length || invoices.length || quotes.length) {
                    toast("This customer has jobs, quotes or invoices. Delete or reassign those first.", "error");
                    return;
                  }
                  if (!confirm(`Delete ${c.name}? This cannot be undone.`)) return;
                  await softDelete("customers", c.id);
                  toast("Customer deleted");
                  router.replace("/customers/");
                }}
              >
                Delete customer
              </Button>
            </Card>
          )}
        </div>
      )}

      {tab === "jobs" &&
        (jobs.length === 0 ? (
          <EmptyState icon="jobs" title="No jobs yet" action={<LinkButton href={`/jobs/new/?customerId=${c.id}`}>New job</LinkButton>} />
        ) : (
          <List>
            {[...jobs]
              .sort((a, b) => b.date_received.localeCompare(a.date_received))
              .map((j) => (
                <ListRow key={j.id} href={`/jobs/view/?id=${j.id}`} title={j.title} subtitle={`${j.job_number} · ${fmtDate(j.scheduled_date || j.date_received)}`} right={<Badge>{j.status}</Badge>} />
              ))}
          </List>
        ))}

      {tab === "vehicles" && (
        <div className="space-y-3">
          <LinkButton href={`/vehicles/edit/?customerId=${c.id}`} icon="plus" className="w-full">
            Add bus / vehicle
          </LinkButton>
          {vehicles.length > 0 && (
            <List>
              {vehicles
                .sort((a, b) => (a.fleet_number || a.registration).localeCompare(b.fleet_number || b.registration))
                .map((v) => (
                  <ListRow
                    key={v.id}
                    href={`/vehicles/view/?id=${v.id}`}
                    title={`${v.registration}${v.fleet_number ? ` · Fleet ${v.fleet_number}` : ""}`}
                    subtitle={[v.make, v.model, v.vin && `VIN ${v.vin}`].filter(Boolean).join(" · ")}
                    right={<span className="text-xs text-slate-500">{jobs.filter((j) => j.vehicle_id === v.id).length} jobs</span>}
                  />
                ))}
            </List>
          )}
        </div>
      )}

      {tab === "quotes" &&
        (quotes.length === 0 ? (
          <EmptyState icon="quote" title="No quotations" action={<LinkButton href={`/quotes/edit/?customerId=${c.id}`}>New quote</LinkButton>} />
        ) : (
          <List>
            {[...quotes]
              .sort((a, b) => b.issue_date.localeCompare(a.issue_date))
              .map((q) => (
                <ListRow key={q.id} href={`/quotes/view/?id=${q.id}`} title={q.quote_number} subtitle={fmtDate(q.issue_date)} right={<><div className="tabular font-semibold">{money(docTotals(q).total)}</div><Badge>{quoteStatus(q, today)}</Badge></>} />
              ))}
          </List>
        ))}

      {tab === "invoices" &&
        (invoices.length === 0 ? (
          <EmptyState icon="receipt" title="No invoices" action={<LinkButton href={`/invoices/edit/?customerId=${c.id}`}>New invoice</LinkButton>} />
        ) : (
          <List>
            {[...invoices]
              .sort((a, b) => b.issue_date.localeCompare(a.issue_date))
              .map((i) => (
                <ListRow
                  key={i.id}
                  href={`/invoices/view/?id=${i.id}`}
                  title={i.invoice_number}
                  subtitle={`${fmtDate(i.issue_date)} · due ${fmtDate(i.due_date)}`}
                  right={<><div className="tabular font-semibold">{money(docTotals(i).total)}</div><Badge>{invoiceStatus(i, payments, today)}</Badge></>}
                />
              ))}
          </List>
        ))}

      {tab === "payments" && (
        <Card title="Statement of account">
          {invoices.length === 0 ? (
            <p className="text-sm text-slate-500">No transactions yet.</p>
          ) : (
            <div className="-mx-4 overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-slate-500">
                    <th className="px-4 py-2">Date</th>
                    <th className="py-2">Reference</th>
                    <th className="py-2 text-right">Debit</th>
                    <th className="py-2 text-right">Credit</th>
                    <th className="px-4 py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {customerStatement(invoices, payments).map((r, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="px-4 py-2">{fmtDate(r.date)}</td>
                      <td className="py-2">{r.reference}</td>
                      <td className="tabular py-2 text-right">{r.debit ? money(r.debit) : ""}</td>
                      <td className="tabular py-2 text-right text-emerald-700">{r.credit ? money(r.credit) : ""}</td>
                      <td className="tabular px-4 py-2 text-right font-semibold">{money(r.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "files" && (
        <Card>
          <AttachmentSection entityType="customer" entityId={c.id} kind="document" title="Documents and photos" accept="image/*,application/pdf" capture={false} />
        </Card>
      )}
    </div>
  );
}

export default function CustomerViewPage() {
  return (
    <Page>
      <Inner />
    </Page>
  );
}
