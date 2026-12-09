# Prompt for Lovable

Copy everything below the line into Lovable.

---

Build **Electrical Contractor Pro**, a mobile-first business app for **Prosperous Initiative Minds cc**. It is an independent South African electrical contractor that works on schools, bus fleets and homes.

A working version already exists. Its source code is on GitHub: repository `donotfeedyourego/fractal-foundry`, branch `claude/serene-wright-9m5174`, folder `electrical-contractor-pro/`. It was built with Next.js, Tailwind, Dexie (offline storage), Supabase (optional sync), jsPDF and exceljs. Rebuild it in Lovable's stack with the same features and rules.

## Business details (pre-fill these, all editable in Settings)
- Business name: Prosperous Initiative Minds cc
- Registration no.: 2009/048826/23
- GDE vendor no.: 1100 173760, printed on quotes and invoices under the business details
- Contact person: Nhlakaniphoyezwe Sabata Zulu
- Phones: 073 438 4962 and 081 593 0070
- Email: zulusabata8@gmail.com
- No logo yet. Allow uploading one in Settings and print it on every PDF. Wide logos go on their own row above the business details.
- Address, bank details and VAT status were not supplied. Leave them blank for the owner to fill in.

## Design
- Dark navy, white and charcoal, with an electric-blue accent.
- Mobile-first: bottom navigation (Home, Jobs, Customers, Finance, More) on phones, sidebar on desktop.
- Large tap targets.
- Nothing may make the page wider than the phone screen; wide tables scroll inside their own box.

## Must-have rules
- Currency is ZAR, formatted like "R 1 234.56". Store money as whole cents.
- VAT is configurable and off by default. When on, require a valid SA VAT number (10 digits, starting with 4), show VAT at 15% (rate editable) and title the invoice "TAX INVOICE" with the SARS tax invoice fields.
- **No fake data anywhere, including the demo.** Never invent prices, payments, inspection results or compliance approvals. Empty screens show helpful empty states.
- No placeholder buttons. Every button must work.
- Never present any document as a legally valid Certificate of Compliance (CoC). Job reports say "This record is a work report, not a Certificate of Compliance." A CoC upload requires the issuer and their registration number.
- Do not claim captured signatures meet every legal e-signature requirement.
- Follow POPIA:
  - Collect only the personal information needed.
  - Show a privacy note.
  - Let the owner export and erase all data.
- Roles: owner (everything), office (no settings), technician (only jobs assigned to them, no finances), viewer (read-only).

## Features
1. **Customers:** types are school, fleet, residential and commercial.
   - Schools: principal, facilities manager, procurement contact, default purchase order number and site access notes.
   - Fleets: fleet manager, plus vehicles (registration, fleet number, make, model, VIN).
2. **Jobs:**
   - 13 statuses: enquiry through quotation pending, approved, scheduled, in progress, completed, invoiced, paid, and so on.
   - Job types, scheduled date, technician, labour hours, notes, and before/after photos (camera capture, compressed).
   - Materials with cost price, selling price (auto-markup %) and a used flag.
   - Customer signature.
   - Job card and completion report PDFs.
3. **Quotations:**
   - Line items (labour, materials, services, other), discount, VAT, validity date (auto-expires) and terms.
   - Share by WhatsApp or email.
   - Accepting a quote creates or links a job.
   - Duplicate a quote.
4. **Invoices:**
   - Create from a quote or a job.
   - Record partial and full payments (EFT, cash, card), which give the statuses Unpaid, Partially Paid, Paid and Overdue.
   - Reminders by WhatsApp or email, and cancel/reinstate.
   - Customer statements as PDF.
5. **Expenses:** categories, receipt photo, and linking to a job for job profit.
6. **Reports:**
   - Monthly income vs expenses and profit & loss by period, including the SA tax year (1 March to end of February).
   - Aged debtors.
   - Export to Excel (with working formulas) and CSV.
7. **Documents:** upload PDFs and images (max 20 MB) by category.
8. **Saved services price list**, and auto document numbering (INV-0001, QUO-0001, JOB-0001, CUS-0001). Numbers never go backwards.
9. **Search across everything**, plus backup/restore to a JSON file.
10. **Offline-first:**
    - Works with no signal and syncs later.
    - Each record shows Saved / Pending / Synced / Failed.
    - Client-generated IDs, so a sync never creates duplicates.
    - Installable as a phone app (PWA).
11. **Sign-in:** email and password. If you add a recovery-code option, show the code once.

## Demo version
Make a separate demo link (or a "Try the demo" button) that:
- Opens without a password.
- Starts **empty, with no made-up records or numbers**. The person can add their own customers, jobs, quotes and invoices and see everything work, including PDFs.
- Shows a clear banner: "Demo version. Anything you add stays on this device only and is not sent anywhere." The banner has a "Start the demo over" button that wipes the demo data.
- Keeps demo data completely separate from the real app's data.

## Done means
- Every feature above works on a phone.
- PDFs open and look correct.
- The demo link and the real app link can both be opened by someone else.
