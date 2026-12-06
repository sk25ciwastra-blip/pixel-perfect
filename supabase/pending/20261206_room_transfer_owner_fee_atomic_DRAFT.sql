-- DRAFT / RELEASE GATE: not approved for LIVE. Validate against actual STAGING schema
-- and test in disposable PostgreSQL before running. Owner rules 6 Dec 2026.
--
-- This is intentionally a NEW RPC; it does not silently change the legacy
-- reassign_booking_room(uuid,uuid,text,text) used for same-type free BOOKING.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regprocedure('public.transfer_room_with_charge(uuid,uuid,text,text,numeric,jsonb,uuid,uuid)') IS NOT NULL
  THEN RAISE EXCEPTION 'transfer_room_with_charge already exists: reconcile schema first'; END IF;
  IF to_regprocedure('public.finance_is_booking_operator(uuid)') IS NULL
    OR to_regprocedure('public.finance_is_owner_or_supervisor(uuid)') IS NULL
    OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
    OR to_regprocedure('public.finance_commission_at(timestamp with time zone)') IS NULL
  THEN RAISE EXCEPTION 'Finance auth/commission RPC prerequisites are missing'; END IF;
  IF to_regclass('public.package_room_type_prices') IS NULL
    OR to_regclass('public.finance_cash_sessions') IS NULL
    OR to_regclass('public.finance_charge_events') IS NULL
  THEN RAISE EXCEPTION 'Price grid, sessions or finance ledger are unavailable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.finance_charge_events'::regclass
      AND conname = 'finance_charge_events_kind_check'
      AND pg_get_constraintdef(oid) LIKE '%extend%'
      AND pg_get_constraintdef(oid) LIKE '%overtime%'
  ) THEN RAISE EXCEPTION 'Charge kind constraint drift — review STAGING before applying'; END IF;
END $preflight$;

-- Preserve Extend/Overtime while enabling a separately auditable transfer charge.
ALTER TABLE public.finance_charge_events DROP CONSTRAINT finance_charge_events_kind_check;
ALTER TABLE public.finance_charge_events ADD CONSTRAINT finance_charge_events_kind_check
  CHECK (kind IN ('extend','overtime','room_transfer','extra_guest'));

CREATE TABLE public.room_transfer_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_idempotency_key uuid NOT NULL UNIQUE,
  transaction_id uuid NOT NULL REFERENCES public.transactions(id),
  transaction_number text NOT NULL,
  source_room_id uuid NOT NULL REFERENCES public.rooms(id),
  target_room_id uuid NOT NULL REFERENCES public.rooms(id),
  transfer_status text NOT NULL CHECK (transfer_status IN ('booking','check_in')),
  source_group text NOT NULL,
  target_group text NOT NULL,
  source_rate numeric(12,2) NOT NULL CHECK (source_rate > 0),
  target_rate numeric(12,2) NOT NULL CHECK (target_rate > 0),
  administration_fee numeric(12,2) NOT NULL CHECK (administration_fee >= 0),
  price_difference numeric(12,2) NOT NULL CHECK (price_difference >= 0),
  charge_amount numeric(12,2) NOT NULL CHECK (charge_amount >= 0),
  invoice_before numeric(12,2) NOT NULL CHECK (invoice_before >= 0),
  invoice_after numeric(12,2) NOT NULL CHECK (invoice_after >= invoice_before),
  charge_event_id uuid REFERENCES public.finance_charge_events(id),
  payment_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(payment_ids) = 'array'),
  payment_request jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(payment_request) = 'array'),
  cash_session_id uuid REFERENCES public.finance_cash_sessions(id),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 500),
  processed_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_room_id <> target_room_id),
  CHECK (charge_amount = administration_fee + price_difference)
);
CREATE INDEX room_transfer_events_transaction_idx
  ON public.room_transfer_events(transaction_id, created_at DESC);
ALTER TABLE public.room_transfer_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_transfer_events FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.room_transfer_events FROM authenticated;
GRANT SELECT ON public.room_transfer_events TO authenticated;
CREATE POLICY room_transfer_events_staff_read ON public.room_transfer_events
  FOR SELECT TO authenticated USING (public.finance_is_booking_operator(auth.uid()));

CREATE FUNCTION public.transfer_room_with_charge(
  _transaction_id uuid,
  _target_room_id uuid,
  _confirmation text,
  _reason text,
  _expected_charge numeric,
  _payments jsonb,
  _session_id uuid,
  _request_idempotency_key uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $transfer$
DECLARE
  actor uuid := auth.uid();
  booked public.transactions%ROWTYPE;
  from_room public.rooms%ROWTYPE;
  to_room public.rooms%ROWTYPE;
  loop_room public.rooms%ROWTYPE;
  existing public.room_transfer_events%ROWTYPE;
  original_group text;
  target_group text;
  original_rate numeric(12,2);
  target_rate numeric(12,2);
  group_from int;
  group_to int;
  admin_fee numeric(12,2);
  rate_delta numeric(12,2) := 0;
  due numeric(12,2);
  price_before numeric(12,2);
  comparison_start timestamptz;
  comparison_end timestamptz;
  possible_end timestamptz;
  time_mode text;
  duration_minutes int;
  event_id uuid;
  payment_id uuid;
  payment_ids uuid[] := ARRAY[]::uuid[];
  payment_total numeric(12,2);
  component record;
  commission_mode text;
  commission_rate numeric;
  per_room_amount numeric;
  rounding_rule text;
  lock_count int := 0;
BEGIN
  IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Operator tidak berwenang pindah kamar'; END IF;
  IF _transaction_id IS NULL OR _target_room_id IS NULL OR _request_idempotency_key IS NULL
  THEN RAISE EXCEPTION 'Data pemindahan belum lengkap'; END IF;
  IF _reason IS NULL OR length(btrim(_reason)) NOT BETWEEN 10 AND 500
  THEN RAISE EXCEPTION 'Alasan pemindahan wajib 10 sampai 500 karakter'; END IF;

  -- Transaction lock serializes retries, ordinary check-in/checkout and moves.
  SELECT * INTO booked FROM public.transactions WHERE id = _transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;
  IF booked.transaction_number IS DISTINCT FROM _confirmation
  THEN RAISE EXCEPTION 'Konfirmasi nomor transaksi tidak sesuai'; END IF;

  -- Successful retry is read-only; do not charge twice or move a second time.
  SELECT * INTO existing FROM public.room_transfer_events
   WHERE request_idempotency_key = _request_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF existing.transaction_id <> _transaction_id
      OR existing.target_room_id <> _target_room_id
      OR existing.processed_by <> actor OR existing.reason <> btrim(_reason)
      OR existing.charge_amount IS DISTINCT FROM _expected_charge
      OR existing.cash_session_id IS DISTINCT FROM _session_id
      OR existing.payment_request IS DISTINCT FROM COALESCE(_payments,'[]'::jsonb)
    THEN RAISE EXCEPTION 'Idempotency key sudah digunakan dengan permintaan berbeda'; END IF;
    RETURN jsonb_build_object(
      'transaction_number', existing.transaction_number,
      'charge', existing.charge_amount, 'payment_ids', existing.payment_ids,
      'room_transfer_id', existing.id, 'replayed', true
    );
  END IF;

  IF booked.status NOT IN ('booking', 'check_in') OR booked.checked_out_at IS NOT NULL
  THEN RAISE EXCEPTION 'Pindah kamar hanya untuk Booking dan tamu sedang menginap'; END IF;
  IF booked.room_id = _target_room_id THEN
    RAISE EXCEPTION 'Kamar tujuan sama dengan kamar asal'; END IF;
  IF booked.price_snapshot IS NULL OR booked.price_snapshot < 0 OR booked.package_id IS NULL
    OR booked.day_mode NOT IN ('weekday','weekend')
  THEN RAISE EXCEPTION 'Tarif dan paket transaksi belum valid'; END IF;

  FOR loop_room IN
    SELECT * FROM public.rooms
    WHERE id IN (booked.room_id, _target_room_id) ORDER BY id FOR UPDATE
  LOOP
    lock_count := lock_count + 1;
    IF loop_room.id = booked.room_id THEN from_room := loop_room; END IF;
    IF loop_room.id = _target_room_id THEN to_room := loop_room; END IF;
  END LOOP;
  IF lock_count <> 2 OR from_room.id IS NULL OR to_room.id IS NULL
  THEN RAISE EXCEPTION 'Kamar asal atau tujuan tidak ditemukan'; END IF;
  IF from_room.active IS DISTINCT FROM true OR to_room.active IS DISTINCT FROM true
    OR to_room.status <> 'ready'
  THEN RAISE EXCEPTION 'Kamar tujuan wajib aktif dan READY'; END IF;

  IF booked.status = 'booking' THEN
    IF booked.started_at IS NOT NULL
      OR booked.scheduled_check_in IS NULL OR booked.scheduled_check_out IS NULL
      OR booked.scheduled_check_out <= booked.scheduled_check_in
      OR clock_timestamp() >= booked.scheduled_check_out
    THEN RAISE EXCEPTION 'Jadwal Booking tidak valid atau sudah berakhir'; END IF;
    comparison_start := booked.scheduled_check_in;
    comparison_end := booked.scheduled_check_out;

    SELECT p.time_mode, p.duration_minutes INTO time_mode, duration_minutes
    FROM public.packages p WHERE p.id = booked.package_id AND p.active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket Booking tidak tersedia'; END IF;
    IF time_mode = 'duration' THEN
      IF duration_minutes IS NULL OR duration_minutes <= 0
      THEN RAISE EXCEPTION 'Durasi paket tidak valid'; END IF;
      possible_end := GREATEST(booked.scheduled_check_in,clock_timestamp())
         + make_interval(mins => duration_minutes);
      comparison_end := GREATEST(comparison_end,possible_end);
    END IF;
  ELSE
    IF from_room.status <> 'occupied' OR booked.started_at IS NULL
      OR booked.ends_at IS NULL OR booked.ends_at <= clock_timestamp()
    THEN RAISE EXCEPTION 'Pemindahan hanya dapat dilakukan saat menginap aktif'; END IF;
    comparison_start := clock_timestamp();
    comparison_end := booked.ends_at;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.transactions other
    WHERE other.room_id = _target_room_id AND other.id <> booked.id
      AND (other.status = 'check_in'
        OR (other.status = 'booking' AND (
          other.scheduled_check_in IS NULL OR other.scheduled_check_out IS NULL
          OR other.scheduled_check_out <= other.scheduled_check_in
          OR (other.scheduled_check_in < comparison_end
            AND other.scheduled_check_out > comparison_start)
        ))
      )
  ) THEN RAISE EXCEPTION 'Kamar tujuan memiliki Booking atau hunian berbenturan'; END IF;

  SELECT rt.pricing_group INTO original_group FROM public.room_types rt
    WHERE rt.id = from_room.room_type_id AND rt.active;
  SELECT rt.pricing_group INTO target_group FROM public.room_types rt
    WHERE rt.id = to_room.room_type_id AND rt.active;
  group_from := CASE original_group WHEN 'standard' THEN 1 WHEN 'superior' THEN 2 WHEN 'deluxe' THEN 3 END;
  group_to := CASE target_group WHEN 'standard' THEN 1 WHEN 'superior' THEN 2 WHEN 'deluxe' THEN 3 END;
  IF group_from IS NULL OR group_to IS NULL THEN
    RAISE EXCEPTION 'Jenis kamar tidak memiliki kelompok tarif resmi'; END IF;

  SELECT CASE booked.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END
    INTO original_rate FROM public.package_room_type_prices pr
   WHERE pr.package_id = booked.package_id AND pr.pricing_group = original_group;
  SELECT CASE booked.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END
    INTO target_rate FROM public.package_room_type_prices pr
   WHERE pr.package_id = booked.package_id AND pr.pricing_group = target_group;
  IF original_rate IS NULL OR target_rate IS NULL OR original_rate <= 0 OR target_rate <= 0
  THEN RAISE EXCEPTION 'Tarif resmi untuk perpindahan tidak tersedia'; END IF;

  admin_fee := CASE WHEN booked.status='check_in' THEN 15000
                    WHEN group_to > group_from THEN 10000 ELSE 0 END;
  rate_delta := CASE WHEN group_to > group_from
                     THEN GREATEST(target_rate-original_rate,0) ELSE 0 END;
  due := admin_fee + rate_delta;
  IF _expected_charge IS NULL OR _expected_charge <> due
  THEN RAISE EXCEPTION 'Total biaya telah berubah. Muat ulang rincian sebelum konfirmasi'; END IF;

  IF due > 0 THEN
    IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib dipilih'; END IF;
    -- Owner/Supervisor may record a payment into the receptionist's OPEN
    -- cash session. Keep the real actor in payments.recorded_by and audit.
    PERFORM 1 FROM public.finance_cash_sessions s
      WHERE s.id = _session_id AND s.status = 'OPEN'
        AND (s.opened_by = actor OR public.finance_is_owner_or_supervisor(actor))
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas operator tidak aktif'; END IF;
    IF jsonb_typeof(_payments) IS DISTINCT FROM 'array'
      OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2
    THEN RAISE EXCEPTION 'Bayar biaya pindah kamar dengan satu atau dua metode'; END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_to_recordset(_payments)
        AS p(method text, amount numeric, idempotency_key uuid)
      WHERE p.method IS NULL OR p.method NOT IN ('Cash','QRIS','Transfer')
        OR p.amount IS NULL OR p.amount <= 0 OR p.amount <> trunc(p.amount)
        OR p.idempotency_key IS NULL
    ) THEN RAISE EXCEPTION 'Data metode atau nominal pembayaran tidak valid'; END IF;
    IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments)
          AS p(method text, amount numeric, idempotency_key uuid)) <> jsonb_array_length(_payments)
       OR (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments)
          AS p(method text, amount numeric, idempotency_key uuid)) <> jsonb_array_length(_payments)
    THEN RAISE EXCEPTION 'Metode dan idempotency key pembayaran harus berbeda'; END IF;
    SELECT sum(p.amount) INTO payment_total FROM jsonb_to_recordset(_payments)
      AS p(method text, amount numeric, idempotency_key uuid);
    IF payment_total IS DISTINCT FROM due THEN
      RAISE EXCEPTION 'Total pembayaran harus tepat sama dengan biaya pemindahan'; END IF;
  ELSE
    IF _payments IS NOT NULL AND _payments <> '[]'::jsonb
    THEN RAISE EXCEPTION 'Perpindahan gratis tidak boleh mencatat pembayaran'; END IF;
  END IF;

  price_before := booked.price_snapshot;
  UPDATE public.transactions
    SET room_id = to_room.id, price_snapshot = booked.price_snapshot + due
    WHERE id=booked.id AND room_id=from_room.id AND status=booked.status;
  IF NOT FOUND THEN RAISE EXCEPTION 'Status transaksi berubah selama pemindahan'; END IF;

  IF booked.status='check_in' THEN
    UPDATE public.rooms SET status='dirty' WHERE id=from_room.id AND status='occupied';
    IF NOT FOUND THEN RAISE EXCEPTION 'Kamar asal tidak lagi ditempati'; END IF;
    UPDATE public.rooms SET status='occupied' WHERE id=to_room.id AND status='ready';
    IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tujuan tidak lagi READY'; END IF;
  END IF;

  IF due > 0 THEN
    commission_mode := booked.commission_mode_snapshot;
    commission_rate := booked.commission_rate_snapshot;
    rounding_rule := booked.commission_rounding_snapshot;
    IF commission_mode IS NULL THEN
      SELECT c.mode, c.rate, c.per_room_amount, c.rounding_rule
        INTO commission_mode, commission_rate, per_room_amount, rounding_rule
      FROM public.finance_commission_at(booked.created_at) c;
    END IF;
    -- A per-room commission is issued once for the stay, not again per move.
    IF commission_mode = 'PER_ROOM' THEN commission_mode := 'OFF'; END IF;
    IF commission_mode IS NULL OR commission_mode NOT IN ('OFF','PERCENTAGE','PER_ROOM')
    THEN commission_mode := 'OFF'; END IF;
    INSERT INTO public.finance_charge_events(
      idempotency_key, transaction_id, kind, amount, processed_by,
      commission_mode, commission_rate, commission_per_room_amount,
      commission_rounding, commission_recipient
    ) VALUES(
      _request_idempotency_key, booked.id, 'room_transfer', due, actor,
      commission_mode, COALESCE(commission_rate,0), 0,
      COALESCE(rounding_rule,'FLOOR_RP1000'),
      CASE WHEN commission_mode='PERCENTAGE' THEN actor ELSE NULL END
    ) RETURNING id INTO event_id;

    FOR component IN SELECT p.method,p.amount,p.idempotency_key
      FROM jsonb_to_recordset(_payments)
        AS p(method text, amount numeric, idempotency_key uuid)
    LOOP
      INSERT INTO public.payments(
        transaction_id,amount,method,kind,recorded_by,
        idempotency_key,cash_session_id,charge_event_id
      ) VALUES(
        booked.id,component.amount,component.method,'payment',actor,
        component.idempotency_key,_session_id,event_id
      ) RETURNING id INTO payment_id;
      payment_ids := array_append(payment_ids,payment_id);
    END LOOP;
  END IF;

  INSERT INTO public.room_transfer_events(
    request_idempotency_key,transaction_id,transaction_number,
    source_room_id,target_room_id,transfer_status,source_group,target_group,
    source_rate,target_rate,administration_fee,price_difference,charge_amount,
    invoice_before,invoice_after,charge_event_id,payment_ids,payment_request,cash_session_id,
    reason,processed_by
  ) VALUES(
    _request_idempotency_key,booked.id,booked.transaction_number,
    from_room.id,to_room.id,booked.status,original_group,target_group,
    original_rate,target_rate,admin_fee,rate_delta,due,
    price_before,price_before+due,event_id,to_jsonb(payment_ids),COALESCE(_payments,'[]'::jsonb),_session_id,
    btrim(_reason),actor
  );

  INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
  VALUES(actor, CASE WHEN booked.status='booking' THEN 'booking_room_transfer'
                     ELSE 'stay_room_transfer' END,
    'transaction',booked.id,
    'Pindah kamar '||booked.transaction_number||' dari '||from_room.room_number
      ||' ('||original_group||') ke '||to_room.room_number||' ('||target_group||')'
      ||'. Administrasi Rp'||admin_fee::text||', selisih Rp'||rate_delta::text
      ||', tambahan Rp'||due::text||'; tanpa refund. Alasan: '||btrim(_reason)
  );

  RETURN jsonb_build_object(
    'transaction_number', booked.transaction_number,
    'charge', due,'administration_fee',admin_fee,'price_difference',rate_delta,
    'room_transfer_id',(SELECT e.id FROM public.room_transfer_events e
       WHERE e.request_idempotency_key=_request_idempotency_key),
    'payment_ids',to_jsonb(payment_ids),'replayed',false
  );
END
$transfer$;

REVOKE ALL ON FUNCTION public.transfer_room_with_charge(uuid,uuid,text,text,numeric,jsonb,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.transfer_room_with_charge(uuid,uuid,text,text,numeric,jsonb,uuid,uuid) TO authenticated;
COMMIT;
