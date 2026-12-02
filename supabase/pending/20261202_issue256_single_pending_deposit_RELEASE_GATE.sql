-- Issue #256: prevent repeated pending deposit requests for the same cash session.
-- RELEASE GATE: apply only after schema + LIVE read-only preflight and Owner approval.
-- This migration does NOT change any existing deposit, allocation, Closing or payment.
-- In particular, four legacy pending deposits (30 Nov–1 Dec 2026) remain untouched.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.finance_cash_sessions') IS NULL
     OR to_regclass('public.finance_deposits') IS NULL THEN
    RAISE EXCEPTION 'STOP Issue 256: finance schema missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='finance_deposits'
      AND column_name='session_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='finance_deposits'
      AND column_name='status'
  ) THEN
    RAISE EXCEPTION 'STOP Issue 256: deposit columns changed';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.b25_guard_one_pending_finance_deposit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $func$
BEGIN
  IF NEW.status IS DISTINCT FROM 'MENUNGGU_KONFIRMASI_OWNER' THEN
    RETURN NEW;
  END IF;

  -- Serialize concurrent creation attempts by locking the owning session,
  -- including separate browsers and different idempotency keys.
  PERFORM 1 FROM public.finance_cash_sessions s
    WHERE s.id = NEW.session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi kas untuk setoran tidak ditemukan';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.finance_deposits d
    WHERE d.session_id = NEW.session_id
      AND d.status = 'MENUNGGU_KONFIRMASI_OWNER'
      AND (TG_OP <> 'UPDATE' OR d.id <> NEW.id)
  ) THEN
    RAISE EXCEPTION 'Masih ada pengajuan Setoran menunggu keputusan Owner untuk sesi ini';
  END IF;
  RETURN NEW;
END
$func$;

DROP TRIGGER IF EXISTS b25_one_pending_finance_deposit ON public.finance_deposits;
CREATE TRIGGER b25_one_pending_finance_deposit
BEFORE INSERT OR UPDATE OF status, session_id ON public.finance_deposits
FOR EACH ROW EXECUTE FUNCTION public.b25_guard_one_pending_finance_deposit();

REVOKE ALL ON FUNCTION public.b25_guard_one_pending_finance_deposit() FROM PUBLIC;
COMMIT;
