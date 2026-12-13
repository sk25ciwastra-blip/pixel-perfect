-- REVIEW ONLY. Explicit rollback to 14 Dec 2026 LIVE function grant baseline.
-- Restores the previously observed anon exposure. NEVER run without Owner
-- approval and evidence of a specific regression.
BEGIN;
DO $precheck$
BEGIN
  IF to_regprocedure('public.resolve_housekeeping_transaction(uuid)') IS NULL
     OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Function signature drift: stop rollback';
  END IF;
  IF has_function_privilege('anon','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.finance_training_is_restricted(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Least-privilege state not present; refuse rollback';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='transaction_extra_guest_events' AND policyname='extra_guest_event_operator_read'
    AND regexp_replace(qual,'[[:space:]()]','','g')='finance_is_booking_operatorauth.uidANDNOTfinance_training_current_user_is_restricted')
  THEN RAISE EXCEPTION 'Policy drift; refuse rollback'; END IF;
END;
$precheck$;

ALTER POLICY extra_guest_event_operator_read ON public.transaction_extra_guest_events
  USING (public.finance_is_booking_operator(auth.uid()) AND NOT public.finance_training_is_restricted(auth.uid()));

GRANT EXECUTE ON FUNCTION public.resolve_housekeeping_transaction(uuid)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_training_is_restricted(uuid)
  TO anon;

DO $postcheck$
BEGIN
  IF NOT has_function_privilege('anon','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
     OR NOT has_function_privilege('anon','public.finance_training_is_restricted(uuid)','EXECUTE')
     OR has_function_privilege('authenticated','public.finance_training_is_restricted(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Rollback baseline does not match observed grants';
  END IF;
END;
$postcheck$;
COMMIT;
