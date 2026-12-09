-- Row Level Security checks. Run after supabase-stub.sql and the migration.
-- Every failed expectation raises an exception (psql -v ON_ERROR_STOP=1).
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant execute on all functions in schema public to authenticated;

insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','owner-a@example.com'),
 ('00000000-0000-0000-0000-00000000000b','owner-b@example.com'),
 ('00000000-0000-0000-0000-00000000000c','tech-a@example.com'),
 ('00000000-0000-0000-0000-00000000000d','viewer-a@example.com');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

-- Owner A creates business A and data
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a') \gset
select create_business('Sparky A', 'Owner A') as a_bid \gset
select create_business('again', 'Owner A') = :'a_bid' as idempotent \gset
\if :idempotent
\else
  \echo 'create_business is not idempotent' \quit
\endif
insert into customers (id,business_id,ref_no,name,category,created_at,updated_at)
values ('10000000-0000-0000-0000-000000000001', :'a_bid', 'CUS-0001', 'Greenfield Primary', 'school', now(), now());
insert into jobs (id,business_id,job_number,customer_id,sector,job_type,title,date_received,status,created_at,updated_at,assigned_user_id)
values ('20000000-0000-0000-0000-000000000001', :'a_bid', 'JOB-0001', '10000000-0000-0000-0000-000000000001','school','Repair','Fix DB board', current_date,'New Request', now(), now(), '00000000-0000-0000-0000-00000000000c'),
       ('20000000-0000-0000-0000-000000000002', :'a_bid', 'JOB-0002', '10000000-0000-0000-0000-000000000001','school','Repair','Unassigned job', current_date,'New Request', now(), now(), null);
insert into invoices (id,business_id,invoice_number,customer_id,issue_date,due_date,created_at,updated_at)
values ('30000000-0000-0000-0000-000000000001', :'a_bid', 'INV-0001', '10000000-0000-0000-0000-000000000001', current_date, current_date+30, now(), now());
reset role;

-- staff for business A
insert into profiles (id,business_id,role,full_name) values
 ('00000000-0000-0000-0000-00000000000c', :'a_bid', 'technician', 'Tech A'),
 ('00000000-0000-0000-0000-00000000000d', :'a_bid', 'viewer', 'Viewer A');

-- Owner B: separate business, must see nothing of A
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b') \gset
select create_business('Sparky B', 'Owner B') as b_bid \gset
do $$ begin
  if (select count(*) from customers) <> 0 then raise exception 'B can see A customers'; end if;
  if (select count(*) from jobs) <> 0 then raise exception 'B can see A jobs'; end if;
  if (select count(*) from invoices) <> 0 then raise exception 'B can see A invoices'; end if;
end $$;
-- B cannot write into A's business
do $$ begin
  begin
    insert into customers (id,business_id,ref_no,name,category,created_at,updated_at)
    values (gen_random_uuid(), (select id from businesses limit 1 offset 0), 'X','X','other', now(), now());
    if exists (select 1 from customers where name='X' and business_id <> app_business_id()) then raise exception 'B wrote into A'; end if;
  exception when insufficient_privilege then null; -- expected: RLS violation
  end;
end $$;
update jobs set title = 'hacked';
reset role;
do $$ begin if exists (select 1 from jobs where title='hacked') then raise exception 'B updated A jobs'; end if; end $$;

-- Technician A: only the assigned job and its customer, no finance
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c') \gset
do $$ begin
  if (select count(*) from jobs) <> 1 then raise exception 'tech should see exactly 1 job, saw %', (select count(*) from jobs); end if;
  if (select count(*) from customers) <> 1 then raise exception 'tech should see the customer of the assigned job'; end if;
  if (select count(*) from invoices) <> 0 then raise exception 'tech must not see invoices'; end if;
  update jobs set technician_notes = 'done' where id = '20000000-0000-0000-0000-000000000001';
  update jobs set technician_notes = 'sneaky' where id = '20000000-0000-0000-0000-000000000002';
end $$;
reset role;
do $$ begin
  if (select technician_notes from jobs where id='20000000-0000-0000-0000-000000000001') is distinct from 'done' then raise exception 'tech could not update assigned job'; end if;
  if (select technician_notes from jobs where id='20000000-0000-0000-0000-000000000002') is not null then raise exception 'tech updated unassigned job'; end if;
end $$;

-- Viewer A: read everything, write nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d') \gset
do $$ begin
  if (select count(*) from jobs) <> 2 then raise exception 'viewer should read all jobs'; end if;
  if (select count(*) from invoices) <> 1 then raise exception 'viewer should read invoices'; end if;
  update jobs set title='viewer edit';
end $$;
reset role;
do $$ begin if exists (select 1 from jobs where title='viewer edit') then raise exception 'viewer could edit'; end if; end $$;

-- synced_at is set by the server
do $$ begin
  if (select count(*) from jobs where synced_at is null) > 0 then raise exception 'synced_at missing'; end if;
end $$;

-- Storage: owner A may write only inside A's folder
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a') \gset
insert into storage.objects (bucket_id, name) values ('business-files', :'a_bid' || '/job/abc');
do $$ begin
  begin
    insert into storage.objects (bucket_id, name) values ('business-files', gen_random_uuid()::text || '/job/abc');
    raise exception 'owner wrote outside own folder';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\echo 'RLS TESTS PASSED'
