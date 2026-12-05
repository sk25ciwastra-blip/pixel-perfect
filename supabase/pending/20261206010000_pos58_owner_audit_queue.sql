-- PR #303 / STAGING REVIEW ONLY. Do not apply to LIVE.
-- Caller: authenticated Owner session checked by the server adapter; RPC
-- is exposed only to service_role. No raw financial/guest PII in the result.
begin;
set local lock_timeout = '5s';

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
      coalesce(pr.receipt_snapshot ->> 'transaction_number', '') as transaction_number,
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
