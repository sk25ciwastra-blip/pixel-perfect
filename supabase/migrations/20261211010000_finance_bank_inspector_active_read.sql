-- P32: Inspector read-only access to ACTIVE official Owner payment destinations.
-- Explicit role check is based on employee record (active position), not JWT user metadata.
-- No additional INSERT / UPDATE / DELETE privileges or financial transaction mutations.
-- This migration is deployed through the project's normal database release process.
BEGIN;

ALTER TABLE public.finance_bank_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS finance_bank_accounts_inspector_active_read
  ON public.finance_bank_accounts;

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
  ON public.finance_bank_accounts IS
  'Only active Inspector employees can read active Owner bank / e-wallet destinations.';

COMMIT;
