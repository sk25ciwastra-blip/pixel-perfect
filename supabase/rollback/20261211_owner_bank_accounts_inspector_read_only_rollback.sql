-- P31 rollback: remove only the additive Inspector read policy.
-- Do not alter existing Owner, Receptionist, or Supervisor policies.
BEGIN;
DROP POLICY IF EXISTS finance_bank_accounts_inspector_active_read ON public.finance_bank_accounts;
COMMIT;
