-- B25: enable strict Overtime/Extend gate ONLY after new frontend is published.
-- Requires all checkout service functions from migration 0018 and healthy native history.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM drizzle.__drizzle_migrations;
  IF n<>19 OR (SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1)
      <>'9fa868831d7b3af5023849bc3762209f7b1348834567e97ac81f8eae4e352187'
  THEN RAISE EXCEPTION 'Migration 0018 not registered; activation refused'; END IF;
  IF to_regprocedure('public.quote_stay_time_action(uuid,text,uuid)') IS NULL
     OR to_regprocedure('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)') IS NULL
     OR to_regprocedure('public.guard_checkout_grace_resolution(uuid)') IS NULL
     OR position('guard_checkout_grace_resolution' IN
       pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))=0
     OR has_function_privilege('anon','public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Server guard or secure RPCs missing; activation refused'; END IF;
  IF (SELECT count(*) FROM public.stay_checkout_release_guard)<>1 OR
     (SELECT enabled FROM public.stay_checkout_release_guard WHERE only_row=true)
  THEN RAISE EXCEPTION 'Gate record unexpected; activation refused'; END IF;
END $$;
UPDATE public.stay_checkout_release_guard SET enabled=true, activated_at=clock_timestamp()
 WHERE only_row=true AND NOT enabled;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.stay_checkout_release_guard WHERE only_row=true AND enabled AND activated_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Checkout gate activation did not persist'; END IF;
END $$;
COMMIT;