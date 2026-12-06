-- DRAFT / LIVE-COMPATIBILITY GATE (6 Dec 2026).
-- For the audited Lovable LIVE schema ONLY, not the distinct Supabase STAGING baseline.
-- Never apply by itself: both room transfer and extra guest migrations must already
-- be installed, independently reviewed, and tested against a pre-deploy backup.
-- Existing immutable payment_receipts are never updated or deleted.
-- This patch does NOT install feature UI, publish the app or alter past financial rows.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $live_compat$
DECLARE
  checkout_sql text;
  receipt_sql text;
  rewritten text;
  searched text;
  replacement text;
BEGIN
  IF to_regclass('public.room_transfer_events') IS NULL
    OR to_regclass('public.transaction_extra_guest_events') IS NULL
    OR to_regclass('public.finance_charge_events') IS NULL
  THEN RAISE EXCEPTION 'Both guarded extra charge ledgers must be installed first'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid='public.finance_charge_events'::regclass
      AND conname='finance_charge_events_kind_check'
      AND pg_get_constraintdef(oid) LIKE '%room_transfer%'
      AND pg_get_constraintdef(oid) LIKE '%extra_guest%'
      AND pg_get_constraintdef(oid) LIKE '%extend%'
      AND pg_get_constraintdef(oid) LIKE '%overtime%'
  ) THEN RAISE EXCEPTION 'Finance charge kind prerequisites are missing'; END IF;

  SELECT pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure) INTO checkout_sql;
  IF md5(checkout_sql) <> '90782a845faf74148158f54f17a74cd6'
  THEN RAISE EXCEPTION 'LIVE Checkout baseline drift: stop and audit before deployment'; END IF;
  searched := 'FROM public.finance_charge_events c WHERE c.transaction_id=selected_transaction.id;';
  replacement := 'FROM public.finance_charge_events c WHERE c.transaction_id=selected_transaction.id'
     || E'\n' || '      AND c.kind IN (''extend'', ''overtime'');';
  IF length(checkout_sql)-length(replace(checkout_sql,searched,'')) <> length(searched)
  THEN RAISE EXCEPTION 'LIVE checkout source predicate drift'; END IF;
  EXECUTE replace(checkout_sql,searched,replacement);
  IF position('AND c.kind IN (''extend'', ''overtime'')' IN
     pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))=0
  THEN RAISE EXCEPTION 'LIVE Checkout compatibility postcondition failed'; END IF;

  SELECT pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) INTO receipt_sql;
  IF md5(receipt_sql) <> '0ac819a59fbe140957e3854540ee1779'
  THEN RAISE EXCEPTION 'LIVE POS58 baseline drift: stop and audit before deployment'; END IF;
  -- Preserve LIVE's previously existing direct EXECUTE privilege; do not expand it.
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'LIVE receipt privilege differs from audited baseline'; END IF;

  rewritten := receipt_sql;
  searched := '  history jsonb; snapshot jsonb; template_snapshot jsonb; v_training_invalid boolean;';
  replacement := searched || E'\n'
    || '  additive_charge_total numeric(12,2); room_transfer_total numeric(12,2);'
    || ' extra_guest_event_total numeric(12,2); extend_total numeric(12,2); overtime_total numeric(12,2);';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE receipt DECLARE drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '  effective_total := COALESCE(payment_row.price_snapshot,0) + charge_total;';
  replacement :=
    '  SELECT COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''room_transfer''),0),' || E'\n'
    || '         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''extra_guest''),0),' || E'\n'
    || '         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''extend''),0),' || E'\n'
    || '         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''overtime''),0)' || E'\n'
    || '    INTO room_transfer_total,extra_guest_event_total,extend_total,overtime_total' || E'\n'
    || '  FROM public.finance_charge_events c WHERE c.transaction_id=payment_row.transaction_id;' || E'\n'
    || '  additive_charge_total := extend_total + overtime_total;' || E'\n'
    || '  IF room_transfer_total + extra_guest_event_total > COALESCE(payment_row.price_snapshot,0)' || E'\n'
    || '     OR extra_guest_event_total > COALESCE(payment_row.extra_guest_charge,0)' || E'\n'
    || '     OR EXISTS (SELECT 1 FROM public.finance_charge_events c' || E'\n'
    || '       WHERE c.transaction_id=payment_row.transaction_id' || E'\n'
    || '         AND c.kind IN (''room_transfer'',''extra_guest'')' || E'\n'
    || '         AND COALESCE((SELECT SUM(p.amount) FROM public.payments p' || E'\n'
    || '           WHERE p.transaction_id=payment_row.transaction_id AND p.charge_event_id=c.id),0) <> c.amount)' || E'\n'
    || '  THEN RAISE EXCEPTION ''Ledger biaya tambahan tidak sesuai dengan pembayaran''; END IF;' || E'\n'
    || '  effective_total := COALESCE(payment_row.price_snapshot,0) + additive_charge_total;';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE receipt settlement formula drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '''base_price'',payment_row.base_price_snapshot,''official_charge_total'',charge_total,''official_charges'',charge_history,';
  replacement := searched
    || '''room_transfer_charge'',room_transfer_total,''extend_charge'',extend_total,''overtime_charge'',overtime_total,';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE receipt itemization drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '''created_at'', ph.created_at, ''recorded_by'', ph.recorded_by';
  replacement := '''created_at'', ph.created_at, ''recorded_by'', ph.recorded_by,'
    || E'\n' || '     ''charge_kind'', (SELECT c.kind FROM public.finance_charge_events c'
    || ' JOIN public.payments p2 ON p2.charge_event_id=c.id WHERE p2.id=ph.id)';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE payment history drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '''current_payment'',jsonb_build_object(''amount'',payment_row.amount,''method'',payment_row.method,''kind'',receipt_kind_value,''created_at'',payment_row.created_at),';
  replacement := '''current_payment'',jsonb_build_object(''amount'',payment_row.amount,''method'',payment_row.method,''kind'',receipt_kind_value,'
    || '''charge_kind'',(SELECT c.kind FROM public.finance_charge_events c JOIN public.payments p2'
    || ' ON p2.charge_event_id=c.id WHERE p2.id=payment_row.id),''created_at'',payment_row.created_at),';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE current payment payload drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  EXECUTE rewritten;
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'LIVE receipt grants changed unexpectedly'; END IF;
  IF position('additive_charge_total := extend_total + overtime_total' IN
     pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure))=0
     OR position('room_transfer_charge' IN
     pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure))=0
  THEN RAISE EXCEPTION 'LIVE POS58 compatibility postcondition failed'; END IF;
END $live_compat$;
COMMIT;