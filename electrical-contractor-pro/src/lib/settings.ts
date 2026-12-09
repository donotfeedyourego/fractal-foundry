import { db } from "./db";
import type { Settings } from "./types";
import { nowISO } from "./format";
import { BUSINESS_PROFILE } from "./business-profile";
import { BRANDED } from "./deploy";

export const DEFAULT_SETTINGS: Settings = {
  id: "business",
  updated_at: "1970-01-01T00:00:00.000Z",
  business_name: "",
  vat_registered: false,
  vat_rate: 15,
  invoice_prefix: "INV-",
  invoice_next: 1,
  quote_prefix: "QUO-",
  quote_next: 1,
  job_prefix: "JOB-",
  job_next: 1,
  customer_prefix: "CUS-",
  customer_next: 1,
  number_padding: 4,
  payment_terms_days: 30,
  quote_validity_days: 30,
  payment_terms_text: "Payment due within 30 days of invoice date. Please use the invoice number as your payment reference.",
  invoice_terms:
    "Ownership of materials supplied remains with the contractor until the invoice is paid in full.",
  quote_terms:
    "This quotation is valid until the expiry date shown. Prices exclude any work not specified above. Additional work will be quoted separately.",
  labour_rate: 45000,
  labour_cost_rate: 0,
  call_out_fee: 0,
  material_markup: 20,
  technicians: [],
  brand_color: "#1e3a8a",
  auto_lock_minutes: 30,
  onboarded: false,
  // Only the Prosperous Initiative Minds system starts with their details; the products start blank.
  ...(BRANDED ? BUSINESS_PROFILE : {}),
};

export async function loadSettings(): Promise<Settings> {
  const s = await db.settings.get("business");
  return { ...DEFAULT_SETTINGS, ...(s || {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next: Settings = { ...current, ...patch, id: "business", updated_at: nowISO(), _sync: "pending", _error: null };
  await db.settings.put(next);
  return next;
}
