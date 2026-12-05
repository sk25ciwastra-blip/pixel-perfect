-- Review against the target catalog first. Apply only to an isolated target
-- with the receipt foundation already installed.
begin;

create schema if not exists b25_receipt_internal;
revoke all on schema b25_receipt_internal from public, anon, authenticated;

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
  if _status is null or _status not in ('PRINT_DIALOG_OPENED','PRINT_FAILED','SUBMISSION_UNCERTAIN','SPOOL_SUBMITTED','PHYSICAL_CONFIRMED')
    or _physical_confirmed is distinct from (_status = 'PHYSICAL_CONFIRMED') then
    raise exception 'Status konfirmasi fisik tidak konsisten.' using errcode = '22023';
  end if;
  if existing.status = _status and (existing.physical_confirmed_at is not null) = _physical_confirmed then
    return;
  end if;
  if existing.physical_confirmed_at is not null or not coalesce((
    (existing.status = 'REQUESTED' and _status in ('PRINT_DIALOG_OPENED','PRINT_FAILED','SUBMISSION_UNCERTAIN','SPOOL_SUBMITTED'))
    or (existing.status = 'PRINT_DIALOG_OPENED' and _status in ('PRINT_FAILED','PHYSICAL_CONFIRMED'))
    or (existing.status in ('SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN') and _status = 'PHYSICAL_CONFIRMED')
  ), false) then
    raise exception 'Perubahan status cetak ditolak.' using errcode = '22023';
  end if;

  if _status in ('SUBMISSION_UNCERTAIN','SPOOL_SUBMITTED') then
    update public.receipt_print_requests set status = _status, error_code = _error_code, error_message = _error_message
      where id = _print_request_id;
  else
    perform b25_receipt_internal.record_receipt_print_result(
      _print_request_id, _status, _error_code, _error_message, _physical_confirmed
    );
  end if;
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
create function public.prepare_receipt_gdi(_payment_id uuid, _idempotency_key uuid)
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
  issued_receipt_id := public.issue_payment_receipt(_payment_id);
  select * into receipt from public.payment_receipts
    where id = issued_receipt_id and payment_id = _payment_id;
  if not found then raise exception 'Binding pembayaran tidak valid.' using errcode = '22023'; end if;
  select t.transaction_number into strict transaction_number from public.transactions t where t.id = receipt.transaction_id;
  request := public.request_receipt_print(receipt.id, _idempotency_key);
  return jsonb_build_object(
    'receipt_id', receipt.id, 'payment_id', receipt.payment_id, 'actor_id', actor,
    'transaction_number', transaction_number, 'print_request_id', request->>'print_request_id',
    'print_no', request->'print_no', 'receipt_snapshot', receipt.receipt_snapshot
  );
end;
$$;

revoke all on function public.request_receipt_print(uuid, uuid) from public, anon;
revoke all on function public.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.prepare_receipt_gdi(uuid, uuid) from public, anon;
grant execute on function public.request_receipt_print(uuid, uuid) to authenticated;
grant execute on function public.record_receipt_print_result(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.prepare_receipt_gdi(uuid, uuid) to authenticated;
commit;
