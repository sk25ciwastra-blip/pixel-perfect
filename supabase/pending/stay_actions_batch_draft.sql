-- DRAFT: requires independent staging financial, concurrency, receipt and role UAT.
-- Do not execute on production without explicit Owner approval.
BEGIN;
CREATE SCHEMA IF NOT EXISTS stay_actions_private;
REVOKE ALL ON SCHEMA stay_actions_private FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS stay_actions_private.batches (
 request_id uuid PRIMARY KEY, actor uuid NOT NULL, transaction_id uuid NOT NULL,
 request jsonb NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stay_actions_private.batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stay_actions_private.batches FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION stay_actions_private.extend_stay(_transaction_id uuid, _action text, _package_id uuid, _expected_charge numeric, _payments jsonb, _session_id uuid, _request_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  stay public.transactions%ROWTYPE;
  room_record public.rooms%ROWTYPE;
  package_record public.packages%ROWTYPE;
  existing public.stay_time_actions%ROWTYPE;
  selected_group text;
  paid_before numeric;
  charged_before numeric;
  refund_before numeric;
  hours_required int;
  hours_paid int;
  additional_hours int := 0;
  next_deadline timestamptz;
  due numeric;
  event_id uuid;
  payment_id uuid;
  paid_ids uuid[] := ARRAY[]::uuid[];
  component record;
  commission_mode text;
  commission_rate numeric;
  rounding_rule text;
  payment_total numeric;
BEGIN
  IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Hanya petugas Frontdesk berwenang yang dapat mencatat Overtime/Extend'; END IF;
  IF _transaction_id IS NULL OR _request_idempotency_key IS NULL
    OR _action IS DISTINCT FROM 'extend'
  THEN RAISE EXCEPTION 'Permintaan tindakan waktu tidak valid'; END IF;

  SELECT * INTO stay FROM public.transactions WHERE id=_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;

  -- Replay a committed action without any second charge, even after checkout.
  SELECT * INTO existing FROM public.stay_time_actions
  WHERE request_idempotency_key=_request_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF existing.transaction_id <> _transaction_id OR existing.kind <> _action
      OR existing.package_id IS DISTINCT FROM _package_id
      OR existing.charge_amount IS DISTINCT FROM _expected_charge
      OR existing.payment_request IS DISTINCT FROM _payments
      OR existing.cash_session_id IS DISTINCT FROM _session_id
      OR existing.processed_by <> actor
    THEN RAISE EXCEPTION 'Kunci permintaan sudah digunakan dengan isi berbeda'; END IF;
    RETURN jsonb_build_object('action_id',existing.id,'charge',existing.charge_amount,
      'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'replayed',true);
  END IF;

  IF stay.status <> 'check_in' OR stay.checked_out_at IS NOT NULL OR stay.ends_at IS NULL
    OR stay.day_mode NOT IN ('weekday','weekend') OR to_jsonb(stay)->>'demo_archived_at' IS NOT NULL
  THEN RAISE EXCEPTION 'Hanya Check-in aktif dengan batas waktu dan tarif sah yang dapat diproses'; END IF;

  SELECT * INTO room_record FROM public.rooms WHERE id=stay.room_id FOR UPDATE;
  IF NOT FOUND OR room_record.status <> 'occupied' THEN
    RAISE EXCEPTION 'Status kamar berubah; periksa kembali'; END IF;



  -- Do not record a second fee before historical invoice is settled.
  SELECT COALESCE(sum(p.amount),0) INTO paid_before
  FROM public.payments p WHERE p.transaction_id=stay.id;
  SELECT COALESCE(sum(c.amount),0) INTO charged_before
  FROM public.finance_charge_events c WHERE c.transaction_id=stay.id
    AND c.kind IN ('extend','overtime');
  SELECT COALESCE(sum(r.amount),0) INTO refund_before
  FROM public.finance_refunds r WHERE r.transaction_id=stay.id;
  IF paid_before - refund_before <> COALESCE(stay.price_snapshot,0) + charged_before THEN
    RAISE EXCEPTION 'Tagihan sebelumnya belum lunas; periksa rincian pembayaran terlebih dahulu';
  END IF;

  IF _action='overtime' THEN
    IF _package_id IS NOT NULL THEN RAISE EXCEPTION 'Overtime tidak menggunakan paket tambahan'; END IF;
    hours_required := CEIL(EXTRACT(EPOCH FROM
       (clock_timestamp() - stay.ends_at - interval '15 minutes'))/3600.0)::integer;
    SELECT COALESCE(SUM(a.hours_billed),0) INTO hours_paid
    FROM public.stay_time_actions a WHERE a.transaction_id=stay.id
      AND a.kind='overtime' AND a.deadline_before=stay.ends_at;
    additional_hours := hours_required-hours_paid;
    IF additional_hours < 1 THEN
      RAISE EXCEPTION 'Overtime masih tercakup pembayaran sebelumnya; lanjutkan Check-out';
    END IF;
    due := additional_hours * 50000;
    next_deadline := stay.ends_at;
  ELSE
    IF _package_id IS NULL THEN RAISE EXCEPTION 'Paket Extend wajib dipilih'; END IF;
    SELECT * INTO package_record FROM public.packages
      WHERE id=_package_id AND active AND time_mode IN ('duration','duration_midnight_cap')
        AND duration_minutes > 0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket Extend tidak aktif atau bukan paket durasi'; END IF;
    SELECT rt.pricing_group INTO selected_group FROM public.room_types rt
      WHERE rt.id=room_record.room_type_id AND rt.active;
    IF selected_group NOT IN ('standard','superior','deluxe') THEN
      RAISE EXCEPTION 'Tarif tipe kamar tidak valid'; END IF;
    SELECT reservation_offer_private.year_end_room_price(package_record.duration_minutes, pr.pricing_group, stay.ends_at, CASE WHEN stay.day_mode='weekday' THEN pr.weekday_price ELSE pr.weekend_price END)
      INTO due FROM public.package_room_type_prices pr
      WHERE pr.package_id=_package_id AND pr.pricing_group=selected_group;
    IF due IS NULL OR due<=0 THEN RAISE EXCEPTION 'Harga Extend resmi tidak tersedia'; END IF;
    next_deadline := stay.ends_at + (package_record.duration_minutes * interval '1 minute');
    IF package_record.time_mode='duration_midnight_cap' AND next_deadline >
      ((date_trunc('day',stay.ends_at AT TIME ZONE 'Asia/Jakarta') + interval '1 day')
       AT TIME ZONE 'Asia/Jakarta')
    THEN RAISE EXCEPTION 'Paket Extend ini dibatasi sampai tengah malam WIB; pilih paket lain'; END IF;
    IF next_deadline <= clock_timestamp() THEN
      RAISE EXCEPTION 'Paket terlalu pendek untuk waktu terlewati; pilih paket yang lebih panjang'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.transactions other
      WHERE other.id<>stay.id AND other.room_id=stay.room_id
        AND other.status='booking'
        AND other.scheduled_check_in < next_deadline
        AND other.scheduled_check_out > stay.ends_at
    ) THEN RAISE EXCEPTION 'Extend bentrok dengan Booking berikutnya'; END IF;
  END IF;

  IF _expected_charge IS DISTINCT FROM due OR due<=0 THEN
    RAISE EXCEPTION 'Biaya resmi telah berubah; perbarui rincian sebelum membayar'; END IF;

  IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib tersedia'; END IF;
  PERFORM 1 FROM public.finance_cash_sessions s
    WHERE s.id=_session_id AND s.status='OPEN'
      AND (s.opened_by=actor OR public.finance_is_owner_or_supervisor(actor))
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas operator belum siap'; END IF;
  IF _payments IS NULL OR jsonb_typeof(_payments)<>'array'
    OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2
  THEN RAISE EXCEPTION 'Pilih satu atau dua metode pembayaran'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(_payments)
      AS p(method text,amount numeric,idempotency_key uuid)
    WHERE p.method IS NULL OR p.method NOT IN ('Cash','QRIS','Transfer')
      OR p.amount IS NULL OR p.amount<=0 OR p.amount<>trunc(p.amount)
      OR p.idempotency_key IS NULL
  ) THEN RAISE EXCEPTION 'Metode, nominal atau kunci pembayaran tidak sah'; END IF;
  IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid))<>jsonb_array_length(_payments)
    OR (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid))<>jsonb_array_length(_payments)
  THEN RAISE EXCEPTION 'Metode pembayaran dan kuncinya harus berbeda'; END IF;
  SELECT sum(p.amount) INTO payment_total FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid);
  IF payment_total IS DISTINCT FROM due THEN RAISE EXCEPTION 'Total pembayaran tidak cocok dengan biaya resmi'; END IF;

  commission_mode := COALESCE(stay.commission_mode_snapshot,'OFF');
  commission_rate := COALESCE(stay.commission_rate_snapshot,0);
  rounding_rule := COALESCE(stay.commission_rounding_snapshot,'FLOOR_RP1000');
  IF commission_mode='PER_ROOM' THEN commission_mode:='OFF'; END IF;
  IF commission_mode NOT IN ('OFF','PERCENTAGE') THEN commission_mode:='OFF'; END IF;
  INSERT INTO public.finance_charge_events(
    idempotency_key,transaction_id,kind,amount,processed_by,
    commission_mode,commission_rate,commission_per_room_amount,commission_rounding,commission_recipient
  ) VALUES(
    _request_idempotency_key,stay.id,_action,due,actor,
    commission_mode,commission_rate,0,rounding_rule,
    CASE WHEN commission_mode='PERCENTAGE' THEN actor ELSE NULL END
  ) RETURNING id INTO event_id;

  IF _action='extend' THEN
    UPDATE public.transactions SET ends_at=next_deadline
      WHERE id=stay.id AND status='check_in' AND ends_at=stay.ends_at;
    IF NOT FOUND THEN RAISE EXCEPTION 'Waktu transaksi berubah selama Extend'; END IF;
  END IF;
  FOR component IN SELECT p.method,p.amount,p.idempotency_key FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid)
  LOOP
    INSERT INTO public.payments(
      transaction_id,amount,method,kind,recorded_by,idempotency_key,cash_session_id,charge_event_id
    ) VALUES(
      stay.id,component.amount,component.method,'payment',actor,
      component.idempotency_key,_session_id,event_id
    ) RETURNING id INTO payment_id;
    paid_ids := array_append(paid_ids,payment_id);
  END LOOP;

  INSERT INTO public.stay_time_actions(
    request_idempotency_key,transaction_id,transaction_number,kind,
    deadline_before,deadline_after,hours_billed,package_id,charge_amount,
    charge_event_id,payment_ids,payment_request,cash_session_id,processed_by
  ) VALUES(
    _request_idempotency_key,stay.id,stay.transaction_number,_action,
    stay.ends_at,next_deadline,additional_hours,_package_id,due,
    event_id,to_jsonb(paid_ids),_payments,_session_id,actor
  );

  INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
    VALUES(actor,CASE WHEN _action='extend' THEN 'stay_extend' ELSE 'stay_overtime' END,
      'transaction',stay.id,
      'Tindakan '||_action||' untuk '||stay.transaction_number||
      ', biaya Rp'||due::text||', jatuh tempo sebelumnya '||stay.ends_at::text||
      ', jatuh tempo berikutnya '||next_deadline::text);

  RETURN jsonb_build_object('action_id',(
    SELECT a.id FROM public.stay_time_actions a
      WHERE a.request_idempotency_key=_request_idempotency_key),
    'charge',due,'new_deadline',next_deadline,'hours_billed',additional_hours,
    'payment_ids',to_jsonb(paid_ids),'replayed',false);
END;
$function$
;
CREATE OR REPLACE FUNCTION stay_actions_private.transfer_stay(_transaction_id uuid, _target_room_id uuid, _confirmation text, _reason text, _expected_charge numeric, _payments jsonb, _session_id uuid, _request_idempotency_key uuid, _extend_deadline timestamptz)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  IF booked.status <> 'check_in' OR booked.checked_out_at IS NOT NULL OR to_jsonb(booked)->>'demo_archived_at' IS NOT NULL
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
      OR booked.ends_at IS NULL OR COALESCE(_extend_deadline,booked.ends_at) <= clock_timestamp()
    THEN RAISE EXCEPTION 'Pemindahan hanya dapat dilakukan saat menginap aktif'; END IF;
    comparison_start := clock_timestamp();
    comparison_end := COALESCE(_extend_deadline,booked.ends_at);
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

  SELECT reservation_offer_private.year_end_room_price((SELECT pkg.duration_minutes FROM public.packages pkg WHERE pkg.id=pr.package_id), pr.pricing_group, COALESCE(booked.scheduled_check_in,booked.started_at), CASE booked.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)
    INTO original_rate FROM public.package_room_type_prices pr
   WHERE pr.package_id = booked.package_id AND pr.pricing_group = original_group;
  SELECT reservation_offer_private.year_end_room_price((SELECT pkg.duration_minutes FROM public.packages pkg WHERE pkg.id=pr.package_id), pr.pricing_group, COALESCE(booked.scheduled_check_in,booked.started_at), CASE booked.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)
    INTO target_rate FROM public.package_room_type_prices pr
   WHERE pr.package_id = booked.package_id AND pr.pricing_group = target_group;
  IF original_rate IS NULL OR target_rate IS NULL OR original_rate <= 0 OR target_rate <= 0
  THEN RAISE EXCEPTION 'Tarif resmi untuk perpindahan tidak tersedia'; END IF;

  admin_fee := CASE WHEN booked.status='check_in' THEN 15000
                    WHEN group_to > group_from THEN 10000 ELSE 0 END;
  rate_delta := CASE WHEN group_to > group_from
                     THEN GREATEST(target_rate-original_rate,0) ELSE 0 END;
  IF _extend_deadline IS NOT NULL THEN admin_fee:=0; rate_delta:=0; END IF;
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
$function$
;

CREATE OR REPLACE FUNCTION stay_actions_private.quote(_transaction_id uuid, _package_id uuid, _target_room_id uuid, _add_count integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
 t public.transactions%ROWTYPE; source public.rooms%ROWTYPE; target public.rooms%ROWTYPE;
 p public.packages%ROWTYPE; source_group text; target_group text; base_rate numeric; target_rate numeric;
 move_fee numeric:=0; extend_fee numeric:=0; guest_fee numeric:=0; deadline timestamptz; src_rank int; dst_rank int;
BEGIN
 IF auth.uid() IS NULL OR NOT public.finance_is_booking_operator(auth.uid())
 OR public.finance_training_is_restricted(auth.uid()) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
 SELECT * INTO t FROM public.transactions WHERE id=_transaction_id;
 IF NOT FOUND OR t.status<>'check_in' OR t.checked_out_at IS NOT NULL OR t.ends_at IS NULL
 OR t.day_mode NOT IN ('weekday','weekend') OR to_jsonb(t)->>'demo_archived_at' IS NOT NULL THEN RAISE EXCEPTION 'Check-in aktif tidak tersedia'; END IF;
 IF _add_count IS NULL OR _add_count<0 OR t.guest_count<1 OR t.guest_count+_add_count>20 THEN RAISE EXCEPTION 'Jumlah tamu tidak valid'; END IF;
 IF _package_id IS NULL AND _target_room_id IS NULL AND _add_count=0 THEN RAISE EXCEPTION 'Pilih minimal satu tindakan'; END IF;
 SELECT * INTO source FROM public.rooms WHERE id=t.room_id AND active AND status='occupied';
 IF NOT FOUND THEN RAISE EXCEPTION 'Kamar asal tidak aktif atau tidak ditempati'; END IF;
 SELECT rt.pricing_group INTO source_group FROM public.room_types rt WHERE rt.id=source.room_type_id AND rt.active;
 target:=source; target_group:=source_group;
 IF _target_room_id IS NOT NULL THEN
   IF _target_room_id=t.room_id THEN RAISE EXCEPTION 'Pilih kamar berbeda'; END IF;
   SELECT * INTO target FROM public.rooms WHERE id=_target_room_id AND active AND status='ready';
   IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tujuan wajib READY'; END IF;
   SELECT rt.pricing_group INTO target_group FROM public.room_types rt WHERE rt.id=target.room_type_id AND rt.active;
 END IF;
 src_rank:=CASE source_group WHEN 'standard' THEN 1 WHEN 'superior' THEN 2 WHEN 'deluxe' THEN 3 END;
 dst_rank:=CASE target_group WHEN 'standard' THEN 1 WHEN 'superior' THEN 2 WHEN 'deluxe' THEN 3 END;
 IF src_rank IS NULL OR dst_rank IS NULL THEN RAISE EXCEPTION 'Tipe kamar tanpa kelompok tarif resmi'; END IF;
 deadline:=t.ends_at;
 IF _package_id IS NOT NULL THEN
   SELECT * INTO p FROM public.packages WHERE id=_package_id AND active AND duration_minutes>0 AND time_mode IN ('duration','duration_midnight_cap');
   IF NOT FOUND THEN RAISE EXCEPTION 'Paket Extend tidak tersedia'; END IF;
   SELECT reservation_offer_private.year_end_room_price(p.duration_minutes, pr.pricing_group, t.ends_at, CASE t.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END) INTO extend_fee
   FROM public.package_room_type_prices pr WHERE pr.package_id=p.id AND pr.pricing_group=target_group;
   IF extend_fee IS NULL OR extend_fee<=0 THEN RAISE EXCEPTION 'Tarif Extend tidak tersedia'; END IF;
   deadline:=t.ends_at+make_interval(mins=>p.duration_minutes);
   IF p.time_mode='duration_midnight_cap' AND deadline>((date_trunc('day',t.ends_at AT TIME ZONE 'Asia/Jakarta')+interval '1 day') AT TIME ZONE 'Asia/Jakarta') THEN RAISE EXCEPTION 'Paket Extend dibatasi tengah malam WIB'; END IF;
   IF deadline<=clock_timestamp() THEN RAISE EXCEPTION 'Pilih durasi Extend yang lebih panjang'; END IF;
 END IF;
 IF _target_room_id IS NOT NULL THEN
   IF deadline<=clock_timestamp() THEN RAISE EXCEPTION 'Waktu menginap habis; pilih Extend'; END IF;
   SELECT reservation_offer_private.year_end_room_price((SELECT pkg.duration_minutes FROM public.packages pkg WHERE pkg.id=pr.package_id),pr.pricing_group,COALESCE(t.scheduled_check_in,t.started_at),CASE t.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END) INTO base_rate
   FROM public.package_room_type_prices pr WHERE pr.package_id=t.package_id AND pr.pricing_group=source_group;
   SELECT reservation_offer_private.year_end_room_price((SELECT pkg.duration_minutes FROM public.packages pkg WHERE pkg.id=pr.package_id),pr.pricing_group,COALESCE(t.scheduled_check_in,t.started_at),CASE t.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END) INTO target_rate
   FROM public.package_room_type_prices pr WHERE pr.package_id=t.package_id AND pr.pricing_group=target_group;
   IF base_rate IS NULL OR target_rate IS NULL OR base_rate<=0 OR target_rate<=0 THEN RAISE EXCEPTION 'Tarif perpindahan tidak tersedia'; END IF;
   IF _package_id IS NULL THEN move_fee:=15000+CASE WHEN dst_rank>src_rank THEN GREATEST(target_rate-base_rate,0) ELSE 0 END; END IF;
 END IF;
 IF (_target_room_id IS NOT NULL OR _package_id IS NOT NULL) AND EXISTS (
   SELECT 1 FROM public.transactions o WHERE o.room_id=target.id AND o.id<>t.id AND
   (o.status='check_in' OR (o.status='booking' AND
    (o.scheduled_check_in IS NULL OR o.scheduled_check_out IS NULL OR o.scheduled_check_out<=o.scheduled_check_in OR
      (o.scheduled_check_in<deadline AND o.scheduled_check_out>CASE WHEN _target_room_id IS NULL THEN t.ends_at ELSE LEAST(clock_timestamp(),t.ends_at) END))))
 ) THEN RAISE EXCEPTION 'Jadwal kamar bertabrakan'; END IF;
 IF _add_count>0 THEN
   IF t.extra_guest_count IS DISTINCT FROM GREATEST(t.guest_count-2,0) OR t.extra_guest_charge IS DISTINCT FROM GREATEST(t.guest_count-2,0)*50000 OR t.extra_guest_unit_price IS DISTINCT FROM 50000 THEN RAISE EXCEPTION 'Data biaya tamu perlu audit Owner'; END IF;
   guest_fee:=(GREATEST(t.guest_count+_add_count-2,0)-GREATEST(t.guest_count-2,0))*50000;
 END IF;
 RETURN jsonb_build_object('transaction_id',t.id,'room_id',t.room_id,'target_room_id',_target_room_id,'package_id',_package_id,'add_count',_add_count,
 'guest_count',t.guest_count,'old_deadline',t.ends_at,'new_deadline',deadline,'invoice_before',t.price_snapshot,
 'move_fee',move_fee,'extend_fee',extend_fee,'guest_fee',guest_fee,'total',move_fee+extend_fee+guest_fee);
END $$;

CREATE OR REPLACE FUNCTION stay_actions_private.apply(_transaction_id uuid, _package_id uuid, _target_room_id uuid, _add_count integer, _quote jsonb, _payments jsonb, _session_id uuid, _request_id uuid, _confirmation text, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
 actor uuid:=auth.uid(); t public.transactions%ROWTYPE; previous stay_actions_private.batches%ROWTYPE;
 q jsonb; fingerprint jsonb; answer jsonb; result jsonb; ids jsonb:='[]'::jsonb;
 part jsonb; methods text[]; balances numeric[]; n int; i int; action_index int; due numeric; outstanding numeric; take numeric;
 allocated jsonb; charges numeric[]; action_id uuid; session_for_action uuid;
BEGIN
 IF actor IS NULL OR NOT public.finance_is_booking_operator(actor) OR public.finance_training_is_restricted(actor) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
 IF _request_id IS NULL OR _quote IS NULL THEN RAISE EXCEPTION 'Permintaan belum lengkap'; END IF;
 SELECT * INTO t FROM public.transactions WHERE id=_transaction_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;
 fingerprint:=jsonb_build_object('quote',_quote,'package',_package_id,'target',_target_room_id,'guests',_add_count,'payments',_payments,'session',_session_id,'confirmation',_confirmation,'reason',_reason);
 SELECT * INTO previous FROM stay_actions_private.batches WHERE request_id=_request_id;
 IF FOUND THEN
   IF previous.actor<>actor OR previous.transaction_id<>t.id OR previous.request IS DISTINCT FROM fingerprint THEN RAISE EXCEPTION 'Kunci permintaan sudah digunakan'; END IF;
   RETURN previous.result||jsonb_build_object('replayed',true);
 END IF;
 PERFORM 1 FROM public.rooms WHERE id IN (t.room_id,_target_room_id) ORDER BY id FOR UPDATE;
 -- Price changes between quote and charge must not produce mixed totals.
 PERFORM 1 FROM public.packages WHERE id IN(t.package_id,_package_id) ORDER BY id FOR SHARE;
 PERFORM 1 FROM public.package_room_type_prices WHERE package_id IN(t.package_id,_package_id) ORDER BY package_id,pricing_group FOR SHARE;
 q:=stay_actions_private.quote(_transaction_id,_package_id,_target_room_id,_add_count);
 IF q IS DISTINCT FROM _quote THEN RAISE EXCEPTION 'Rincian berubah, periksa kembali'; END IF;
 IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Pembayaran tidak valid'; END IF;
 n:=jsonb_array_length(_payments);
 IF n>2 OR ((q->>'total')::numeric>0 AND n=0) OR ((q->>'total')::numeric=0 AND (n<>0 OR _session_id IS NOT NULL)) THEN RAISE EXCEPTION 'Metode pembayaran tidak sesuai'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(_payments) AS p(method text,amount numeric) WHERE method IS NULL OR method NOT IN('Cash','QRIS','Transfer') OR amount IS NULL OR amount<=0 OR amount<>trunc(amount)) THEN RAISE EXCEPTION 'Nominal/metode tidak valid'; END IF;
 IF (SELECT count(DISTINCT method) FROM jsonb_to_recordset(_payments) AS p(method text,amount numeric))<>n OR (SELECT COALESCE(sum(amount),0) FROM jsonb_to_recordset(_payments) AS p(method text,amount numeric))<>(q->>'total')::numeric THEN RAISE EXCEPTION 'Jumlah pembayaran tidak sesuai'; END IF;
 IF n>0 THEN
   PERFORM 1 FROM public.finance_cash_sessions s WHERE s.id=_session_id AND s.status='OPEN' AND (s.opened_by=actor OR public.finance_is_owner_or_supervisor(actor)) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas aktif diperlukan'; END IF;
 END IF;
 methods:=ARRAY(SELECT v->>'method' FROM jsonb_array_elements(_payments) WITH ORDINALITY AS x(v,ord) ORDER BY ord);
 balances:=ARRAY(SELECT (v->>'amount')::numeric FROM jsonb_array_elements(_payments) WITH ORDINALITY AS x(v,ord) ORDER BY ord);
 charges:=ARRAY[(q->>'move_fee')::numeric,(q->>'extend_fee')::numeric,(q->>'guest_fee')::numeric];
 FOR action_index IN 1..3 LOOP
   IF (action_index=1 AND _target_room_id IS NULL) OR (action_index=2 AND _package_id IS NULL) OR (action_index=3 AND _add_count=0) THEN CONTINUE; END IF;
   due:=charges[action_index]; outstanding:=due; allocated:='[]'::jsonb;
   IF n>0 THEN FOR i IN 1..n LOOP
     take:=LEAST(balances[i],outstanding);
     IF take>0 THEN
       allocated:=allocated||jsonb_build_array(jsonb_build_object('method',methods[i],'amount',take,'idempotency_key',gen_random_uuid()));
       balances[i]:=balances[i]-take; outstanding:=outstanding-take;
     END IF;
   END LOOP; END IF;
   IF outstanding<>0 THEN RAISE EXCEPTION 'Alokasi pembayaran tidak lengkap'; END IF;
   session_for_action:=CASE WHEN due>0 THEN _session_id ELSE NULL END;
   action_id:=gen_random_uuid();
   IF action_index=1 THEN
     result:=stay_actions_private.transfer_stay(t.id,_target_room_id,_confirmation,_reason,due,allocated,session_for_action,action_id,CASE WHEN _package_id IS NOT NULL THEN (q->>'new_deadline')::timestamptz ELSE NULL END);
   ELSIF action_index=2 THEN
     result:=stay_actions_private.extend_stay(t.id,'extend',_package_id,due,allocated,session_for_action,action_id);
     IF (result->>'new_deadline')::timestamptz IS DISTINCT FROM (q->>'new_deadline')::timestamptz THEN RAISE EXCEPTION 'Batas checkout berubah'; END IF;
   ELSE
     result:=public.add_extra_guests(t.id,t.guest_count,_add_count,due,allocated,session_for_action,action_id);
   END IF;
   ids:=ids||COALESCE(result->'payment_ids','[]'::jsonb);
 END LOOP;
 answer:=q||jsonb_build_object('payment_ids',ids,'request_id',_request_id,'replayed',false);
 INSERT INTO stay_actions_private.batches(request_id,actor,transaction_id,request,result) VALUES(_request_id,actor,t.id,fingerprint,answer);
 RETURN answer;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA stay_actions_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA stay_actions_private TO authenticated;
GRANT EXECUTE ON FUNCTION stay_actions_private.quote(uuid,uuid,uuid,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION stay_actions_private.apply(uuid,uuid,uuid,integer,jsonb,jsonb,uuid,uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.quote_stay_actions(_transaction_id uuid,_package_id uuid,_target_room_id uuid,_add_count integer)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT stay_actions_private.quote($1,$2,$3,$4) $$;
CREATE OR REPLACE FUNCTION public.manage_stay_actions(_transaction_id uuid,_package_id uuid,_target_room_id uuid,_add_count integer,_quote jsonb,_payments jsonb,_session_id uuid,_request_id uuid,_confirmation text,_reason text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT stay_actions_private.apply($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) $$;
REVOKE ALL ON FUNCTION public.quote_stay_actions(uuid,uuid,uuid,integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.manage_stay_actions(uuid,uuid,uuid,integer,jsonb,jsonb,uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.quote_stay_actions(uuid,uuid,uuid,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_stay_actions(uuid,uuid,uuid,integer,jsonb,jsonb,uuid,uuid,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
