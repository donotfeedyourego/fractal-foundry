"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, PageHeader, SearchBox } from "@/components/ui";
import { Icon, type IconName } from "@/components/Icon";
import { useSettings } from "@/lib/hooks";
import { InstallApp } from "@/components/InstallApp";
import { LITE } from "@/lib/deploy";

const GUIDES: { href: string; icon: IconName; title: string; body: string }[] = [
  { href: "/customers/edit/", icon: "users", title: "1. Add your clients", body: "Schools, bus companies, homes and businesses. Save contact people, site access notes and PO numbers." },
  { href: "/jobs/new/", icon: "jobs", title: "2. Log a work order", body: "Record the call-out, schedule it, assign a technician, and add photos and materials on site." },
  { href: "/quotes/edit/", icon: "quote", title: "3. Quote the work", body: "Build a quotation from labour, materials and saved prices. Send it by WhatsApp or email as a PDF." },
  { href: "/invoices/edit/", icon: "receipt", title: "4. Invoice and get paid", body: "Turn an accepted quotation or a finished job into an invoice, then record deposits and payments." },
  { href: "/expenses/edit/", icon: "wallet", title: "5. Track expenses", body: "Snap the slip, link it to a job and see the real profit on every job." },
  { href: "/reports/", icon: "chart", title: "6. Reports for your accountant", body: "Profit & loss, debtors and VAT summaries, exported to Excel, CSV or PDF." },
];

const LITE_GUIDES = new Set(["/customers/edit/", "/quotes/edit/", "/invoices/edit/"]);

const FAQ: { q: string; a: React.ReactNode; full?: boolean }[] = [
  {
    q: "Does the app work without signal?",
    a: "Yes. Everything is saved on the phone first, so you can capture jobs, photos, quotes and expenses with no connection. When cloud sync is set up, changes upload automatically once you are back online. The cloud icon at the top shows what is still waiting.",
  },
  {
    q: "How do I install it on my phone?",
    a: (
      <>
        On Android (Chrome): open the menu ⋮ and choose <b>Install app</b> or <b>Add to Home screen</b>. On iPhone: open the link in <b>Safari</b> (not inside WhatsApp or
        email), tap <b>•••</b> next to the address bar → <b>Share</b> → <b>Add to Home Screen</b> → <b>Add</b>. On iPhone the installed app has its own storage, so create your
        login inside the installed app (or restore a backup there). It then opens full-screen like any other app and works offline.
      </>
    ),
  },
  {
    full: true,
    q: "Does it work with Microsoft Office, Google and other computers?",
    a: (
      <>
        Yes. Every quotation and invoice has a <b>Word</b> button (an editable .docx) and a <b>PDF</b>. Clients, quotations, invoices, payments, expenses and jobs each have an{" "}
        <b>Excel</b> button, and <Link href="/data/" className="font-semibold text-electric-600">Data &amp; backup</Link> downloads everything in one workbook. These open in Microsoft Word and
        Excel, Google Docs and Sheets, Apple Pages and Numbers, and LibreOffice. The app itself runs on Android, iPhone, iPad, Windows and Mac: on a computer open the link in Chrome or Edge
        and choose <b>Install</b> in the address bar.
      </>
    ),
  },
  {
    q: "How do I back up my information?",
    a: (
      <>
        Go to <Link href="/data/" className="font-semibold text-electric-600">Data &amp; backup</Link> and download a backup file. Keep it somewhere safe (Google Drive, email to yourself). The same page restores a backup onto a new phone. With cloud sync on, data is also kept in your own Supabase project.
      </>
    ),
  },
  {
    full: true,
    q: "How do I add staff who log in themselves?",
    a: "Staff logins need cloud sync. In your Supabase project, invite the person under Authentication, then set their role (owner, office, technician or viewer) in the profiles table. Technicians see jobs and clients but not money; viewers can look but not change anything.",
  },
  {
    q: "How is VAT handled?",
    a: (
      <>
        Set whether you are VAT registered and the rate under <Link href="/settings/" className="font-semibold text-electric-600">Settings</Link>. Each quotation and invoice keeps the VAT setting it was issued with, so changing it later does not alter old documents.
      </>
    ),
  },
  {
    full: true,
    q: "Is a job report a Certificate of Compliance?",
    a: "No. Job reports and client signatures in this app are records of the work done. A Certificate of Compliance (CoC) must still be issued on the official form by a registered person, as the regulations require. The app can store a copy of a CoC you issued under Documents.",
  },
  {
    q: "What about POPIA and my clients' personal information?",
    a: "Only capture what you need to do the work and bill for it. Data stays on your device unless you switch on cloud sync to your own Supabase project. The app locks after a period of inactivity, client data can be exported on request, and records can be deleted. Remove the app's data from a phone before giving the phone away (Data & backup → Erase this device).",
  },
];

export default function HelpPage() {
  const s = useSettings();
  const [q, setQ] = useState("");
  const [installed, setInstalled] = useState(false);
  useEffect(() => setInstalled(window.matchMedia("(display-mode: standalone)").matches), []);
  const t = q.toLowerCase();
  const faq = FAQ.filter((f) => !(LITE && f.full)).filter((f) => !t || f.q.toLowerCase().includes(t) || (typeof f.a === "string" && f.a.toLowerCase().includes(t)));

  return (
    <div>
      <PageHeader title="Help & Support" subtitle="Getting the most out of your business workspace" />
      <InstallApp className="mb-4" />
      <Card title="Getting started" className="mb-4">
        <div className="grid gap-2 sm:grid-cols-2">
          {GUIDES.filter((g) => !LITE || LITE_GUIDES.has(g.href)).map((g, i) => (
            <Link key={g.href} href={g.href} className="press flex gap-3 rounded-2xl border border-slate-200 p-3 hover:border-electric-400">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-electric-100 text-electric-600">
                <Icon name={g.icon} className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{LITE ? `${i + 1}. ${g.title.replace(/^\d+\. /, "")}` : g.title}</span>
                <span className="block text-xs text-slate-500">{g.body}</span>
              </span>
            </Link>
          ))}
        </div>
      </Card>
      <h2 className="eyebrow mb-2 px-1">Questions</h2>
      <SearchBox value={q} onChange={setQ} placeholder="Search help…" />
      <div className="space-y-2">
        {faq.map((f) => (
          <details key={f.q} className="card group p-0">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 font-semibold text-ink">
              {f.q}
              <Icon name="chevronDown" className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-5 pb-4 text-sm leading-relaxed text-slate-600">{f.a}</div>
          </details>
        ))}
        {faq.length === 0 && <p className="px-1 text-sm text-slate-500">Nothing matches &ldquo;{q}&rdquo;.</p>}
      </div>
      <Card title="This device" className="mt-4">
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-500">Installed as app</dt>
          <dd className="text-ink">{installed ? "Yes" : "No — see “How do I install it” above"}</dd>
          <dt className="text-slate-500">Business</dt>
          <dd className="text-ink">{s.business_name || "Not set"}</dd>
        </dl>
      </Card>
    </div>
  );
}
