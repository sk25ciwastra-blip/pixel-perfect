-- BATURADEN 25 HOMESTAY — SERVER PUSH RELEASE GATE / NOT APPLIED TO LIVE
-- Prerequisite: approved Cloud schema reconciliation, authorized Owner release,
-- VAPID secrets, deployed Edge dispatcher, schedule and real-device UAT.
-- Never run this file as part of the frontend deploy. It adds only notification
-- storage/side-effect triggers; does not mutate financial amounts or session state.
begin;

-- Fail BEFORE any DDL whenever Staging/Cloud is behind the LIVE v2 schema.
-- Staging checked on 30 Nov 2026 was missing transactions.demo_archived_at
-- and employees.deleted_at; deploying triggers there would crash later at
-- runtime. This raises a clear error and rolls back the transaction safely.
do $b25_preflight$
declare
  missing_columns text;
begin
  select string_agg(r.tablename || '.' || r.colname, ', ' order by r.tablename, r.colname)
    into missing_columns
  from (values
    ('public', 'transactions', 'id'),
    ('public', 'transactions', 'status'),
    ('public', 'transactions', 'started_at'),
    ('public', 'transactions', 'ends_at'),
    ('public', 'transactions', 'checked_out_at'),
    ('public', 'transactions', 'scheduled_check_in'),
    ('public', 'transactions', 'demo_archived_at'),
    ('public', 'employees', 'user_id'),
    ('public', 'employees', 'active'),
    ('public', 'employees', 'position'),
    ('public', 'employees', 'deleted_at'),
    ('public', 'payments', 'charge_event_id'),
    ('public', 'payments', 'idempotency_key'),
    ('public', 'finance_charge_events', 'kind'),
    ('public', 'finance_cash_sessions', 'closed_at'),
    ('public', 'finance_session_allocations', 'allocation_type'),
    ('public', 'finance_deposits', 'status'),
    ('public', 'finance_deposits', 'confirmed_at'),
    ('public', 'finance_drawer_handoffs', 'status'),
    ('public', 'housekeeping_history', 'to_status'),
    ('public', 'user_roles', 'user_id'),
    ('public', 'user_roles', 'role')
  ) as r(schemaname, tablename, colname)
  where not exists (
    select 1 from information_schema.columns as c
    where c.table_schema = r.schemaname
      and c.table_name = r.tablename
      and c.column_name = r.colname
  );
  if missing_columns is not null then
    raise exception 'B25 PUSH BLOCKED: schema LIVE parity is missing %', missing_columns;
  end if;
end $b25_preflight$;

create schema if not exists b25_notice_internal;
revoke all on schema b25_notice_internal from public, anon, authenticated;

create table if not exists public.b25_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) between 24 and 2048),
  p256dh text not null check (length(p256dh) between 16 and 512),
  auth_secret text not null check (length(auth_secret) between 8 and 256),
  device_label text not null default '',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists b25_push_subscriptions_user_idx
  on public.b25_push_subscriptions(user_id) where enabled;
alter table public.b25_push_subscriptions enable row level security;
revoke all on public.b25_push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.b25_push_subscriptions to authenticated;
-- Dispatcher needs explicit SELECT and DELETE on registered endpoints.
grant select, delete on public.b25_push_subscriptions to service_role;
drop policy if exists b25_push_user_select on public.b25_push_subscriptions;
drop policy if exists b25_push_user_insert on public.b25_push_subscriptions;
drop policy if exists b25_push_user_update on public.b25_push_subscriptions;
drop policy if exists b25_push_user_delete on public.b25_push_subscriptions;
create policy b25_push_user_select on public.b25_push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy b25_push_user_insert on public.b25_push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()) and enabled);
create policy b25_push_user_update on public.b25_push_subscriptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy b25_push_user_delete on public.b25_push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.b25_notification_jobs (
  id bigint generated always as identity primary key,
  event_key text not null unique check (length(event_key) between 5 and 250),
  kind text not null,
  title text not null,
  route text not null check (route in ('/','/booking','/transaksi','/keuangan','/housekeeping','/kamar')),
  audience text[] not null check (cardinality(audience) between 1 and 5),
  transaction_id uuid,
  scheduled_for timestamptz,
  due_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '3 days'),
  claimed_at timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists b25_notification_jobs_due_idx
  on public.b25_notification_jobs(due_at, claimed_at) where sent_at is null;
alter table public.b25_notification_jobs enable row level security;
revoke all on public.b25_notification_jobs from anon, authenticated;
grant select, insert, update on public.b25_notification_jobs to service_role;
grant usage, select on sequence public.b25_notification_jobs_id_seq to service_role;

create table if not exists public.b25_notification_deliveries (
  job_id bigint not null references public.b25_notification_jobs(id) on delete cascade,
  subscription_id uuid not null references public.b25_push_subscriptions(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  primary key(job_id, subscription_id)
);
alter table public.b25_notification_deliveries enable row level security;
revoke all on public.b25_notification_deliveries from anon, authenticated;
grant select, insert, update on public.b25_notification_deliveries to service_role;

-- Internal trigger function inserts *generic* lock-screen event titles.
-- No guest name, phone, expense note, closing balance or other PII in push.
create or replace function b25_notice_internal.queue_notice(
  _key text, _kind text, _title text, _route text,
  _audience text[], _transaction_id uuid default null,
  _scheduled_for timestamptz default null, _expires timestamptz default null
) returns void language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.b25_notification_jobs(
    event_key, kind, title, route, audience, transaction_id, scheduled_for, expires_at
  ) values (
    _key, _kind, _title, _route, _audience, _transaction_id, _scheduled_for,
    coalesce(_expires, now() + interval '3 days')
  ) on conflict (event_key) do nothing;
end $$;
revoke all on function b25_notice_internal.queue_notice(text,text,text,text,text[],uuid,timestamptz,timestamptz)
  from public, anon, authenticated;

create or replace function b25_notice_internal.event_trigger()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  charge_kind text;
  audience_ops text[] := array['owner','supervisor','receptionist'];
  audience_fin text[] := array['owner','supervisor'];
begin
  if TG_TABLE_NAME = 'transactions' then
    if new.demo_archived_at is not null then return new; end if;
    if TG_OP = 'INSERT' and new.status::text = 'booking' then
      perform b25_notice_internal.queue_notice('booking:'||new.id, 'booking',
        'Booking Resmi Tercatat', '/booking', audience_ops, new.id);
    end if;
    if TG_OP = 'UPDATE' and new.status::text = 'cancelled'
      and old.status::text is distinct from new.status::text then
      perform b25_notice_internal.queue_notice('cancelled:'||new.id, 'cancelled',
        'Transaksi Resmi Dibatalkan', '/transaksi', audience_ops, new.id);
    end if;
    if new.started_at is not null and
      (TG_OP = 'INSERT' or (TG_OP = 'UPDATE' and old.started_at is distinct from new.started_at)) then
      perform b25_notice_internal.queue_notice('checkin:'||new.id, 'checkin',
        'Check-in Berhasil', '/transaksi', audience_ops, new.id);
    end if;
    if new.checked_out_at is not null and TG_OP = 'UPDATE'
      and old.checked_out_at is distinct from new.checked_out_at then
      perform b25_notice_internal.queue_notice('checkout:'||new.id, 'checkout',
        'Check-out Berhasil', '/transaksi', audience_ops, new.id);
    end if;
  elsif TG_TABLE_NAME = 'payments' and TG_OP = 'INSERT' then
    if new.charge_event_id is not null then
      select kind into charge_kind from public.finance_charge_events
        where id = new.charge_event_id;
    end if;
    if charge_kind in ('extend','overtime') then
      perform b25_notice_internal.queue_notice('paid-charge:'||new.charge_event_id,
        charge_kind, case charge_kind when 'extend' then 'Extend Berhasil Dibayar'
          else 'Overtime Berhasil Dibayar' end, '/transaksi', audience_ops, new.transaction_id);
    else
      perform b25_notice_internal.queue_notice('payment:'||coalesce(new.idempotency_key, new.id)::text, 'payment',
        'Pembayaran Berhasil Dicatat', '/transaksi', audience_ops, new.transaction_id);
    end if;
  elsif TG_TABLE_NAME = 'finance_expenses' and TG_OP = 'INSERT' then
    perform b25_notice_internal.queue_notice('expense:'||new.id, 'expense',
      'Pengeluaran Operasional Tercatat', '/keuangan', audience_fin);
  elsif TG_TABLE_NAME = 'finance_refunds' and TG_OP = 'INSERT' then
    perform b25_notice_internal.queue_notice('refund:'||new.id, 'refund',
      'Refund Berhasil Dicatat', '/keuangan', audience_fin, new.transaction_id);
  elsif TG_TABLE_NAME = 'finance_cash_sessions' and TG_OP = 'UPDATE' then
    if new.closed_at is not null and old.closed_at is distinct from new.closed_at then
      perform b25_notice_internal.queue_notice('closing:'||new.id, 'closing',
        'Karyawan Menyelesaikan Closing', '/keuangan', audience_fin);
    end if;
  elsif TG_TABLE_NAME = 'finance_session_allocations' and TG_OP = 'INSERT' then
    if new.allocation_type in ('SETOR','DI_LACI','DIBAWA') then
      perform b25_notice_internal.queue_notice('allocation:'||new.id,
        'allocation_'||lower(new.allocation_type),
        case new.allocation_type when 'SETOR' then 'Alokasi Setoran Closing'
        when 'DI_LACI' then 'Kas Dialokasikan ke Laci'
        else 'Kas Dibawa Setelah Closing' end, '/keuangan', audience_fin);
    end if;
  elsif TG_TABLE_NAME = 'finance_deposits' then
    if TG_OP = 'INSERT' then
      perform b25_notice_internal.queue_notice('deposit:'||new.id,'deposit_submitted',
        'Setoran Telah Diajukan', '/keuangan', audience_fin);
    elsif TG_OP = 'UPDATE' and new.confirmed_at is not null
      and old.confirmed_at is distinct from new.confirmed_at then
      if new.status = 'DITERIMA' then
        perform b25_notice_internal.queue_notice('deposit-confirmed:'||new.id,'deposit_confirmed',
          'Setoran Diterima Owner', '/keuangan', audience_fin);
      elsif new.status in ('DITOLAK', 'BELUM_DITERIMA') then
        perform b25_notice_internal.queue_notice('deposit-not-received:'||new.id||':'||new.status,
          'deposit_not_received',
          case when new.status = 'DITOLAK' then 'Setoran Ditolak'
            else 'Setoran Belum Diterima' end, '/keuangan', audience_fin);
      end if;
    end if;
  elsif TG_TABLE_NAME = 'finance_drawer_handoffs' and TG_OP = 'UPDATE' then
    if new.status = 'SELESAI' and old.status is distinct from new.status then
      perform b25_notice_internal.queue_notice('drawer-handoff:'||new.id, 'drawer_handoff',
        'Serah Terima Kas Selesai', '/keuangan', audience_fin);
    end if;
  elsif TG_TABLE_NAME = 'housekeeping_history' and TG_OP = 'INSERT' then
    if new.to_status::text = 'dirty' then
      perform b25_notice_internal.queue_notice('housekeeping:'||new.id, 'hk_dirty',
        'Kamar Perlu Dibersihkan', '/housekeeping',
        array['owner','supervisor','housekeeping'], new.transaction_id);
    end if;
  end if;
  return new;
exception when others then
  -- A notification outage must NEVER roll back a payment, expense, refund,
  -- closing, deposit or Housekeeping transition.
  raise warning 'B25 notification enqueue skipped for %: %', TG_TABLE_NAME, sqlerrm;
  return new;
end $$;
revoke all on function b25_notice_internal.event_trigger() from public, anon, authenticated;

drop trigger if exists b25_notice_transactions on public.transactions;
create trigger b25_notice_transactions after insert or update on public.transactions
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_payments on public.payments;
create trigger b25_notice_payments after insert on public.payments
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_expenses on public.finance_expenses;
create trigger b25_notice_expenses after insert on public.finance_expenses
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_refunds on public.finance_refunds;
create trigger b25_notice_refunds after insert on public.finance_refunds
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_cash_sessions on public.finance_cash_sessions;
create trigger b25_notice_cash_sessions after update on public.finance_cash_sessions
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_allocations on public.finance_session_allocations;
create trigger b25_notice_allocations after insert on public.finance_session_allocations
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_deposits on public.finance_deposits;
create trigger b25_notice_deposits after insert or update on public.finance_deposits
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_handoffs on public.finance_drawer_handoffs;
create trigger b25_notice_handoffs after update on public.finance_drawer_handoffs
for each row execute function b25_notice_internal.event_trigger();
drop trigger if exists b25_notice_housekeeping on public.housekeeping_history;
create trigger b25_notice_housekeeping after insert on public.housekeeping_history
for each row execute function b25_notice_internal.event_trigger();

-- Called by server-side scheduled dispatcher, never from browser.
-- Re-check status, ends_at, checked_out_at each minute and deduplicate by
-- event key. No charge, booking reschedule or WhatsApp send is performed.
create or replace function public.b25_enqueue_notification_reminders()
returns integer language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  t record;
  n integer := 0;
  clock_now timestamptz := clock_timestamp();
  audience_ops text[] := array['owner','supervisor','receptionist'];
begin
  for t in
    select id, status::text as status, scheduled_check_in, ends_at
    from public.transactions
    where demo_archived_at is null and checked_out_at is null and (
      (status::text = 'booking'
        and scheduled_check_in > clock_now
        and scheduled_check_in <= clock_now + interval '30 minutes')
      or (status::text = 'check_in'
        and ends_at is not null
        and ends_at > clock_now - interval '30 minutes'
        and ends_at <= clock_now)
    )
  loop
    if t.status = 'booking' then
      perform b25_notice_internal.queue_notice(
        'booking30:'||t.id||':'||t.scheduled_check_in::text,
        'booking30','Booking 30 Menit Lagi','/booking',audience_ops,
        t.id,t.scheduled_check_in,t.scheduled_check_in);
      n := n + 1;
    elsif t.status = 'check_in' then
      if clock_now >= t.ends_at and clock_now < t.ends_at + interval '15 minutes' then
        perform b25_notice_internal.queue_notice(
          'time-end:'||t.id||':'||t.ends_at::text,
          'time_end','Waktu Menginap Habis','/transaksi',audience_ops,
          t.id,t.ends_at,t.ends_at + interval '15 minutes');
        n := n + 1;
      elsif clock_now >= t.ends_at + interval '15 minutes'
        and clock_now < t.ends_at + interval '30 minutes' then
        perform b25_notice_internal.queue_notice(
          'grace-end:'||t.id||':'||t.ends_at::text,
          'grace_end','Masa Toleransi 15 Menit Berakhir','/transaksi',audience_ops,
          t.id,t.ends_at,t.ends_at + interval '30 minutes');
        n := n + 1;
      end if;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.b25_enqueue_notification_reminders() from public, anon, authenticated;
grant execute on function public.b25_enqueue_notification_reminders() to service_role;

-- Claim once per dispatcher batch. Parallel workers use SKIP LOCKED and
-- claims may be retried after 3 minutes; delivery table deduplicates per device.
create or replace function public.b25_claim_notification_jobs(_batch_size integer default 25)
returns setof public.b25_notification_jobs language sql security definer
set search_path = pg_catalog, public
as $$
  with claim as (
    select id from public.b25_notification_jobs
    where sent_at is null and due_at <= clock_timestamp()
      and expires_at > clock_timestamp()
      and attempts < 10
      and (claimed_at is null or claimed_at < clock_timestamp() - interval '3 minutes')
    order by due_at, id
    for update skip locked
    limit least(greatest(coalesce(_batch_size, 25), 1), 50)
  )
  update public.b25_notification_jobs as j
  set claimed_at = clock_timestamp(), attempts = j.attempts + 1
  from claim where j.id = claim.id
  returning j.*;
$$;
revoke all on function public.b25_claim_notification_jobs(integer) from public, anon, authenticated;
grant execute on function public.b25_claim_notification_jobs(integer) to service_role;

commit;
