-- B25 Report | 2026-12-02
-- ALREADY APPLIED TO LOVABLE LIVE (direct schema DDL) on 2026-12-02.
-- AUDIT RECORD ONLY. DO NOT replay or promote to drizzle/migrations.
-- Lovable did not record a migration for this schema change; coordinate
-- future schema migrations with Lovable support/agent to avoid drift.
-- Authenticated cash-session viewers may read ONLY aggregate, Owner-confirmed
-- Cash deposit amounts and pending request counts for sessions they can see.
-- No bank account, submitter, proof, notes or unrelated sessions are exposed.
-- READ ONLY: does not INSERT/UPDATE/DELETE any existing financial records.
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.finance_cash_sessions') IS NULL
    OR to_regclass('public.finance_deposits') IS NULL
    OR to_regprocedure('public.finance_is_owner_or_supervisor(uuid)') IS NULL
    OR to_regprocedure('public.finance_training_current_user_is_restricted()') IS NULL
    OR to_regprocedure('public.finance_training_current_user_can_read_session(uuid)') IS NULL THEN
    RAISE EXCEPTION 'STOP B25 report Setoran: expected LIVE session/RLS definitions unavailable';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.read_visible_finance_deposit_totals()
RETURNS TABLE(session_id uuid, accepted_cash numeric, pending_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $fn$
  SELECT s.id,
    COALESCE(SUM(d.amount) FILTER (
      WHERE d.status = 'DITERIMA' AND upper(d.method) = 'CASH'
    ), 0)::numeric AS accepted_cash,
    COUNT(d.id) FILTER (
      WHERE d.status = 'MENUNGGU_KONFIRMASI_OWNER'
    )::bigint AS pending_count
  FROM public.finance_cash_sessions AS s
  LEFT JOIN public.finance_deposits AS d ON d.session_id = s.id
  WHERE auth.uid() IS NOT NULL
    AND (
      (s.opened_by = auth.uid()
        AND NOT public.finance_training_current_user_is_restricted())
      OR public.finance_is_owner_or_supervisor(auth.uid())
      OR public.finance_training_current_user_can_read_session(s.id)
    )
  GROUP BY s.id;
$fn$;

REVOKE ALL ON FUNCTION public.read_visible_finance_deposit_totals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_visible_finance_deposit_totals() TO authenticated;

COMMIT;
