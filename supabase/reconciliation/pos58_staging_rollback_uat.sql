-- Run solely through the verified STAGING ref bgtztcfbkcrvcipxbfti.
-- No rows survive. Disable only the transaction number allocator during
-- fixture insertion so the nontransactional number sequence is untouched.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

create temporary table pos58_uat_results (label text primary key, payload jsonb) on commit drop;
grant select, insert on pos58_uat_results to authenticated, service_role;

insert into auth.users(id) values
  ('05630300-0000-4000-8000-000000000001'),
  ('05630300-0000-4000-8000-000000000002'),
  ('05630300-0000-4000-8000-000000000003');
insert into public.user_roles(user_id, role) values
  ('05630300-0000-4000-8000-000000000001','owner'),
  ('05630300-0000-4000-8000-000000000002','employee');
insert into public.employees(user_id,name,employee_id,position,active)
  values ('05630300-0000-4000-8000-000000000002','POS58 SYNTHETIC','B25EMP-999930','receptionist',true);
insert into public.guests(id,full_name,address,phone)
  values ('05630300-0000-4000-8000-000000000004','POS58 SYNTHETIC','Synthetic fixture only','080000009930');
insert into public.room_types(id,name,pricing_group)
  values ('05630300-0000-4000-8000-000000000005','POS58 SYNTHETIC','standard');
insert into public.rooms(id,room_type_id,room_number)
  values ('05630300-0000-4000-8000-000000000006','05630300-0000-4000-8000-000000000005','POS58 UAT');

select set_config('request.jwt.claim.sub','05630300-0000-4000-8000-000000000001',true);
alter table public.transactions disable trigger transaction_identity_insert;
insert into public.transactions(id,transaction_number,guest_id,room_id,status,price_snapshot,started_at)
values ('05630300-0000-4000-8000-000000000010','BTRDTRX-999930',
  '05630300-0000-4000-8000-000000000004','05630300-0000-4000-8000-000000000006','check_in',80000,now());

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

insert into public.payment_receipts(id,payment_id,transaction_id,payment_amount,total_paid_at_issue,
  outstanding_at_issue,payment_status_at_issue,receipt_kind,receipt_snapshot,template_snapshot,served_by)
select f.receipt,p.id,p.transaction_id,p.amount,80000,0,'PAID IN FULL','PAYMENT',
  jsonb_build_object('registration_number','POS58-SYNTHETIC','payment_reference',f.reference,
    'transaction_type','WALK_IN','room',jsonb_build_object('number','UAT','type','Standard'),
    'package','Paket 2 Jam','actual_check_in','2026-12-05T14:00:00+07:00',
    'actual_check_out','2026-12-05T16:00:00+07:00',
    'current_payment',jsonb_build_object('method',p.method,'amount',p.amount,'kind','FINAL_PAYMENT','created_at','2026-12-05T14:00:00+07:00'),
    'total_bill',80000,'total_paid',80000,'outstanding_balance',0,'payment_status','PAID IN FULL'),
  '{}'::jsonb,'05630300-0000-4000-8000-000000000001'
from public.payments p join (values
  ('05630300-0000-4000-8000-000000000020'::uuid,'05630300-0000-4000-8000-000000000030'::uuid,'UAT-CASH'),
  ('05630300-0000-4000-8000-000000000021'::uuid,'05630300-0000-4000-8000-000000000031'::uuid,'UAT-QRIS')
) f(receipt,payment,reference) on p.id=f.payment;

insert into b25_receipt_internal.gdi_terminals(actor_id,terminal_id) values
  ('05630300-0000-4000-8000-000000000001',repeat('A',43)||'='),
  ('05630300-0000-4000-8000-000000000001',repeat('B',43)||'='),
  ('05630300-0000-4000-8000-000000000002',repeat('A',43)||'=');

set local role authenticated;
do $$
declare
  owner uuid := '05630300-0000-4000-8000-000000000001';
  receptionist uuid := '05630300-0000-4000-8000-000000000002';
  outsider uuid := '05630300-0000-4000-8000-000000000003';
  cash uuid := '05630300-0000-4000-8000-000000000030';
  qris uuid := '05630300-0000-4000-8000-000000000031';
  terminal text := repeat('A',43)||'=';
  replay uuid := '05630300-0000-4000-8000-000000000040';
  first jsonb;
  second jsonb;
  copy jsonb;
begin
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.prepare_receipt_gdi(cash,replay,terminal);
    raise exception 'Outsider RPC accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner::text,true);
  first := public.prepare_receipt_gdi(cash,replay,terminal);
  second := public.prepare_receipt_gdi(qris,'05630300-0000-4000-8000-000000000041',terminal);
  if first is distinct from public.prepare_receipt_gdi(cash,replay,terminal)
     or (first->>'print_no')::int <> 1 or (second->>'print_no')::int <> 1
     or first#>>'{receipt_snapshot,current_payment,method}' <> 'Cash'
     or second#>>'{receipt_snapshot,current_payment,method}' <> 'QRIS'
     or first->>'transaction_number' <> second->>'transaction_number' then raise exception 'Invalid split payment or replay'; end if;
  begin
    perform public.prepare_receipt_gdi(qris,replay,terminal);
    raise exception 'Cross receipt accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.prepare_receipt_gdi(cash,replay,repeat('B',43)||'=');
    raise exception 'Cross terminal accepted';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',receptionist::text,true);
  begin
    perform public.prepare_receipt_gdi(cash,replay,terminal);
    raise exception 'Cross actor accepted';
  exception when invalid_parameter_value then null; end;
  copy := public.prepare_receipt_gdi(cash,'05630300-0000-4000-8000-000000000042',terminal);
  if (copy->>'print_no')::int <> 2 or copy->>'actor_id' <> receptionist::text then raise exception 'Invalid Receptionist copy'; end if;
  begin
    perform public.record_receipt_print_result((copy->>'print_request_id')::uuid,'PHYSICAL_CONFIRMED',null,null,true);
    raise exception 'Client physical confirmation accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.record_receipt_gdi_evidence(gen_random_uuid(),(copy->>'print_request_id')::uuid,terminal,18,'SPOOL_SUBMITTED',null,'synthetic');
    raise exception 'Client evidence channel accessible';
  exception when insufficient_privilege then null; end;
  insert into pos58_uat_results values ('owner_cash',first),('owner_qris',second),('receptionist_copy',copy);
end;
$$;

reset role;
set local role service_role;
do $$
declare
  first uuid := (select (payload->>'print_request_id')::uuid from pos58_uat_results where label='owner_cash');
  second uuid := (select (payload->>'print_request_id')::uuid from pos58_uat_results where label='owner_qris');
  terminal text := repeat('A',43)||'=';
  owner uuid := '05630300-0000-4000-8000-000000000001';
  receptionist uuid := '05630300-0000-4000-8000-000000000002';
  observation uuid := '05630300-0000-4000-8000-000000000060';
begin
  perform public.record_receipt_gdi_evidence(observation,first,terminal,901,'SPOOL_SUBMITTED',null,'synthetic-spool');
  perform public.record_receipt_gdi_evidence(observation,first,terminal,901,'SPOOL_SUBMITTED',null,'synthetic-spool');
  begin
    perform public.record_receipt_gdi_evidence(observation,first,terminal,902,'SPOOL_SUBMITTED',null,'synthetic-spool');
    raise exception 'Changed evidence replay accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.record_receipt_gdi_evidence(gen_random_uuid(),first,terminal,901,'PHYSICAL_CONFIRMED',receptionist,'synthetic-denial');
    raise exception 'Non-Owner confirmation accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.record_receipt_gdi_evidence(gen_random_uuid(),first,terminal,902,'PHYSICAL_CONFIRMED',owner,'synthetic-denial');
    raise exception 'Wrong job confirmation accepted';
  exception when insufficient_privilege then null; end;
  perform public.record_receipt_gdi_evidence(gen_random_uuid(),first,terminal,901,'PHYSICAL_CONFIRMED',owner,'synthetic-owner-confirmation');
  perform public.record_receipt_gdi_evidence(gen_random_uuid(),second,terminal,null,'SUBMISSION_UNCERTAIN',null,'synthetic-uncertain');
  begin
    perform public.record_receipt_gdi_evidence(gen_random_uuid(),second,terminal,903,'SPOOL_SUBMITTED',null,'synthetic-retry');
    raise exception 'Uncertain automatic retry accepted';
  exception when invalid_parameter_value then null; end;
end;
$$;
reset role;
set constraints all immediate;
select label,payload from pos58_uat_results
union all
select 'ue_evidence',jsonb_agg(jsonb_build_object('status',status,'job_id',job_id,'owner_recorded',confirmed_by is not null)
  order by recorded_at) from b25_receipt_internal.gdi_evidence
where evidence_ref like 'synthetic-%';
rollback;
