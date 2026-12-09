// Word (.docx) quotations and invoices. They open in Microsoft Word, Google Docs, Apple Pages and
// LibreOffice, so the office can edit wording before sending. Built in the browser, so it works offline.
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ITableCellBorders,
} from "docx";
import { docTotals, lineTotal } from "./calc";
import { fmtDate, fmtDateTime, fmtQty, money } from "./format";
import { imageSize } from "./files";
import type { Branding } from "./pdf";
import type { Customer, Invoice, Payment, Quote, Settings } from "./types";

const FONT = "Arial";
const INK = "1E2432";
const GREY = "6B7280";
const LINE = "E1E5EC";
const PAGE_W = 11906; // A4 in twentieths of a point
const MARGIN = 850; // 1.5 cm
const CONTENT_W = PAGE_W - 2 * MARGIN;

const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const NO_BORDERS: ITableCellBorders = { top: none, bottom: none, left: none, right: none };
const thin = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const GRID: ITableCellBorders = { top: thin, bottom: thin, left: thin, right: thin };

const hex = (c?: string) => (c || "#1c1c1f").replace("#", "").toUpperCase().padEnd(6, "0").slice(0, 6);

function run(text: string, o: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}) {
  return new TextRun({ text, font: FONT, bold: o.bold, italics: o.italics, size: o.size ?? 18, color: o.color ?? INK });
}
/** One paragraph; "\n" in the text becomes line breaks. */
function para(text: string, o: { bold?: boolean; size?: number; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; before?: number } = {}) {
  const parts = text.split("\n");
  return new Paragraph({
    alignment: o.align,
    spacing: { after: o.after ?? 0, before: o.before ?? 0 },
    children: parts.map((p, i) => new TextRun({ text: p, break: i ? 1 : 0, font: FONT, bold: o.bold, size: o.size ?? 18, color: o.color ?? INK })),
  });
}
const label = (text: string, before = 220) => para(text.toUpperCase(), { bold: true, size: 15, color: GREY, before, after: 60 });

function cell(children: Paragraph[], width: number, o: { borders?: ITableCellBorders; fill?: string; align?: "top" | "center" } = {}) {
  return new TableCell({
    children,
    width: { size: width, type: WidthType.DXA },
    borders: o.borders ?? NO_BORDERS,
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    verticalAlign: o.align === "center" ? VerticalAlign.CENTER : VerticalAlign.TOP,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
  });
}

function businessLines(s: Settings): string[] {
  return [
    s.trading_as ? `Trading as ${s.trading_as}` : "",
    ...(s.address || "").split("\n"),
    s.contact_person ? `Contact: ${s.contact_person}` : "",
    [s.phone, s.phone_alt].filter(Boolean).join(" / "),
    [s.email, s.website].filter(Boolean).join("  |  "),
    s.registration_number ? `Reg. no: ${s.registration_number}` : "",
    ...(s.vendor_numbers || "").split("\n"),
    s.vat_registered && s.vat_number ? `VAT no: ${s.vat_number}` : "",
  ].filter(Boolean);
}

async function logoRun(dataUrl: string | null | undefined): Promise<ImageRun | null> {
  if (!dataUrl) return null;
  try {
    const m = /^data:image\/(png|jpe?g);base64,(.*)$/.exec(dataUrl);
    if (!m) return null;
    const bin = atob(m[2]);
    const data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
    const { w, h } = await imageSize(dataUrl);
    const height = 70; // pixels in the document (about 1.9 cm)
    const width = Math.min(Math.round((w / h) * height), 220);
    return new ImageRun({ type: m[1] === "png" ? "png" : "jpg", data, transformation: { width, height: Math.round(width / (w / h)) } });
  } catch {
    return null;
  }
}

async function header(b: Branding, title: string, meta: [string, string][]): Promise<Table> {
  const s = b.settings;
  const brand = hex(s.brand_color);
  const img = await logoRun(b.logo);
  const left: Paragraph[] = [];
  if (img) left.push(new Paragraph({ children: [img], spacing: { after: 100 } }));
  left.push(para(s.business_name || "Your business name", { bold: true, size: 26, after: 60 }));
  for (const l of businessLines(s)) left.push(para(l, { size: 16, color: GREY }));
  const right: Paragraph[] = [para(title, { bold: true, size: 36, color: brand, align: AlignmentType.RIGHT, after: 120 })];
  for (const [k, v] of meta) {
    right.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [run(`${k}  `, { size: 17, color: GREY }), run(v, { size: 17, bold: true })],
      }),
    );
  }
  const lw = Math.round(CONTENT_W * 0.6);
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [lw, CONTENT_W - lw],
    borders: { ...NO_BORDERS, insideHorizontal: none, insideVertical: none },
    rows: [new TableRow({ children: [cell(left, lw), cell(right, CONTENT_W - lw)] })],
  });
}

function party(heading: string, c: Customer | undefined): Paragraph[] {
  const lines = [
    c?.contact_person ? `Attn: ${c.contact_person}` : "",
    ...(c?.billing_address || c?.physical_address || "").split("\n"),
    [c?.phone, c?.email].filter(Boolean).join("  |  "),
    c?.vat_number ? `Customer VAT no: ${c.vat_number}` : "",
  ].filter(Boolean);
  return [label(heading, 300), para(c?.name || "-", { bold: true, size: 21, after: 40 }), ...lines.map((l) => para(l, { size: 17 }))];
}

function section(heading: string, body?: string | null): Paragraph[] {
  return body ? [label(heading), para(body, { size: 17 })] : [];
}

function linesTable(d: Quote | Invoice, brand: string): Table {
  const widths = [500, CONTENT_W - 500 - 1400 - 1700 - 1800, 1400, 1700, 1800];
  const right = AlignmentType.RIGHT;
  const head = ["#", "Description", "Qty", "Unit price", "Amount"].map((h, i) =>
    cell([para(h, { bold: true, color: "FFFFFF", size: 17, align: i >= 2 ? right : undefined })], widths[i], { borders: GRID, fill: brand, align: "center" }),
  );
  const rows = d.lines.length
    ? d.lines.map((l, i) =>
        new TableRow({
          children: [
            cell([para(String(i + 1), { size: 17 })], widths[0], { borders: GRID }),
            cell([para(l.description || "", { size: 17 })], widths[1], { borders: GRID }),
            cell([para(`${fmtQty(l.qty)} ${l.unit || ""}`.trim(), { size: 17, align: right })], widths[2], { borders: GRID }),
            cell([para(money(l.unit_price), { size: 17, align: right })], widths[3], { borders: GRID }),
            cell([para(money(lineTotal(l)), { size: 17, align: right })], widths[4], { borders: GRID }),
          ],
        }),
      )
    : [new TableRow({ children: widths.map((w, i) => cell([para(i === 1 ? "No items" : "", { size: 17 })], w, { borders: GRID })) })];
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: head }), ...rows],
  });
}

function totalsTable(d: Quote | Invoice, extra: [string, string, boolean?][] = []): Table {
  const tot = docTotals(d);
  const rows: [string, string, boolean?][] = [["Subtotal", money(tot.subtotal)]];
  if (tot.discount) rows.push([d.discount.type === "percent" ? `Discount (${d.discount.value}%)` : "Discount", `-${money(tot.discount)}`]);
  if (d.vat_applicable) {
    if (tot.discount) rows.push(["Total excl. VAT", money(tot.net)]);
    rows.push([`VAT @ ${d.vat_rate}%`, money(tot.vat)]);
  }
  rows.push([d.vat_applicable ? "Total incl. VAT" : "Total", money(tot.total), true]);
  rows.push(...extra);
  const widths = [CONTENT_W - 2600 - 2000, 2600, 2000];
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: widths,
    borders: { ...NO_BORDERS, insideHorizontal: none, insideVertical: none },
    rows: rows.map(
      ([k, v, bold]) =>
        new TableRow({
          children: [
            cell([para("")], widths[0]),
            cell([para(k, { bold, size: bold ? 21 : 18, align: AlignmentType.RIGHT })], widths[1]),
            cell([para(v, { bold, size: bold ? 21 : 18, align: AlignmentType.RIGHT })], widths[2]),
          ],
        }),
    ),
  });
}

function banking(s: Settings, reference: string): Paragraph[] {
  if (!s.bank_account_number) return [];
  const lines = [
    `Bank: ${s.bank_name || ""}`,
    `Account name: ${s.bank_account_name || s.business_name}`,
    `Account no: ${s.bank_account_number}${s.bank_account_type ? ` (${s.bank_account_type})` : ""}`,
    s.bank_branch_code ? `Branch code: ${s.bank_branch_code}` : "",
    `Payment reference: ${reference}`,
  ].filter(Boolean);
  return section("Banking details", lines.join("\n"));
}

function footer(s: Settings): Footer {
  return new Footer({
    children: [
      new Paragraph({
        children: [
          run([s.business_name, [s.phone, s.phone_alt].filter(Boolean).join(" / "), s.email].filter(Boolean).join("  |  ") + "    ", { size: 14, color: GREY }),
          new TextRun({ children: ["Page ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], font: FONT, size: 14, color: GREY }),
        ],
      }),
    ],
  });
}

function build(s: Settings, title: string, children: (Paragraph | Table)[]): Promise<Blob> {
  const doc = new Document({
    creator: s.business_name || "Business",
    title,
    styles: { default: { document: { run: { font: FONT, size: 18, color: INK } } } },
    sections: [
      {
        properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
        footers: { default: footer(s) },
        children,
      },
    ],
  });
  return Packer.toBlob(doc);
}

const NO_VAT = "The supplier is not registered for VAT; no VAT is charged.";

export async function quoteDocx(q: Quote, c: Customer | undefined, b: Branding): Promise<Blob> {
  const s = b.settings;
  const children: (Paragraph | Table)[] = [
    await header(b, "QUOTATION", [
      ["Quote no.", q.quote_number],
      ["Date", fmtDate(q.issue_date)],
      ["Valid until", fmtDate(q.expiry_date)],
      ...(q.po_number ? ([["Order no.", q.po_number]] as [string, string][]) : []),
    ]),
    ...party("Quotation for", c),
    ...section("Scope of work", q.description),
    para("", { after: 160 }),
    linesTable(q, hex(s.brand_color)),
    para("", { after: 80 }),
    totalsTable(q),
    ...(q.vat_applicable ? [] : section("VAT", NO_VAT)),
    ...section("Payment terms", q.payment_terms),
    ...section("Terms and conditions", q.terms),
    ...section("Notes", q.notes),
    label("Accepted by customer", 400),
    para(q.signed_by ? `Name: ${q.signed_by}` : "Signature: ______________________________", { size: 18, before: 200 }),
    para(q.signed_at ? `Signed: ${fmtDateTime(q.signed_at)}` : "Name: ______________________________     Date: ______________", { size: 18, before: 200 }),
  ];
  return build(s, `Quotation ${q.quote_number}`, children);
}

export async function invoiceDocx(inv: Invoice, c: Customer | undefined, b: Branding, payments: Payment[], jobNumber?: string): Promise<Blob> {
  const s = b.settings;
  const paid = payments.filter((p) => p.invoice_id === inv.id && !p.deleted_at).reduce((sum, p) => sum + p.amount, 0);
  const total = docTotals(inv).total;
  const extra: [string, string, boolean?][] = paid
    ? [
        ["Paid", `-${money(Math.min(paid, total))}`],
        ["Balance due", money(Math.max(total - paid, 0)), true],
      ]
    : [];
  const children: (Paragraph | Table)[] = [
    await header(b, inv.vat_applicable ? "TAX INVOICE" : "INVOICE", [
      ["Invoice no.", inv.invoice_number],
      ["Date", fmtDate(inv.issue_date)],
      ["Due date", fmtDate(inv.due_date)],
      ...(jobNumber ? ([["Job no.", jobNumber]] as [string, string][]) : []),
      ...(inv.po_number ? ([["Order no.", inv.po_number]] as [string, string][]) : []),
    ]),
    ...(inv.cancelled ? [para("CANCELLED", { bold: true, size: 40, color: "C81E1E", before: 200 })] : []),
    ...party("Bill to", c),
    ...section("Description of work", inv.description),
    para("", { after: 160 }),
    linesTable(inv, hex(s.brand_color)),
    para("", { after: 80 }),
    totalsTable(inv, extra),
    ...(inv.vat_applicable ? [] : section("VAT", NO_VAT)),
    ...banking(s, inv.invoice_number),
    ...section("Payment terms", inv.payment_terms),
    ...section("Terms", inv.terms),
    ...section("Notes", inv.notes),
  ];
  return build(s, `Invoice ${inv.invoice_number}`, children);
}
