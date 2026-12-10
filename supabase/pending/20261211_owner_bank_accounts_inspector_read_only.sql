-- P31 (PENDING / REVIEW REQUIRED): Inspector may view ONLY active Owner bank/e-wallet accounts.
-- Activation requires Owner-authorized deployment on the intended LIVE project.
-- No existing account rows, payments, financial amounts, or write privileges are changed.
--
-- Existing LIVE/STAGING policies: Owner + Receptionist and Supervisor already have SELECT.
-- This adds Inspector read without broadening those existing roles or granting INSERT/UPDATE/DELETE.
BEGIN;

ALTER TABLE public.finance_bank_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finance_bank_accounts_inspector_active_read ON public.finance_bank_accounts;
CREATE POLICY finance_bank_accounts_inspector_active_read
  ON public.finance_bank_accounts
  FOR SELECT
  TO authenticated
  USING (
    active IS TRUE
    AND public.has_employee_position(
      (SELECT auth.uid()),
      ARRAY['inspector'::public.employee_position]
    )
  );

COMMENT ON POLICY finance_bank_accounts_inspector_active_read
  ON public.finance_bank_accounts
  IS 'Inspector active employee can read only active payment destinations. No write permission.';
COMMIT;

-- Post-activation verification (read-only):
-- SELECT policyname,cmd,roles,qual FROM pg_policies
--  WHERE schemaname='public' AND tablename='finance_bank_accounts';
-- SELECT has_table_privilege('authenticated','public.finance_bank_accounts','INSERT') AS can_insert,
--        has_table_privilege('authenticated','public.finance_bank_accounts','UPDATE') AS can_update,
--        has_table_privilege('authenticated','public.finance_bank_accounts','DELETE') AS can_delete;
