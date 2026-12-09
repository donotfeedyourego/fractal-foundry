"use client";
import { useState } from "react";
import { Button, useToast } from "./ui";
import { useToday } from "@/lib/hooks";
import type { ListKind } from "@/lib/workbook";

/** Downloads this list as an Excel file (opens in Excel, Google Sheets, Numbers and LibreOffice). */
export function ExcelButton({ kind, label = "Excel" }: { kind: ListKind | ListKind[]; label?: string }) {
  const [busy, setBusy] = useState(false);
  const today = useToday();
  const toast = useToast();
  return (
    <Button
      variant="secondary"
      icon="download"
      busy={busy}
      aria-label={label === "Excel" ? "Download as Excel" : undefined}
      onClick={async () => {
        setBusy(true);
        try {
          const { exportExcel } = await import("@/lib/workbook");
          await exportExcel(Array.isArray(kind) ? kind : [kind], today);
        } catch {
          toast("Could not create the Excel file", "error");
        }
        setBusy(false);
      }}
    >
      {label}
    </Button>
  );
}
