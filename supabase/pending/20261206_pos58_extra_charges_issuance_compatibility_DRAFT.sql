-- DRAFT: POS58 official receipt compatibility with ExtraGuest + Pindah Kamar
-- and legacy additive Extend/Overtime. Never auto-deploy to STAGING or LIVE.
--
-- Existing immutable payment_receipts, receipt hash, frozen template, print
-- idempotency, auth and original payment records are never modified.
-- Only NEW receipt issuance is changed after audited approval.
--
-- Guard against stale LIVE/STAGING function definitions before ALTER:
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';

DO $receipt_gate$
DECLARE
  old_sql text;
  rewritten text;
  old_guard text := '88b38b560e3f5d586629f42b614fc66d';
  searched text;
  target text;
BEGIN
  IF to_regclass('public.room_transfer_events') IS NULL
    OR to_regclass('public.transaction_extra_guest_events') IS NULL
    OR to_regclass('public.payment_receipts') IS NULL
    OR to_regclass('public.receipt_template_versions') IS NULL
  THEN RAISE EXCEPTION 'Install both guarded extra charge ledgers and immutable POS58 foundation first'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.finance_charge_events'::regclass
      AND conname='finance_charge_events_kind_check'
      AND pg_get_constraintdef(oid) LIKE '%room_transfer%'
      AND pg_get_constraintdef(oid) LIKE '%extra_guest%'
      AND pg_get_constraintdef(oid) LIKE '%extend%'
      AND pg_get_constraintdef(oid) LIKE '%overtime%'
  ) THEN RAISE EXCEPTION 'Charge kinds are not compatible with official POS58'; END IF;

  SELECT pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) INTO old_sql;
  IF md5(old_sql) <> old_guard THEN
    RAISE EXCEPTION 'POS58 issuance baseline drift; audit the actual LIVE function before deployment';
  END IF;
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'POS58 issuance direct EXECUTE must stay unavailable to anon/authenticated'; END IF;
  rewritten := old_sql;

  searched := '  extra numeric;';
  target := searched || E'\n'
    || '  room_transfer_fee numeric;' || E'\n'
    || '  extra_event_fee numeric;' || E'\n'
    || '  extend_fee numeric;' || E'\n'
    || '  overtime_fee numeric;' || E'\n'
    || '  bill_total numeric;' || E'\n'
    || '  current_charge_kind text;';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 DECLARE drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  searched := E'\n' || '    or exists (select 1 from public.finance_charge_events e where e.transaction_id=tx.id)';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 blanket charge rejection drift'; END IF;
  rewritten := replace(rewritten,searched,'');

  searched := '  -- Fetch the ledger totals and history from the same statement snapshot.';
  target := '-- Separate embedded new charges from legacy additive charges.' || E'\n'
    || '  select coalesce(sum(c.amount) filter (where c.kind = ''room_transfer''),0),' || E'\n'
    || '         coalesce(sum(c.amount) filter (where c.kind = ''extra_guest''),0),' || E'\n'
    || '         coalesce(sum(c.amount) filter (where c.kind = ''extend''),0),' || E'\n'
    || '         coalesce(sum(c.amount) filter (where c.kind = ''overtime''),0)' || E'\n'
    || '    into room_transfer_fee, extra_event_fee, extend_fee, overtime_fee' || E'\n'
    || '    from public.finance_charge_events c where c.transaction_id=tx.id;' || E'\n'
    || '  bill_total := tx.price_snapshot + extend_fee + overtime_fee;' || E'\n'
    || '  if room_transfer_fee + extra_event_fee > tx.price_snapshot' || E'\n'
    || '    or extra_event_fee > extra' || E'\n'
    || '    or extra + room_transfer_fee > tx.price_snapshot' || E'\n'
    || '    or bill_total <= 0 or bill_total <> trunc(bill_total)' || E'\n'
    || '    or exists (select 1 from public.finance_charge_events c' || E'\n'
    || '      where c.transaction_id=tx.id and c.kind in (''room_transfer'',''extra_guest'')' || E'\n'
    || '      and (select coalesce(sum(p.amount),0) from public.payments p' || E'\n'
    || '        where p.charge_event_id=c.id and p.transaction_id=tx.id) <> c.amount)' || E'\n'
    || '    or exists (select 1 from public.payments p join public.finance_charge_events c' || E'\n'
    || '      on c.id=p.charge_event_id where p.transaction_id=tx.id' || E'\n'
    || '        and c.transaction_id<>tx.id)' || E'\n'
    || '  then raise exception ''Ledger biaya tambahan tidak cocok dengan tagihan POS58.''' || E'\n'
    || '    using errcode=''22023''; end if;' || E'\n'
    || '  select c.kind into current_charge_kind from public.finance_charge_events c' || E'\n'
    || '    where c.id=payment.charge_event_id and c.transaction_id=tx.id;' || E'\n\n'
    || searched;
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 ledger fixture drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  searched := 'or gross > tx.price_snapshot';
  target := 'or gross > bill_total';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 gross limit drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  searched := 'outstanding := tx.price_snapshot - net;';
  target := 'outstanding := bill_total - net;';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 outstanding formula drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  searched := 'case when p.kind=''dp'' then ''DEPOSIT'' else ''payment'' end,''created_at'',p.created_at)';
  target := 'case when p.kind=''dp'' then ''DEPOSIT'' else ''payment'' end,' || E'\n'
    || '      ''charge_kind'',(select c.kind from public.finance_charge_events c where c.id=p.charge_event_id),' || E'\n'
    || '      ''created_at'',p.created_at)';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 history payload drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  searched := '      ''created_at'',payment.created_at),';
  target := '      ''charge_kind'',current_charge_kind,''created_at'',payment.created_at),';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 current payment payload drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  searched := '''payment_history'',history,''total_bill'',tx.price_snapshot,''total_paid'',net,';
  target := '''payment_history'',history,''total_bill'',bill_total,''total_paid'',net,';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 total bill snapshot drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  searched := '''extra_guest_charge'',extra,''extra_guest_count'',coalesce((to_jsonb(tx)->>''extra_guest_count'')::int,0))';
  target := '''extra_guest_charge'',extra,''extra_guest_count'',coalesce((to_jsonb(tx)->>''extra_guest_count'')::int,0),' || E'\n'
    || '    ''room_transfer_charge'',room_transfer_fee,''extend_charge'',extend_fee,''overtime_charge'',overtime_fee)';
  IF strpos(rewritten,searched)=0 THEN RAISE EXCEPTION 'POS58 charge breakdown drift'; END IF;
  rewritten := replace(rewritten,searched,target);

  EXECUTE rewritten;
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'POS58 patch unexpectedly broadened direct EXECUTE'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='issue_payment_receipt'
      AND pg_get_functiondef(p.oid) LIKE '%bill_total := tx.price_snapshot + extend_fee + overtime_fee%'
      AND pg_get_functiondef(p.oid) LIKE '%room_transfer_charge%'
      AND pg_get_functiondef(p.oid) LIKE '%extra_guest%'
  ) THEN RAISE EXCEPTION 'POS58 patched function failed post-install verification'; END IF;
END $receipt_gate$;

COMMIT;
