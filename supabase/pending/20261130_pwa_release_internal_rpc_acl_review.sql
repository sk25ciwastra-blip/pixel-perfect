-- REVIEW ONLY — NOT APPLIED TO LOVABLE CLOUD LIVE.
-- Least-privilege correction for two internal SECURITY DEFINER helpers.
-- Requires separate Owner approval, verified backup/recovery, and role regression tests.
--
-- Live observation on 2026-11-30 (pg_proc.proacl):
-- finance_training_is_restricted(uuid): postgres, anon, service_role EXECUTE.
-- resolve_housekeeping_transaction(uuid): postgres, anon, authenticated, service_role EXECUTE.
--
-- Both are called from SECURITY DEFINER functions. Do not grant unrestricted
-- direct access to anon. Keep their existing calls intact under postgres.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.finance_training_is_restricted(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.resolve_housekeeping_transaction(uuid)
  FROM PUBLIC, anon, authenticated;
-- Existing grants to postgres and service_role remain untouched.
COMMIT;

-- Verification (run separately, SELECT-only):
-- SELECT p.proname, p.proacl::text, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec
-- FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname='public' AND p.proname IN
--       ('finance_training_is_restricted','resolve_housekeeping_transaction');

-- Rollback only if the prior LIVE ACL values have been independently confirmed:
-- GRANT EXECUTE ON FUNCTION public.finance_training_is_restricted(uuid) TO anon;
-- GRANT EXECUTE ON FUNCTION public.resolve_housekeeping_transaction(uuid) TO anon, authenticated;
-- Do not blindly restore insecure permissions. The rollback is a technical
-- contingency, not a recommendation to reopen anonymous access.
