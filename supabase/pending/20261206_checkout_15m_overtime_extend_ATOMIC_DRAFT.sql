-- BATURADEN 25 HOMESTAY | STAGED / NO LIVE DEPLOY WITHOUT REVIEW
-- Atomic contract for owner-requested 15-minute grace Checkout choice.
-- OWNER APPROVED 2026-12-06: toleransi 15 menit gratis. Sesudah itu
-- Rp50.000 setiap jam yang mulai berjalan (CEIL dari sisa waktu setelah 15 menit).
-- Contoh: menit terlambat 16-75 = Rp50.000; 76-135 = Rp100.000.
-- Extend: official additional duration package rate for original day_mode and
-- current room pricing_group, counting from prior official ends_at.
--
-- Source LIVE checkout hash 2026-12-06: bd8555f5a5760e0bcea36b42136134ab.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.stay_checkout_release_guard') IS NOT NULL
    OR to_regclass('public.stay_time_actions') IS NOT NULL
     OR to_regprocedure('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)') IS NOT NULL
  THEN RAISE EXCEPTION 'Time resolution objects already exist; reconcile migration'; END IF;
  IF md5(pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))
      <> 'bd8555f5a5760e0bcea36b42136134ab'
  THEN RAISE EXCEPTION 'LIVE checkout source drift; abort without DDL'; END IF;
  IF to_regprocedure('public.finance_is_booking_operator(uuid)') IS NULL
    OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
    OR to_regprocedure('public.finance_commission_at(timestamp with time zone)') IS NULL
    OR to_regclass('public.finance_charge_events') IS NULL
    OR to_regclass('public.package_room_type_prices') IS NULL
  THEN RAISE EXCEPTION 'Required finance/room functions or tables unavailable'; END IF;
END $$;

-- Safe rollout gate: install the backend before the frontend is published.
-- Only a reviewed post-publish SQL can turn on mandatory Checkout enforcement.
CREATE TABLE public.stay_checkout_release_guard (
  only_row boolean PRIMARY KEY DEFAULT true CHECK(only_row),
  enabled boolean NOT NULL DEFAULT false,
  activated_at timestamptz,
  CHECK (enabled = (activated_at IS NOT NULL))
);
INSERT INTO public.stay_checkout_release_guard(only_row,enabled,activated_at)
VALUES(true,false,NULL);
ALTER TABLE public.stay_checkout_release_guard ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stay_checkout_release_guard FROM PUBLIC,anon,authenticated;

CREATE TABLE public.stay_time_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_idempotency_key uuid NOT NULL UNIQUE,
  transaction_id uuid NOT NULL REFERENCES public.transactions(id),
  transaction_number text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('overtime','extend')),
  deadline_before timestamptz NOT NULL,
  deadline_after timestamptz NOT NULL,
  hours_billed integer NOT NULL DEFAULT 0 CHECK(hours_billed >= 0),
  package_id uuid REFERENCES public.packages(id),
  charge_amount numeric NOT NULL CHECK(charge_amount > 0),
  charge_event_id uuid NOT NULL REFERENCES public.finance_charge_events(id),
  payment_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  payment_request jsonb NOT NULL DEFAULT '[]'::jsonb,
  cash_session_id uuid REFERENCES public.finance_cash_sessions(id),
  processed_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT time_action_kind_consistent CHECK (
    (kind='overtime' AND hours_billed > 0 AND package_id IS NULL AND deadline_after=deadline_before)
    OR (kind='extend' AND hours_billed=0 AND package_id IS NOT NULL AND deadline_after>deadline_before)
  )
);
CREATE INDEX stay_time_actions_transaction_deadline
  ON public.stay_time_actions(transaction_id,deadline_before,kind);
ALTER TABLE public.stay_time_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stay_time_actions FROM PUBLIC,anon,authenticated;
COMMENT ON TABLE public.stay_time_actions IS
  'Immutable finance/room resolution records; staff accesses only through audited atomic RPC.';

CREATE FUNCTION public.guard_checkout_grace_resolution(_transaction_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $guard$
DECLARE
  deadline timestamptz;
  stay_status public.transaction_status;
  necessary_hours integer;
  settled_hours integer;
BEGIN
  -- Backend can be installed while staff still use the previous published UI.
  -- Turn ON only after confirming the matching frontend is available.
  IF NOT EXISTS (
    SELECT 1 FROM public.stay_checkout_release_guard
      WHERE only_row=true AND enabled
  ) THEN RETURN; END IF;
  SELECT t.ends_at, t.status INTO deadline,stay_status
  FROM public.transactions t WHERE t.id=_transaction_id;
  IF stay_status <> 'check_in' THEN
    RAISE EXCEPTION 'Hanya Check-in aktif dapat diselesaikan';
  END IF;
  IF deadline IS NULL THEN
    RAISE EXCEPTION 'Batas Check-out tidak tersedia; petugas wajib memeriksa waktu';
  END IF;
  IF clock_timestamp() <= deadline + interval '15 minutes' THEN RETURN; END IF;
  necessary_hours := CEIL(EXTRACT(EPOCH FROM (clock_timestamp() - deadline - interval '15 minutes')) / 3600.0)::integer;
  SELECT COALESCE(SUM(a.hours_billed),0) INTO settled_hours
  FROM public.stay_time_actions a
  WHERE a.transaction_id=_transaction_id AND a.kind='overtime'
    AND a.deadline_before=deadline;
  IF settled_hours < necessary_hours THEN
    RAISE EXCEPTION 'Check-out ditolak: toleransi 15 menit habis. Pilih dan lunasi Overtime atau Extend terlebih dahulu';
  END IF;
END;
$guard$;

-- Read-only official amount preview; the write RPC always recalculates.
CREATE FUNCTION public.quote_stay_time_action(
  _transaction_id uuid,_action text,_package_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $quote$
DECLARE
  actor uuid:=auth.uid();
  stay public.transactions%ROWTYPE;
  priced public.packages%ROWTYPE;
  group_name text;
  due numeric;
  next_end timestamptz;
  required_hours int;
  paid_hours int;
BEGIN
  IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
  SELECT * INTO stay FROM public.transactions WHERE id=_transaction_id;
  IF NOT FOUND OR stay.status<>'check_in' OR stay.ends_at IS NULL
    OR stay.checked_out_at IS NOT NULL
  THEN RAISE EXCEPTION 'Transaksi Check-in aktif tidak tersedia'; END IF;
  IF clock_timestamp() <= stay.ends_at + interval '15 minutes' THEN
    RAISE EXCEPTION 'Belum melewati batas toleransi 15 menit'; END IF;

  IF _action='overtime' THEN
    IF _package_id IS NOT NULL THEN RAISE EXCEPTION 'Overtime tidak memerlukan paket'; END IF;
    required_hours:=CEIL(EXTRACT(EPOCH FROM
      (clock_timestamp()-stay.ends_at-interval '15 minutes'))/3600.0)::int;
    SELECT COALESCE(sum(a.hours_billed),0) INTO paid_hours FROM public.stay_time_actions a
    WHERE a.transaction_id=_transaction_id AND a.kind='overtime'
      AND a.deadline_before=stay.ends_at;
    due:=GREATEST(required_hours-paid_hours,0)*50000;
    next_end:=stay.ends_at;
  ELSIF _action='extend' THEN
    IF _package_id IS NULL THEN RAISE EXCEPTION 'Paket Extend wajib dipilih'; END IF;
    SELECT * INTO priced FROM public.packages WHERE id=_package_id AND active
      AND time_mode IN ('duration','duration_midnight_cap') AND duration_minutes>0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak aktif atau tidak mendukung Extend'; END IF;
    SELECT rt.pricing_group INTO group_name FROM public.room_types rt
      JOIN public.rooms r ON r.room_type_id=rt.id
      WHERE r.id=stay.room_id AND r.status='occupied' AND rt.active;
    SELECT CASE stay.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END
      INTO due FROM public.package_room_type_prices pr
      WHERE pr.package_id=priced.id AND pr.pricing_group=group_name;
    IF due IS NULL OR due<=0 THEN RAISE EXCEPTION 'Tarif resmi tidak tersedia'; END IF;
    next_end:=stay.ends_at+(priced.duration_minutes*interval '1 minute');
    IF priced.time_mode='duration_midnight_cap' AND next_end >
      ((date_trunc('day',stay.ends_at AT TIME ZONE 'Asia/Jakarta') + interval '1 day')
       AT TIME ZONE 'Asia/Jakarta')
    THEN RAISE EXCEPTION 'Paket Extend ini dibatasi sampai tengah malam WIB; pilih paket lain'; END IF;
    IF next_end<=clock_timestamp() THEN
      RAISE EXCEPTION 'Paket Extend terlalu singkat; pilih durasi lebih panjang'; END IF;
    IF EXISTS (SELECT 1 FROM public.transactions other
      WHERE other.room_id=stay.room_id AND other.id<>stay.id
        AND other.status='booking' AND other.scheduled_check_in<next_end
        AND other.scheduled_check_out>stay.ends_at) THEN
      RAISE EXCEPTION 'Extend bertabrakan dengan Booking berikutnya'; END IF;
  ELSE RAISE EXCEPTION 'Tindakan harus Overtime atau Extend';
  END IF;
  RETURN jsonb_build_object('action',_action,'charge',due,
    'current_deadline',stay.ends_at,'new_deadline',next_end,
    'hours_billed',CASE WHEN _action='overtime' THEN GREATEST(required_hours-paid_hours,0) ELSE 0 END);
END;
$quote$;

CREATE FUNCTION public.resolve_stay_time_action(
  _transaction_id uuid, _action text, _package_id uuid,
  _expected_charge numeric, _payments jsonb, _session_id uuid,
  _request_idempotency_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $resolve$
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
    OR _action NOT IN ('overtime','extend')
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
    OR stay.day_mode NOT IN ('weekday','weekend')
  THEN RAISE EXCEPTION 'Hanya Check-in aktif dengan batas waktu dan tarif sah yang dapat diproses'; END IF;

  SELECT * INTO room_record FROM public.rooms WHERE id=stay.room_id FOR UPDATE;
  IF NOT FOUND OR room_record.status <> 'occupied' THEN
    RAISE EXCEPTION 'Status kamar berubah; periksa kembali'; END IF;

  IF clock_timestamp() <= stay.ends_at + interval '15 minutes' THEN
    RAISE EXCEPTION 'Belum melewati toleransi 15 menit'; END IF;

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
    SELECT CASE WHEN stay.day_mode='weekday' THEN pr.weekday_price ELSE pr.weekend_price END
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
$resolve$;

DO $$
DECLARE original text; updated text;
BEGIN
 original:=pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure);
 IF md5(original)<>'bd8555f5a5760e0bcea36b42136134ab' THEN
   RAISE EXCEPTION 'Checkout changed during installation'; END IF;
 updated:=replace(original,
   '  base_amount:=selected_transaction.price_snapshot;',
   '  PERFORM public.guard_checkout_grace_resolution(selected_transaction.id);'
   ||E'\n'||'  base_amount:=selected_transaction.price_snapshot;');
 IF updated=original OR position('guard_checkout_grace_resolution' IN updated)=0 THEN
   RAISE EXCEPTION 'Checkout guard injection was not applied'; END IF;
 EXECUTE updated;
END $$;

REVOKE ALL ON FUNCTION public.quote_stay_time_action(uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.quote_stay_time_action(uuid,text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.guard_checkout_grace_resolution(uuid) FROM PUBLIC,anon,authenticated;
DO $$
BEGIN
  IF has_function_privilege('anon','public.check_out_transaction(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.check_out_transaction(uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Checkout privileges changed: abort'; END IF;
END $$;
COMMIT;