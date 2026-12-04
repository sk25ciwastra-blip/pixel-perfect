-- REVIEW ONLY / NOT YET APPLIED.
-- One-package timing reconciliation for Paket Malam.
-- Use only after a read-only LIVE preflight confirms drift in the timing row.
-- Do not run as an automatic deployment while LIVE has not been audited.
--
-- Repairs only official timing fields via the existing canonical helper.
-- Does not alter package prices, finance, transactions, payment, booking or receipts.
-- If the time engine still rejects 21:37 WIB, RAISE and ROLLBACK everything.
BEGIN;

DO $night_reconcile$
DECLARE
  v_pkg public.packages%ROWTYPE;
  v_count integer;
  v_case record;
  v_actual_checkout timestamptz;
  v_rejected boolean;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.packages WHERE name = 'Paket Malam';

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Paket Malam must exist exactly once; found %', v_count;
  END IF;

  SELECT * INTO STRICT v_pkg
  FROM public.packages
  WHERE name = 'Paket Malam'
  FOR UPDATE;

  IF v_pkg.duration_minutes IS DISTINCT FROM 600
     OR v_pkg.time_mode IS DISTINCT FROM 'fixed_window'
     OR v_pkg.slot_start_time IS DISTINCT FROM time '22:00'
     OR v_pkg.checkin_start_time IS DISTINCT FROM time '21:30'
     OR v_pkg.checkin_end_time IS DISTINCT FROM time '04:00'
     OR v_pkg.checkout_time IS DISTINCT FROM time '08:00' THEN
    -- Do not bypass package catalog protection or touch prices.
    PERFORM public.apply_official_package_timing(v_pkg.id, 'Paket Malam');
  END IF;

  SELECT * INTO STRICT v_pkg
  FROM public.packages WHERE id = v_pkg.id;

  IF v_pkg.duration_minutes IS DISTINCT FROM 600
     OR v_pkg.time_mode IS DISTINCT FROM 'fixed_window'
     OR v_pkg.slot_start_time IS DISTINCT FROM time '22:00'
     OR v_pkg.checkin_start_time IS DISTINCT FROM time '21:30'
     OR v_pkg.checkin_end_time IS DISTINCT FROM time '04:00'
     OR v_pkg.checkout_time IS DISTINCT FROM time '08:00' THEN
    RAISE EXCEPTION 'Paket Malam timing normalization did not persist';
  END IF;

  -- Run server-side calculations at fixed WIB instants; no booking is created.
  FOR v_case IN
    SELECT * FROM (VALUES
      ('21:30 (first allowed)', timestamptz '2026-12-04 21:30:00+07', timestamptz '2026-12-05 08:00:00+07'),
      ('21:37 (reported failure)', timestamptz '2026-12-04 21:37:00+07', timestamptz '2026-12-05 08:00:00+07'),
      ('22:00 (official start)', timestamptz '2026-12-04 22:00:00+07', timestamptz '2026-12-05 08:00:00+07'),
      ('23:59 (before midnight)', timestamptz '2026-12-04 23:59:00+07', timestamptz '2026-12-05 08:00:00+07'),
      ('00:00 (after midnight)', timestamptz '2026-12-05 00:00:00+07', timestamptz '2026-12-05 08:00:00+07'),
      ('04:00 (last allowed)', timestamptz '2026-12-05 04:00:00+07', timestamptz '2026-12-05 08:00:00+07')
    ) AS cases(label, arrival, expected)
  LOOP
    SELECT t.ends_at INTO STRICT v_actual_checkout
    FROM public.calculate_package_stay_times(v_pkg.id, v_case.arrival) t;
    IF v_actual_checkout IS DISTINCT FROM v_case.expected THEN
      RAISE EXCEPTION 'Paket Malam %: checkout %, expected %',
        v_case.label, v_actual_checkout, v_case.expected;
    END IF;
  END LOOP;

  -- Assert forbidden edges remain forbidden. Do not broaden tolerance.
  FOR v_case IN
    SELECT * FROM (VALUES
      ('21:29 (too early)', timestamptz '2026-12-04 21:29:00+07'),
      ('04:01 (too late)', timestamptz '2026-12-05 04:01:00+07')
    ) AS cases(label, arrival)
  LOOP
    v_rejected := false;
    BEGIN
      PERFORM * FROM public.calculate_package_stay_times(v_pkg.id, v_case.arrival);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM = 'Check-in di luar jam yang diizinkan untuk paket ini' THEN
        v_rejected := true;
      ELSE
        RAISE;
      END IF;
    END;
    IF NOT v_rejected THEN
      RAISE EXCEPTION 'Paket Malam % must be rejected', v_case.label;
    END IF;
  END LOOP;

  RAISE NOTICE 'Paket Malam timing / 21:30-04:00 WIB / checkout 08:00 WIB PASS';
END
$night_reconcile$;

COMMIT;
