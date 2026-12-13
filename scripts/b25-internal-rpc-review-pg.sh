#!/usr/bin/env bash
# Disposable PostgreSQL 17 ONLY. Never point PGHOST at Lovable LIVE.
set -euo pipefail
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
export PGDATABASE="${PGDATABASE:-postgres}"
if [[ "$PGHOST" != localhost && "$PGHOST" != 127.0.0.1 ]]; then
  echo "BLOCKED: fixture only permits loopback PostgreSQL" >&2; exit 2
fi
psql -v ON_ERROR_STOP=1 <<'SQL'
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $roles$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE OR REPLACE FUNCTION public.resolve_housekeeping_transaction(_room_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN _room_id; END; $function$;
CREATE OR REPLACE FUNCTION public.finance_training_is_restricted(_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN _user_id = '00000000-0000-0000-0000-000000000002'::uuid; END; $function$;

CREATE OR REPLACE FUNCTION public.advance_room_cleaning(_room_id uuid, _note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN public.resolve_housekeeping_transaction(_room_id); END; $function$;
CREATE OR REPLACE FUNCTION public.override_room_ready(_room_id uuid, _note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN public.resolve_housekeeping_transaction(_room_id); END; $function$;
CREATE OR REPLACE FUNCTION public.finance_training_current_user_is_restricted()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN public.finance_training_is_restricted(auth.uid()); END; $function$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE OR REPLACE FUNCTION public.finance_is_booking_operator(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $ SELECT _user_id IS NOT NULL $;
CREATE TABLE public.transaction_extra_guest_events (id integer PRIMARY KEY);
INSERT INTO public.transaction_extra_guest_events VALUES (1);
ALTER TABLE public.transaction_extra_guest_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.transaction_extra_guest_events TO authenticated;
CREATE POLICY extra_guest_event_operator_read ON public.transaction_extra_guest_events FOR SELECT TO authenticated
  USING (public.finance_is_booking_operator(auth.uid()) AND NOT public.finance_training_is_restricted(auth.uid()));
REVOKE EXECUTE ON FUNCTION public.resolve_housekeeping_transaction(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.finance_training_is_restricted(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.advance_room_cleaning(uuid,text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.override_room_ready(uuid,text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.finance_training_current_user_is_restricted() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.resolve_housekeeping_transaction(uuid)
  TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finance_training_is_restricted(uuid)
  TO anon, service_role;
GRANT EXECUTE ON FUNCTION public.advance_room_cleaning(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.override_room_ready(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_training_current_user_is_restricted() TO authenticated;
SQL

psql -v ON_ERROR_STOP=1 -f supabase/pending/20261214_internal_rpc_least_privilege_REVIEW_ONLY.sql

psql -v ON_ERROR_STOP=1 <<'SQL'
DO $assert$
BEGIN
  IF has_function_privilege('anon','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.finance_training_is_restricted(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.finance_training_is_restricted(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Least privilege enforcement failed'; END IF;
END $assert$;

SET ROLE authenticated;
SELECT public.advance_room_cleaning('00000000-0000-0000-0000-000000000001'::uuid,'fixture') AS resolver_via_wrapper;
SELECT public.override_room_ready('00000000-0000-0000-0000-000000000002'::uuid,'fixture') AS override_via_wrapper;
SELECT public.finance_training_current_user_is_restricted() AS training_via_wrapper;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
DO $assert$ BEGIN IF (SELECT count(*) FROM public.transaction_extra_guest_events)<>1 THEN RAISE EXCEPTION 'Authorized policy read failed'; END IF; END $assert$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
DO $assert$ BEGIN IF (SELECT count(*) FROM public.transaction_extra_guest_events)<>0 THEN RAISE EXCEPTION 'Restricted trainee policy read allowed'; END IF; END $assert$;
SELECT set_config('request.jwt.claim.sub','',false);
DO $assert$ BEGIN IF (SELECT count(*) FROM public.transaction_extra_guest_events)<>0 THEN RAISE EXCEPTION 'Unauthenticated policy read allowed'; END IF; END $assert$;
RESET ROLE;
SELECT 'PASS: direct anon/auth denies, wrappers still work' AS result;
SQL

psql -v ON_ERROR_STOP=1 -f supabase/rollback/20261214_internal_rpc_least_privilege_REVIEW_ONLY.sql

psql -v ON_ERROR_STOP=1 <<'SQL'
DO $assert$
BEGIN
  IF NOT has_function_privilege('anon','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.resolve_housekeeping_transaction(uuid)','EXECUTE')
    OR NOT has_function_privilege('anon','public.finance_training_is_restricted(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.finance_training_is_restricted(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Rollback did not restore baseline'; END IF;
END $assert$;
SELECT 'PASS: rollback restores exact observed direct role grants' AS result;
SQL
