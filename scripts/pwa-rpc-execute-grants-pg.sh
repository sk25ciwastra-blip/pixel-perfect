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

CREATE OR REPLACE FUNCTION public.resolve_housekeeping_transaction(_room_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN _room_id; END; $function$;
CREATE OR REPLACE FUNCTION public.finance_training_is_restricted(_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN false; END; $function$;

CREATE OR REPLACE FUNCTION public.advance_room_cleaning(_room_id uuid, _note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN public.resolve_housekeeping_transaction(_room_id); END; $function$;
CREATE OR REPLACE FUNCTION public.override_room_ready(_room_id uuid, _note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN public.resolve_housekeeping_transaction(_room_id); END; $function$;
CREATE OR REPLACE FUNCTION public.finance_training_current_user_is_restricted()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
AS $function$ BEGIN RETURN public.finance_training_is_restricted(NULL::uuid); END; $function$;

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

psql -v ON_ERROR_STOP=1 -f supabase/pending/20261129_pwa_rpc_internal_execute_review.sql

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
RESET ROLE;
SELECT 'PASS: direct anon/auth denies, wrappers still work' AS result;
SQL

psql -v ON_ERROR_STOP=1 -f supabase/rollback/20261129_pwa_rpc_internal_execute_review.sql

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
