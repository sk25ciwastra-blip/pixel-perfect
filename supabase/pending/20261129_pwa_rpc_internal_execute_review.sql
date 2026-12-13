-- Baturaden 25 Homestay — PWA/Public-access release gate (29 Nov 2026).
-- REVIEW ONLY; DO NOT APPLY TO LOVABLE CLOUD WITHOUT OWNER'S SEPARATE
-- APPROVAL, CURRENT PRIVATE BACKUP + ISOLATED RESTORE + PRECISE ROLLBACK PLAN.
--
-- Source LIVE metadata preflight (SELECT only, 2026-11-29):
--   resolve_housekeeping_transaction(uuid): anon=true, authenticated=true,
--      service_role=true, SECURITY DEFINER postgres owner.
--   finance_training_is_restricted(uuid): anon=true, authenticated=false,
--      service_role=true, SECURITY DEFINER postgres owner.
-- These are internal helpers in the canonical migration chain. User-facing
-- housekeeping and finance functions call them as SECURITY DEFINER; clients
-- should not directly call them. This migration only narrows EXECUTE grants.
BEGIN;

DO $preflight$
DECLARE fn regprocedure;
BEGIN
  IF to_regprocedure('public.resolve_housekeeping_transaction(uuid)') IS NULL
    OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
    OR to_regprocedure('public.advance_room_cleaning(uuid,text)') IS NULL
    OR to_regprocedure('public.override_room_ready(uuid,text)') IS NULL
    OR to_regprocedure('public.finance_training_current_user_is_restricted()') IS NULL
  THEN RAISE EXCEPTION 'Internal RPC signature drift: stop'; END IF;

  FOREACH fn IN ARRAY ARRAY[
    'public.resolve_housekeeping_transaction(uuid)'::regprocedure,
    'public.finance_training_is_restricted(uuid)'::regprocedure,
    'public.advance_room_cleaning(uuid,text)'::regprocedure,
    'public.override_room_ready(uuid,text)'::regprocedure,
    'public.finance_training_current_user_is_restricted()'::regprocedure
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.oid=fn::oid AND p.prosecdef
        AND pg_get_userbyid(p.proowner)='postgres'
    ) THEN RAISE EXCEPTION 'Expected SECURITY DEFINER postgres owner for %', fn; END IF;
  END LOOP;

  IF NOT has_function_privilege('anon','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR NOT has_function_privilege('anon','public.finance_training_is_restricted(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.finance_training_is_restricted(uuid)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.finance_training_is_restricted(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Expected LIVE EXECUTE baseline changed; stop'; END IF;

  IF position('public.resolve_housekeeping_transaction(' in
       pg_get_functiondef('public.advance_room_cleaning(uuid,text)'::regprocedure))=0
    OR position('public.resolve_housekeeping_transaction(' in
       pg_get_functiondef('public.override_room_ready(uuid,text)'::regprocedure))=0
    OR position('public.finance_training_is_restricted(' in
       pg_get_functiondef('public.finance_training_current_user_is_restricted()'::regprocedure))=0
  THEN RAISE EXCEPTION 'Internal call chain changed; stop'; END IF;
END;
$preflight$;

-- Revoke the direct anonymous grants and bypass through PUBLIC. The
-- authenticated direct call to the resolver is removed too; the supported
-- privileged wrappers call it with their postgres SECURITY DEFINER rights.
REVOKE EXECUTE ON FUNCTION public.resolve_housekeeping_transaction(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.finance_training_is_restricted(uuid)
  FROM PUBLIC, anon, authenticated;

DO $postcheck$
BEGIN
  IF has_function_privilege('anon','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.finance_training_is_restricted(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.finance_training_is_restricted(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Restricted direct RPCs remain executable: rollback'; END IF;

  IF NOT has_function_privilege('postgres','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR NOT has_function_privilege('postgres','public.finance_training_is_restricted(uuid)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.finance_training_is_restricted(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.advance_room_cleaning(uuid,text)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.override_room_ready(uuid,text)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.finance_training_current_user_is_restricted()','EXECUTE')
  THEN RAISE EXCEPTION 'Internal function or operator wrapper lost EXECUTE: rollback'; END IF;
END;
$postcheck$;

COMMIT;
