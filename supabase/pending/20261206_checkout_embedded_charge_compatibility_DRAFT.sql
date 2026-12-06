-- DRAFT: mandatory compatibility for PR #341 Pindah Kamar + PR #342 Tambah Tamu.
-- Actual STAGING checkout currently sums price_snapshot + ALL finance_charge_events.
-- Our two new charge kinds are already included in transactions.price_snapshot,
-- so unpatched checkout would DOUBLE CHARGE. Legacy Extend/Overtime are NOT
-- included in price_snapshot, and must remain additive at checkout.
--
-- Locked against a read-only STAGING baseline captured 6 Dec 2026; if source
-- differs on LIVE, abort rather than silently overwriting a newer checkout.
-- Never deploy alone or without both feature migrations and release approval.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';

DO $rewrite_checkout$
DECLARE
  current_source text;
  patched_source text;
  guard_hash text := '681484c78169adb27a9e9e8184b5c9f5';
  old_predicate text := 'WHERE c.transaction_id = selected_transaction.id;';
  new_predicate text := 'WHERE c.transaction_id = selected_transaction.id'
    || E'\n' || '    AND c.kind IN (''extend'', ''overtime'');';
BEGIN
  IF to_regclass('public.room_transfer_events') IS NULL
    OR to_regclass('public.transaction_extra_guest_events') IS NULL
  THEN RAISE EXCEPTION 'Install both room transfer and ExtraGuest guarded ledgers first'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.finance_charge_events'::regclass
      AND conname='finance_charge_events_kind_check'
      AND pg_get_constraintdef(oid) LIKE '%room_transfer%'
      AND pg_get_constraintdef(oid) LIKE '%extra_guest%'
      AND pg_get_constraintdef(oid) LIKE '%extend%'
      AND pg_get_constraintdef(oid) LIKE '%overtime%'
  ) THEN RAISE EXCEPTION 'Charge kinds have not been reconciled'; END IF;

  SELECT pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure)
   INTO current_source;
  IF md5(current_source) <> guard_hash
  THEN RAISE EXCEPTION 'STAGING Checkout function drift: manual reconciliation required (no overwrite)'; END IF;
  IF strpos(current_source,old_predicate)=0
    OR strpos(current_source,'settlement_due := base_amount + charge_amount;')=0
  THEN RAISE EXCEPTION 'Checkout charge formula no longer matches audited baseline'; END IF;
  IF length(current_source)-length(replace(current_source,old_predicate,'')) <> length(old_predicate)
  THEN RAISE EXCEPTION 'Checkout predicate appears more than once'; END IF;

  patched_source := replace(current_source,old_predicate,new_predicate);
  EXECUTE patched_source;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='check_out_transaction'
      AND pg_get_functiondef(p.oid) LIKE '%AND c.kind IN (''extend'', ''overtime'')%'
  ) THEN RAISE EXCEPTION 'Checkout compatibility patch failed verification'; END IF;
END $rewrite_checkout$;

COMMIT;
