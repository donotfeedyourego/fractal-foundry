// Domain model shared by the local (IndexedDB) store, the sync engine and the
// Supabase/PostgreSQL schema (supabase/migrations/0001_schema.sql).
// Money is always stored as integer cents (ZAR) to avoid floating point errors.

export type SyncState = "pending" | "synced" | "failed";

export interface BaseRecord {
  id: string; // client-generated UUID (prevents duplicates when syncing)
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
  deleted_at?: string | null; // soft delete (needed so deletes sync)
  _sync?: SyncState; // local only
  _error?: string | null; // local only
}

export const CUSTOMER_CATEGORIES = [
  { value: "school", label: "School" },
  { value: "bus", label: "Bus company / fleet" },
  { value: "residential", label: "Residential" },
  { value: "commercial", label: "Commercial" },
  { value: "government", label: "Government institution" },
  { value: "other", label: "Other" },
] as const;
export type CustomerCategory = (typeof CUSTOMER_CATEGORIES)[number]["value"];

export interface Customer extends BaseRecord {
  ref_no: string;
  name: string;
  category: CustomerCategory;
  contact_person?: string;
  phone?: string;
  email?: string;
  physical_address?: string;
  billing_address?: string;
  vat_number?: string;
  notes?: string;
  // Schools / institutions
  principal?: string;
  facilities_manager?: string;
  procurement_contact?: string;
  default_po_number?: string;
  site_access?: string;
  // Bus companies
  fleet_manager?: string;
}

export interface Vehicle extends BaseRecord {
  customer_id: string;
  registration: string;
  fleet_number?: string;
  make?: string;
  model?: string;
  vin?: string;
  odometer?: number | null;
  notes?: string;
}

export const JOB_STATUSES = [
  "New Request",
  "Site Inspection Required",
  "Quotation Pending",
  "Awaiting Customer Approval",
  "Approved",
  "Scheduled",
  "In Progress",
  "Awaiting Materials",
  "Awaiting Inspection",
  "Completed",
  "Invoiced",
  "Paid",
  "Cancelled",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JOB_TYPES = [
  "Installation",
  "Repair",
  "Fault finding",
  "Maintenance",
  "Inspection",
  "Upgrade",
  "Vehicle diagnostics",
  "Other",
] as const;
export type JobType = (typeof JOB_TYPES)[number];

export interface JobMaterial {
  id: string;
  description: string;
  qty: number;
  unit: string;
  unit_cost: number; // cents, what the contractor paid
  unit_price: number; // cents, what the customer is charged
  used: boolean; // false = required/planned, true = actually used
}

export interface Job extends BaseRecord {
  job_number: string;
  customer_id: string;
  vehicle_id?: string | null;
  quote_id?: string | null;
  sector: CustomerCategory;
  job_type: JobType;
  title: string;
  description?: string;
  site_address?: string;
  po_number?: string;
  date_received: string; // YYYY-MM-DD
  scheduled_date?: string | null;
  scheduled_time?: string | null;
  completion_date?: string | null;
  technician?: string;
  assigned_user_id?: string | null;
  status: JobStatus;
  labour_hours: number;
  labour_rate: number; // cents per hour charged
  labour_cost_rate: number; // cents per hour internal cost
  call_out_fee: number; // cents
  materials: JobMaterial[];
  technician_notes?: string;
  odometer?: number | null; // for vehicle jobs
  fault_reported?: string;
  diagnostic_findings?: string;
  // Customer approval / sign-off
  signed_by?: string | null;
  signed_at?: string | null;
  signature_id?: string | null; // attachment id
}

export type LineType = "labour" | "material" | "service" | "other";
export interface LineItem {
  id: string;
  type: LineType;
  description: string;
  qty: number;
  unit: string;
  unit_price: number; // cents, excl. VAT
}

export interface Discount {
  type: "amount" | "percent";
  value: number; // cents if amount, percentage points if percent
}

export const QUOTE_STATUSES = ["Draft", "Sent", "Viewed", "Accepted", "Rejected", "Expired"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

interface DocBase extends BaseRecord {
  customer_id: string;
  job_id?: string | null;
  issue_date: string;
  description?: string;
  lines: LineItem[];
  discount: Discount;
  vat_applicable: boolean; // snapshot of VAT registration at issue time
  vat_rate: number; // percent snapshot e.g. 15
  terms?: string;
  payment_terms?: string;
  notes?: string;
  po_number?: string;
}

export interface Quote extends DocBase {
  quote_number: string;
  expiry_date: string;
  status: QuoteStatus;
  sent_at?: string | null;
  accepted_at?: string | null;
  signed_by?: string | null;
  signed_at?: string | null;
  signature_id?: string | null;
}

export const INVOICE_STATUSES = ["Unpaid", "Partially Paid", "Paid", "Overdue", "Cancelled"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export interface Invoice extends DocBase {
  invoice_number: string;
  quote_id?: string | null;
  due_date: string;
  cancelled: boolean;
  sent_at?: string | null;
  last_reminder_at?: string | null;
}

export const PAYMENT_METHODS = ["EFT", "Cash", "Card", "Cheque", "Other"] as const;
export const PAYMENT_KINDS = ["Deposit", "Partial payment", "Final payment"] as const;

export interface Payment extends BaseRecord {
  invoice_id: string;
  customer_id: string;
  date: string;
  amount: number; // cents
  method: string;
  kind: string;
  reference?: string;
  notes?: string;
}

export const EXPENSE_CATEGORIES = [
  "Electrical materials",
  "Tools and equipment",
  "Fuel",
  "Vehicle maintenance",
  "Labour and subcontractors",
  "Transport",
  "Accommodation",
  "Office expenses",
  "Communication",
  "Insurance",
  "Licences and certifications",
  "Other",
] as const;

export interface Expense extends BaseRecord {
  date: string;
  supplier?: string;
  description: string;
  category: string;
  amount: number; // cents, total paid incl. any VAT
  vat_amount: number; // cents of VAT included (claimable only if VAT registered)
  payment_method: string;
  job_id?: string | null;
  notes?: string;
}

export type AttachmentKind =
  | "photo_before"
  | "photo_after"
  | "photo"
  | "receipt"
  | "signature"
  | "document"
  | "logo";

export type EntityType = "job" | "customer" | "quote" | "invoice" | "expense" | "vehicle" | "document" | "settings";

export interface Attachment extends BaseRecord {
  entity_type: EntityType;
  entity_id: string;
  kind: AttachmentKind;
  file_name: string;
  mime: string;
  size: number;
  caption?: string;
  storage_path?: string | null; // set once uploaded to Supabase Storage
  blob?: Blob | null; // local copy (local only, not sent as a column)
}

export const DOCUMENT_CATEGORIES = [
  "Certificate of Compliance (CoC)",
  "Inspection report",
  "Test results",
  "Safety checklist",
  "Risk assessment",
  "Method statement",
  "Health and safety",
  "Purchase order",
  "Customer approval",
  "Supplier invoice",
  "Insurance",
  "Business registration",
  "Qualification",
  "Licence / certification",
  "Other",
] as const;

export interface DocumentRecord extends BaseRecord {
  title: string;
  category: string;
  customer_id?: string | null;
  job_id?: string | null;
  issued_by?: string; // e.g. the registered person who issued a CoC
  issuer_registration?: string;
  issue_date?: string | null;
  expiry_date?: string | null;
  notes?: string;
}

export interface Supplier extends BaseRecord {
  name: string;
  category?: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  account_number?: string;
  address?: string;
  notes?: string;
}

export const MESSAGE_CHANNELS = ["WhatsApp", "Email", "SMS", "Phone call", "In person"] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

/** A record of a message sent to (or received from) a client. Sending opens the phone's own WhatsApp / email / SMS app. */
export interface MessageLog extends BaseRecord {
  customer_id: string;
  channel: MessageChannel;
  direction: "out" | "in";
  subject?: string;
  body: string;
  related_type?: "job" | "quote" | "invoice" | null;
  related_id?: string | null;
  sent_at: string;
}

export interface SavedService extends BaseRecord {
  name: string;
  type: LineType;
  description: string;
  unit: string;
  unit_price: number; // cents
}

export interface Settings {
  id: "business";
  updated_at: string;
  _sync?: SyncState;
  _error?: string | null;
  business_name: string;
  trading_as?: string;
  address?: string;
  contact_person?: string;
  phone?: string;
  phone_alt?: string;
  email?: string;
  website?: string;
  registration_number?: string;
  income_tax_number?: string;
  /** Supplier / vendor numbers clients ask for, e.g. "GDE vendor no: 1100 173760". One per line. */
  vendor_numbers?: string;
  vat_registered: boolean;
  vat_number?: string;
  vat_rate: number; // percent
  bank_name?: string;
  bank_account_name?: string;
  bank_account_number?: string;
  bank_branch_code?: string;
  bank_account_type?: string;
  invoice_prefix: string;
  invoice_next: number;
  quote_prefix: string;
  quote_next: number;
  job_prefix: string;
  job_next: number;
  customer_prefix: string;
  customer_next: number;
  number_padding: number;
  payment_terms_days: number;
  quote_validity_days: number;
  payment_terms_text: string;
  invoice_terms: string;
  quote_terms: string;
  labour_rate: number; // cents/hour
  labour_cost_rate: number; // cents/hour
  call_out_fee: number; // cents
  material_markup: number; // percent
  technicians: string[];
  logo_id?: string | null;
  brand_color: string;
  auto_lock_minutes: number;
  onboarded: boolean;
}

export type Role = "owner" | "office" | "technician" | "viewer";
export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner / Administrator",
  office: "Office Administrator",
  technician: "Technician",
  viewer: "Read-only viewer",
};
