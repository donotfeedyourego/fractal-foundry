// Spreadsheet exports (Excel .xlsx with formatting + formulas, and CSV).
import { downloadBlob } from "./files";

export type ColType = "text" | "money" | "date" | "number";
export interface Column {
  header: string;
  key: string;
  type?: ColType;
  width?: number;
}
export interface Sheet {
  name: string;
  title?: string;
  columns: Column[];
  rows: Record<string, unknown>[]; // money values in cents, dates as YYYY-MM-DD
  totals?: boolean; // add a SUM row for money/number columns
  formulas?: { key: string; formula: (rowNumber: number) => string }[]; // computed columns
}

function cell(v: unknown, type: ColType | undefined): unknown {
  if (v === null || v === undefined || v === "") return null;
  if (type === "money") return Math.round(Number(v)) / 100;
  if (type === "date") {
    const [y, m, d] = String(v).slice(0, 10).split("-").map(Number);
    return y ? new Date(Date.UTC(y, m - 1, d)) : String(v);
  }
  if (type === "number") return Number(v);
  return String(v);
}

function colLetter(i: number): string {
  let s = "";
  i += 1;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

export async function buildXlsx(sheets: Sheet[], businessName: string): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = businessName || "Electrical Contractor Pro";
  wb.created = new Date();
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sh.name.slice(0, 31).replace(/[\\/?*[\]:]/g, " "));
    let headerRow = 1;
    if (sh.title) {
      ws.addRow([sh.title]);
      ws.getRow(1).font = { bold: true, size: 14, color: { argb: "FF0F1B33" } };
      ws.addRow([`${businessName} - generated ${new Date().toLocaleString("en-ZA")}`]);
      ws.getRow(2).font = { italic: true, size: 9, color: { argb: "FF64748B" } };
      ws.addRow([]);
      headerRow = 4;
    }
    ws.addRow(sh.columns.map((c) => c.header));
    const hr = ws.getRow(headerRow);
    hr.font = { bold: true, color: { argb: "FFFFFFFF" } };
    hr.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F1B33" } };
      c.alignment = { vertical: "middle" };
    });
    sh.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width || (c.type === "money" ? 15 : c.type === "date" ? 12 : Math.max(12, c.header.length + 2));
      if (c.type === "money") col.numFmt = '"R" #,##0.00;[Red]-"R" #,##0.00';
      if (c.type === "date") col.numFmt = "yyyy-mm-dd";
    });
    sh.rows.forEach((r, idx) => {
      const rowNumber = headerRow + 1 + idx;
      const values = sh.columns.map((c) => {
        const f = sh.formulas?.find((x) => x.key === c.key);
        if (f) return { formula: f.formula(rowNumber) };
        return cell(r[c.key], c.type);
      });
      ws.addRow(values);
    });
    const first = headerRow + 1;
    const last = headerRow + sh.rows.length;
    if (sh.totals && sh.rows.length) {
      const totals = sh.columns.map((c, i) =>
        i === 0 ? "TOTAL" : c.type === "money" || c.type === "number" ? { formula: `SUM(${colLetter(i)}${first}:${colLetter(i)}${last})` } : null,
      );
      const tr = ws.addRow(totals);
      tr.font = { bold: true };
      tr.eachCell((c) => {
        c.border = { top: { style: "thin" }, bottom: { style: "double" } };
      });
    }
    ws.views = [{ state: "frozen", ySplit: headerRow }];
    if (sh.rows.length) ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: last, column: sh.columns.length } };
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(sheet: Sheet): Blob {
  const lines = [sheet.columns.map((c) => csvEscape(c.header)).join(",")];
  for (const r of sheet.rows) {
    lines.push(
      sheet.columns
        .map((c) => {
          const v = r[c.key];
          if (c.type === "money") return csvEscape(v === null || v === undefined ? "" : (Number(v) / 100).toFixed(2));
          return csvEscape(v);
        })
        .join(","),
    );
  }
  // BOM so Excel opens UTF-8 correctly
  return new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

export async function downloadXlsx(sheets: Sheet[], filename: string, businessName: string) {
  downloadBlob(await buildXlsx(sheets, businessName), filename);
}

export function downloadCsv(sheet: Sheet, filename: string) {
  downloadBlob(buildCsv(sheet), filename);
}

export { colLetter };
