-- STAGING only. Empty-schema rollback for the paired foundation/hardening.
-- Before running, independently verify project ref bgtztcfbkcrvcipxbfti.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

lock table public.receipt_template_versions, public.payment_receipts, public.receipt_print_requests in access exclusive mode;
do $$
begin
  if exists (select 1 from public.receipt_print_requests)
     or exists (select 1 from public.payment_receipts)
     or exists (select 1 from public.receipt_template_versions) then
    raise exception 'Rollback POS58 ditolak karena data struk sudah tersedia.';
  end if;
  if to_regclass('b25_receipt_internal.gdi_terminals') is not null then
    lock table b25_receipt_internal.gdi_terminals, b25_receipt_internal.gdi_request_terminal,
      b25_receipt_internal.gdi_evidence in access exclusive mode;
    if exists (select 1 from b25_receipt_internal.gdi_terminals)
       or exists (select 1 from b25_receipt_internal.gdi_request_terminal)
       or exists (select 1 from b25_receipt_internal.gdi_evidence) then
      raise exception 'Rollback POS58 ditolak karena terminal atau bukti sudah tersedia.';
    end if;
  end if;
end;
$$;

drop function if exists public.record_receipt_gdi_evidence(uuid,uuid,text,integer,text,uuid,text);
drop function if exists public.prepare_receipt_gdi(uuid,uuid,text);
drop function public.record_receipt_print_result(uuid,text,text,text,boolean);
drop function public.request_receipt_print(uuid,uuid);
drop function public.issue_payment_receipt(uuid);

drop function if exists b25_receipt_internal.record_receipt_print_result(uuid,text,text,text,boolean);
drop function if exists b25_receipt_internal.request_receipt_print(uuid,uuid);
drop table if exists b25_receipt_internal.gdi_evidence;
drop table if exists b25_receipt_internal.gdi_request_terminal;
drop table if exists b25_receipt_internal.gdi_terminals;
drop schema if exists b25_receipt_internal;
drop table public.receipt_print_requests;
drop table public.payment_receipts;
drop table public.receipt_template_versions;
alter table public.payments drop constraint pos58_payment_transaction_identity;
commit;
