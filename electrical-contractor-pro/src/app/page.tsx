"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { Badge, Card, cx, Skeleton } from "@/components/ui";
import { IncomeExpenseChart } from "@/components/Charts";
import { useSession } from "@/components/AppShell";
import { useBizData, useSettings, useToday } from "@/lib/hooks";
import { can } from "@/lib/auth";
import { addDays, fmtDate, fmtDateTime, money } from "@/lib/format";
import { docTotals, expenseNet, invoiceBalance, invoiceStatus, jobCosting, jobValue, lastMonths, monthlySummary, quoteStatus } from "@/lib/calc";
import { buildActivity, isActiveJob } from "@/lib/insights";
import { ActivityList, ScheduleRow } from "@/components/Feed";
import type { Job } from "@/lib/types";
import { LITE } from "@/lib/deploy";

const prevMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

export default function Home() {
  return LITE ? <LiteHome /> : <Dashboard />;
}

/** Lite home: what is owed, what came in, and the quotes waiting on an answer. */
function LiteHome() {
  const { session } = useSession();
  const s = useSettings();
  const today = useToday();
  const data = useBizData();
  const d = useMemo(() => {
    if (!data) return null;
    const { customers, quotes, invoices, payments } = data;
    const month = today.slice(0, 7);
    const cust = new Map(customers.map((c) => [c.id, c]));
    const open = invoices.map((i) => ({ i, st: invoiceStatus(i, payments, today), bal: invoiceBalance(i, payments) })).filter((x) => x.bal > 0 && x.st !== "Cancelled");
    const overdue = open.filter((x) => x.st === "Overdue");
    const pendingQ = quotes.map((q) => ({ q, st: quoteStatus(q, today) })).filter((x) => ["Draft", "Sent", "Viewed"].includes(x.st));
    const expiring = pendingQ.filter((x) => x.st !== "Draft" && x.q.expiry_date >= today && x.q.expiry_date <= addDays(today, 7));
    return {
      cust,
      open,
      overdue,
      pendingQ,
      expiring,
      invoiced: invoices.filter((i) => !i.cancelled && i.issue_date.startsWith(month)).reduce((a, i) => a + docTotals(i).total, 0),
      received: payments.filter((p) => p.date.startsWith(month)).reduce((a, p) => a + p.amount, 0),
      recent: [...invoices].sort((a, b) => b.issue_date.localeCompare(a.issue_date) || b.created_at.localeCompare(a.created_at)).slice(0, 5),
      payments,
      empty: customers.length === 0,
    };
  }, [data, today]);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = session?.name?.split(" ")[0];

  return (
    <div className="space-y-5">
      <section className="card overflow-hidden p-6 md:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(231,150,80,0.22),transparent_65%)]" />
        <p className="eyebrow">{new Date(today + "T12:00:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight text-ink md:text-[34px]">
          {greet}
          {first ? `, ${first}` : ""}.
        </h1>
        <p className="mt-1 text-[15px] text-slate-500">Quote it, invoice it, get paid.</p>
        <div className="mt-6 grid gap-2.5 sm:flex sm:flex-wrap">
          <QuickAction href="/quotes/edit/" icon="quote" label="Create quotation" primary />
          <QuickAction href="/invoices/edit/" icon="receipt" label="Generate invoice" />
          <QuickAction href="/customers/new/" icon="users" label="Add new client" />
        </div>
      </section>

      {!d ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="card space-y-3 p-5">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-7 w-3/4" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {(d.overdue.length > 0 || d.expiring.length > 0) && (
            <div className="grid gap-2 md:grid-cols-2">
              {d.overdue.length > 0 && (
                <Attention href="/invoices/?status=Overdue" tone="red" icon="alert">
                  {d.overdue.length} overdue invoice{d.overdue.length === 1 ? "" : "s"} · {money(d.overdue.reduce((a, x) => a + x.bal, 0))} outstanding
                </Attention>
              )}
              {d.expiring.length > 0 && (
                <Attention href="/quotes/?status=pending" tone="amber" icon="quote">
                  {d.expiring.length} quotation{d.expiring.length === 1 ? "" : "s"} expiring this week – follow up
                </Attention>
              )}
            </div>
          )}

          <section>
            <h2 className="eyebrow mb-3 px-1">Your money</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat icon="receipt" label="Owed to you" value={money(d.open.reduce((a, x) => a + x.bal, 0))} sub={`${d.open.length} unpaid invoice${d.open.length === 1 ? "" : "s"}`} href="/invoices/?status=open" testid="stat-outstanding" />
              <Stat icon="check" label="Received this month" value={money(d.received)} sub="payments recorded" href="/invoices/" testid="stat-received" />
              <Stat icon="trend" label="Invoiced this month" value={money(d.invoiced)} sub={s.vat_registered ? "including VAT" : undefined} href="/invoices/" testid="stat-revenue" />
              <Stat icon="quote" label="Quotes waiting" value={String(d.pendingQ.length)} sub={money(d.pendingQ.reduce((a, x) => a + docTotals(x.q).total, 0))} href="/quotes/?status=pending" testid="stat-pending-quotes" />
            </div>
          </section>

          {d.empty ? (
            <Card title="Get started in three steps">
              <ol className="space-y-2">
                {[
                  ["/settings/", "Check your business details", "Name, phone, bank details and VAT appear on every quote and invoice."],
                  ["/customers/new/", "Add your first client", "Name and phone number is enough to start."],
                  ["/quotes/edit/", "Send your first quotation", "Build it, then send the PDF by WhatsApp or email."],
                ].map(([href, t, sub], i) => (
                  <li key={href}>
                    <Link href={href} className="press flex items-center gap-3 rounded-2xl border border-slate-200 p-3 hover:border-electric-400">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-electric-100 text-sm font-bold text-electric-600">{i + 1}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">{t}</span>
                        <span className="block text-xs text-slate-500">{sub}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
          ) : (
            <section className="grid gap-3 lg:grid-cols-2">
              <Card title="Latest invoices">
                {d.recent.length === 0 ? (
                  <p className="text-sm text-slate-500">No invoices yet. Accept a quotation or tap Generate invoice.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {d.recent.map((i) => {
                      const bal = invoiceBalance(i, d.payments);
                      return (
                        <li key={i.id}>
                          <Link href={`/invoices/view/?id=${i.id}`} className="flex items-center justify-between gap-3 py-2.5">
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-ink">
                                {i.invoice_number} · {d.cust.get(i.customer_id)?.name || "Client"}
                              </span>
                              <span className="block text-xs text-slate-500">{fmtDate(i.issue_date)}</span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-1">
                              <span className="tabular text-sm font-semibold text-ink">{money(docTotals(i).total)}</span>
                              <Badge>{invoiceStatus(i, d.payments, today)}</Badge>
                              {bal > 0 && bal < docTotals(i).total && <span className="tabular text-[11px] text-slate-500">{money(bal)} due</span>}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
              <Card title="Quotations waiting for an answer">
                {d.pendingQ.length === 0 ? (
                  <p className="text-sm text-slate-500">Nothing waiting. Sent quotations show here until the client accepts or declines.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {d.pendingQ
                      .sort((a, b) => a.q.expiry_date.localeCompare(b.q.expiry_date))
                      .slice(0, 5)
                      .map(({ q, st }) => (
                        <li key={q.id}>
                          <Link href={`/quotes/view/?id=${q.id}`} className="flex items-center justify-between gap-3 py-2.5">
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-ink">
                                {q.quote_number} · {d.cust.get(q.customer_id)?.name || "Client"}
                              </span>
                              <span className="block text-xs text-slate-500">Valid until {fmtDate(q.expiry_date)}</span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-1">
                              <span className="tabular text-sm font-semibold text-ink">{money(docTotals(q).total)}</span>
                              <Badge>{st}</Badge>
                            </span>
                          </Link>
                        </li>
                      ))}
                  </ul>
                )}
              </Card>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Dashboard() {
  const { session } = useSession();
  const s = useSettings();
  const today = useToday();
  const data = useBizData();
  const finance = can(session?.role, "finance");

  const d = useMemo(() => {
    if (!data) return null;
    const { customers, jobs, quotes, invoices, payments, expenses } = data;
    const month = today.slice(0, 7);
    const last = prevMonth(month);
    const cust = new Map(customers.map((c) => [c.id, c]));
    const revenueIn = (m: string) => invoices.filter((i) => !i.cancelled && i.issue_date.startsWith(m)).reduce((sum, i) => sum + docTotals(i).net, 0);
    const revenue = revenueIn(month);
    const revenueLast = revenueIn(last);
    const received = payments.filter((p) => p.date.startsWith(month)).reduce((sum, p) => sum + p.amount, 0);
    const exp = expenses.filter((e) => e.date.startsWith(month)).reduce((sum, e) => sum + expenseNet(e, s.vat_registered), 0);
    const open = invoices.map((i) => ({ i, st: invoiceStatus(i, payments, today), bal: invoiceBalance(i, payments) })).filter((x) => x.bal > 0 && x.st !== "Cancelled");
    const overdue = open.filter((x) => x.st === "Overdue");
    const qs = quotes.map((q) => ({ q, st: quoteStatus(q, today) }));
    const pendingQ = qs.filter((x) => ["Draft", "Sent", "Viewed"].includes(x.st));
    const ongoing = jobs.filter(isActiveJob);
    const ongoingValue = ongoing.reduce((sum, j) => sum + jobValue(j, invoices, quotes, jobCosting(j, expenses, s.vat_registered)).value, 0);
    const horizon = addDays(today, 7);
    const upcoming = jobs
      .filter((j) => j.scheduled_date && j.scheduled_date >= today && j.scheduled_date <= horizon && isActiveJob(j))
      .sort((a, b) => (a.scheduled_date! + (a.scheduled_time || "")).localeCompare(b.scheduled_date! + (b.scheduled_time || "")));
    const doneIn = (m: string) => jobs.filter((j) => ["Completed", "Invoiced", "Paid"].includes(j.status) && (j.completion_date || "").startsWith(m)).length;
    const completedNotInvoiced = jobs.filter((j) => j.status === "Completed");
    const chart = monthlySummary(lastMonths(today, 6), invoices, payments, expenses, s.vat_registered).map((m) => ({ month: m.month, income: m.invoiced, expenses: m.expenses }));
    return {
      cust,
      revenue,
      revenueLast,
      received,
      exp,
      open,
      overdue,
      pendingQ,
      ongoing,
      ongoingValue,
      upcoming,
      done: doneIn(month),
      doneLast: doneIn(last),
      completedNotInvoiced,
      chart,
      activity: buildActivity(data).slice(0, 8),
      empty: customers.length === 0 && jobs.length === 0,
    };
  }, [data, today, s.vat_registered]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = session?.name?.split(" ")[0];

  return (
    <div className="space-y-5">
      {/* Welcome */}
      <section className="card overflow-hidden p-6 md:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(231,150,80,0.22),transparent_65%)]" />
        <p className="eyebrow">{new Date(today + "T12:00:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight text-ink md:text-[34px]">
          {greet}
          {first ? `, ${first}` : ""}.
        </h1>
        <p className="mt-1 text-[15px] text-slate-500">Here&apos;s what&apos;s happening with your business today.</p>
        <div className="-mx-6 mt-6 flex gap-2.5 overflow-x-auto px-6 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
          {finance && <QuickAction href="/quotes/edit/" icon="quote" label="Create quotation" primary />}
          {finance && <QuickAction href="/invoices/edit/" icon="receipt" label="Generate invoice" />}
          {can(session?.role, "customers") && <QuickAction href="/customers/new/" icon="users" label="Add new client" />}
          <QuickAction href="/jobs/new/" icon="jobs" label="Create work order" primary={!finance} />
          <QuickAction href="/jobs/new/?status=Scheduled" icon="calendar" label="Schedule appointment" />
        </div>
      </section>

      {!d ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="card space-y-3 p-5">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-7 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {(d.overdue.length > 0 || d.completedNotInvoiced.length > 0) && finance && (
            <div className="grid gap-2 md:grid-cols-2">
              {d.overdue.length > 0 && (
                <Attention href="/invoices/?status=Overdue" tone="red" icon="alert">
                  {d.overdue.length} overdue invoice{d.overdue.length === 1 ? "" : "s"} · {money(d.overdue.reduce((a, x) => a + x.bal, 0))} outstanding
                </Attention>
              )}
              {d.completedNotInvoiced.length > 0 && (
                <Attention href="/jobs/?status=Completed" tone="amber" icon="receipt">
                  {d.completedNotInvoiced.length} completed job{d.completedNotInvoiced.length === 1 ? "" : "s"} not invoiced yet
                </Attention>
              )}
            </div>
          )}

          {/* Business overview */}
          <section>
            <h2 className="eyebrow mb-3 px-1">Business overview</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {finance && (
                <Stat
                  icon="receipt"
                  label="Total outstanding invoices"
                  value={money(d.open.reduce((a, x) => a + x.bal, 0))}
                  sub={`${d.open.length} unpaid`}
                  href="/invoices/?status=open"
                  testid="stat-outstanding"
                />
              )}
              {finance && (
                <Stat
                  icon="trend"
                  label="Revenue this month"
                  value={money(d.revenue)}
                  sub={`${money(d.received)} received`}
                  trend={trendOf(d.revenue, d.revenueLast)}
                  href="/reports/"
                  testid="stat-revenue"
                />
              )}
              {finance && (
                <Stat
                  icon="quote"
                  label="Pending quotations"
                  value={String(d.pendingQ.length)}
                  sub={money(d.pendingQ.reduce((a, x) => a + docTotals(x.q).total, 0))}
                  href="/quotes/?status=pending"
                  testid="stat-pending-quotes"
                />
              )}
              <Stat icon="layers" label="Active projects" value={String(d.ongoing.length)} sub={finance ? `${money(d.ongoingValue)} in progress` : "jobs in progress"} href="/projects/" testid="stat-ongoing" />
              <Stat icon="calendar" label="Upcoming appointments" value={String(d.upcoming.length)} sub="next 7 days" href="/schedule/" />
              <Stat icon="check" label="Completed jobs" value={String(d.done)} sub="this month" trend={trendOf(d.done, d.doneLast)} href="/jobs/?status=done" />
            </div>
          </section>

          {finance && (
            <section className="grid gap-3 lg:grid-cols-5">
              <Card title="This month's money" className="lg:col-span-2">
                <dl className="divide-y divide-slate-100">
                  <MoneyRow label="Invoiced (excl. VAT)" value={money(d.revenue)} />
                  <MoneyRow label="Expenses" value={money(d.exp)} testid="stat-expenses" />
                  <MoneyRow label="Net operating profit" value={money(d.revenue - d.exp)} tone={d.revenue - d.exp >= 0 ? "green" : "red"} testid="stat-profit" />
                  <MoneyRow label="Overdue" value={money(d.overdue.reduce((a, x) => a + x.bal, 0))} tone={d.overdue.length ? "red" : undefined} testid="stat-overdue" />
                </dl>
              </Card>
              <Card title="Income vs expenses" className="lg:col-span-3">
                <IncomeExpenseChart data={d.chart} />
              </Card>
            </section>
          )}

          <section className="grid gap-3 lg:grid-cols-2">
            <Card title="Activity" action={<Link href="/activity/" className="text-sm font-semibold text-electric-600">View all</Link>}>
              {d.activity.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">New quotations, invoices, payments, clients and work orders will appear here as you add them.</p>
              ) : (
                <ActivityList events={d.activity} />
              )}
            </Card>
            <Card title="Upcoming schedule" action={<Link href="/schedule/" className="text-sm font-semibold text-electric-600">Calendar</Link>}>
              <WeekStrip today={today} jobs={d.upcoming} />
              {d.upcoming.length === 0 ? (
                <p className="py-5 text-center text-sm text-slate-500">
                  Nothing booked for the next 7 days.{" "}
                  <Link href="/jobs/new/?status=Scheduled" className="font-semibold text-electric-600">
                    Schedule an appointment
                  </Link>
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {d.upcoming.slice(0, 6).map((j) => (
                    <ScheduleRow key={j.id} job={j} client={d.cust.get(j.customer_id)?.name} today={today} />
                  ))}
                </ul>
              )}
            </Card>
          </section>

          {d.empty && (
            <Card>
              <p className="font-semibold text-ink">Get started</p>
              <p className="mt-1 text-sm text-slate-500">
                Add your first client, then create a work order, quotation or invoice. Finish your business details (address, banking, VAT) in{" "}
                <Link className="font-medium text-electric-600" href="/settings/">
                  Settings
                </Link>{" "}
                so they print on your documents.
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function trendOf(now: number, before: number): { dir: "up" | "down" | "flat"; text: string } | undefined {
  if (!before) return undefined; // nothing to compare with: show no trend rather than an invented one
  const pct = Math.round(((now - before) / before) * 100);
  return { dir: pct > 0 ? "up" : pct < 0 ? "down" : "flat", text: `${pct > 0 ? "+" : ""}${pct}% vs last month` };
}

function QuickAction({ href, icon, label, primary }: { href: string; icon: IconName; label: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={cx(
        "press flex shrink-0 items-center gap-2.5 rounded-full border py-2.5 pl-2.5 pr-4 text-sm font-semibold transition",
        primary ? "border-transparent text-white" : "border-slate-300 bg-slate-100 text-ink hover:border-electric-400 hover:bg-slate-200",
      )}
      style={primary ? { background: "linear-gradient(180deg,#ec9a55,#d26b2c)", boxShadow: "0 10px 24px -10px rgba(223,122,55,0.8), inset 0 1px 0 rgba(255,255,255,0.25)" } : undefined}
    >
      <span className={cx("flex h-8 w-8 items-center justify-center rounded-full", primary ? "bg-white/20" : "bg-electric-50 text-electric-600")}>
        <Icon name={icon} className="h-4 w-4" />
      </span>
      {label}
    </Link>
  );
}

function Stat({
  icon,
  label,
  value,
  sub,
  trend,
  href,
  testid,
}: {
  icon: IconName;
  label: string;
  value: string;
  sub?: string;
  trend?: { dir: "up" | "down" | "flat"; text: string };
  href: string;
  testid?: string;
}) {
  return (
    <Link href={href} className="card press block p-4 md:p-5" data-testid={testid}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-medium leading-tight text-slate-500">{label}</span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-champagne">
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <div className="tabular mt-3 truncate text-[22px] font-semibold leading-none tracking-tight text-ink md:text-[28px]">{value}</div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
        {trend && (
          <span className={cx("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold", trend.dir === "up" ? "bg-emerald-50 text-emerald-700" : trend.dir === "down" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600")}>
            <Icon name={trend.dir === "down" ? "trendDown" : "trend"} className="h-3 w-3" />
            {trend.text}
          </span>
        )}
        {sub && <span className="truncate">{sub}</span>}
      </div>
    </Link>
  );
}

function MoneyRow({ label, value, tone, testid }: { label: string; value: string; tone?: "red" | "green"; testid?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className={cx("tabular text-[15px] font-semibold", tone === "red" ? "text-red-600" : tone === "green" ? "text-emerald-700" : "text-ink")} data-testid={testid}>
        {value}
      </dd>
    </div>
  );
}

function Attention({ href, tone, icon, children }: { href: string; tone: "red" | "amber"; icon: IconName; children: React.ReactNode }) {
  return (
    <Link href={href} className={cx("card press flex items-center gap-3 px-4 py-3.5 text-sm font-semibold", tone === "red" ? "border-red-200 text-red-700" : "border-amber-300 text-amber-700")}>
      <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", tone === "red" ? "bg-red-50" : "bg-amber-50")}>
        <Icon name={icon} className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">{children}</span>
      <Icon name="chevron" className="h-4 w-4" />
    </Link>
  );
}

function WeekStrip({ today, jobs }: { today: string; jobs: Job[] }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {days.map((day) => {
        const n = jobs.filter((j) => j.scheduled_date === day).length;
        const dt = new Date(day + "T12:00:00");
        return (
          <Link
            key={day}
            href={`/schedule/?date=${day}`}
            className={cx("flex flex-col items-center rounded-2xl border py-2 transition hover:bg-slate-100", day === today ? "border-electric-400 bg-electric-50" : "border-slate-200 bg-slate-50")}
          >
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{dt.toLocaleDateString("en-ZA", { weekday: "short" }).slice(0, 3)}</span>
            <span className="tabular text-base font-semibold text-ink">{dt.getDate()}</span>
            <span className={cx("mt-0.5 h-1.5 w-1.5 rounded-full", n ? "bg-electric-500" : "bg-transparent")} />
          </Link>
        );
      })}
    </div>
  );
}

