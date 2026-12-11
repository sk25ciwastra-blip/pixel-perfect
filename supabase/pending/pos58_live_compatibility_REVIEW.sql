-- REVIEW ONLY. LIVE catalog inspected 11 Dec 2026. Do not run automatically.
-- Existing receipts, issuance, templates and transaction/payment rows preserved.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $guard$
begin
  if to_regnamespace('b25_receipt_internal') is not null
     or to_regprocedure('public.prepare_receipt_gdi(uuid,uuid,text)') is not null
     or md5(pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure)) <> '1eeb33688214987a20063522725b593d'
     or md5(pg_get_functiondef('public.request_receipt_print(uuid,uuid)'::regprocedure)) <> '717e5feb976d69d619c7a34706ad8477'
     or md5(pg_get_functiondef('public.record_receipt_print_result(uuid,text,text,text,boolean)'::regprocedure)) <> '600b9d6fe8145f2044a745deb73a27c1'
  then raise exception 'LIVE POS58 catalog drift: stop and review'; end if;
  if not exists (select 1 from pg_constraint
    where conrelid='public.receipt_print_requests'::regclass and conname='receipt_print_requests_status_check'
    and pg_get_constraintdef(oid) like '%PRINT_DIALOG_OPENED%'
    and pg_get_constraintdef(oid) like '%CONFIRMED%'
    and pg_get_constraintdef(oid) like '%FAILED%'
    and pg_get_constraintdef(oid) like '%UNKNOWN%'
    and pg_get_constraintdef(oid) not like '%SPOOL_SUBMITTED%')
  then raise exception 'Unexpected legacy status constraint'; end if;
  if has_table_privilege('authenticated','public.receipt_print_requests','INSERT,UPDATE,DELETE')
     or has_table_privilege('authenticated','public.payment_receipts','INSERT,UPDATE,DELETE')
  then raise exception 'Unexpected direct receipt write grant'; end if;
end
$guard$;
alter table public.receipt_print_requests drop constraint receipt_print_requests_status_check;
alter table public.receipt_print_requests add constraint receipt_print_requests_status_check
  check(status in ('REQUESTED','PRINT_DIALOG_OPENED','CONFIRMED','FAILED','UNKNOWN',
                   'SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN','PHYSICAL_CONFIRMED'));
create schema if not exists b25_receipt_internal;
revoke all on schema b25_receipt_internal from public, anon, authenticated;

-- Preserve the original issuer definition and ACL; only new snapshots gain a
-- frozen WALK_IN deadline. No historical receipt is updated.
create table b25_receipt_internal.issuer_backup (
  singleton boolean primary key check (singleton),
  definition text not null,
  patched_hash text not null
);
alter table b25_receipt_internal.issuer_backup enable row level security;
revoke all on b25_receipt_internal.issuer_backup from public,anon,authenticated;
do $issuer$
declare original text; revised text;
  needle text := $needle

create table b25_receipt_internal.gdi_terminals (
  actor_id uuid not null,
  terminal_id text not null check (terminal_id ~ '^[A-Za-z0-9+/]{43}=$'),
  primary key (actor_id, terminal_id)
);
create table b25_receipt_internal.gdi_request_terminal (
  print_request_id uuid primary key references public.receipt_print_requests(id),
  terminal_id text not null
);
create table b25_receipt_internal.gdi_evidence (
  event_id uuid primary key,
  print_request_id uuid not null references public.receipt_print_requests(id),
  terminal_id text not null,
  job_id integer,
  status text not null,
  confirmed_by uuid,
  evidence_ref text not null,
  recorded_at timestamptz not null default clock_timestamp()
);
alter table b25_receipt_internal.gdi_terminals enable row level security;
alter table b25_receipt_internal.gdi_request_terminal enable row level security;
alter table b25_receipt_internal.gdi_evidence enable row level security;

alter function public.request_receipt_print(uuid, uuid) set schema b25_receipt_internal;
alter function public.record_receipt_print_result(uuid, text, text, text, boolean) set schema b25_receipt_internal;
revoke execute on function b25_receipt_internal.request_receipt_print(uuid, uuid) from public, anon, authenticated;
revoke execute on function b25_receipt_internal.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon, authenticated;

create function public.request_receipt_print(_receipt_id uuid, _idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
  result jsonb;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if _receipt_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan cetak tidak lengkap.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  select * into existing from public.receipt_print_requests where idempotency_key = _idempotency_key;
  if found and (existing.receipt_id is distinct from _receipt_id or existing.requested_by is distinct from actor) then
    raise exception 'Kunci permintaan cetak tidak cocok.' using errcode = '22023';
  end if;

  if existing.id is not null and exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id=existing.id) then
    raise exception 'Permintaan ini milik jalur GDI.' using errcode='42501';
  end if;
  result := b25_receipt_internal.request_receipt_print(_receipt_id, _idempotency_key);
  if not exists (
    select 1 from public.receipt_print_requests p
    where p.id::text = result->>'print_request_id' and p.receipt_id = _receipt_id
      and p.requested_by = actor and p.idempotency_key = _idempotency_key
      and p.print_no::text = result->>'print_no'
  ) then
    raise exception 'Binding hasil cetak tidak valid.' using errcode = '22023';
  end if;
  return result;
end;
$$;

create function public.record_receipt_print_result(
  _print_request_id uuid, _status text, _error_code text default null,
  _error_message text default null, _physical_confirmed boolean default false
)
returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses audit cetak ditolak.' using errcode = '42501';
  end if;
  select * into existing from public.receipt_print_requests where id = _print_request_id for update;
  if not found or existing.requested_by is distinct from actor then
    raise exception 'Akses permintaan cetak ditolak.' using errcode = '42501';
  end if;
  -- Existing browser statuses remain unchanged. GDI requests are exclusively audited by server.
  if exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id = _print_request_id) then
    raise exception 'Permintaan GDI memerlukan kanal audit terverifikasi.' using errcode = '42501';
  end if;
  perform b25_receipt_internal.record_receipt_print_result(
    _print_request_id, _status, _error_code, _error_message, _physical_confirmed
  );
end;
$$;

-- Single GDI preparation operation. Browser never supplies the financial data,
-- actor, receipt ID, print ordinal or snapshot.
create function public.prepare_receipt_gdi(_payment_id uuid, _idempotency_key uuid, _terminal_id text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  issued_receipt_id uuid;
  receipt public.payment_receipts%rowtype;
  request jsonb;
  transaction_number text;
  prior public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if not exists (select 1 from b25_receipt_internal.gdi_terminals t where t.actor_id = actor and t.terminal_id = _terminal_id) then
    raise exception 'Terminal operator belum terdaftar.' using errcode = '42501';
  end if;
  if _payment_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan tidak lengkap.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  issued_receipt_id := public.issue_payment_receipt(_payment_id);
  select * into receipt from public.payment_receipts
    where id = issued_receipt_id and payment_id = _payment_id;
  if not found then raise exception 'Binding pembayaran tidak valid.' using errcode = '22023'; end if;
  -- LIVE snapshot uses registration_number/payment_reference, not STAGING's transaction_number/current_payment.payment_id.
  if not exists (select 1 from public.payments p where p.id=_payment_id and p.transaction_id=receipt.transaction_id)
    or receipt.receipt_snapshot->>'payment_reference' is distinct from _payment_id::text
    or nullif(receipt.receipt_snapshot->>'registration_number','') is null
    or (receipt.receipt_snapshot#>>'{current_payment,amount}')::numeric is distinct from receipt.payment_amount
  then raise exception 'Binding snapshot LIVE tidak valid.' using errcode='22023'; end if;
  transaction_number := receipt.receipt_snapshot->>'registration_number';
  select * into prior from public.receipt_print_requests where idempotency_key=_idempotency_key;
  if found and (prior.receipt_id is distinct from receipt.id or prior.requested_by is distinct from actor
    or not exists(select 1 from b25_receipt_internal.gdi_request_terminal t where t.print_request_id=prior.id and t.terminal_id=_terminal_id))
  then raise exception 'Kunci atau terminal permintaan tidak cocok.' using errcode='22023'; end if;
  request := b25_receipt_internal.request_receipt_print(receipt.id, _idempotency_key);
  if not exists(select 1 from public.receipt_print_requests p where p.id::text=request->>'print_request_id'
    and p.receipt_id=receipt.id and p.requested_by=actor and p.idempotency_key=_idempotency_key
    and p.print_no::text=request->>'print_no' and p.print_no between 1 and 9999)
  then raise exception 'Binding hasil cetak tidak valid.' using errcode='22023'; end if;
  insert into b25_receipt_internal.gdi_request_terminal(print_request_id, terminal_id)
  values ((request->>'print_request_id')::uuid, _terminal_id) on conflict do nothing;
  if not exists (
    select 1 from b25_receipt_internal.gdi_request_terminal
    where print_request_id = (request->>'print_request_id')::uuid and terminal_id = _terminal_id
  ) then raise exception 'Binding terminal permintaan tidak cocok.' using errcode = '22023'; end if;
  return jsonb_build_object(
    'receipt_id', receipt.id, 'payment_id', receipt.payment_id, 'actor_id', actor,
    'transaction_number', transaction_number, 'print_request_id', request->>'print_request_id',
    'print_no', request->'print_no', 'receipt_snapshot', receipt.receipt_snapshot || jsonb_build_object('total_paid_basis','gross')
  );
end;
$$;

-- Server-only ingress. The application must verify terminal attestation and,
-- for physical confirmation, an independent Owner session before calling it.
create function public.record_receipt_gdi_evidence(
  _event_id uuid, _print_request_id uuid, _terminal_id text, _job_id integer,
  _status text, _confirmed_by uuid, _evidence_ref text
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  previous_status text;
  old_event b25_receipt_internal.gdi_evidence%rowtype;
begin
  if _event_id is null or _evidence_ref is null or length(_evidence_ref) not between 1 and 160
     or _status is null or _status not in ('SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN','PHYSICAL_CONFIRMED')
     or (_job_id is not null and _job_id < 1) then
    raise exception 'Bukti cetak tidak valid.' using errcode = '22023';
  end if;
  select r.status into previous_status
  from public.receipt_print_requests r join b25_receipt_internal.gdi_request_terminal b on b.print_request_id = r.id
  where r.id = _print_request_id and b.terminal_id = _terminal_id for update of r;
  if not found then raise exception 'Binding bukti cetak ditolak.' using errcode = '42501'; end if;
  select * into old_event from b25_receipt_internal.gdi_evidence where event_id = _event_id;
  if found then
    if (old_event.print_request_id, old_event.terminal_id, old_event.job_id, old_event.status, old_event.confirmed_by, old_event.evidence_ref)
       is distinct from (_print_request_id, _terminal_id, _job_id, _status, _confirmed_by, _evidence_ref) then
      raise exception 'Replay bukti cetak tidak cocok.' using errcode = '22023';
    end if;
    return;
  end if;
  if _status = 'PHYSICAL_CONFIRMED' then
    if _confirmed_by is null or not coalesce(public.has_role(_confirmed_by, 'owner'),false) or _job_id is null
       or previous_status <> 'SPOOL_SUBMITTED'
       or not exists (
         select 1 from b25_receipt_internal.gdi_evidence
         where print_request_id = _print_request_id and job_id = _job_id and terminal_id=_terminal_id and status='SPOOL_SUBMITTED'
       ) then raise exception 'Konfirmasi fisik tidak berwenang atau tanpa bukti job.' using errcode = '42501'; end if;
  elsif _confirmed_by is not null or previous_status <> 'REQUESTED'
        or (_status = 'SPOOL_SUBMITTED' and _job_id is null) then
    raise exception 'Transisi bukti spooler ditolak.' using errcode = '22023';
  end if;
  insert into b25_receipt_internal.gdi_evidence
    (event_id,print_request_id,terminal_id,job_id,status,confirmed_by,evidence_ref)
    values (_event_id,_print_request_id,_terminal_id,_job_id,_status,_confirmed_by,_evidence_ref);
  update public.receipt_print_requests
  set status = _status, physical_confirmed_at = case when _status = 'PHYSICAL_CONFIRMED' then clock_timestamp() end
  where id = _print_request_id;
end;
$$;

revoke all on function public.request_receipt_print(uuid, uuid) from public, anon;
revoke all on function public.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.prepare_receipt_gdi(uuid, uuid, text) from public, anon;
revoke all on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.request_receipt_print(uuid, uuid) to authenticated;
grant execute on function public.record_receipt_print_result(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.prepare_receipt_gdi(uuid, uuid, text) to authenticated;
grant execute on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text) to service_role;

create function public.confirm_pos58_owner_evidence(
  _print_request_id uuid, _spool_event_id uuid, _confirmation_id uuid, _owner_id uuid
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  spool b25_receipt_internal.gdi_evidence%rowtype;
begin
  if not coalesce(public.has_role(_owner_id,'owner'),false) then
    raise exception 'Hanya Owner dapat mengonfirmasi hasil fisik.' using errcode='42501';
  end if;
  select * into spool from b25_receipt_internal.gdi_evidence
    where event_id=_spool_event_id and print_request_id=_print_request_id
      and status='SPOOL_SUBMITTED' and job_id is not null;
  if not found then raise exception 'Bukti spooler terverifikasi belum tersedia.' using errcode='42501'; end if;
  perform public.record_receipt_gdi_evidence(_confirmation_id, _print_request_id,
    spool.terminal_id, spool.job_id, 'PHYSICAL_CONFIRMED', _owner_id,
    'owner-confirmed:' || spool.event_id::text);
end;
$$;
revoke all on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) to service_role;

create function public.list_pos58_pending_owner_confirmation(
  _owner_id uuid, _limit integer default 25
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare result jsonb;
begin
  if _owner_id is null or not coalesce(public.has_role(_owner_id, 'owner'), false) then
    raise exception 'Hanya Owner dapat membaca daftar konfirmasi cetak.' using errcode = '42501';
  end if;
  if _limit is null or _limit not between 1 and 50 then
    raise exception 'Batas daftar audit tidak valid.' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(to_jsonb(q) order by q.observed_at desc, q.print_request_id), '[]'::jsonb)
  into result
  from (
    select
      r.id as print_request_id,
      e.event_id as spool_event_id,
      pr.receipt_snapshot ->> 'registration_number' as transaction_number,
      r.print_no,
      coalesce(pr.receipt_snapshot #>> '{current_payment,method}', '') as payment_method,
      coalesce((pr.receipt_snapshot #>> '{current_payment,amount}')::numeric, 0) as payment_amount,
      e.job_id,
      e.terminal_id,
      e.recorded_at as observed_at,
      r.status
    from public.receipt_print_requests r
    join public.payment_receipts pr on pr.id = r.receipt_id
    join b25_receipt_internal.gdi_request_terminal t on t.print_request_id = r.id
    join lateral (
      select ev.event_id, ev.job_id, ev.terminal_id, ev.recorded_at
      from b25_receipt_internal.gdi_evidence ev
      where ev.print_request_id = r.id and ev.terminal_id = t.terminal_id
        and ev.status = 'SPOOL_SUBMITTED' and ev.job_id is not null
      order by ev.recorded_at desc, ev.event_id desc
      limit 1
    ) e on true
    where r.status = 'SPOOL_SUBMITTED'
      and not exists (
        select 1 from b25_receipt_internal.gdi_evidence done
        where done.print_request_id = r.id and done.status = 'PHYSICAL_CONFIRMED'
      )
    order by e.recorded_at desc, r.id
    limit _limit
  ) q;

  return result;
end;
$$;

revoke all on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  to service_role;

commit;
actual_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.checked_out_at ELSE NULL END,$needle$;
  replacement text := $replacement

create table b25_receipt_internal.gdi_terminals (
  actor_id uuid not null,
  terminal_id text not null check (terminal_id ~ '^[A-Za-z0-9+/]{43}=$'),
  primary key (actor_id, terminal_id)
);
create table b25_receipt_internal.gdi_request_terminal (
  print_request_id uuid primary key references public.receipt_print_requests(id),
  terminal_id text not null
);
create table b25_receipt_internal.gdi_evidence (
  event_id uuid primary key,
  print_request_id uuid not null references public.receipt_print_requests(id),
  terminal_id text not null,
  job_id integer,
  status text not null,
  confirmed_by uuid,
  evidence_ref text not null,
  recorded_at timestamptz not null default clock_timestamp()
);
alter table b25_receipt_internal.gdi_terminals enable row level security;
alter table b25_receipt_internal.gdi_request_terminal enable row level security;
alter table b25_receipt_internal.gdi_evidence enable row level security;

alter function public.request_receipt_print(uuid, uuid) set schema b25_receipt_internal;
alter function public.record_receipt_print_result(uuid, text, text, text, boolean) set schema b25_receipt_internal;
revoke execute on function b25_receipt_internal.request_receipt_print(uuid, uuid) from public, anon, authenticated;
revoke execute on function b25_receipt_internal.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon, authenticated;

create function public.request_receipt_print(_receipt_id uuid, _idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
  result jsonb;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if _receipt_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan cetak tidak lengkap.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  select * into existing from public.receipt_print_requests where idempotency_key = _idempotency_key;
  if found and (existing.receipt_id is distinct from _receipt_id or existing.requested_by is distinct from actor) then
    raise exception 'Kunci permintaan cetak tidak cocok.' using errcode = '22023';
  end if;

  if existing.id is not null and exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id=existing.id) then
    raise exception 'Permintaan ini milik jalur GDI.' using errcode='42501';
  end if;
  result := b25_receipt_internal.request_receipt_print(_receipt_id, _idempotency_key);
  if not exists (
    select 1 from public.receipt_print_requests p
    where p.id::text = result->>'print_request_id' and p.receipt_id = _receipt_id
      and p.requested_by = actor and p.idempotency_key = _idempotency_key
      and p.print_no::text = result->>'print_no'
  ) then
    raise exception 'Binding hasil cetak tidak valid.' using errcode = '22023';
  end if;
  return result;
end;
$$;

create function public.record_receipt_print_result(
  _print_request_id uuid, _status text, _error_code text default null,
  _error_message text default null, _physical_confirmed boolean default false
)
returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses audit cetak ditolak.' using errcode = '42501';
  end if;
  select * into existing from public.receipt_print_requests where id = _print_request_id for update;
  if not found or existing.requested_by is distinct from actor then
    raise exception 'Akses permintaan cetak ditolak.' using errcode = '42501';
  end if;
  -- Existing browser statuses remain unchanged. GDI requests are exclusively audited by server.
  if exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id = _print_request_id) then
    raise exception 'Permintaan GDI memerlukan kanal audit terverifikasi.' using errcode = '42501';
  end if;
  perform b25_receipt_internal.record_receipt_print_result(
    _print_request_id, _status, _error_code, _error_message, _physical_confirmed
  );
end;
$$;

-- Single GDI preparation operation. Browser never supplies the financial data,
-- actor, receipt ID, print ordinal or snapshot.
create function public.prepare_receipt_gdi(_payment_id uuid, _idempotency_key uuid, _terminal_id text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  issued_receipt_id uuid;
  receipt public.payment_receipts%rowtype;
  request jsonb;
  transaction_number text;
  prior public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if not exists (select 1 from b25_receipt_internal.gdi_terminals t where t.actor_id = actor and t.terminal_id = _terminal_id) then
    raise exception 'Terminal operator belum terdaftar.' using errcode = '42501';
  end if;
  if _payment_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan tidak lengkap.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  issued_receipt_id := public.issue_payment_receipt(_payment_id);
  select * into receipt from public.payment_receipts
    where id = issued_receipt_id and payment_id = _payment_id;
  if not found then raise exception 'Binding pembayaran tidak valid.' using errcode = '22023'; end if;
  -- LIVE snapshot uses registration_number/payment_reference, not STAGING's transaction_number/current_payment.payment_id.
  if not exists (select 1 from public.payments p where p.id=_payment_id and p.transaction_id=receipt.transaction_id)
    or receipt.receipt_snapshot->>'payment_reference' is distinct from _payment_id::text
    or nullif(receipt.receipt_snapshot->>'registration_number','') is null
    or (receipt.receipt_snapshot#>>'{current_payment,amount}')::numeric is distinct from receipt.payment_amount
  then raise exception 'Binding snapshot LIVE tidak valid.' using errcode='22023'; end if;
  transaction_number := receipt.receipt_snapshot->>'registration_number';
  select * into prior from public.receipt_print_requests where idempotency_key=_idempotency_key;
  if found and (prior.receipt_id is distinct from receipt.id or prior.requested_by is distinct from actor
    or not exists(select 1 from b25_receipt_internal.gdi_request_terminal t where t.print_request_id=prior.id and t.terminal_id=_terminal_id))
  then raise exception 'Kunci atau terminal permintaan tidak cocok.' using errcode='22023'; end if;
  request := b25_receipt_internal.request_receipt_print(receipt.id, _idempotency_key);
  if not exists(select 1 from public.receipt_print_requests p where p.id::text=request->>'print_request_id'
    and p.receipt_id=receipt.id and p.requested_by=actor and p.idempotency_key=_idempotency_key
    and p.print_no::text=request->>'print_no' and p.print_no between 1 and 9999)
  then raise exception 'Binding hasil cetak tidak valid.' using errcode='22023'; end if;
  insert into b25_receipt_internal.gdi_request_terminal(print_request_id, terminal_id)
  values ((request->>'print_request_id')::uuid, _terminal_id) on conflict do nothing;
  if not exists (
    select 1 from b25_receipt_internal.gdi_request_terminal
    where print_request_id = (request->>'print_request_id')::uuid and terminal_id = _terminal_id
  ) then raise exception 'Binding terminal permintaan tidak cocok.' using errcode = '22023'; end if;
  return jsonb_build_object(
    'receipt_id', receipt.id, 'payment_id', receipt.payment_id, 'actor_id', actor,
    'transaction_number', transaction_number, 'print_request_id', request->>'print_request_id',
    'print_no', request->'print_no', 'receipt_snapshot', receipt.receipt_snapshot
  );
end;
$$;

-- Server-only ingress. The application must verify terminal attestation and,
-- for physical confirmation, an independent Owner session before calling it.
create function public.record_receipt_gdi_evidence(
  _event_id uuid, _print_request_id uuid, _terminal_id text, _job_id integer,
  _status text, _confirmed_by uuid, _evidence_ref text
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  previous_status text;
  old_event b25_receipt_internal.gdi_evidence%rowtype;
begin
  if _event_id is null or _evidence_ref is null or length(_evidence_ref) not between 1 and 160
     or _status is null or _status not in ('SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN','PHYSICAL_CONFIRMED')
     or (_job_id is not null and _job_id < 1) then
    raise exception 'Bukti cetak tidak valid.' using errcode = '22023';
  end if;
  select r.status into previous_status
  from public.receipt_print_requests r join b25_receipt_internal.gdi_request_terminal b on b.print_request_id = r.id
  where r.id = _print_request_id and b.terminal_id = _terminal_id for update of r;
  if not found then raise exception 'Binding bukti cetak ditolak.' using errcode = '42501'; end if;
  select * into old_event from b25_receipt_internal.gdi_evidence where event_id = _event_id;
  if found then
    if (old_event.print_request_id, old_event.terminal_id, old_event.job_id, old_event.status, old_event.confirmed_by, old_event.evidence_ref)
       is distinct from (_print_request_id, _terminal_id, _job_id, _status, _confirmed_by, _evidence_ref) then
      raise exception 'Replay bukti cetak tidak cocok.' using errcode = '22023';
    end if;
    return;
  end if;
  if _status = 'PHYSICAL_CONFIRMED' then
    if _confirmed_by is null or not coalesce(public.has_role(_confirmed_by, 'owner'),false) or _job_id is null
       or previous_status <> 'SPOOL_SUBMITTED'
       or not exists (
         select 1 from b25_receipt_internal.gdi_evidence
         where print_request_id = _print_request_id and job_id = _job_id and terminal_id=_terminal_id and status='SPOOL_SUBMITTED'
       ) then raise exception 'Konfirmasi fisik tidak berwenang atau tanpa bukti job.' using errcode = '42501'; end if;
  elsif _confirmed_by is not null or previous_status <> 'REQUESTED'
        or (_status = 'SPOOL_SUBMITTED' and _job_id is null) then
    raise exception 'Transisi bukti spooler ditolak.' using errcode = '22023';
  end if;
  insert into b25_receipt_internal.gdi_evidence
    (event_id,print_request_id,terminal_id,job_id,status,confirmed_by,evidence_ref)
    values (_event_id,_print_request_id,_terminal_id,_job_id,_status,_confirmed_by,_evidence_ref);
  update public.receipt_print_requests
  set status = _status, physical_confirmed_at = case when _status = 'PHYSICAL_CONFIRMED' then clock_timestamp() end
  where id = _print_request_id;
end;
$$;

revoke all on function public.request_receipt_print(uuid, uuid) from public, anon;
revoke all on function public.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.prepare_receipt_gdi(uuid, uuid, text) from public, anon;
revoke all on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.request_receipt_print(uuid, uuid) to authenticated;
grant execute on function public.record_receipt_print_result(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.prepare_receipt_gdi(uuid, uuid, text) to authenticated;
grant execute on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text) to service_role;

create function public.confirm_pos58_owner_evidence(
  _print_request_id uuid, _spool_event_id uuid, _confirmation_id uuid, _owner_id uuid
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  spool b25_receipt_internal.gdi_evidence%rowtype;
begin
  if not coalesce(public.has_role(_owner_id,'owner'),false) then
    raise exception 'Hanya Owner dapat mengonfirmasi hasil fisik.' using errcode='42501';
  end if;
  select * into spool from b25_receipt_internal.gdi_evidence
    where event_id=_spool_event_id and print_request_id=_print_request_id
      and status='SPOOL_SUBMITTED' and job_id is not null;
  if not found then raise exception 'Bukti spooler terverifikasi belum tersedia.' using errcode='42501'; end if;
  perform public.record_receipt_gdi_evidence(_confirmation_id, _print_request_id,
    spool.terminal_id, spool.job_id, 'PHYSICAL_CONFIRMED', _owner_id,
    'owner-confirmed:' || spool.event_id::text);
end;
$$;
revoke all on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) to service_role;

create function public.list_pos58_pending_owner_confirmation(
  _owner_id uuid, _limit integer default 25
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare result jsonb;
begin
  if _owner_id is null or not coalesce(public.has_role(_owner_id, 'owner'), false) then
    raise exception 'Hanya Owner dapat membaca daftar konfirmasi cetak.' using errcode = '42501';
  end if;
  if _limit is null or _limit not between 1 and 50 then
    raise exception 'Batas daftar audit tidak valid.' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(to_jsonb(q) order by q.observed_at desc, q.print_request_id), '[]'::jsonb)
  into result
  from (
    select
      r.id as print_request_id,
      e.event_id as spool_event_id,
      pr.receipt_snapshot ->> 'registration_number' as transaction_number,
      r.print_no,
      coalesce(pr.receipt_snapshot #>> '{current_payment,method}', '') as payment_method,
      coalesce((pr.receipt_snapshot #>> '{current_payment,amount}')::numeric, 0) as payment_amount,
      e.job_id,
      e.terminal_id,
      e.recorded_at as observed_at,
      r.status
    from public.receipt_print_requests r
    join public.payment_receipts pr on pr.id = r.receipt_id
    join b25_receipt_internal.gdi_request_terminal t on t.print_request_id = r.id
    join lateral (
      select ev.event_id, ev.job_id, ev.terminal_id, ev.recorded_at
      from b25_receipt_internal.gdi_evidence ev
      where ev.print_request_id = r.id and ev.terminal_id = t.terminal_id
        and ev.status = 'SPOOL_SUBMITTED' and ev.job_id is not null
      order by ev.recorded_at desc, ev.event_id desc
      limit 1
    ) e on true
    where r.status = 'SPOOL_SUBMITTED'
      and not exists (
        select 1 from b25_receipt_internal.gdi_evidence done
        where done.print_request_id = r.id and done.status = 'PHYSICAL_CONFIRMED'
      )
    order by e.recorded_at desc, r.id
    limit _limit
  ) q;

  return result;
end;
$$;

revoke all on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  to service_role;

commit;
actual_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.checked_out_at ELSE NULL END,
    'estimated_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.ends_at ELSE NULL END,$replacement$;
begin
  select pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) into strict original;
  if (length(original)-length(replace(original,needle,''))) <> length(needle)
    then raise exception 'LIVE issuer checkout anchor drift'; end if;
  revised := replace(original,needle,replacement);
  execute revised;
  insert into b25_receipt_internal.issuer_backup values
    (true, original, md5(pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure)));
end
$issuer$;

create table b25_receipt_internal.gdi_terminals (
  actor_id uuid not null,
  terminal_id text not null check (terminal_id ~ '^[A-Za-z0-9+/]{43}=$'),
  primary key (actor_id, terminal_id)
);
create table b25_receipt_internal.gdi_request_terminal (
  print_request_id uuid primary key references public.receipt_print_requests(id),
  terminal_id text not null
);
create table b25_receipt_internal.gdi_evidence (
  event_id uuid primary key,
  print_request_id uuid not null references public.receipt_print_requests(id),
  terminal_id text not null,
  job_id integer,
  status text not null,
  confirmed_by uuid,
  evidence_ref text not null,
  recorded_at timestamptz not null default clock_timestamp()
);
alter table b25_receipt_internal.gdi_terminals enable row level security;
alter table b25_receipt_internal.gdi_request_terminal enable row level security;
alter table b25_receipt_internal.gdi_evidence enable row level security;

alter function public.request_receipt_print(uuid, uuid) set schema b25_receipt_internal;
alter function public.record_receipt_print_result(uuid, text, text, text, boolean) set schema b25_receipt_internal;
revoke execute on function b25_receipt_internal.request_receipt_print(uuid, uuid) from public, anon, authenticated;
revoke execute on function b25_receipt_internal.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon, authenticated;

create function public.request_receipt_print(_receipt_id uuid, _idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
  result jsonb;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if _receipt_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan cetak tidak lengkap.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  select * into existing from public.receipt_print_requests where idempotency_key = _idempotency_key;
  if found and (existing.receipt_id is distinct from _receipt_id or existing.requested_by is distinct from actor) then
    raise exception 'Kunci permintaan cetak tidak cocok.' using errcode = '22023';
  end if;

  if existing.id is not null and exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id=existing.id) then
    raise exception 'Permintaan ini milik jalur GDI.' using errcode='42501';
  end if;
  result := b25_receipt_internal.request_receipt_print(_receipt_id, _idempotency_key);
  if not exists (
    select 1 from public.receipt_print_requests p
    where p.id::text = result->>'print_request_id' and p.receipt_id = _receipt_id
      and p.requested_by = actor and p.idempotency_key = _idempotency_key
      and p.print_no::text = result->>'print_no'
  ) then
    raise exception 'Binding hasil cetak tidak valid.' using errcode = '22023';
  end if;
  return result;
end;
$$;

create function public.record_receipt_print_result(
  _print_request_id uuid, _status text, _error_code text default null,
  _error_message text default null, _physical_confirmed boolean default false
)
returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses audit cetak ditolak.' using errcode = '42501';
  end if;
  select * into existing from public.receipt_print_requests where id = _print_request_id for update;
  if not found or existing.requested_by is distinct from actor then
    raise exception 'Akses permintaan cetak ditolak.' using errcode = '42501';
  end if;
  -- Existing browser statuses remain unchanged. GDI requests are exclusively audited by server.
  if exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id = _print_request_id) then
    raise exception 'Permintaan GDI memerlukan kanal audit terverifikasi.' using errcode = '42501';
  end if;
  perform b25_receipt_internal.record_receipt_print_result(
    _print_request_id, _status, _error_code, _error_message, _physical_confirmed
  );
end;
$$;

-- Single GDI preparation operation. Browser never supplies the financial data,
-- actor, receipt ID, print ordinal or snapshot.
create function public.prepare_receipt_gdi(_payment_id uuid, _idempotency_key uuid, _terminal_id text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  issued_receipt_id uuid;
  receipt public.payment_receipts%rowtype;
  request jsonb;
  transaction_number text;
  prior public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if not exists (select 1 from b25_receipt_internal.gdi_terminals t where t.actor_id = actor and t.terminal_id = _terminal_id) then
    raise exception 'Terminal operator belum terdaftar.' using errcode = '42501';
  end if;
  if _payment_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan tidak lengkap.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  issued_receipt_id := public.issue_payment_receipt(_payment_id);
  select * into receipt from public.payment_receipts
    where id = issued_receipt_id and payment_id = _payment_id;
  if not found then raise exception 'Binding pembayaran tidak valid.' using errcode = '22023'; end if;
  -- LIVE snapshot uses registration_number/payment_reference, not STAGING's transaction_number/current_payment.payment_id.
  if not exists (select 1 from public.payments p where p.id=_payment_id and p.transaction_id=receipt.transaction_id)
    or receipt.receipt_snapshot->>'payment_reference' is distinct from _payment_id::text
    or nullif(receipt.receipt_snapshot->>'registration_number','') is null
    or (receipt.receipt_snapshot#>>'{current_payment,amount}')::numeric is distinct from receipt.payment_amount
  then raise exception 'Binding snapshot LIVE tidak valid.' using errcode='22023'; end if;
  transaction_number := receipt.receipt_snapshot->>'registration_number';
  select * into prior from public.receipt_print_requests where idempotency_key=_idempotency_key;
  if found and (prior.receipt_id is distinct from receipt.id or prior.requested_by is distinct from actor
    or not exists(select 1 from b25_receipt_internal.gdi_request_terminal t where t.print_request_id=prior.id and t.terminal_id=_terminal_id))
  then raise exception 'Kunci atau terminal permintaan tidak cocok.' using errcode='22023'; end if;
  request := b25_receipt_internal.request_receipt_print(receipt.id, _idempotency_key);
  if not exists(select 1 from public.receipt_print_requests p where p.id::text=request->>'print_request_id'
    and p.receipt_id=receipt.id and p.requested_by=actor and p.idempotency_key=_idempotency_key
    and p.print_no::text=request->>'print_no' and p.print_no between 1 and 9999)
  then raise exception 'Binding hasil cetak tidak valid.' using errcode='22023'; end if;
  insert into b25_receipt_internal.gdi_request_terminal(print_request_id, terminal_id)
  values ((request->>'print_request_id')::uuid, _terminal_id) on conflict do nothing;
  if not exists (
    select 1 from b25_receipt_internal.gdi_request_terminal
    where print_request_id = (request->>'print_request_id')::uuid and terminal_id = _terminal_id
  ) then raise exception 'Binding terminal permintaan tidak cocok.' using errcode = '22023'; end if;
  return jsonb_build_object(
    'receipt_id', receipt.id, 'payment_id', receipt.payment_id, 'actor_id', actor,
    'transaction_number', transaction_number, 'print_request_id', request->>'print_request_id',
    'print_no', request->'print_no', 'receipt_snapshot', receipt.receipt_snapshot
  );
end;
$$;

-- Server-only ingress. The application must verify terminal attestation and,
-- for physical confirmation, an independent Owner session before calling it.
create function public.record_receipt_gdi_evidence(
  _event_id uuid, _print_request_id uuid, _terminal_id text, _job_id integer,
  _status text, _confirmed_by uuid, _evidence_ref text
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  previous_status text;
  old_event b25_receipt_internal.gdi_evidence%rowtype;
begin
  if _event_id is null or _evidence_ref is null or length(_evidence_ref) not between 1 and 160
     or _status is null or _status not in ('SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN','PHYSICAL_CONFIRMED')
     or (_job_id is not null and _job_id < 1) then
    raise exception 'Bukti cetak tidak valid.' using errcode = '22023';
  end if;
  select r.status into previous_status
  from public.receipt_print_requests r join b25_receipt_internal.gdi_request_terminal b on b.print_request_id = r.id
  where r.id = _print_request_id and b.terminal_id = _terminal_id for update of r;
  if not found then raise exception 'Binding bukti cetak ditolak.' using errcode = '42501'; end if;
  select * into old_event from b25_receipt_internal.gdi_evidence where event_id = _event_id;
  if found then
    if (old_event.print_request_id, old_event.terminal_id, old_event.job_id, old_event.status, old_event.confirmed_by, old_event.evidence_ref)
       is distinct from (_print_request_id, _terminal_id, _job_id, _status, _confirmed_by, _evidence_ref) then
      raise exception 'Replay bukti cetak tidak cocok.' using errcode = '22023';
    end if;
    return;
  end if;
  if _status = 'PHYSICAL_CONFIRMED' then
    if _confirmed_by is null or not coalesce(public.has_role(_confirmed_by, 'owner'),false) or _job_id is null
       or previous_status <> 'SPOOL_SUBMITTED'
       or not exists (
         select 1 from b25_receipt_internal.gdi_evidence
         where print_request_id = _print_request_id and job_id = _job_id and terminal_id=_terminal_id and status='SPOOL_SUBMITTED'
       ) then raise exception 'Konfirmasi fisik tidak berwenang atau tanpa bukti job.' using errcode = '42501'; end if;
  elsif _confirmed_by is not null or previous_status <> 'REQUESTED'
        or (_status = 'SPOOL_SUBMITTED' and _job_id is null) then
    raise exception 'Transisi bukti spooler ditolak.' using errcode = '22023';
  end if;
  insert into b25_receipt_internal.gdi_evidence
    (event_id,print_request_id,terminal_id,job_id,status,confirmed_by,evidence_ref)
    values (_event_id,_print_request_id,_terminal_id,_job_id,_status,_confirmed_by,_evidence_ref);
  update public.receipt_print_requests
  set status = _status, physical_confirmed_at = case when _status = 'PHYSICAL_CONFIRMED' then clock_timestamp() end
  where id = _print_request_id;
end;
$$;

revoke all on function public.request_receipt_print(uuid, uuid) from public, anon;
revoke all on function public.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.prepare_receipt_gdi(uuid, uuid, text) from public, anon;
revoke all on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.request_receipt_print(uuid, uuid) to authenticated;
grant execute on function public.record_receipt_print_result(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.prepare_receipt_gdi(uuid, uuid, text) to authenticated;
grant execute on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text) to service_role;

create function public.confirm_pos58_owner_evidence(
  _print_request_id uuid, _spool_event_id uuid, _confirmation_id uuid, _owner_id uuid
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  spool b25_receipt_internal.gdi_evidence%rowtype;
begin
  if not coalesce(public.has_role(_owner_id,'owner'),false) then
    raise exception 'Hanya Owner dapat mengonfirmasi hasil fisik.' using errcode='42501';
  end if;
  select * into spool from b25_receipt_internal.gdi_evidence
    where event_id=_spool_event_id and print_request_id=_print_request_id
      and status='SPOOL_SUBMITTED' and job_id is not null;
  if not found then raise exception 'Bukti spooler terverifikasi belum tersedia.' using errcode='42501'; end if;
  perform public.record_receipt_gdi_evidence(_confirmation_id, _print_request_id,
    spool.terminal_id, spool.job_id, 'PHYSICAL_CONFIRMED', _owner_id,
    'owner-confirmed:' || spool.event_id::text);
end;
$$;
revoke all on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) to service_role;

create function public.list_pos58_pending_owner_confirmation(
  _owner_id uuid, _limit integer default 25
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare result jsonb;
begin
  if _owner_id is null or not coalesce(public.has_role(_owner_id, 'owner'), false) then
    raise exception 'Hanya Owner dapat membaca daftar konfirmasi cetak.' using errcode = '42501';
  end if;
  if _limit is null or _limit not between 1 and 50 then
    raise exception 'Batas daftar audit tidak valid.' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(to_jsonb(q) order by q.observed_at desc, q.print_request_id), '[]'::jsonb)
  into result
  from (
    select
      r.id as print_request_id,
      e.event_id as spool_event_id,
      pr.receipt_snapshot ->> 'registration_number' as transaction_number,
      r.print_no,
      coalesce(pr.receipt_snapshot #>> '{current_payment,method}', '') as payment_method,
      coalesce((pr.receipt_snapshot #>> '{current_payment,amount}')::numeric, 0) as payment_amount,
      e.job_id,
      e.terminal_id,
      e.recorded_at as observed_at,
      r.status
    from public.receipt_print_requests r
    join public.payment_receipts pr on pr.id = r.receipt_id
    join b25_receipt_internal.gdi_request_terminal t on t.print_request_id = r.id
    join lateral (
      select ev.event_id, ev.job_id, ev.terminal_id, ev.recorded_at
      from b25_receipt_internal.gdi_evidence ev
      where ev.print_request_id = r.id and ev.terminal_id = t.terminal_id
        and ev.status = 'SPOOL_SUBMITTED' and ev.job_id is not null
      order by ev.recorded_at desc, ev.event_id desc
      limit 1
    ) e on true
    where r.status = 'SPOOL_SUBMITTED'
      and not exists (
        select 1 from b25_receipt_internal.gdi_evidence done
        where done.print_request_id = r.id and done.status = 'PHYSICAL_CONFIRMED'
      )
    order by e.recorded_at desc, r.id
    limit _limit
  ) q;

  return result;
end;
$$;

revoke all on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  to service_role;

commit;
