// Branded PDF documents generated on the phone (works offline).
import { jsPDF } from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import { customerStatement, docTotals, lineTotal, type StatementLine } from "./calc";
import { fmtDate, fmtDateTime, fmtQty, money } from "./format";
import { imageSize } from "./files";
import { LITE } from "./deploy";
import type { Customer, Invoice, Job, Payment, Quote, Settings, Vehicle } from "./types";

const NAVY: [number, number, number] = [15, 27, 51];
const GREY: [number, number, number] = [100, 110, 125];
const M = 14; // page margin (mm)

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : NAVY;
}

// jsPDF's built-in Helvetica only covers Windows-1252; replace anything else.
function t(s: string | undefined | null): string {
  return (s || "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "");
}

type LastTable = { lastAutoTable?: { finalY: number } };
const finalY = (doc: jsPDF) => (doc as unknown as LastTable).lastAutoTable?.finalY ?? 60;

export interface Branding {
  settings: Settings;
  logo?: string | null; // data URL
}

async function header(doc: jsPDF, b: Branding, title: string, meta: [string, string][]): Promise<number> {
  const s = b.settings;
  const W = doc.internal.pageSize.getWidth();
  const brand = hexToRgb(s.brand_color || "#1e3a8a");
  doc.setFillColor(...brand);
  doc.rect(0, 0, W, 4, "F");
  const top = 12;
  let y = top;
  let textX = M;
  if (b.logo) {
    try {
      const { w, h } = await imageSize(b.logo);
      const ratio = w / h;
      const fmt = b.logo.startsWith("data:image/png") ? "PNG" : "JPEG";
      if (ratio > 2.5) {
        // Wide banner-style logo: give it its own row above the business details.
        const lw = Math.min(75, ratio * 22);
        const lh = lw / ratio;
        doc.addImage(b.logo, fmt, M, top - 4, lw, lh);
        y = top - 4 + lh + 4;
      } else {
        const lh = 20;
        const lw = Math.min(ratio * lh, 50);
        doc.addImage(b.logo, fmt, M, top - 2, lw, lw / ratio);
        textX = M + lw + 4;
      }
    } catch {
      /* ignore broken logo */
    }
  }
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(t(s.business_name || "Your business name"), textX, y + 2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...GREY);
  const lines = [
    s.trading_as ? `Trading as ${s.trading_as}` : "",
    ...(s.address || "").split("\n"),
    s.contact_person ? `Contact: ${s.contact_person}` : "",
    [s.phone, s.phone_alt].filter(Boolean).join(" / "),
    [s.email, s.website].filter(Boolean).join("  |  "),
    s.registration_number ? `Reg. no: ${s.registration_number}` : "",
    ...(s.vendor_numbers || "").split("\n"),
    s.vat_registered && s.vat_number ? `VAT no: ${s.vat_number}` : "",
  ].filter(Boolean);
  lines.forEach((l, i) => doc.text(t(l), textX, y + 7 + i * 3.8));
  const leftBottom = y + 7 + lines.length * 3.8;

  // Title and meta on the right
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...brand);
  doc.text(title, W - M, top + 3, { align: "right" });
  doc.setFontSize(8.5);
  let my = top + 9;
  for (const [k, v] of meta) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...GREY);
    doc.text(t(k), W - M - 32, my, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...NAVY);
    doc.text(t(v), W - M, my, { align: "right" });
    my += 4.2;
  }
  return Math.max(leftBottom, my, 34) + 4;
}

function partyBlock(doc: jsPDF, y: number, label: string, c: Customer | undefined, extra: string[] = []): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text(label.toUpperCase(), M, y);
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  doc.text(t(c?.name || "-"), M, y + 5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(60, 66, 80);
  const lines = [
    c?.contact_person ? `Attn: ${c.contact_person}` : "",
    ...((c?.billing_address || c?.physical_address || "").split("\n")),
    [c?.phone, c?.email].filter(Boolean).join("  |  "),
    c?.vat_number ? `Customer VAT no: ${c.vat_number}` : "",
    ...extra,
  ].filter(Boolean);
  lines.forEach((l, i) => doc.text(t(l), M, y + 9.5 + i * 3.8));
  return y + 9.5 + lines.length * 3.8 + 3;
}

function paragraph(doc: jsPDF, y: number, label: string, body: string | undefined, width?: number): number {
  if (!body) return y;
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const wrapped = doc.splitTextToSize(t(body), width || W - 2 * M) as string[];
  if (y + 8 + wrapped.length * 3.8 > H - 16) {
    doc.addPage();
    y = 18;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text(label.toUpperCase(), M, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(40, 46, 60);
  doc.text(wrapped, M, y + 4.5);
  return y + 4.5 + wrapped.length * 3.8 + 3;
}

function footer(doc: jsPDF, s: Settings) {
  const n = doc.getNumberOfPages();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...GREY);
    doc.setFont("helvetica", "normal");
    doc.text(t([s.business_name, [s.phone, s.phone_alt].filter(Boolean).join(" / "), s.email].filter(Boolean).join("  |  ")), M, H - 8);
    doc.text(`Page ${i} of ${n}`, W - M, H - 8, { align: "right" });
  }
}

function linesTable(doc: jsPDF, y: number, d: Quote | Invoice, brand: [number, number, number]) {
  const body: RowInput[] = d.lines.map((l, i) => [
    String(i + 1),
    t(l.description),
    `${fmtQty(l.qty)} ${t(l.unit)}`,
    money(l.unit_price),
    money(lineTotal(l)),
  ]);
  autoTable(doc, {
    startY: y,
    head: [["#", "Description", "Qty", "Unit price", "Amount"]],
    body: body.length ? body : [["", "No items", "", "", ""]],
    theme: "grid",
    margin: { left: M, right: M },
    styles: { fontSize: 8.5, cellPadding: 2, lineColor: [225, 229, 236], lineWidth: 0.2, textColor: [30, 36, 50] },
    headStyles: { fillColor: brand, textColor: 255, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 8 }, 2: { cellWidth: 24, halign: "right" }, 3: { cellWidth: 28, halign: "right" }, 4: { cellWidth: 30, halign: "right" } },
  });
}

function totalsBlock(doc: jsPDF, d: Quote | Invoice, extra: [string, string, boolean?][] = []): number {
  const W = doc.internal.pageSize.getWidth();
  const tot = docTotals(d);
  const rows: [string, string, boolean?][] = [["Subtotal", money(tot.subtotal)]];
  if (tot.discount) rows.push([d.discount.type === "percent" ? `Discount (${d.discount.value}%)` : "Discount", `-${money(tot.discount)}`]);
  if (d.vat_applicable) {
    if (tot.discount) rows.push(["Total excl. VAT", money(tot.net)]);
    rows.push([`VAT @ ${d.vat_rate}%`, money(tot.vat)]);
  }
  rows.push([d.vat_applicable ? "Total incl. VAT" : "Total", money(tot.total), true]);
  rows.push(...extra);
  let y = finalY(doc) + 6;
  const H = doc.internal.pageSize.getHeight();
  if (y + rows.length * 6 > H - 20) {
    doc.addPage();
    y = 20;
  }
  for (const [k, v, bold] of rows) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 11 : 9);
    doc.setTextColor(...NAVY);
    doc.text(k, W - M - 45, y, { align: "right" });
    doc.text(v, W - M, y, { align: "right" });
    y += bold ? 6.5 : 5;
  }
  return y + 2;
}

function bankingBlock(doc: jsPDF, y: number, s: Settings, reference: string): number {
  if (!s.bank_account_number) return y;
  const lines = [
    `Bank: ${s.bank_name || ""}`,
    `Account name: ${s.bank_account_name || s.business_name}`,
    `Account no: ${s.bank_account_number}${s.bank_account_type ? ` (${s.bank_account_type})` : ""}`,
    s.bank_branch_code ? `Branch code: ${s.bank_branch_code}` : "",
    `Payment reference: ${reference}`,
  ].filter(Boolean);
  return paragraph(doc, y, "Banking details", lines.join("\n"), 110);
}

async function signatureBlock(doc: jsPDF, y: number, label: string, sig?: string | null, name?: string | null, at?: string | null): Promise<number> {
  const H = doc.internal.pageSize.getHeight();
  if (y + 34 > H - 16) {
    doc.addPage();
    y = 20;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...GREY);
  doc.text(label.toUpperCase(), M, y);
  if (sig) {
    const { w, h } = await imageSize(sig);
    const sh = 18;
    const sw = Math.min((w / h) * sh, 70);
    doc.addImage(sig, "PNG", M, y + 2, sw, sh);
  }
  doc.setDrawColor(180);
  doc.line(M, y + 22, M + 75, y + 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(40, 46, 60);
  doc.text(t(name ? `Name: ${name}` : "Name:"), M, y + 26.5);
  doc.text(t(at ? `Signed: ${fmtDateTime(at)}` : "Date:"), M, y + 30.5);
  return y + 36;
}

// ------------------------------------------------------------------ quote
export async function quotePdf(q: Quote, c: Customer | undefined, b: Branding, sig?: string | null): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const brand = hexToRgb(b.settings.brand_color);
  let y = await header(doc, b, "QUOTATION", [
    ["Quote no.", q.quote_number],
    ["Date", fmtDate(q.issue_date)],
    ["Valid until", fmtDate(q.expiry_date)],
    ...(q.po_number ? ([["Order no.", q.po_number]] as [string, string][]) : []),
  ]);
  y = partyBlock(doc, y, "Quotation for", c);
  y = paragraph(doc, y, "Scope of work", q.description);
  linesTable(doc, y, q, brand);
  y = totalsBlock(doc, q);
  if (!q.vat_applicable) y = paragraph(doc, y, "VAT", "The supplier is not registered for VAT; no VAT is charged.");
  y = paragraph(doc, y, "Payment terms", q.payment_terms);
  y = paragraph(doc, y, "Terms and conditions", q.terms);
  y = paragraph(doc, y, "Notes", q.notes);
  await signatureBlock(doc, y + 2, "Accepted by customer", sig, q.signed_by, q.signed_at);
  footer(doc, b.settings);
  return doc.output("blob");
}

// ------------------------------------------------------------------ invoice
export async function invoicePdf(inv: Invoice, c: Customer | undefined, b: Branding, payments: Payment[], jobNumber?: string): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const s = b.settings;
  const brand = hexToRgb(s.brand_color);
  const isTax = inv.vat_applicable;
  const paid = payments.filter((p) => p.invoice_id === inv.id && !p.deleted_at).reduce((sum, p) => sum + p.amount, 0);
  const total = docTotals(inv).total;
  let y = await header(doc, b, isTax ? "TAX INVOICE" : "INVOICE", [
    ["Invoice no.", inv.invoice_number],
    ["Date", fmtDate(inv.issue_date)],
    ["Due date", fmtDate(inv.due_date)],
    ...(jobNumber && !LITE ? ([["Job no.", jobNumber]] as [string, string][]) : []),
    ...(inv.po_number ? ([["Order no.", inv.po_number]] as [string, string][]) : []),
  ]);
  if (inv.cancelled) {
    doc.setTextColor(200, 30, 30);
    doc.setFontSize(28);
    doc.setFont("helvetica", "bold");
    doc.text("CANCELLED", doc.internal.pageSize.getWidth() / 2, 120, { align: "center", angle: 20 });
  }
  y = partyBlock(doc, y, "Bill to", c);
  y = paragraph(doc, y, "Description of work", inv.description);
  linesTable(doc, y, inv, brand);
  const extra: [string, string, boolean?][] = [];
  if (paid) {
    extra.push(["Paid", `-${money(Math.min(paid, total))}`]);
    extra.push(["Balance due", money(Math.max(total - paid, 0)), true]);
  }
  y = totalsBlock(doc, inv, extra);
  if (!isTax) y = paragraph(doc, y, "VAT", "The supplier is not registered for VAT; no VAT is charged.");
  y = bankingBlock(doc, y, s, inv.invoice_number);
  y = paragraph(doc, y, "Payment terms", inv.payment_terms);
  y = paragraph(doc, y, "Terms", inv.terms);
  paragraph(doc, y, "Notes", inv.notes);
  footer(doc, s);
  return doc.output("blob");
}

// ------------------------------------------------------------------ statement
export async function statementPdf(c: Customer, invoices: Invoice[], payments: Payment[], b: Branding, asAt: string): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const brand = hexToRgb(b.settings.brand_color);
  const rows: StatementLine[] = customerStatement(invoices, payments);
  const balance = rows.length ? rows[rows.length - 1].balance : 0;
  let y = await header(doc, b, "STATEMENT", [
    ["Account", c.ref_no],
    ["Date", fmtDate(asAt)],
    ["Balance", money(balance)],
  ]);
  y = partyBlock(doc, y, "Statement for", c);
  autoTable(doc, {
    startY: y,
    head: [["Date", "Type", "Reference", "Debit", "Credit", "Balance"]],
    body: rows.map((r) => [fmtDate(r.date), r.type, t(r.reference), r.debit ? money(r.debit) : "", r.credit ? money(r.credit) : "", money(r.balance)]),
    theme: "grid",
    margin: { left: M, right: M },
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: brand },
    columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
  });
  y = finalY(doc) + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text(`Amount due: ${money(balance)}`, doc.internal.pageSize.getWidth() - M, y, { align: "right" });
  bankingBlock(doc, y + 6, b.settings, c.ref_no);
  footer(doc, b.settings);
  return doc.output("blob");
}

// ------------------------------------------------------------------ job report
export interface JobReportInput {
  job: Job;
  customer?: Customer;
  vehicle?: Vehicle;
  before: { dataUrl: string; caption?: string }[];
  after: { dataUrl: string; caption?: string }[];
  signature?: string | null;
  kind: "card" | "completion";
}

export async function jobReportPdf(r: JobReportInput, b: Branding): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const brand = hexToRgb(b.settings.brand_color);
  const { job } = r;
  let y = await header(doc, b, r.kind === "card" ? "JOB CARD" : "JOB COMPLETION REPORT", [
    ["Job no.", job.job_number],
    ["Received", fmtDate(job.date_received)],
    ["Scheduled", fmtDate(job.scheduled_date)],
    ["Completed", fmtDate(job.completion_date)],
    ["Status", job.status],
  ]);
  y = partyBlock(doc, y, "Customer", r.customer);
  const details: RowInput[] = [
    ["Job", t(job.title)],
    ["Type", `${job.job_type}`],
    ["Site address", t(job.site_address || "-")],
    ["Technician", t(job.technician || "-")],
    ["Labour hours", fmtQty(job.labour_hours)],
  ];
  if (job.po_number) details.push(["Order no.", t(job.po_number)]);
  if (r.vehicle) {
    details.push(["Vehicle", t(`${r.vehicle.registration}${r.vehicle.fleet_number ? " / Fleet " + r.vehicle.fleet_number : ""} ${r.vehicle.make || ""} ${r.vehicle.model || ""}`)]);
    if (r.vehicle.vin) details.push(["VIN", t(r.vehicle.vin)]);
    if (job.odometer) details.push(["Odometer", `${job.odometer} km`]);
  }
  autoTable(doc, {
    startY: y,
    body: details,
    theme: "plain",
    margin: { left: M, right: M },
    styles: { fontSize: 8.5, cellPadding: 1.5 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 35, textColor: GREY } },
  });
  y = finalY(doc) + 5;
  y = paragraph(doc, y, "Description of work", job.description);
  y = paragraph(doc, y, "Fault reported", job.fault_reported);
  y = paragraph(doc, y, "Diagnostic findings", job.diagnostic_findings);
  y = paragraph(doc, y, "Technician notes", job.technician_notes);
  const used = job.materials.filter((m) => r.kind === "card" || m.used);
  if (used.length) {
    autoTable(doc, {
      startY: y,
      head: [["Materials", "Qty", r.kind === "card" ? "Status" : ""]],
      body: used.map((m) => [t(m.description), `${fmtQty(m.qty)} ${t(m.unit)}`, r.kind === "card" ? (m.used ? "Used" : "Required") : ""]),
      theme: "grid",
      margin: { left: M, right: M },
      styles: { fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: brand },
      columnStyles: { 1: { cellWidth: 30, halign: "right" }, 2: { cellWidth: 24 } },
    });
    y = finalY(doc) + 6;
  }
  for (const [label, photos] of [
    ["Before photos", r.before],
    ["After photos", r.after],
  ] as const) {
    if (!photos.length) continue;
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const cellW = (W - 2 * M - 6) / 2;
    const cellH = 62;
    if (y + 10 > H - 20) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...GREY);
    doc.text(label.toUpperCase(), M, y);
    y += 3;
    for (let i = 0; i < photos.length; i++) {
      const col = i % 2;
      if (col === 0 && i > 0) y += cellH + 8;
      if (y + cellH > H - 16) {
        doc.addPage();
        y = 18;
      }
      const p = photos[i];
      const { w, h } = await imageSize(p.dataUrl);
      const scale = Math.min(cellW / w, cellH / h);
      const x = M + col * (cellW + 6);
      try {
        doc.addImage(p.dataUrl, p.dataUrl.startsWith("data:image/png") ? "PNG" : "JPEG", x, y, w * scale, h * scale);
      } catch {
        /* unsupported image */
      }
      if (p.caption) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.text(t(p.caption).slice(0, 70), x, y + h * scale + 4);
      }
    }
    y += cellH + 10;
  }
  const ack =
    r.kind === "card"
      ? "Customer acknowledgement: the work described above was requested and access to the site was provided."
      : "Customer acknowledgement: the work described above has been completed to my satisfaction.";
  y = paragraph(doc, y, "Acknowledgement", ack + " This record is a work report, not a Certificate of Compliance.");
  await signatureBlock(doc, y, "Customer signature", r.signature, job.signed_by, job.signed_at);
  footer(doc, b.settings);
  return doc.output("blob");
}

// ------------------------------------------------------------------ generic report
export interface ReportTable {
  title: string;
  head: string[];
  rows: (string | number)[][];
  rightAlign?: number[];
}

export async function reportPdf(title: string, subtitle: string, tables: ReportTable[], b: Branding): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const brand = hexToRgb(b.settings.brand_color);
  let y = await header(doc, b, "REPORT", [["Report", title], ["Period", subtitle]]);
  for (const tb of tables) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...NAVY);
    if (y > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      y = 18;
    }
    doc.text(t(tb.title), M, y);
    autoTable(doc, {
      startY: y + 2,
      head: [tb.head],
      body: tb.rows.map((r) => r.map((c) => t(String(c)))),
      theme: "grid",
      margin: { left: M, right: M },
      styles: { fontSize: 8, cellPadding: 1.8 },
      headStyles: { fillColor: brand },
      columnStyles: Object.fromEntries((tb.rightAlign || []).map((i) => [i, { halign: "right" as const }])),
    });
    y = finalY(doc) + 10;
  }
  footer(doc, b.settings);
  return doc.output("blob");
}
