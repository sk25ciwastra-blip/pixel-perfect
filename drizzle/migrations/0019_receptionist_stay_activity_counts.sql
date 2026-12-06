-- Baturaden 25 Homestay | dashboard-only aggregate for staff
-- Receptionist sees only daily Sewa Baru and Extend counts, no finance rows.
-- This does NOT change RLS on finance_charge_events or any business data.
-- WIB day = [00:00 Asia/Jakarta, next 00:00 Asia/Jakarta).
DO $$
BEGIN
  IF to_regprocedure('public.read_dashboard_stay_activity_today()') IS NOT NULL
  THEN RAISE EXCEPTION 'Dashboard stay activity RPC already exists; reconcile its definition before installing'; END IF;
  IF to_regprocedure('public.finance_is_booking_operator(uuid)') IS NULL
    OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
    OR to_regclass('public.finance_charge_events') IS NULL
    OR to_regclass('public.transactions') IS NULL
  THEN RAISE EXCEPTION 'Dashboard activity prerequisites missing'; END IF;
END $$;

CREATE FUNCTION public.read_dashboard_stay_activity_today()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $b25$
DECLARE
  actor uuid := auth.uid();
  start_wib timestamptz :=
    (date_trunc('day', statement_timestamp() AT TIME ZONE 'Asia/Jakarta')
      AT TIME ZONE 'Asia/Jakarta');
  end_wib timestamptz := start_wib + interval '1 day';
  new_stays bigint;
  extend_events bigint;
BEGIN
  -- SECURITY DEFINER is necessary to count ALL operators' Extend events.
  -- Never expose underlying amounts, commission details, transaction IDs or rows.
  IF actor IS NULL
    OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor)
  THEN
    RAISE EXCEPTION 'Tidak berwenang membaca ringkasan aktivitas sewa'
      USING ERRCODE='42501';
  END IF;

  SELECT count(*) INTO new_stays
  FROM public.transactions t
  WHERE t.started_at >= start_wib AND t.started_at < end_wib
    AND t.demo_archived_at IS NULL;

  SELECT count(*) INTO extend_events
  FROM public.finance_charge_events c
  WHERE c.kind='extend'
    AND c.created_at >= start_wib AND c.created_at < end_wib;

  RETURN jsonb_build_object(
    'date_wib', to_char(start_wib AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD'),
    'new_stays', new_stays,
    'extend_events', extend_events,
    'total', new_stays+extend_events
  );
END;
$b25$;

REVOKE ALL ON FUNCTION public.read_dashboard_stay_activity_today() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_dashboard_stay_activity_today() TO authenticated;
COMMENT ON FUNCTION public.read_dashboard_stay_activity_today()
  IS 'Aggregated WIB daily rental activity for authorized Owner/Supervisor/Receptionist; no payment/commission data or transaction rows exposed';
