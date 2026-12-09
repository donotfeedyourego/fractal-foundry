-- Electrical Contractor Pro: database schema for Supabase (PostgreSQL 15+)
-- Run in the Supabase SQL editor, or with `supabase db push`.
--
-- Design notes
-- * Multi-tenant: every row belongs to a business (business_id). Row Level
--   Security limits each signed-in user to their own business.
-- * Primary keys are UUIDs generated on the phone so records created offline
--   can be upserted later without creating duplicates.
-- * `synced_at` is set by the server on every write and drives incremental
--   pulls; `updated_at` is the device time of the edit (last-write-wins).
-- * Deletes are soft (deleted_at) so they reach other devices.
-- * Money is integer cents (ZAR). Document lines are stored as jsonb on the
--   quote/invoice: an issued document is a snapshot that must not change when
--   a saved service or price list changes later.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ tenancy
create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  business_id uuid not null references businesses (id) on delete cascade,
  role text not null default 'technician' check (role in ('owner', 'office', 'technician', 'viewer')),
  full_name text,
  created_at timestamptz not null default now()
);

create or replace function app_business_id() returns uuid
language sql stable security definer set search_path = public as $$
  select business_id from profiles where id = auth.uid()
$$;

create or replace function app_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

-- First sign-in: create the business and make the caller its owner.
create or replace function create_business(p_business_name text, p_full_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare bid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select business_id into bid from profiles where id = auth.uid();
  if bid is not null then return bid; end if;
  insert into businesses (name) values (coalesce(nullif(p_business_name, ''), 'My business')) returning id into bid;
  insert into profiles (id, business_id, role, full_name) values (auth.uid(), bid, 'owner', p_full_name);
  return bid;
end $$;

-- ------------------------------------------------------------------ helpers
create or replace function touch_synced_at() returns trigger
language plpgsql as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end $$;

-- Common columns are repeated explicitly per table for clarity.

create table if not exists business_settings (
  business_id uuid primary key references businesses (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null,
  synced_at timestamptz not null default now()
);

create table if not exists customers (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  ref_no text not null,
  name text not null,
  category text not null check (category in ('school', 'bus', 'residential', 'commercial', 'government', 'other')),
  contact_person text, phone text, email text,
  physical_address text, billing_address text, vat_number text, notes text,
  principal text, facilities_manager text, procurement_contact text, default_po_number text, site_access text,
  fleet_manager text,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists vehicles (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  customer_id uuid not null references customers (id),
  registration text not null, fleet_number text, make text, model text, vin text,
  odometer numeric, notes text,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists quotes (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  quote_number text not null,
  customer_id uuid not null references customers (id),
  job_id uuid,
  status text not null check (status in ('Draft', 'Sent', 'Viewed', 'Accepted', 'Rejected', 'Expired')),
  issue_date date not null, expiry_date date not null,
  description text,
  lines jsonb not null default '[]',
  discount jsonb not null default '{"type":"amount","value":0}',
  vat_applicable boolean not null default false,
  vat_rate numeric not null default 15,
  terms text, payment_terms text, notes text, po_number text,
  sent_at timestamptz, accepted_at timestamptz,
  signed_by text, signed_at timestamptz, signature_id uuid,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists jobs (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  job_number text not null,
  customer_id uuid not null references customers (id),
  vehicle_id uuid references vehicles (id),
  quote_id uuid references quotes (id),
  sector text not null,
  job_type text not null,
  title text not null,
  description text, site_address text, po_number text,
  date_received date not null, scheduled_date date, scheduled_time text, completion_date date,
  technician text,
  assigned_user_id uuid references auth.users (id),
  status text not null check (status in ('New Request', 'Site Inspection Required', 'Quotation Pending',
    'Awaiting Customer Approval', 'Approved', 'Scheduled', 'In Progress', 'Awaiting Materials',
    'Awaiting Inspection', 'Completed', 'Invoiced', 'Paid', 'Cancelled')),
  labour_hours numeric not null default 0,
  labour_rate bigint not null default 0,
  labour_cost_rate bigint not null default 0,
  call_out_fee bigint not null default 0,
  materials jsonb not null default '[]',
  technician_notes text, odometer numeric, fault_reported text, diagnostic_findings text,
  signed_by text, signed_at timestamptz, signature_id uuid,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

-- quotes.job_id is a soft link (no foreign key) because quotes and jobs refer to
-- each other; the app pushes quotes before jobs so jobs.quote_id can be enforced.

create table if not exists invoices (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  invoice_number text not null,
  customer_id uuid not null references customers (id),
  job_id uuid references jobs (id),
  quote_id uuid references quotes (id),
  issue_date date not null, due_date date not null,
  description text,
  lines jsonb not null default '[]',
  discount jsonb not null default '{"type":"amount","value":0}',
  vat_applicable boolean not null default false,
  vat_rate numeric not null default 15,
  terms text, payment_terms text, notes text, po_number text,
  cancelled boolean not null default false,
  sent_at timestamptz, last_reminder_at timestamptz,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists payments (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  invoice_id uuid not null references invoices (id),
  customer_id uuid not null references customers (id),
  date date not null,
  amount bigint not null check (amount > 0),
  method text not null, kind text not null, reference text, notes text,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists expenses (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  date date not null,
  supplier text, description text not null, category text not null,
  amount bigint not null check (amount >= 0),
  vat_amount bigint not null default 0,
  payment_method text not null,
  job_id uuid references jobs (id),
  notes text,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists documents (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  title text not null, category text not null,
  customer_id uuid references customers (id),
  job_id uuid references jobs (id),
  issued_by text, issuer_registration text,
  issue_date date, expiry_date date, notes text,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists services (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  name text not null, type text not null, description text not null, unit text not null,
  unit_price bigint not null default 0,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists attachments (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  entity_type text not null, entity_id uuid not null,
  kind text not null, file_name text not null, mime text not null, size bigint not null,
  caption text, storage_path text,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

-- Indexes for the incremental pull and common lookups
do $$
declare t text;
begin
  foreach t in array array['customers','vehicles','quotes','jobs','invoices','payments','expenses','documents','services','attachments'] loop
    execute format('create index if not exists %1$s_sync_idx on %1$s (business_id, synced_at)', t);
    execute format('drop trigger if exists %1$s_synced_at on %1$s', t);
    execute format('create trigger %1$s_synced_at before insert or update on %1$s for each row execute function touch_synced_at()', t);
  end loop;
end $$;
drop trigger if exists business_settings_synced_at on business_settings;
create trigger business_settings_synced_at before insert or update on business_settings for each row execute function touch_synced_at();

create index if not exists jobs_customer_idx on jobs (customer_id);
create index if not exists jobs_assigned_idx on jobs (assigned_user_id);
create index if not exists invoices_customer_idx on invoices (customer_id);
create index if not exists payments_invoice_idx on payments (invoice_id);
create index if not exists attachments_entity_idx on attachments (entity_type, entity_id);
create unique index if not exists invoices_number_uq on invoices (business_id, invoice_number) where deleted_at is null;
create unique index if not exists quotes_number_uq on quotes (business_id, quote_number) where deleted_at is null;
create unique index if not exists jobs_number_uq on jobs (business_id, job_number) where deleted_at is null;

-- ------------------------------------------------------------------ security
alter table businesses enable row level security;
alter table profiles enable row level security;
alter table business_settings enable row level security;

drop policy if exists businesses_read on businesses;
create policy businesses_read on businesses for select using (id = app_business_id());

drop policy if exists profiles_read on profiles;
create policy profiles_read on profiles for select using (business_id = app_business_id());
drop policy if exists profiles_owner_write on profiles;
create policy profiles_owner_write on profiles for update using (business_id = app_business_id() and app_role() = 'owner')
  with check (business_id = app_business_id());

drop policy if exists settings_read on business_settings;
create policy settings_read on business_settings for select using (business_id = app_business_id());
drop policy if exists settings_write on business_settings;
create policy settings_write on business_settings for all
  using (business_id = app_business_id() and app_role() in ('owner', 'office'))
  with check (business_id = app_business_id() and app_role() in ('owner', 'office'));

-- Owner and office staff: full access to business records.
-- Viewer: read-only.
-- Technician: only jobs assigned to them, the customer/vehicle on those jobs,
-- and attachments of those jobs. No access to finance tables.
do $$
declare t text;
begin
  foreach t in array array['customers','vehicles','quotes','jobs','invoices','payments','expenses','documents','services','attachments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %1$s_staff_all on %1$s', t);
    execute format($p$create policy %1$s_staff_all on %1$s for all
      using (business_id = app_business_id() and app_role() in ('owner','office'))
      with check (business_id = app_business_id() and app_role() in ('owner','office'))$p$, t);
    execute format('drop policy if exists %1$s_viewer_read on %1$s', t);
    execute format($p$create policy %1$s_viewer_read on %1$s for select
      using (business_id = app_business_id() and app_role() = 'viewer')$p$, t);
  end loop;
end $$;

drop policy if exists jobs_tech_read on jobs;
create policy jobs_tech_read on jobs for select
  using (business_id = app_business_id() and app_role() = 'technician' and assigned_user_id = auth.uid());
drop policy if exists jobs_tech_update on jobs;
create policy jobs_tech_update on jobs for update
  using (business_id = app_business_id() and app_role() = 'technician' and assigned_user_id = auth.uid())
  with check (business_id = app_business_id() and assigned_user_id = auth.uid());

drop policy if exists customers_tech_read on customers;
create policy customers_tech_read on customers for select
  using (business_id = app_business_id() and app_role() = 'technician'
    and exists (select 1 from jobs j where j.customer_id = customers.id and j.assigned_user_id = auth.uid() and j.deleted_at is null));

drop policy if exists vehicles_tech_read on vehicles;
create policy vehicles_tech_read on vehicles for select
  using (business_id = app_business_id() and app_role() = 'technician'
    and exists (select 1 from jobs j where j.vehicle_id = vehicles.id and j.assigned_user_id = auth.uid() and j.deleted_at is null));

drop policy if exists attachments_tech on attachments;
create policy attachments_tech on attachments for all
  using (business_id = app_business_id() and app_role() = 'technician' and entity_type = 'job'
    and exists (select 1 from jobs j where j.id = attachments.entity_id and j.assigned_user_id = auth.uid()))
  with check (business_id = app_business_id() and app_role() = 'technician' and entity_type = 'job'
    and exists (select 1 from jobs j where j.id = attachments.entity_id and j.assigned_user_id = auth.uid()));

-- ------------------------------------------------------------------ storage
-- Private bucket; files live under <business_id>/<entity_type>/<attachment_id>.
insert into storage.buckets (id, name, public, file_size_limit)
values ('business-files', 'business-files', false, 20971520)
on conflict (id) do nothing;

drop policy if exists business_files_staff on storage.objects;
create policy business_files_staff on storage.objects for all
  using (bucket_id = 'business-files' and (storage.foldername(name))[1] = app_business_id()::text
    and app_role() in ('owner', 'office'))
  with check (bucket_id = 'business-files' and (storage.foldername(name))[1] = app_business_id()::text
    and app_role() in ('owner', 'office'));

drop policy if exists business_files_read on storage.objects;
create policy business_files_read on storage.objects for select
  using (bucket_id = 'business-files' and (storage.foldername(name))[1] = app_business_id()::text
    and (app_role() = 'viewer' or (app_role() = 'technician' and (storage.foldername(name))[2] = 'job')));

drop policy if exists business_files_tech_upload on storage.objects;
create policy business_files_tech_upload on storage.objects for insert
  with check (bucket_id = 'business-files' and (storage.foldername(name))[1] = app_business_id()::text
    and (storage.foldername(name))[2] = 'job' and app_role() = 'technician');
