-- Booking Room Transfer (same room type only) — 3 Dec 2026
-- Authoritative atomic mutation, NOT a client-side room_id update.
-- No changes to payment, DP, commission, package, schedule or price snapshot.
-- Applies to an un-checked-in active Booking before scheduled checkout.
-- Training roles are explicitly excluded; operator must confirm TRX and reason.
BEGIN;
DO $preflight$
BEGIN
  IF to_regprocedure('public.reassign_booking_room(uuid,uuid,text,text)') IS NOT NULL
  THEN RAISE EXCEPTION 'reassign_booking_room already exists; reconcile schema before rerunning'; END IF;
  IF to_regprocedure('public.finance_is_booking_operator(uuid)') IS NULL
     OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
  THEN RAISE EXCEPTION 'Operator authorization functions are missing'; END IF;
END
$preflight$;

CREATE FUNCTION public.reassign_booking_room(
  _transaction_id uuid,
  _target_room_id uuid,
  _confirmation text,
  _reason text
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $booking_transfer$
DECLARE
  actor uuid := auth.uid();
  booked public.transactions%ROWTYPE;
  source_room public.rooms%ROWTYPE;
  destination public.rooms%ROWTYPE;
  item public.rooms%ROWTYPE;
  room_locks integer := 0;
  possible_end timestamptz;
  comparison_end timestamptz;
  package_mode text;
  package_minutes integer;
  paid numeric;
BEGIN
  IF actor IS NULL
     OR NOT public.finance_is_booking_operator(actor)
     OR public.finance_training_is_restricted(actor) THEN
    RAISE EXCEPTION 'Akses pindah kamar Booking ditolak';
  END IF;
  IF _target_room_id IS NULL THEN RAISE EXCEPTION 'Pilih kamar tujuan'; END IF;
  IF _reason IS NULL OR length(btrim(_reason)) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'Alasan pemindahan wajib 10 sampai 500 karakter';
  END IF;

  SELECT * INTO booked FROM public.transactions
  WHERE id = _transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking tidak ditemukan'; END IF;
  IF _confirmation IS DISTINCT FROM booked.transaction_number THEN
    RAISE EXCEPTION 'Konfirmasi nomor transaksi tidak sesuai';
  END IF;
  IF booked.status <> 'booking'
     OR booked.started_at IS NOT NULL
     OR booked.checked_out_at IS NOT NULL THEN
    RAISE EXCEPTION 'Hanya Booking yang belum Check-in boleh dipindahkan';
  END IF;
  IF booked.scheduled_check_in IS NULL OR booked.scheduled_check_out IS NULL
    OR booked.scheduled_check_out <= booked.scheduled_check_in
    OR clock_timestamp() >= booked.scheduled_check_out THEN
    RAISE EXCEPTION 'Booking tidak memiliki jadwal aktif yang valid';
  END IF;
  IF booked.room_id = _target_room_id THEN
    RAISE EXCEPTION 'Kamar tujuan sama dengan kamar Booking saat ini';
  END IF;
  IF booked.price_snapshot IS NULL OR booked.package_id IS NULL THEN
    RAISE EXCEPTION 'Harga atau paket Booking belum valid';
  END IF;

  -- Both rooms are locked in stable order, serializing with Check-in and
  -- reservation creation that lock the same physical room.
  FOR item IN
    SELECT * FROM public.rooms
    WHERE id IN (booked.room_id, _target_room_id)
    ORDER BY id FOR UPDATE
  LOOP
    room_locks := room_locks + 1;
    IF item.id = booked.room_id THEN source_room := item; END IF;
    IF item.id = _target_room_id THEN destination := item; END IF;
  END LOOP;
  IF room_locks <> 2 OR source_room.id IS NULL OR destination.id IS NULL THEN
    RAISE EXCEPTION 'Kamar awal atau kamar tujuan tidak ditemukan';
  END IF;
  IF source_room.active IS DISTINCT FROM true OR destination.active IS DISTINCT FROM true
    OR destination.status <> 'ready' THEN
    RAISE EXCEPTION 'Kamar tujuan harus aktif dan berstatus READY';
  END IF;
  IF source_room.room_type_id IS DISTINCT FROM destination.room_type_id THEN
    RAISE EXCEPTION 'Pindah kamar hanya diizinkan ke tipe kamar yang sama';
  END IF;

  -- A late P12/P24 check-in may end after the original scheduled checkout;
  -- conservatively detect future booking conflicts for that potential stay.
  SELECT p.time_mode,p.duration_minutes INTO package_mode,package_minutes
  FROM public.packages p WHERE p.id = booked.package_id AND p.active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paket Booking sudah tidak tersedia'; END IF;
  possible_end := booked.scheduled_check_out;
  IF package_mode = 'duration' THEN
    IF package_minutes IS NULL OR package_minutes <= 0 THEN
      RAISE EXCEPTION 'Durasi paket Booking tidak valid';
    END IF;
    possible_end := GREATEST(booked.scheduled_check_in,clock_timestamp())
      + make_interval(mins => package_minutes);
  END IF;
  comparison_end := GREATEST(booked.scheduled_check_out,possible_end);

  IF EXISTS (
    SELECT 1 FROM public.transactions other
    WHERE other.room_id = _target_room_id
      AND other.id <> booked.id
      AND (
        -- Occupied room is never safe, even if old end_at is in the past.
        other.status = 'check_in'
        OR (
          other.status = 'booking' AND
          (
            other.scheduled_check_in IS NULL OR other.scheduled_check_out IS NULL
            OR (other.scheduled_check_in < comparison_end
                AND other.scheduled_check_out > booked.scheduled_check_in)
          )
        )
      )
  ) THEN
    RAISE EXCEPTION 'Kamar tujuan memiliki Booking atau hunian yang berbenturan';
  END IF;

  SELECT COALESCE(sum(amount),0) INTO paid
  FROM public.payments WHERE transaction_id = booked.id;

  UPDATE public.transactions
  SET room_id = destination.id
  WHERE id = booked.id
    AND status = 'booking'
    AND room_id = source_room.id
    AND started_at IS NULL
    AND checked_out_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking berubah selama proses pemindahan'; END IF;

  INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
  VALUES(actor,'booking_room_reassigned','transaction',booked.id,
    'Booking '||booked.transaction_number||' dipindah dari kamar '
    ||source_room.room_number||' ke kamar '||destination.room_number
    ||' (tipe tetap sama). Alasan: '||btrim(_reason)
    ||'. Harga/DP/jadwal tidak diubah; total pembayaran sebelum pemindahan Rp '
    ||paid::text||'.'
  );
  RETURN booked.transaction_number;
END
$booking_transfer$;

REVOKE ALL ON FUNCTION public.reassign_booking_room(uuid,uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reassign_booking_room(uuid,uuid,text,text) FROM anon;
GRANT EXECUTE ON FUNCTION public.reassign_booking_room(uuid,uuid,text,text) TO authenticated;
COMMIT;
