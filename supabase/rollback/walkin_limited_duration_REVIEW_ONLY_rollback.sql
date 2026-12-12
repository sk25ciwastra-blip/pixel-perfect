-- REVIEW ONLY. Preserve audit after first successful use.
begin;
do $guard$ begin if exists(select 1 from b25_limited_walkin.quotes where consumed_transaction_id is not null) then raise exception 'Audit has operational records; disable, do not drop'; end if; end $guard$;
drop trigger b25_limited_walkin_schedule_guard on public.transactions;
drop function b25_limited_walkin.guard_schedule();
drop function public.reconcile_limited_walkin(uuid,uuid);
drop function public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer);
drop function public.quote_limited_walkin(uuid,uuid,uuid,integer);
drop function public.limited_walkin_ready();
drop function b25_limited_walkin.next_booking(uuid,timestamptz,timestamptz);
drop table b25_limited_walkin.quotes;
drop table b25_limited_walkin.config;
drop schema b25_limited_walkin;
commit;
