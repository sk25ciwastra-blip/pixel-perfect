-- Only valid before any GDI request is created. Never erase audit records.
begin;
set local lock_timeout='5s';
do $rollback$
begin
  if exists(select 1 from b25_receipt_internal.gdi_request_terminal)
    or exists(select 1 from b25_receipt_internal.gdi_evidence)
    or exists(select 1 from public.receipt_print_requests where status in ('SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN','PHYSICAL_CONFIRMED'))
  then raise exception 'GDI activity exists; do not rollback audit history'; end if;
end
$rollback$;
drop function public.list_pos58_pending_owner_confirmation(uuid,integer);
drop function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid);
drop function public.record_receipt_gdi_evidence(uuid,uuid,text,integer,text,uuid,text);
drop function public.prepare_receipt_gdi(uuid,uuid,text);
drop function public.request_receipt_print(uuid,uuid);
drop function public.record_receipt_print_result(uuid,text,text,text,boolean);
alter function b25_receipt_internal.request_receipt_print(uuid,uuid) set schema public;
alter function b25_receipt_internal.record_receipt_print_result(uuid,text,text,text,boolean) set schema public;
grant execute on function public.request_receipt_print(uuid,uuid) to authenticated;
grant execute on function public.record_receipt_print_result(uuid,text,text,text,boolean) to authenticated;
drop table b25_receipt_internal.gdi_evidence;
drop table b25_receipt_internal.gdi_request_terminal;
drop table b25_receipt_internal.gdi_terminals;
drop schema b25_receipt_internal;
alter table public.receipt_print_requests drop constraint receipt_print_requests_status_check;
alter table public.receipt_print_requests add constraint receipt_print_requests_status_check
  check(status in ('REQUESTED','PRINT_DIALOG_OPENED','CONFIRMED','FAILED','UNKNOWN'));
commit;
