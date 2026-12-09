# Electrical Contractor Pro — Phase 1

A mobile-first, installable (PWA) business app for an independent South African electrical contractor working in schools, bus fleets and homes. Phase 1 covers the core business: sign-in, dashboard, customers (with school and bus-fleet details), jobs, quotations, invoices, payments, expenses, reports and exports.

It works **fully offline**. Everything is saved on the phone first; when Supabase is configured, changes sync to the cloud automatically when there is signal.

## What works now (Phase 1)

| Area | Built and tested |
|---|---|
| **Sign-in** | Device mode: owner login with a PBKDF2-hashed password, recovery code for password reset, auto-lock after inactivity. Cloud mode: Supabase Auth (email + password, reset by email) |
| **Dashboard** | Revenue, expenses and net profit this month; outstanding and overdue invoices; pending and accepted quotes; value of ongoing projects; work counts; today's jobs and the next 7 days; 6-month income-vs-expense chart; alerts. Every figure is calculated from saved records |
| **Customers** | 6 categories, school/institution fields (principal, facilities, procurement, default PO, site access), bus fleet manager and **buses** (registration, fleet no., make/model, VIN, odometer, photos, full job history), statement of account, call/WhatsApp/email buttons, files |
| **Jobs** | Automatic numbers, all 13 statuses, schedule date and time, technician, labour hours and rate, call-out fee, materials required/used (cost + selling price with default markup), notes with timestamps, before/after photos, customer signature, job card and completion report PDFs, profit per job |
| **Quotations** | Unlimited lines (labour/material/service/charge), saved services, % or Rand discount, VAT only if registered, terms, photos, PDF, share/WhatsApp/email, statuses Draft → Sent → Viewed → Accepted/Rejected, automatic Expired, signed acceptance, duplicate |
| **Invoices** | Tax invoice when VAT registered (SARS fields: supplier and customer VAT no., “Tax Invoice” heading), from a job or accepted quote with no re-typing, deposits / partial / final payments, balance, Unpaid / Partially Paid / Paid / Overdue / Cancelled, PDF with banking details, reminders by WhatsApp/email, customer statements |
| **Expenses** | 12 categories, receipt photo/PDF, supplier, payment method, linked job, VAT included (when registered), daily / monthly / yearly views, by category |
| **Reports** | P&L, monthly income vs expenditure, VAT summary, aged debtors, payments, project profitability, jobs by sector and customer, supplier spend. Month / calendar year / SA tax year / custom. **Excel** (formatted, with SUM and profit formulas), **CSV**, **PDF** |
| **Also** | Global search, document vault (with expiry dates and a CoC issuer record), settings (business, logo, colours, VAT, banking, numbering, rates, terms, technicians, lock time), full backup and restore, removable **[SAMPLE]** data, erase device |

### Automations
Accepted quote → job created · Job completed → prompt to invoice · Invoice saved → job “Invoiced” · Fully paid → job “Paid” · Payment → balance and status update · Overdue invoices flagged · Expense on a job → job profit updated · Customer added from any form · Quote shared → marked Sent.

## Business details and logo

This installation is set up for **Prosperous Initiative Minds cc** (Reg. 2009/048826/23, GDE vendor no. 1100 173760). Those details, the contact person, both phone numbers, the email address and the document colour are in `src/lib/business-profile.ts`. The logo is in `public/brand/logo.png`.

- On a new device they pre-fill the setup screen. Whatever the owner saves in **Settings** replaces them.
- The logo prints on every quote, invoice, statement, job card and report, and works offline. A logo uploaded in Settings → Logo and branding replaces it. "Remove logo" turns it off.
- Address, bank details and VAT status are **not** pre-filled. They were not on the business card, so the owner enters them during setup. VAT stays off until switched on with a valid VAT number.
- This repository is public, so anything in `business-profile.ts` is visible to anyone who views it.

## Architecture

```
Next.js 16 (static export, React 19, TypeScript) + Tailwind CSS 4
  │  every screen reads/writes ▼
IndexedDB (Dexie)  ── local-first store, works with no signal
  │  sync engine (src/lib/sync.ts) ▼  when Supabase is configured
Supabase: Auth · PostgreSQL with Row Level Security · private Storage bucket
```

* **Why local-first**: sites with bad coverage are normal. Writes never wait for the network. Each record has a status (pending / synced / failed), shown in the header and on records.
* **No duplicates**: IDs are UUIDs made on the phone, and sync uses upsert by ID. Pulls use a server-set `synced_at`, so phone clock errors don't lose changes. Newer local edits win over older server rows.
* **Money** is stored as integer cents. VAT is rounded per document.
* **Documents** (PDFs, Excel) are generated on the phone, so they work offline too.
* **Hosting**: the build is plain static files (`out/`). Any static host works, for example Cloudflare Pages, Netlify or Vercel, all with free tiers. Supabase's free tier is enough for one contractor.

### Files
```
src/lib/types.ts        domain model          src/lib/calc.ts     money, VAT, statuses, profit (unit-tested)
src/lib/db.ts           IndexedDB schema      src/lib/repo.ts     all writes and automations
src/lib/sync.ts         offline sync          src/lib/auth.ts     sign-in, roles
src/lib/pdf.ts          branded PDFs          src/lib/exporter.ts Excel / CSV
src/lib/reports.ts      report builders       src/app/**          screens
supabase/migrations/0001_schema.sql           tables, indexes, RLS, storage policies
```

### Database relationships
`businesses` 1–n `profiles` (users with role) · `customers` 1–n `vehicles`, `jobs`, `quotes`, `invoices`, `payments` · `jobs` → `quotes` (quote_id), → `vehicles` · `invoices` → `jobs`, `quotes` · `payments` → `invoices` · `expenses` → `jobs` · `documents` → `customers`, `jobs` · `attachments` → any record (entity_type, entity_id) · `services` (saved line items) · `business_settings`. Quote and invoice lines are stored as JSON snapshots on the document, so an issued document never changes when prices change later.

### Roles and security
Roles: **owner**, **office**, **technician**, **viewer**. In cloud mode PostgreSQL Row Level Security enforces them:
* each business sees only its own rows and files
* a technician sees only jobs assigned to them, plus that job's customer, vehicle and files, and no finance tables
* a viewer can read but not write

The app hides screens to match. POPIA: sign-in required, auto-lock, data separated per business, private storage, full export, and customer deletion.

## Running it

```bash
npm install
npm run dev                      # http://localhost:3000, device mode (no cloud)
npm run build                    # static site in out/ + offline service worker
```

### Turning on the cloud (Supabase)
1. Create a project at supabase.com and run `supabase/migrations/0001_schema.sql` in its SQL editor.
2. Under Authentication → URL configuration, add your site URL, and `https://<your-site>/reset-password/` as a redirect.
3. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, then build and deploy `out/`.
4. Sign up in the app: the first user becomes the business owner. To add staff, create a user, then insert a `profiles` row with `business_id` and a `role`. A staff-invite screen is planned.

Supabase gives daily backups on paid plans. On the free tier, use **More → Data → Download full backup** regularly, or schedule `pg_dump`.

## Tests

```bash
npm test                                         # 13 unit tests: VAT, discounts, statuses, profit, aged debtors, statements
npm run build && NODE_PATH=$(npm root -g) npm run e2e   # 31-step browser test on a phone-size screen (needs Playwright + Chromium)
# Database + Row Level Security on a plain PostgreSQL server:
psql -f tests/sql/supabase-stub.sql && psql -f supabase/migrations/0001_schema.sql && psql -f tests/sql/rls-test.sql
```

The end-to-end test runs the whole workflow:
* account setup, setting VAT and banking
* adding customers and a bus, then a job with materials and photos, and getting a signature
* job card PDF, completing the job and invoicing it automatically (checks R 1 590 + 15% VAT = R 1 828.50)
* a part payment and then the final payment (checks the job moves to Paid)
* a quote with a discount, signed acceptance that creates a job, an expense with a receipt (checks job profit), and an invoice from the quote
* dashboard figures, search, reports, and the Excel file's sheets and formulas, plus CSV
* backup and restore without duplicates, adding and removing sample data
* **offline use with the network turned off**
* sign-out, a wrong password, password reset with the recovery code, and route protection

It also checks that the browser console shows no errors.

## Known limitations (be aware)
* **Cloud sync has not been run against a live Supabase project** (none was available while building). The schema and RLS were tested on real PostgreSQL 16 with stand-ins for Supabase's auth and storage schemas, and the app was tested end to end in device mode. Do a short sign-up and sync check after connecting your project.
* **Document numbers are reserved per device.** With two devices offline at the same time, both could issue the same number. The database rejects the second one, and that record shows “Sync failed” for you to renumber. One owner on one phone is not affected.
* **“Viewed” is set by hand.** Quotes are sent as PDFs, not as tracked links, so the app cannot see when the customer opens one.
* **WhatsApp attachments:** on phones, **Share PDF** opens the share sheet with the PDF attached. The WhatsApp and Email buttons only fill in the message, so where the browser can't share files, attach the downloaded PDF yourself.
* **Device-mode data is not encrypted** beyond what the phone already does (screen lock, disk encryption). Keep a screen lock on and download backups.
* **Captured signatures** record who signed and when. They are not an “advanced electronic signature” under the ECT Act.
* The app **never creates Certificates of Compliance**. It stores them with the registered issuer's details.
* Staff management screens, inventory/suppliers, school asset registers, recurring maintenance plans, the calendar, safety checklists, notifications and the AI assistant are **Phases 2–4** and not built yet.
