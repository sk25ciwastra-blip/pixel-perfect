-- Baturaden 25 Homestay | LIVE atomic release candidate | 6 Dec 2026
-- DRAFT / NOT AUTHORIZED FOR DIRECT EXECUTION
--
-- This bundle is the only supported atomic installation order after Owner
-- release approval: Pindah Kamar (#341) + Tambah Tamu (#342) + LIVE-specific
-- Checkout and immutable POS58 receipt compatibility.
-- NEVER substitute the STAGING-only checkout or receipt patches on LIVE.
-- Requires a current recoverable LIVE backup, finance reviewer sign-off,
-- verified browser UAT, approved frontend build and feature-flag plan.
-- No writes to current transactions, payments, receipts, or employees are made
-- by the migrations; new ledgers/RPCs and guarded existing function revisions.
-- If a guard fails, all statements must roll back together.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='120s';

DO $live_bundle_preflight$
BEGIN
  IF md5(pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))
      <> '90782a845faf74148158f54f17a74cd6'
    OR md5(pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure))
      <> '0ac819a59fbe140957e3854540ee1779'
  THEN RAISE EXCEPTION 'LIVE baseline changed: stop before any DDL'; END IF;
  IF to_regprocedure('public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid)') IS NOT NULL
    OR to_regprocedure('public.transfer_room_with_charge(uuid,uuid,text,text,numeric,jsonb,uuid,uuid)') IS NOT NULL
    OR to_regclass('public.room_transfer_events') IS NOT NULL
    OR to_regclass('public.transaction_extra_guest_events') IS NOT NULL
  THEN RAISE EXCEPTION 'Feature objects already exist: reconcile before deployment'; END IF;
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'LIVE receipt privileges drifted'; END IF;
END $live_bundle_preflight$;

-- ========== 1 / ROOM TRANSFER ==========
-- DRAFT / RELEASE GATE: not approved for LIVE. Validate against actual STAGING schema
-- and test in disposable PostgreSQL before running. Owner rules 6 Dec 2026.
--
-- This is intentionally a NEW RPC; it does not silently change the legacy
-- reassign_booking_room(uuid,uuid,text,text) used for same-type free BOOKING.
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


-- ========== 2 / EXTRA GUEST ==========
-- DRAFT: Add guests after booking/check-in, without creating a second reservation.
-- No automatic LIVE activation. Owner rule: two included, +Rp50.000 per extra.
-- Coordinate finance_charge_events.kind with PR #341 before deploying either.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $gate$
BEGIN
 IF to_regprocedure('public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'add_extra_guests exists; reconcile before applying'; END IF;
 IF to_regclass('public.transaction_extra_guest_events') IS NOT NULL
 THEN RAISE EXCEPTION 'transaction_extra_guest_events exists; reconcile before applying'; END IF;
 IF to_regprocedure('public.finance_is_booking_operator(uuid)') IS NULL
   OR to_regprocedure('public.finance_is_owner_or_supervisor(uuid)') IS NULL
   OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
   OR to_regprocedure('public.finance_commission_at(timestamptz)') IS NULL
 THEN RAISE EXCEPTION 'Finance authentication/commission prerequisites missing'; END IF;
 IF NOT EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conrelid='public.finance_charge_events'::regclass
   AND conname='finance_charge_events_kind_check'
   AND pg_get_constraintdef(oid) LIKE '%extend%'
   AND pg_get_constraintdef(oid) LIKE '%overtime%'
 ) THEN RAISE EXCEPTION 'Finance charge kind schema drift'; END IF;
END $gate$;

-- Bring STAGING's older transaction schema into parity with the existing
-- operational model. Existing LIVE columns and values are left unchanged.
ALTER TABLE public.transactions
 ADD COLUMN IF NOT EXISTS guest_count integer NOT NULL DEFAULT 2,
 ADD COLUMN IF NOT EXISTS extra_guest_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS extra_guest_unit_price numeric(12,2) NOT NULL DEFAULT 50000,
 ADD COLUMN IF NOT EXISTS extra_guest_charge numeric(12,2) NOT NULL DEFAULT 0;
DO $cols$
BEGIN
 IF EXISTS (
   SELECT 1 FROM information_schema.columns
   WHERE table_schema='public' AND table_name='transactions'
     AND column_name IN ('guest_count','extra_guest_count','extra_guest_unit_price','extra_guest_charge')
   GROUP BY table_schema,table_name
   HAVING count(*) <> 4
 ) THEN RAISE EXCEPTION 'Transaction guest count columns incomplete'; END IF;
 IF (SELECT count(*) FROM information_schema.columns
    WHERE table_schema='public' AND table_name='transactions'
     AND column_name IN ('guest_count','extra_guest_count','extra_guest_unit_price','extra_guest_charge')) <> 4
 THEN RAISE EXCEPTION 'Transaction guest count columns absent'; END IF;
END $cols$;

-- Explicitly preserve both the room-transfer and extra-guest type in any
-- future deployment order. Do not break historical Extend or Overtime.
ALTER TABLE public.finance_charge_events
 DROP CONSTRAINT finance_charge_events_kind_check;
ALTER TABLE public.finance_charge_events
 ADD CONSTRAINT finance_charge_events_kind_check
 CHECK (kind IN ('extend','overtime','room_transfer','extra_guest'));

CREATE TABLE public.transaction_extra_guest_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 idempotency_key uuid NOT NULL UNIQUE,
 transaction_id uuid NOT NULL REFERENCES public.transactions(id),
 transaction_number text NOT NULL,
 previous_guest_count integer NOT NULL CHECK (previous_guest_count >= 1),
 added_count integer NOT NULL CHECK (added_count > 0),
 current_guest_count integer NOT NULL CHECK (current_guest_count <= 20),
 previous_paid_extra_count integer NOT NULL CHECK (previous_paid_extra_count >= 0),
 current_paid_extra_count integer NOT NULL CHECK (current_paid_extra_count >= previous_paid_extra_count),
 charge_amount numeric(12,2) NOT NULL CHECK (charge_amount >= 0),
 expected_amount numeric(12,2) NOT NULL,
 payment_request jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(payment_request)='array'),
 payment_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(payment_ids)='array'),
 charge_event_id uuid REFERENCES public.finance_charge_events(id),
 cash_session_id uuid REFERENCES public.finance_cash_sessions(id),
 processed_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT extra_guest_event_count_check CHECK (current_guest_count=previous_guest_count+added_count)
);
CREATE INDEX transaction_extra_guest_events_trx_idx
 ON public.transaction_extra_guest_events(transaction_id, created_at DESC);
ALTER TABLE public.transaction_extra_guest_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transaction_extra_guest_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.transaction_extra_guest_events TO authenticated;
CREATE POLICY extra_guest_event_operator_read ON public.transaction_extra_guest_events
 FOR SELECT TO authenticated USING (
   public.finance_is_booking_operator(auth.uid())
   AND NOT public.finance_training_is_restricted(auth.uid())
 );

CREATE FUNCTION public.add_extra_guests(
  _transaction_id uuid,
  _expected_guest_count integer,
  _add_count integer,
  _expected_amount numeric,
  _payments jsonb,
  _session_id uuid,
  _idempotency_key uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $extra_guest$
DECLARE
 actor uuid := auth.uid();
 tx public.transactions%ROWTYPE;
 earlier public.transaction_extra_guest_events%ROWTYPE;
 cash_session public.finance_cash_sessions%ROWTYPE;
 new_guest_count integer;
 old_paid_count integer;
 new_paid_count integer;
 additional_paid_count integer;
 due numeric(12,2);
 payments_total numeric(12,2);
 payment_owner uuid;
 component record;
 payment_id uuid;
 payment_ids uuid[] := ARRAY[]::uuid[];
 charge_event uuid;
 commission_mode text;
 commission_rate numeric;
 commission_per_room_amount numeric;
 commission_rounding text;
BEGIN
 IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
  OR public.finance_training_is_restricted(actor)
 THEN RAISE EXCEPTION 'Akses Tambah Tamu ditolak'; END IF;
 IF _transaction_id IS NULL OR _idempotency_key IS NULL
 THEN RAISE EXCEPTION 'ID transaksi dan permintaan wajib diisi'; END IF;

 -- Serializes two staff/rapid retries against the same transaction.
 SELECT * INTO tx FROM public.transactions t WHERE t.id=_transaction_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;

 SELECT * INTO earlier FROM public.transaction_extra_guest_events e
  WHERE e.idempotency_key=_idempotency_key FOR UPDATE;
 IF FOUND THEN
   IF earlier.transaction_id <> tx.id
    OR earlier.processed_by <> actor
    OR earlier.previous_guest_count IS DISTINCT FROM _expected_guest_count
    OR earlier.added_count IS DISTINCT FROM _add_count
    OR earlier.expected_amount IS DISTINCT FROM _expected_amount
    OR earlier.cash_session_id IS DISTINCT FROM _session_id
    OR earlier.payment_request IS DISTINCT FROM COALESCE(_payments,'[]'::jsonb)
   THEN RAISE EXCEPTION 'Kunci permintaan Tambah Tamu digunakan untuk rincian berbeda'; END IF;
   RETURN jsonb_build_object(
    'id',earlier.id,'transaction_number',earlier.transaction_number,
    'guest_count',earlier.current_guest_count,'added_count',earlier.added_count,
    'charge',earlier.charge_amount,'payment_ids',earlier.payment_ids,
    'replayed',true
   );
 END IF;

 IF tx.status NOT IN ('booking','check_in') OR tx.checked_out_at IS NOT NULL
   OR to_jsonb(tx)->>'demo_archived_at' IS NOT NULL THEN
   RAISE EXCEPTION 'Tambah Tamu hanya untuk Booking atau Check-in aktif'; END IF;
 IF tx.status='booking' AND
    (tx.scheduled_check_out IS NULL OR tx.scheduled_check_out <= clock_timestamp())
 THEN RAISE EXCEPTION 'Booking sudah kedaluwarsa'; END IF;
 IF tx.price_snapshot IS NULL OR tx.price_snapshot < 0 THEN
  RAISE EXCEPTION 'Total harga transaksi belum valid'; END IF;
 IF _expected_guest_count IS NULL OR tx.guest_count IS DISTINCT FROM _expected_guest_count
 THEN RAISE EXCEPTION 'Jumlah tamu telah berubah; perbarui detail transaksi'; END IF;
 -- Reject partial or corrupted legacy guest billing snapshots.
 IF tx.extra_guest_count IS DISTINCT FROM GREATEST(tx.guest_count-2,0)
   OR tx.extra_guest_charge IS DISTINCT FROM GREATEST(tx.guest_count-2,0)*50000
   OR tx.extra_guest_unit_price IS DISTINCT FROM 50000
 THEN RAISE EXCEPTION 'Data biaya tamu sebelumnya tidak konsisten. Perlu audit Owner'; END IF;
 IF tx.guest_count NOT BETWEEN 1 AND 20 OR _add_count IS NULL OR _add_count <= 0
  OR tx.guest_count+_add_count > 20
 THEN RAISE EXCEPTION 'Jumlah tamu tambahan tidak valid'; END IF;

 new_guest_count := tx.guest_count + _add_count;
 old_paid_count := GREATEST(tx.guest_count-2,0);
 new_paid_count := GREATEST(new_guest_count-2,0);
 additional_paid_count := new_paid_count-old_paid_count;
 due := additional_paid_count*50000;
 IF _expected_amount IS NULL OR _expected_amount IS DISTINCT FROM due
 THEN RAISE EXCEPTION 'Harga penambahan tamu sudah berubah; muat ulang rincian'; END IF;

 IF due > 0 THEN
   IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib dipilih'; END IF;
   SELECT * INTO cash_session FROM public.finance_cash_sessions s
    WHERE s.id=_session_id AND s.status='OPEN' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas tidak aktif'; END IF;
   IF cash_session.opened_by <> actor
      AND NOT public.finance_is_owner_or_supervisor(actor)
   THEN RAISE EXCEPTION 'Tidak boleh mencatat uang ke sesi operator lain'; END IF;
   -- Preserve actual operator (recorded_by); session_id identifies the
   -- receptionist's cash drawer when Owner/Supervisor is assisting.
   payment_owner := actor;
   IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2
   THEN RAISE EXCEPTION 'Pilih satu atau dua metode pembayaran'; END IF;
   IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(_payments)
      AS p(method text,amount numeric,idempotency_key uuid)
    WHERE p.method IS NULL OR p.method NOT IN ('Cash','QRIS','Transfer')
      OR p.amount IS NULL OR p.amount<=0 OR p.amount<>trunc(p.amount)
      OR p.idempotency_key IS NULL
   ) THEN RAISE EXCEPTION 'Komponen pembayaran tidak valid'; END IF;
   IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments)
       AS p(method text,amount numeric,idempotency_key uuid)) <> jsonb_array_length(_payments)
      OR (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments)
       AS p(method text,amount numeric,idempotency_key uuid)) <> jsonb_array_length(_payments)
   THEN RAISE EXCEPTION 'Metode atau kunci pembayaran tidak boleh berulang'; END IF;
   SELECT SUM(p.amount) INTO payments_total FROM jsonb_to_recordset(_payments)
     AS p(method text,amount numeric,idempotency_key uuid);
   IF payments_total IS DISTINCT FROM due
   THEN RAISE EXCEPTION 'Pembayaran harus sama dengan biaya Tambah Tamu'; END IF;
 ELSE
   IF _session_id IS NOT NULL OR (_payments IS NOT NULL AND _payments <> '[]'::jsonb)
   THEN RAISE EXCEPTION 'Tambah Tamu gratis tidak boleh mencatat pembayaran'; END IF;
 END IF;

 UPDATE public.transactions SET
  guest_count=new_guest_count,
  extra_guest_count=new_paid_count,
  extra_guest_unit_price=50000,
  extra_guest_charge=COALESCE(tx.extra_guest_charge,0)+due,
  price_snapshot=tx.price_snapshot+due
 WHERE id=tx.id AND status=tx.status AND guest_count=tx.guest_count;
 IF NOT FOUND THEN RAISE EXCEPTION 'Data tamu berubah selama proses'; END IF;

 IF due > 0 THEN
   commission_mode := tx.commission_mode_snapshot;
   commission_rate := tx.commission_rate_snapshot;
   commission_rounding := tx.commission_rounding_snapshot;
   IF commission_mode IS NULL THEN
     SELECT c.mode,c.rate,c.per_room_amount,c.rounding_rule
       INTO commission_mode,commission_rate,commission_per_room_amount,commission_rounding
     FROM public.finance_commission_at(tx.created_at) c;
   END IF;
   IF commission_mode NOT IN ('PERCENTAGE','OFF','PER_ROOM') OR commission_mode IS NULL
   THEN commission_mode := 'OFF'; END IF;
   -- Never pay a second PER_ROOM commission for the same room stay.
   IF commission_mode = 'PER_ROOM' THEN commission_mode := 'OFF'; END IF;
   INSERT INTO public.finance_charge_events(
    idempotency_key,transaction_id,kind,amount,processed_by,
    commission_mode,commission_rate,commission_per_room_amount,
    commission_rounding,commission_recipient
   ) VALUES (
    _idempotency_key,tx.id,'extra_guest',due,actor,
    commission_mode,COALESCE(commission_rate,0),0,
    COALESCE(commission_rounding,'FLOOR_RP1000'),
    CASE WHEN commission_mode='PERCENTAGE' THEN payment_owner ELSE NULL END
   ) RETURNING id INTO charge_event;

   FOR component IN
    SELECT p.method,p.amount,p.idempotency_key FROM jsonb_to_recordset(_payments)
      AS p(method text,amount numeric,idempotency_key uuid)
   LOOP
     INSERT INTO public.payments(
       transaction_id,amount,method,kind,recorded_by,
       idempotency_key,cash_session_id,charge_event_id
     ) VALUES(
       tx.id,component.amount,component.method,'payment',payment_owner,
       component.idempotency_key,_session_id,charge_event
     ) RETURNING id INTO payment_id;
     payment_ids := array_append(payment_ids,payment_id);
   END LOOP;
 END IF;

 INSERT INTO public.transaction_extra_guest_events(
  idempotency_key,transaction_id,transaction_number,
  previous_guest_count,added_count,current_guest_count,
  previous_paid_extra_count,current_paid_extra_count,
  charge_amount,expected_amount,payment_request,payment_ids,
  charge_event_id,cash_session_id,processed_by
 ) VALUES (
  _idempotency_key,tx.id,tx.transaction_number,
  tx.guest_count,_add_count,new_guest_count,
  old_paid_count,new_paid_count,due,_expected_amount,
  COALESCE(_payments,'[]'::jsonb),to_jsonb(payment_ids),
  charge_event,_session_id,actor
 );

 INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
 VALUES(actor,'extra_guests_added','transaction',tx.id,
   'Tambah '||_add_count::text||' tamu pada '||tx.transaction_number
   ||' ('||tx.guest_count::text||' menjadi '||new_guest_count::text
   ||'). Biaya Rp'||due::text||'. Dicatat oleh operator.'
 );

 RETURN jsonb_build_object(
  'transaction_number',tx.transaction_number,'guest_count',new_guest_count,
  'added_count',_add_count,'charge',due,'payment_ids',to_jsonb(payment_ids),
  'replayed',false
 );
END
$extra_guest$;

REVOKE ALL ON FUNCTION public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid) TO authenticated;


-- ========== 3 / LIVE CHECKOUT AND POS58 ==========
-- DRAFT / LIVE-COMPATIBILITY GATE (6 Dec 2026).
-- For the audited Lovable LIVE schema ONLY, not the distinct Supabase STAGING baseline.
-- Never apply by itself: both room transfer and extra guest migrations must already
-- be installed, independently reviewed, and tested against a pre-deploy backup.
-- Existing immutable payment_receipts are never updated or deleted.
-- This patch does NOT install feature UI, publish the app or alter past financial rows.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $live_compat$
DECLARE
  checkout_sql text;
  receipt_sql text;
  rewritten text;
  searched text;
  replacement text;
BEGIN
  IF to_regclass('public.room_transfer_events') IS NULL
    OR to_regclass('public.transaction_extra_guest_events') IS NULL
    OR to_regclass('public.finance_charge_events') IS NULL
  THEN RAISE EXCEPTION 'Both guarded extra charge ledgers must be installed first'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid='public.finance_charge_events'::regclass
      AND conname='finance_charge_events_kind_check'
      AND pg_get_constraintdef(oid) LIKE '%room_transfer%'
      AND pg_get_constraintdef(oid) LIKE '%extra_guest%'
      AND pg_get_constraintdef(oid) LIKE '%extend%'
      AND pg_get_constraintdef(oid) LIKE '%overtime%'
  ) THEN RAISE EXCEPTION 'Finance charge kind prerequisites are missing'; END IF;

  SELECT pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure) INTO checkout_sql;
  IF md5(checkout_sql) <> '90782a845faf74148158f54f17a74cd6'
  THEN RAISE EXCEPTION 'LIVE Checkout baseline drift: stop and audit before deployment'; END IF;
  searched := 'FROM public.finance_charge_events c WHERE c.transaction_id=selected_transaction.id;';
  replacement := 'FROM public.finance_charge_events c WHERE c.transaction_id=selected_transaction.id'
     || E'\n' || '      AND c.kind IN (''extend'', ''overtime'');';
  IF length(checkout_sql)-length(replace(checkout_sql,searched,'')) <> length(searched)
  THEN RAISE EXCEPTION 'LIVE checkout source predicate drift'; END IF;
  EXECUTE replace(checkout_sql,searched,replacement);
  IF position('AND c.kind IN (''extend'', ''overtime'')' IN
     pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))=0
  THEN RAISE EXCEPTION 'LIVE Checkout compatibility postcondition failed'; END IF;

  SELECT pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) INTO receipt_sql;
  IF md5(receipt_sql) <> '0ac819a59fbe140957e3854540ee1779'
  THEN RAISE EXCEPTION 'LIVE POS58 baseline drift: stop and audit before deployment'; END IF;
  -- Preserve LIVE's previously existing direct EXECUTE privilege; do not expand it.
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'LIVE receipt privilege differs from audited baseline'; END IF;

  rewritten := receipt_sql;
  searched := '  history jsonb; snapshot jsonb; template_snapshot jsonb; v_training_invalid boolean;';
  replacement := searched || E'\n'
    || '  additive_charge_total numeric(12,2); room_transfer_total numeric(12,2);'
    || ' extra_guest_event_total numeric(12,2); extend_total numeric(12,2); overtime_total numeric(12,2);';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE receipt DECLARE drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '  effective_total := COALESCE(payment_row.price_snapshot,0) + charge_total;';
  replacement :=
    '  SELECT COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''room_transfer''),0),' || E'\n'
    || '         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''extra_guest''),0),' || E'\n'
    || '         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''extend''),0),' || E'\n'
    || '         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = ''overtime''),0)' || E'\n'
    || '    INTO room_transfer_total,extra_guest_event_total,extend_total,overtime_total' || E'\n'
    || '  FROM public.finance_charge_events c WHERE c.transaction_id=payment_row.transaction_id;' || E'\n'
    || '  additive_charge_total := extend_total + overtime_total;' || E'\n'
    || '  IF room_transfer_total + extra_guest_event_total > COALESCE(payment_row.price_snapshot,0)' || E'\n'
    || '     OR extra_guest_event_total > COALESCE(payment_row.extra_guest_charge,0)' || E'\n'
    || '     OR EXISTS (SELECT 1 FROM public.finance_charge_events c' || E'\n'
    || '       WHERE c.transaction_id=payment_row.transaction_id' || E'\n'
    || '         AND c.kind IN (''room_transfer'',''extra_guest'')' || E'\n'
    || '         AND COALESCE((SELECT SUM(p.amount) FROM public.payments p' || E'\n'
    || '           WHERE p.transaction_id=payment_row.transaction_id AND p.charge_event_id=c.id),0) <> c.amount)' || E'\n'
    || '  THEN RAISE EXCEPTION ''Ledger biaya tambahan tidak sesuai dengan pembayaran''; END IF;' || E'\n'
    || '  effective_total := COALESCE(payment_row.price_snapshot,0) + additive_charge_total;';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE receipt settlement formula drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '''base_price'',payment_row.base_price_snapshot,''official_charge_total'',charge_total,''official_charges'',charge_history,';
  replacement := searched
    || '''room_transfer_charge'',room_transfer_total,''extend_charge'',extend_total,''overtime_charge'',overtime_total,';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE receipt itemization drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '''created_at'', ph.created_at, ''recorded_by'', ph.recorded_by';
  replacement := '''created_at'', ph.created_at, ''recorded_by'', ph.recorded_by,'
    || E'\n' || '     ''charge_kind'', (SELECT c.kind FROM public.finance_charge_events c'
    || ' JOIN public.payments p2 ON p2.charge_event_id=c.id WHERE p2.id=ph.id)';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE payment history drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  searched := '''current_payment'',jsonb_build_object(''amount'',payment_row.amount,''method'',payment_row.method,''kind'',receipt_kind_value,''created_at'',payment_row.created_at),';
  replacement := '''current_payment'',jsonb_build_object(''amount'',payment_row.amount,''method'',payment_row.method,''kind'',receipt_kind_value,'
    || '''charge_kind'',(SELECT c.kind FROM public.finance_charge_events c JOIN public.payments p2'
    || ' ON p2.charge_event_id=c.id WHERE p2.id=payment_row.id),''created_at'',payment_row.created_at),';
  IF position(searched IN rewritten)=0 THEN RAISE EXCEPTION 'LIVE current payment payload drift'; END IF;
  rewritten := replace(rewritten,searched,replacement);

  EXECUTE rewritten;
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'LIVE receipt grants changed unexpectedly'; END IF;
  IF position('additive_charge_total := extend_total + overtime_total' IN
     pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure))=0
     OR position('room_transfer_charge' IN
     pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure))=0
  THEN RAISE EXCEPTION 'LIVE POS58 compatibility postcondition failed'; END IF;
END $live_compat$;

-- ========== POSTCONDITIONS ==========
DO $live_bundle_postflight$
BEGIN
  IF to_regprocedure('public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid)') IS NULL
    OR to_regprocedure('public.transfer_room_with_charge(uuid,uuid,text,text,numeric,jsonb,uuid,uuid)') IS NULL
    OR to_regclass('public.transaction_extra_guest_events') IS NULL
    OR to_regclass('public.room_transfer_events') IS NULL
  THEN RAISE EXCEPTION 'Bundle postflight: feature schema incomplete'; END IF;
  IF position('AND c.kind IN (''extend'', ''overtime'')' IN
      pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))=0
    OR position('room_transfer_charge' IN
      pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure))=0
  THEN RAISE EXCEPTION 'Bundle postflight: checkout or receipt patch missing'; END IF;
  IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Bundle postflight: receipt privileges changed'; END IF;
END $live_bundle_postflight$;

COMMIT;
