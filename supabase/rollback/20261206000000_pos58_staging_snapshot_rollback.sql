-- Restore the preflight STAGING function definitions and remove the new objects.
-- Issued snapshots, if any, remain in place.
begin;
set local lock_timeout = '5s';
drop function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid);
drop trigger pos58_receipt_immutable on public.payment_receipts;
drop function b25_receipt_internal.prevent_receipt_rewrite();
CREATE OR REPLACE FUNCTION public.issue_payment_receipt(_payment_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare receipt uuid;
begin
  if auth.uid() is null or not coalesce(public.can_frontdesk(auth.uid()), false) then
    raise exception 'Akses struk ditolak.' using errcode = '42501';
  end if;
  select id into receipt from public.payment_receipts where payment_id = _payment_id;
  if receipt is null then raise exception 'Snapshot struk resmi belum tersedia.' using errcode = '22023'; end if;
  return receipt;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prepare_receipt_gdi(_payment_id uuid, _idempotency_key uuid, _terminal_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$;

commit;
