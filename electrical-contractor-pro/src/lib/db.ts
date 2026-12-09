// Local-first storage (IndexedDB via Dexie). Every screen reads and writes here,
// so the app works fully offline. The sync engine (sync.ts) mirrors these tables
// to Supabase/PostgreSQL when the app is configured for the cloud.
import Dexie, { type Table } from "dexie";
import { BRANDED, DEMO, LITE } from "./deploy";
import type {
  Attachment,
  Customer,
  DocumentRecord,
  Expense,
  Invoice,
  Job,
  Payment,
  Quote,
  SavedService,
  Supplier,
  MessageLog,
  Settings,
  Vehicle,
} from "./types";

export interface MetaRow {
  key: string;
  value: unknown;
}

export class ContractorDB extends Dexie {
  customers!: Table<Customer, string>;
  vehicles!: Table<Vehicle, string>;
  jobs!: Table<Job, string>;
  quotes!: Table<Quote, string>;
  invoices!: Table<Invoice, string>;
  payments!: Table<Payment, string>;
  expenses!: Table<Expense, string>;
  attachments!: Table<Attachment, string>;
  documents!: Table<DocumentRecord, string>;
  services!: Table<SavedService, string>;
  suppliers!: Table<Supplier, string>;
  messages!: Table<MessageLog, string>;
  settings!: Table<Settings, string>;
  meta!: Table<MetaRow, string>;

  constructor() {
    // PIM keeps the original database name so their existing records stay where they are.
    super(DEMO ? "electrical-contractor-pro-demo" : LITE ? "electrical-contractor-pro-lite" : BRANDED ? "electrical-contractor-pro" : "electrical-contractor-pro-generic");
    this.version(1).stores({
      customers: "id, ref_no, name, category, updated_at, _sync",
      vehicles: "id, customer_id, registration, _sync",
      jobs: "id, job_number, customer_id, vehicle_id, quote_id, status, scheduled_date, updated_at, _sync",
      quotes: "id, quote_number, customer_id, job_id, status, updated_at, _sync",
      invoices: "id, invoice_number, customer_id, job_id, quote_id, issue_date, updated_at, _sync",
      payments: "id, invoice_id, customer_id, date, _sync",
      expenses: "id, date, job_id, category, _sync",
      attachments: "id, [entity_type+entity_id], entity_id, kind, _sync",
      documents: "id, category, customer_id, job_id, expiry_date, _sync",
      services: "id, name, _sync",
      settings: "id",
      meta: "key",
    });
    this.version(2).stores({
      suppliers: "id, name, _sync",
      messages: "id, customer_id, sent_at, _sync",
    });
  }
}

export const db = new ContractorDB();

/** Tables that are synchronised row-by-row with Supabase. */
export const SYNC_TABLES = [
  // Order matters: parents are pushed before the rows that reference them.
  "customers",
  "suppliers",
  "vehicles",
  "quotes",
  "jobs",
  "invoices",
  "payments",
  "expenses",
  "documents",
  "services",
  "messages",
  "attachments",
] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}
