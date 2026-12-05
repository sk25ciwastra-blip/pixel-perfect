-- Review against the target catalog first. Apply only to an isolated target
-- with the receipt foundation already installed.
begin;

create schema if not exists b25_receipt_internal;
revoke all on schema b25_receipt_internal from public, anon, authenticated;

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
  if _physical_confirmed is distinct from false or _status is null
    or _status not in ('PRINT_DIALOG_OPENED','PRINT_FAILED') then
    raise exception 'Status khusus memerlukan kanal audit terverifikasi.' using errcode = '42501';
  end if;
  if exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id = _print_request_id) then
    raise exception 'Permintaan GDI memerlukan kanal audit terverifikasi.' using errcode = '42501';
  end if;
  if existing.status = _status and (existing.physical_confirmed_at is not null) = _physical_confirmed then
    return;
  end if;
  if existing.physical_confirmed_at is not null or not coalesce((
    (existing.status = 'REQUESTED' and _status in ('PRINT_DIALOG_OPENED','PRINT_FAILED'))
    or (existing.status = 'PRINT_DIALOG_OPENED' and _status = 'PRINT_FAILED')
  ), false) then
    raise exception 'Perubahan status cetak ditolak.' using errcode = '22023';
  end if;

  perform b25_receipt_internal.record_receipt_print_result(
    _print_request_id, _status, _error_code, _error_message, false
  );
  if not exists (
    select 1 from public.receipt_print_requests
    where id = _print_request_id and status = _status
      and (physical_confirmed_at is not null) = _physical_confirmed
  ) then
    raise exception 'Hasil audit cetak tidak konsisten.' using errcode = '22023';
  end if;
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
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if not exists (select 1 from b25_receipt_internal.gdi_terminals t where t.actor_id = actor and t.terminal_id = _terminal_id) then
    raise exception 'Terminal operator belum terdaftar.' using errcode = '42501';
  end if;
  issued_receipt_id := public.issue_payment_receipt(_payment_id);
  select * into receipt from public.payment_receipts
    where id = issued_receipt_id and payment_id = _payment_id;
  if not found then raise exception 'Binding pembayaran tidak valid.' using errcode = '22023'; end if;
  select t.transaction_number into strict transaction_number from public.transactions t where t.id = receipt.transaction_id;
  request := public.request_receipt_print(receipt.id, _idempotency_key);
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
       or previous_status not in ('SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN')
       or not exists (
         select 1 from b25_receipt_internal.gdi_evidence
         where print_request_id = _print_request_id and job_id = _job_id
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
commit;
