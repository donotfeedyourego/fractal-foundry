-- Suppliers and client message log. Idempotent: safe to run more than once.

create table if not exists suppliers (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  name text not null, category text, contact_person text, phone text, email text,
  account_number text, address text, notes text,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

create table if not exists messages (
  id uuid primary key,
  business_id uuid not null references businesses (id) on delete cascade,
  customer_id uuid not null references customers (id),
  channel text not null, direction text not null check (direction in ('out','in')),
  subject text, body text not null,
  related_type text, related_id uuid,
  sent_at timestamptz not null,
  created_at timestamptz not null, updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['suppliers','messages'] loop
    execute format('create index if not exists %1$s_sync_idx on %1$s (business_id, synced_at)', t);
    execute format('drop trigger if exists %1$s_synced_at on %1$s', t);
    execute format('create trigger %1$s_synced_at before insert or update on %1$s for each row execute function touch_synced_at()', t);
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

create index if not exists messages_customer_idx on messages (customer_id);
