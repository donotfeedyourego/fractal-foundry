"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { Badge, Card, cx } from "@/components/ui";
import { IncomeExpenseChart } from "@/components/Charts";
import { useSession } from "@/components/AppShell";
import { useAll, useSettings, useToday } from "@/lib/hooks";
import { can } from "@/lib/auth";
import { addDays, fmtDate, fmtMonth, money } from "@/lib/format";
import {
  docTotals,
  expenseNet,
  invoiceBalance,
  invoiceStatus,
  jobCosting,
  jobValue,
  lastMonths,
  monthlySummary,
  quoteStatus,
} from "@/lib/calc";
import type { Customer, Expense, Invoice, Job, Payment, Quote } from "@/lib/types";

const ACTIVE: Job["status"][] = ["Approved", "Scheduled", "In Progress", "Awaiting Materials", "Awaiting Inspection"];

export default function Dashboard() {
  const { session } = useSession();
  const s = useSettings();
  const today = useToday();
  const customers = useAll<Customer>("customers");
  const jobs = useAll<Job>("jobs");
  const quotes = useAll<Quote>("quotes");
  const invoices = useAll<Invoice>("invoices");
  const payments = useAll<Payment>("payments");
  const expenses = useAll<Expense>("expenses");
  const finance = can(session?.role, "finance");

  const d = useMemo(() => {
    if (!jobs || !quotes || !invoices || !payments || !expenses || !customers) return null;
    const month = today.slice(0, 7);
    const cust = new Map(customers.map((c) => [c.id, c]));
    const invMonth = invoices.filter((i) => !i.cancelled && i.issue_date.startsWith(month));
    const revenue = invMonth.reduce((sum, i) => sum + docTotals(i).net, 0);
    const received = payments.filter((p) => p.date.startsWith(month)).reduce((sum, p) => sum + p.amount, 0);
    const exp = expenses.filter((e) => e.date.startsWith(month)).reduce((sum, e) => sum + expenseNet(e, s.vat_registered), 0);
    const open = invoices.map((i) => ({ i, st: invoiceStatus(i, payments, today), bal: invoiceBalance(i, payments) })).filter((x) => x.bal > 0);
    const overdue = open.filter((x) => x.st === "Overdue");
    const qs = quotes.map((q) => ({ q, st: quoteStatus(q, today) }));
    const pendingQ = qs.filter((x) => ["Draft", "Sent", "Viewed"].includes(x.st));
    const acceptedQ = qs.filter((x) => x.st === "Accepted");
    const ongoing = jobs.filter((j) => ACTIVE.includes(j.status));
    const ongoingValue = ongoing.reduce((sum, j) => sum + jobValue(j, invoices, quotes, jobCosting(j, expenses, s.vat_registered)).value, 0);
    const todayJobs = jobs.filter((j) => j.scheduled_date === today && j.status !== "Cancelled").sort((a, b) => (a.scheduled_time || "").localeCompare(b.scheduled_time || ""));
    const upcoming = jobs
      .filter((j) => j.scheduled_date && j.scheduled_date > today && j.scheduled_date <= addDays(today, 7) && !["Cancelled", "Completed", "Invoiced", "Paid"].includes(j.status))
      .sort((a, b) => (a.scheduled_date! + (a.scheduled_time || "")).localeCompare(b.scheduled_date! + (b.scheduled_time || "")));
    const completedNotInvoiced = jobs.filter((j) => j.status === "Completed");
    const chart = monthlySummary(lastMonths(today, 6), invoices, payments, expenses, s.vat_registered).map((m) => ({ month: m.month, income: m.invoiced, expenses: m.expenses }));
    const expiring = pendingQ.filter((x) => x.q.expiry_date >= today && x.q.expiry_date <= addDays(today, 5));
    return {
      cust,
      revenue,
      received,
      exp,
      open,
      overdue,
      pendingQ,
      acceptedQ,
      ongoing,
      ongoingValue,
      todayJobs,
      upcoming,
      completedNotInvoiced,
      chart,
      expiring,
      counts: {
        inProgress: jobs.filter((j) => j.status === "In Progress").length,
        completed: jobs.filter((j) => ["Completed", "Invoiced", "Paid"].includes(j.status) && (j.completion_date || "").startsWith(month)).length,
        awaitingPayment: jobs.filter((j) => j.status === "Invoiced").length,
        awaitingMaterials: jobs.filter((j) => j.status === "Awaiting Materials").length,
        requests: jobs.filter((j) => ["New Request", "Site Inspection Required"].includes(j.status)).length,
        maintenance: jobs.filter(
          (j) => j.job_type === "Maintenance" && j.scheduled_date && j.scheduled_date >= today && j.scheduled_date <= addDays(today, 30) && !["Cancelled", "Completed", "Invoiced", "Paid"].includes(j.status),
        ).length,
      },
    };
  }, [jobs, quotes, invoices, payments, expenses, customers, today, s.vat_registered]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-slate-500">{fmtDate(today)}</p>
        <h1 className="text-2xl font-bold tracking-tight text-navy-900">
          {greet}
          {session?.name ? `, ${session.name.split(" ")[0]}` : ""}
        </h1>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        <Quick href="/jobs/new/" icon="jobs" label="New job" primary />
        <Quick href="/customers/new/" icon="users" label="Customer" />
        {finance && <Quick href="/quotes/edit/" icon="quote" label="Quote" />}
        {finance && <Quick href="/invoices/edit/" icon="receipt" label="Invoice" />}
        {finance && <Quick href="/expenses/edit/" icon="wallet" label="Expense" />}
        <Quick href="/documents/edit/" icon="file" label="Upload" />
        <Quick href="/jobs/new/?type=Maintenance&status=Scheduled" icon="calendar" label="Maintenance" />
      </div>

      {!d ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-200" />
      ) : (
        <>
          {/* Alerts */}
          {(d.overdue.length > 0 || d.completedNotInvoiced.length > 0 || d.expiring.length > 0) && (
            <div className="space-y-2">
              {finance && d.overdue.length > 0 && (
                <Alert href="/invoices/?status=Overdue" tone="red" icon="alert">
                  {d.overdue.length} overdue invoice{d.overdue.length > 1 ? "s" : ""} · {money(d.overdue.reduce((a, x) => a + x.bal, 0))} outstanding
                </Alert>
              )}
              {finance && d.completedNotInvoiced.length > 0 && (
                <Alert href="/jobs/?status=Completed" tone="amber" icon="receipt">
                  {d.completedNotInvoiced.length} completed job{d.completedNotInvoiced.length > 1 ? "s" : ""} not yet invoiced
                </Alert>
              )}
              {finance && d.expiring.length > 0 && (
                <Alert href="/quotes/" tone="amber" icon="clock">
                  {d.expiring.length} quotation{d.expiring.length > 1 ? "s" : ""} expiring within 5 days
                </Alert>
              )}
            </div>
          )}

          {finance && (
            <section>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{fmtMonth(today.slice(0, 7))} · finances</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Revenue (invoiced)" value={money(d.revenue)} sub={`${money(d.received)} received`} href="/reports/" testid="stat-revenue" />
                <Stat label="Expenses" value={money(d.exp)} href="/expenses/" testid="stat-expenses" />
                <Stat
                  label="Net operating profit"
                  value={money(d.revenue - d.exp)}
                  tone={d.revenue - d.exp < 0 ? "red" : "green"}
                  href="/reports/"
                  testid="stat-profit"
                />
                <Stat label="Outstanding invoices" value={money(d.open.reduce((a, x) => a + x.bal, 0))} sub={`${d.open.length} unpaid`} href="/invoices/?status=open" testid="stat-outstanding" />
                <Stat label="Overdue" value={money(d.overdue.reduce((a, x) => a + x.bal, 0))} sub={`${d.overdue.length} invoices`} tone={d.overdue.length ? "red" : undefined} href="/invoices/?status=Overdue" testid="stat-overdue" />
                <Stat label="Pending quotations" value={String(d.pendingQ.length)} sub={money(d.pendingQ.reduce((a, x) => a + docTotals(x.q).total, 0))} href="/quotes/?status=pending" testid="stat-pending-quotes" />
                <Stat label="Accepted quotations" value={String(d.acceptedQ.length)} sub={money(d.acceptedQ.reduce((a, x) => a + docTotals(x.q).total, 0))} href="/quotes/?status=Accepted" />
                <Stat label="Ongoing projects" value={money(d.ongoingValue)} sub={`${d.ongoing.length} active jobs (excl. VAT)`} href="/jobs/?status=active" testid="stat-ongoing" />
              </div>
            </section>
          )}

          <section>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Work</h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-7">
              <Count label="Today" n={d.todayJobs.length} href="/jobs/?status=today" />
              <Count label="In progress" n={d.counts.inProgress} href="/jobs/?status=In%20Progress" />
              <Count label="Done this month" n={d.counts.completed} href="/jobs/?status=done" />
              <Count label="Awaiting payment" n={d.counts.awaitingPayment} href="/jobs/?status=Invoiced" />
              <Count label="Awaiting materials" n={d.counts.awaitingMaterials} href="/jobs/?status=Awaiting%20Materials" alert={d.counts.awaitingMaterials > 0} />
              <Count label="Maintenance (30 days)" n={d.counts.maintenance} href="/jobs/?status=maintenance" />
              <Count label="New requests" n={d.counts.requests} href="/jobs/?status=requests" alert={d.counts.requests > 0} />
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Today's jobs" action={<Link href="/jobs/new/" className="text-sm font-semibold text-electric-600">+ Add</Link>}>
              {d.todayJobs.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing scheduled for today.</p>
              ) : (
                <ul className="-mx-1 divide-y divide-slate-100">
                  {d.todayJobs.map((j) => (
                    <JobLine key={j.id} j={j} c={d.cust.get(j.customer_id)} />
                  ))}
                </ul>
              )}
              {d.upcoming.length > 0 && (
                <>
                  <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Next 7 days</h3>
                  <ul className="-mx-1 divide-y divide-slate-100">
                    {d.upcoming.slice(0, 5).map((j) => (
                      <JobLine key={j.id} j={j} c={d.cust.get(j.customer_id)} showDate />
                    ))}
                  </ul>
                </>
              )}
            </Card>
            {finance && (
              <Card title="Income vs expenses (6 months)">
                <IncomeExpenseChart data={d.chart} />
              </Card>
            )}
            {finance && d.open.length > 0 && (
              <Card title="Who owes you" action={<Link href="/invoices/?status=open" className="text-sm font-semibold text-electric-600">All</Link>}>
                <ul className="divide-y divide-slate-100">
                  {d.open
                    .sort((a, b) => a.i.due_date.localeCompare(b.i.due_date))
                    .slice(0, 6)
                    .map(({ i, st, bal }) => (
                      <li key={i.id}>
                        <Link href={`/invoices/view/?id=${i.id}`} className="flex items-center justify-between gap-2 py-2.5">
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-navy-900">{d.cust.get(i.customer_id)?.name}</span>
                            <span className="text-xs text-slate-500">
                              {i.invoice_number} · due {fmtDate(i.due_date)}
                            </span>
                          </span>
                          <span className="text-right">
                            <span className="tabular block font-semibold">{money(bal)}</span>
                            <Badge>{st}</Badge>
                          </span>
                        </Link>
                      </li>
                    ))}
                </ul>
              </Card>
            )}
            {d.ongoing.length > 0 && (
              <Card title="Jobs needing attention" action={<Link href="/jobs/?status=active" className="text-sm font-semibold text-electric-600">All</Link>}>
                <ul className="-mx-1 divide-y divide-slate-100">
                  {d.ongoing
                    .filter((j) => j.status === "Awaiting Materials" || j.status === "In Progress" || j.status === "Awaiting Inspection" || !j.scheduled_date)
                    .slice(0, 6)
                    .map((j) => (
                      <JobLine key={j.id} j={j} c={d.cust.get(j.customer_id)} showDate />
                    ))}
                </ul>
              </Card>
            )}
          </div>
          {customers && customers.length === 0 && (
            <Card>
              <p className="font-semibold text-navy-900">Get started</p>
              <p className="mt-1 text-sm text-slate-600">
                Add your first customer, then create a job, quote or invoice. Want to explore first? Add clearly labelled sample data under{" "}
                <Link className="font-medium text-electric-600" href="/data/">
                  More → Data & backup
                </Link>
                .
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function Quick({ href, icon, label, primary }: { href: string; icon: IconName; label: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={cx(
        "flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-3 text-center text-[11px] font-semibold leading-tight sm:text-xs shadow-sm transition active:scale-[0.97]",
        primary ? "bg-electric-500 text-white" : "border border-slate-200 bg-white text-navy-900",
      )}
    >
      <Icon name={icon} className="h-6 w-6" />
      <span className="w-full truncate">{label}</span>
    </Link>
  );
}

function Stat({ label, value, sub, tone, href, testid }: { label: string; value: string; sub?: string; tone?: "red" | "green"; href: string; testid?: string }) {
  return (
    <Link href={href} className="card block p-3.5 transition hover:border-electric-400" data-testid={testid}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={cx("tabular mt-1 text-lg font-bold leading-tight sm:text-xl", tone === "red" ? "text-red-600" : tone === "green" ? "text-emerald-700" : "text-navy-900")}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-slate-500">{sub}</div>}
    </Link>
  );
}

function Count({ label, n, href, alert }: { label: string; n: number; href: string; alert?: boolean }) {
  return (
    <Link href={href} className="card flex min-w-0 flex-col items-center px-1 py-3 text-center">
      <span className={cx("text-2xl font-bold", alert ? "text-amber-600" : "text-navy-900")}>{n}</span>
      <span className="text-[11px] font-medium leading-tight text-slate-500">{label}</span>
    </Link>
  );
}

function Alert({ href, tone, icon, children }: { href: string; tone: "red" | "amber"; icon: IconName; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cx(
        "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold",
        tone === "red" ? "bg-red-50 text-red-800 ring-1 ring-red-200" : "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
      )}
    >
      <Icon name={icon} />
      <span className="flex-1">{children}</span>
      <Icon name="chevron" className="h-4 w-4" />
    </Link>
  );
}

function JobLine({ j, c, showDate }: { j: Job; c?: Customer; showDate?: boolean }) {
  return (
    <li>
      <Link href={`/jobs/view/?id=${j.id}`} className="flex items-center gap-3 rounded-xl px-1 py-2.5 hover:bg-slate-50">
        <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-navy-900 text-white">
          <span className="text-[10px] leading-none">{showDate && j.scheduled_date ? fmtDate(j.scheduled_date).split(" ")[1] : "today"}</span>
          <span className="text-xs font-bold">{showDate && j.scheduled_date ? fmtDate(j.scheduled_date).split(" ")[0] : j.scheduled_time || "--"}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-navy-900">{j.title}</span>
          <span className="block truncate text-xs text-slate-500">
            {c?.name} {j.site_address ? `· ${j.site_address.split("\n")[0]}` : ""}
          </span>
        </span>
        <Badge>{j.status}</Badge>
      </Link>
    </li>
  );
}
