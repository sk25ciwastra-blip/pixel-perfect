-- Owner change approved 05 Dec 2026.
-- Booking Paket 24 Jam checkout MUST follow scheduled_check_out.
-- Walk-in Paket 24 Jam retains actual check-in + 24h.
-- P12, duration-midnight-capped, fixed-window, Harian/Mingguan remain unchanged.
-- This file is PENDING: install only through the reviewed Lovable migration workflow.
-- Never alter historical booking/payment fields to implement a new rule.
BEGIN;
DO $p24_preflight$
DECLARE fingerprint text;
BEGIN
  IF to_regprocedure('public.check_in_booking(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Missing check_in_booking function';
  END IF;
  SELECT md5(prosrc) INTO fingerprint
  FROM pg_proc WHERE oid = 'public.check_in_booking(uuid)'::regprocedure;
  IF fingerprint IS DISTINCT FROM 'a869ffdcfc3057bfb75c3a3c5f18d101' THEN
    RAISE EXCEPTION 'LIVE RPC drift: expected a869ffdcfc3057bfb75c3a3c5f18d101, found %', fingerprint;
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.check_in_booking(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Operator check-in RPC execute privilege missing';
  END IF;
END $p24_preflight$;

CREATE OR REPLACE FUNCTION public.check_in_booking(_transaction_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  selected_transaction record;
  selected_package record;
  actual_started_at timestamptz;
  actual_ends_at timestamptz;
  already_paid numeric(12,2);
  server_now timestamptz := now();
  is_duration_package boolean;
BEGIN
  IF NOT public.finance_is_booking_operator(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT
    t.id,
    t.transaction_number,
    t.guest_id,
    t.room_id,
    t.package_id,
    t.status,
    t.price_snapshot,
    t.day_mode,
    t.scheduled_check_in,
    t.scheduled_check_out
  INTO selected_transaction
  FROM public.transactions t
  WHERE t.id = _transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;
  IF selected_transaction.status <> 'booking' THEN
    RAISE EXCEPTION 'Transaksi tidak dapat di-check-in';
  END IF;
  IF selected_transaction.guest_id IS NULL
     OR selected_transaction.room_id IS NULL
     OR selected_transaction.package_id IS NULL THEN
    RAISE EXCEPTION 'Data transaksi tidak lengkap';
  END IF;
  IF selected_transaction.scheduled_check_in IS NULL
     OR selected_transaction.scheduled_check_out IS NULL
     OR selected_transaction.scheduled_check_out <= selected_transaction.scheduled_check_in THEN
    RAISE EXCEPTION 'Jadwal check-in/check-out booking belum valid';
  END IF;
  IF selected_transaction.day_mode IS NULL
     OR selected_transaction.day_mode NOT IN ('weekday', 'weekend') THEN
    RAISE EXCEPTION 'Weekday/Weekend transaksi belum ditentukan';
  END IF;
  IF selected_transaction.price_snapshot IS NULL
     OR selected_transaction.price_snapshot < 0 THEN
    RAISE EXCEPTION 'Harga transaksi belum tersimpan';
  END IF;

  SELECT p.id, p.name, p.time_mode, p.duration_minutes
  INTO selected_package
  FROM public.packages p
  WHERE p.id = selected_transaction.package_id
    AND p.active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak tersedia'; END IF;

  -- The boundary is strict: at scheduled checkout, the booking is expired.
  IF server_now >= selected_transaction.scheduled_check_out THEN
    RAISE EXCEPTION 'Booking sudah kedaluwarsa pada batas checkout';
  END IF;

  is_duration_package := selected_package.time_mode IN ('duration', 'duration_midnight_cap');
  actual_started_at := server_now;

  IF is_duration_package THEN
    -- Owner 05 Dec 2026: a booked P24 always ends at the confirmed
    -- scheduled_check_out, even if actual check-in is later.
    -- Walk-in has no scheduled checkout and uses a separate RPC.
    -- Other duration packages retain existing rules; P2/P4/P6 remain capped.
    SELECT CASE
      WHEN selected_package.time_mode = 'duration'
        AND selected_package.duration_minutes = 1440
        AND selected_package.name = 'Paket 24 Jam'
        THEN selected_transaction.scheduled_check_out
      WHEN selected_package.time_mode = 'duration' THEN t.ends_at
      ELSE LEAST(t.ends_at, selected_transaction.scheduled_check_out)
    END
    INTO actual_ends_at
    FROM public.calculate_package_stay_times(selected_transaction.package_id, server_now) t;
  ELSE
    -- Pagi, Malam, Harian, and Mingguan keep their approved package rules.
    SELECT t.ends_at
    INTO actual_ends_at
    FROM public.calculate_package_stay_times(selected_transaction.package_id, server_now) t;

    -- Fixed-window arrivals must belong to the booked WIB slot.
    IF selected_package.time_mode = 'fixed_window'
       AND actual_ends_at IS DISTINCT FROM selected_transaction.scheduled_check_out THEN
      RAISE EXCEPTION 'Check-in harus berada pada slot waktu booking yang sama';
    END IF;
  END IF;

  IF actual_ends_at IS NULL OR actual_ends_at <= actual_started_at THEN
    RAISE EXCEPTION 'Waktu checkout hasil check-in tidak valid';
  END IF;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO already_paid
  FROM public.payments p
  WHERE p.transaction_id = selected_transaction.id;
  IF already_paid < selected_transaction.price_snapshot THEN
    RAISE EXCEPTION 'Sisa pembayaran harus dilunasi sebelum check-in';
  END IF;
  IF already_paid > selected_transaction.price_snapshot THEN
    RAISE EXCEPTION 'Total pembayaran melebihi tagihan transaksi';
  END IF;

  -- Lock the physical room before checking intervals. This serializes two
  -- operators attempting to check in the same room.
  PERFORM 1
  FROM public.rooms r
  WHERE r.id = selected_transaction.room_id
    AND r.active
    AND r.status = 'ready'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak tersedia'; END IF;

  -- A current stay or a following booking may not overlap the actual stay
  -- that this check-in would create.
  IF EXISTS (
    SELECT 1
    FROM public.transactions tr
    WHERE tr.room_id = selected_transaction.room_id
      AND tr.id <> selected_transaction.id
      AND (
        (tr.status = 'booking'
          AND tr.scheduled_check_in IS NOT NULL
          AND tr.scheduled_check_out IS NOT NULL
          AND tr.scheduled_check_in < actual_ends_at
          AND tr.scheduled_check_out > actual_started_at)
        OR
        (tr.status = 'check_in'
          AND tr.started_at IS NOT NULL
          AND tr.ends_at IS NOT NULL
          AND tr.started_at < actual_ends_at
          AND tr.ends_at > actual_started_at)
      )
  ) THEN
    RAISE EXCEPTION 'Jadwal kamar bentrok dengan transaksi lain';
  END IF;

  UPDATE public.rooms
  SET status = 'occupied'
  WHERE id = selected_transaction.room_id
    AND status = 'ready'
    AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak tersedia'; END IF;

  UPDATE public.transactions
  SET status = 'check_in',
      started_at = actual_started_at,
      ends_at = actual_ends_at
  WHERE id = selected_transaction.id
    AND status = 'booking';
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking sudah diproses oleh operator lain'; END IF;

  RETURN selected_transaction.transaction_number;
END;
$function$


DO $p24_postcheck$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid='public.check_in_booking(uuid)'::regprocedure
      AND prosecdef
      AND prosrc LIKE '%THEN selected_transaction.scheduled_check_out%'
      AND prosrc LIKE '%selected_package.duration_minutes = 1440%'
  ) THEN
    RAISE EXCEPTION 'P24 Booking scheduled checkout patch validation failed';
  END IF;
END $p24_postcheck$;
COMMIT;
