-- STAGING bgtztcfbkcrvcipxbfti only. Uses the existing Owner role in SQL, no browser authentication.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

insert into public.guests(id,full_name,address,phone)
  values ('05630300-0000-4000-8000-000000000004','POS58 SYNTHETIC','Synthetic fixture only','080000009930');
insert into public.room_types(id,name,pricing_group)
  values ('05630300-0000-4000-8000-000000000005','POS58 SYNTHETIC','standard');
insert into public.rooms(id,room_type_id,room_number)
  values ('05630300-0000-4000-8000-000000000006','05630300-0000-4000-8000-000000000005','POS58 UAT');

select set_config('request.jwt.claim.sub',(select user_id::text from public.user_roles where role='owner' limit 1),true);
insert into public.packages(id,name,duration_minutes,price,weekday_price,weekend_price) values ('05630300-0000-4000-8000-000000000007','POS58 SYNTHETIC',120,80000,80000,80000);
insert into public.receipt_template_versions(template_kind,status,language,paper_width_mm,blocks)
values ('WALK_IN','ACTIVE','en',58,'[{"key":"header"},{"key":"transaction_details"},{"key":"description"},{"key":"current_payment"},{"key":"totals"},{"key":"footer"}]');

alter table public.transactions disable trigger transaction_identity_insert;
insert into public.transactions(id,transaction_number,guest_id,room_id,status,price_snapshot,started_at,package_id)
values ('05630300-0000-4000-8000-000000000010','BTRDTRX-999930',
  '05630300-0000-4000-8000-000000000004','05630300-0000-4000-8000-000000000006','check_in',80000,now(),'05630300-0000-4000-8000-000000000007');

do $$
declare cash_session uuid;
begin
  cash_session := public.open_finance_cash_session(0);
  insert into public.payments(id,transaction_id,amount,method,kind,cash_session_id) values
    ('05630300-0000-4000-8000-000000000030','05630300-0000-4000-8000-000000000010',50000,'Cash','payment',cash_session),
    ('05630300-0000-4000-8000-000000000031','05630300-0000-4000-8000-000000000010',30000,'QRIS','payment',cash_session);
end;
$$;
set constraints all immediate;
alter table public.transactions enable trigger transaction_identity_insert;

insert into b25_receipt_internal.gdi_terminals(actor_id,terminal_id)
values (auth.uid(), repeat('A',43)||'=');
set local role authenticated;
do $$
declare
  cash constant uuid := '05630300-0000-4000-8000-000000000030';
  qris constant uuid := '05630300-0000-4000-8000-000000000031';
  request_key constant uuid := '05630300-0000-4000-8000-000000000040';
  terminal constant text := repeat('A',43)||'=';
  first jsonb;
  second jsonb;
begin
  first := public.prepare_receipt_gdi(cash,request_key,terminal);
  second := public.prepare_receipt_gdi(qris,'05630300-0000-4000-8000-000000000041',terminal);
  if first#>>'{receipt_snapshot,current_payment,method}' is distinct from 'Cash'
    or second#>>'{receipt_snapshot,current_payment,method}' is distinct from 'QRIS'
    or (first#>>'{receipt_snapshot,total_paid}')::numeric is distinct from 80000::numeric
    or first <> public.prepare_receipt_gdi(cash,request_key,terminal)
  then raise exception 'Snapshot or replay mismatch'; end if;
  begin
    perform public.prepare_receipt_gdi(qris,request_key,terminal);
    raise exception 'Cross payment replay accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.confirm_pos58_owner_evidence((first->>'print_request_id')::uuid,gen_random_uuid(),gen_random_uuid(),auth.uid());
    raise exception 'Unauthorized physical confirmation accepted';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
do $$
declare
  request_id uuid;
  uncertain_request_id uuid;
  owner_id uuid := auth.uid();
  spool_event constant uuid := '05630300-0000-4000-8000-000000000061';
  confirm_event constant uuid := '05630300-0000-4000-8000-000000000062';
  terminal constant text := repeat('A',43)||'=';
begin
  select id into strict request_id from public.receipt_print_requests
    where idempotency_key='05630300-0000-4000-8000-000000000040';
  begin
    perform public.confirm_pos58_owner_evidence(request_id,spool_event,confirm_event,owner_id);
  if jsonb_array_length(public.list_pos58_pending_owner_confirmation(owner_id,25)) <> 0 then
    raise exception 'Confirmed job still in Owner queue';
  end if;
    raise exception 'Missing spool evidence accepted';
  exception when insufficient_privilege then null; end;
  perform public.record_receipt_gdi_evidence(spool_event,request_id,terminal,19001,'SPOOL_SUBMITTED',null,'synthetic-stage-observation');
  if jsonb_array_length(public.list_pos58_pending_owner_confirmation(owner_id,25)) <> 1 then
    raise exception 'Owner audit queue did not expose the verified spool event';
  end if;
  if (public.list_pos58_pending_owner_confirmation(owner_id,25)->0->>'spool_event_id')::uuid <> spool_event
    or (public.list_pos58_pending_owner_confirmation(owner_id,25)->0->>'job_id')::int <> 19001
    or public.list_pos58_pending_owner_confirmation(owner_id,25)->0->>'payment_method' <> 'Cash'
  then raise exception 'Owner audit queue bound wrong job or payment'; end if;
  begin
    perform public.list_pos58_pending_owner_confirmation(gen_random_uuid(),25);
    raise exception 'Unauthorized Owner audit queue accepted';
  exception when insufficient_privilege then null; end;
  perform public.record_receipt_gdi_evidence(spool_event,request_id,terminal,19001,'SPOOL_SUBMITTED',null,'synthetic-stage-observation');
  begin
    perform public.record_receipt_gdi_evidence(spool_event,request_id,terminal,19002,'SPOOL_SUBMITTED',null,'synthetic-stage-observation');
    raise exception 'Modified spool replay accepted';
  exception when invalid_parameter_value then null; end;
  perform public.confirm_pos58_owner_evidence(request_id,spool_event,confirm_event,owner_id);
  if not exists (select 1 from public.receipt_print_requests where id=request_id and status='PHYSICAL_CONFIRMED')
  then raise exception 'Synthetic audit transition mismatch'; end if;
  select id into strict uncertain_request_id from public.receipt_print_requests
    where idempotency_key='05630300-0000-4000-8000-000000000041';
  perform public.record_receipt_gdi_evidence('05630300-0000-4000-8000-000000000063',
    uncertain_request_id,terminal,null,'SUBMISSION_UNCERTAIN',null,'synthetic-stage-uncertain');
  begin
    perform public.confirm_pos58_owner_evidence(uncertain_request_id,'05630300-0000-4000-8000-000000000063',
      '05630300-0000-4000-8000-000000000064',owner_id);
    raise exception 'Uncertain spool evidence accepted';
  exception when insufficient_privilege then null; end;
end;
$$;
select count(*) fixture_receipts from public.payment_receipts where payment_id in
 ('05630300-0000-4000-8000-000000000030','05630300-0000-4000-8000-000000000031');
rollback;
