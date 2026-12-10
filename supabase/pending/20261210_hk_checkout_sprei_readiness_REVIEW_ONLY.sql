-- BATURADEN 25 / HOUSEKEEPING P25 — REVIEW-ONLY, NOT APPLIED TO LIVE
-- Staging and production activation require Owner sign-off, clean schema preflight,
-- checkout concurrency / actual HK UAT, and an explicit rollback plan.
-- Purpose: begin enforcing one physical linen change for every post-activation checkout,
-- before any dirty/cleaning room can become READY.
-- This does not authorize occupied-room entry; 48h stay-service remains a separate gate.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.rooms') IS NULL
     OR to_regclass('public.transactions') IS NULL
     OR to_regclass('public.housekeeping_maintenance') IS NULL
     OR to_regprocedure('public.can_housekeeping(uuid)') IS NULL THEN
    RAISE EXCEPTION 'P25 HK preflight failed: expected live tables/functions missing';
  END IF;
END $preflight$;

CREATE TABLE IF NOT EXISTS public.hk_checkout_linen_obligations (
  transaction_id uuid PRIMARY KEY REFERENCES public.transactions(id) ON DELETE RESTRICT,
  room_id uuid NOT NULL REFERENCES public.rooms(id),
  checkout_at timestamptz NOT NULL,
  fulfilled_by_maintenance_id uuid UNIQUE REFERENCES public.housekeeping_maintenance(id),
  fulfilled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((fulfilled_by_maintenance_id IS NULL) = (fulfilled_at IS NULL))
);
CREATE INDEX IF NOT EXISTS hk_checkout_linen_pending_room_idx
  ON public.hk_checkout_linen_obligations (room_id, checkout_at)
  WHERE fulfilled_by_maintenance_id IS NULL;
ALTER TABLE public.hk_checkout_linen_obligations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hk_checkout_linen_authorized_read ON public.hk_checkout_linen_obligations;
CREATE POLICY hk_checkout_linen_authorized_read ON public.hk_checkout_linen_obligations
  FOR SELECT TO authenticated USING (public.can_housekeeping((SELECT auth.uid())));
REVOKE ALL ON public.hk_checkout_linen_obligations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hk_checkout_linen_obligations TO authenticated;

-- The record is created for CHECKOUT TRANSITIONS ONLY. Historical checkouts
-- remain untouched, preventing a surprise blockade of active live operations.
CREATE OR REPLACE FUNCTION public.hk_track_checkout_linen_obligation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $f$
BEGIN
  IF NEW.status::text = 'check_out' AND NEW.checked_out_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status
       OR OLD.checked_out_at IS DISTINCT FROM NEW.checked_out_at) THEN
    INSERT INTO public.hk_checkout_linen_obligations(transaction_id, room_id, checkout_at)
    VALUES (NEW.id, NEW.room_id, NEW.checked_out_at)
    ON CONFLICT (transaction_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.hk_track_checkout_linen_obligation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS hk_track_checkout_linen ON public.transactions;
CREATE TRIGGER hk_track_checkout_linen
  AFTER INSERT OR UPDATE OF status, checked_out_at ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.hk_track_checkout_linen_obligation();

-- Every independently recorded linen change can satisfy at most ONE checkout.
-- The assignment is inside the SAME transaction as the original maintenance RPC.
CREATE OR REPLACE FUNCTION public.hk_fulfill_checkout_linen_obligation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $f$
DECLARE pending_transaction_id uuid;
BEGIN
  IF NEW.work_type <> 'linen' OR NEW.room_id IS NULL THEN RETURN NEW; END IF;
  SELECT transaction_id INTO pending_transaction_id
  FROM public.hk_checkout_linen_obligations
  WHERE room_id = NEW.room_id
    AND checkout_at <= NEW.performed_at
    AND fulfilled_by_maintenance_id IS NULL
  ORDER BY checkout_at, transaction_id
  LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF pending_transaction_id IS NOT NULL THEN
    UPDATE public.hk_checkout_linen_obligations
      SET fulfilled_by_maintenance_id = NEW.id, fulfilled_at = NEW.performed_at
    WHERE transaction_id = pending_transaction_id;
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.hk_fulfill_checkout_linen_obligation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS hk_fulfill_checkout_linen ON public.housekeeping_maintenance;
CREATE TRIGGER hk_fulfill_checkout_linen
  AFTER INSERT ON public.housekeeping_maintenance
  FOR EACH ROW EXECUTE FUNCTION public.hk_fulfill_checkout_linen_obligation();

-- This check is authoritative and protects ordinary Checklist AND
-- Owner/Supervisor override: a new READY transition cannot skip linen.
CREATE OR REPLACE FUNCTION public.hk_guard_ready_requires_linen()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $f$
BEGIN
  IF NEW.status::text = 'ready' AND OLD.status::text IS DISTINCT FROM 'ready' AND EXISTS (
    SELECT 1 FROM public.hk_checkout_linen_obligations obligation
    WHERE obligation.room_id = NEW.id AND obligation.fulfilled_by_maintenance_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Ganti sprei setelah Check-out wajib dicatat sebelum kamar SIAP';
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.hk_guard_ready_requires_linen() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS hk_guard_ready_requires_linen ON public.rooms;
CREATE TRIGGER hk_guard_ready_requires_linen
  BEFORE UPDATE OF status ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.hk_guard_ready_requires_linen();

-- Read-only projections for HK. Never expose guest name, phone, payment,
-- or another role's financial information through this function.
CREATE OR REPLACE FUNCTION public.hk_maintenance_transaction_events()
RETURNS TABLE (room_id uuid, status text, started_at timestamptz, checked_out_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $f$
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_housekeeping(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  RETURN QUERY
  SELECT t.room_id, t.status::text, t.started_at, t.checked_out_at
  FROM public.transactions t
  WHERE t.demo_archived_at IS NULL
    AND (t.status::text = 'check_in'
      OR (t.status::text = 'check_out' AND t.checked_out_at > now() - INTERVAL '180 days'));
END $f$;
REVOKE ALL ON FUNCTION public.hk_maintenance_transaction_events() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hk_maintenance_transaction_events() TO authenticated;

COMMIT;

-- ROLLBACK (only after identifying and preserving outstanding linen obligations):
-- DROP TRIGGER IF EXISTS hk_guard_ready_requires_linen ON public.rooms;
-- DROP TRIGGER IF EXISTS hk_fulfill_checkout_linen ON public.housekeeping_maintenance;
-- DROP TRIGGER IF EXISTS hk_track_checkout_linen ON public.transactions;
-- DROP FUNCTION IF EXISTS public.hk_guard_ready_requires_linen();
-- DROP FUNCTION IF EXISTS public.hk_fulfill_checkout_linen_obligation();
-- DROP FUNCTION IF EXISTS public.hk_track_checkout_linen_obligation();
-- DROP FUNCTION IF EXISTS public.hk_maintenance_transaction_events();
-- Retain audit table, do not DROP without approved archival procedure.
