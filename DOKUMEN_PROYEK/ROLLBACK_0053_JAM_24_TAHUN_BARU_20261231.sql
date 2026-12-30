-- ROLLBACK 0053 (P2/P4/P6 24 jam, 31 Des 2026 00.00 s.d. 1 Jan 2027 23.59.59 WIB).
-- JANGAN dijalankan tanpa persetujuan khusus Owner. Hanya lewat migrasi resmi baru, satu transaksi.
-- Berisi definisi LIVE persis enam fungsi sebelum 0053 (diambil 30 Des 2026 19:43 UTC); tidak mengubah data.
-- Menolak bila fungsi sudah berubah lagi atau aturan baru mungkin sudah dipakai: gunakan migrasi maju.
-- JANGAN PERNAH memulihkan seluruh database. Rollback 0052 hanya mungkin setelah rollback 0053.
-- Pemilik enam fungsi: postgres. Hak akses dan md5 metadata LIVE asli:
--   public.calculate_package_stay_times(uuid,timestamp with time zone): {=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres} | 653635c4391e6a5f50af3c507a2d84a9
--   public.check_in_booking(uuid): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} | 276096f5e18ce8264f0cbc0ac3593201
--   public.quote_stay_time_action(uuid,text,uuid): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} | 2af65a0b783b803e1c995968e72700ac
--   public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} | 63dc23e82bdc1844019aa4071551adc0
--   stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid): {postgres=X/postgres} | 55ffe1d750be632ea0c0775feb90f5f5
--   stay_actions_private.quote(uuid,uuid,uuid,integer): {postgres=X/postgres,authenticated=X/postgres} | 8a3e77492bd7692a5cf5d5151d2dc0c7
set local lock_timeout = '5s';
lock table public.transactions, public.stay_time_actions, public.room_transfer_events,
  public.booking_owner_events, public.reservation_offers in share row exclusive mode;
do $rollback$
declare
  item record; target regprocedure; b jsonb; a jsonb; since timestamptz;
  s0 constant timestamptz := '2026-12-31 00:00:00+07';
  s2 constant timestamptz := '2027-01-02 00:00:00+07';
begin
  select to_timestamp(created_at/1000.0) into since from drizzle.__drizzle_migrations
    where hash='0311a84c01a85634d7a44ac3e83788bf8918a5ab8dad615247de432f1ca898f8';
  if since is null then raise exception 'Rollback 0053 ditolak: 0053 tidak tercatat'; end if;
  if exists(select 1 from public.transactions t where
       (t.created_at>=since and coalesce(t.scheduled_check_in,t.started_at)>=s0 and coalesce(t.scheduled_check_in,t.started_at)<s2)
       or (t.started_at>=since and ((t.started_at>=s0 and t.started_at<s2) or (t.scheduled_check_in>=s0 and t.scheduled_check_in<s2))))
  or exists(select 1 from public.reservation_offers r where r.created_at>=since
       and r.check_in_at>=s0 and r.check_in_at<s2)
  or exists(select 1 from public.booking_owner_events e where e.created_at>=since
       and ((e.before_check_in>=s0 and e.before_check_in<s2) or (e.after_check_in>=s0 and e.after_check_in<s2)))
  or exists(select 1 from public.stay_time_actions x where x.created_at>=since
       and x.deadline_before>=s0 and x.deadline_before<s2)
  or exists(select 1 from public.room_transfer_events m join public.transactions t on t.id=m.transaction_id
       where m.created_at>=since and ((coalesce(t.scheduled_check_in,t.started_at)>=s0
       and coalesce(t.scheduled_check_in,t.started_at)<s2) or (t.ends_at>=s0 and t.ends_at<s2))) then
    raise exception 'Rollback 0053 ditolak: aturan baru mungkin sudah dipakai; gunakan migrasi maju';
  end if;
  for item in select * from (values
    ('public.calculate_package_stay_times(uuid,timestamp with time zone)','43bef201db37eb02949a18edfb88e560'),
    ('public.check_in_booking(uuid)','de9b6174f423c5cb9d4e0d7a1bcd9b7e'),
    ('public.quote_stay_time_action(uuid,text,uuid)','cef31d1883f9de6832eee232b5220a8d'),
    ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','88c1039ba7ad205c3da44f5d69c0c6c2'),
    ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)','1d0326ce8f84cf971fdbcd40b32827e4'),
    ('stay_actions_private.quote(uuid,uuid,uuid,integer)','5048a3c372a1262921a3a1b72ebd94c7')
  ) as p(signature,current_hash) loop
    if (select md5(prosrc) from pg_proc where oid=to_regprocedure(item.signature)) is distinct from item.current_hash then
      raise exception 'Rollback 0053 ditolak, fungsi sudah berubah: %', item.signature;
    end if;
  end loop;
  for item in select * from (values
('public.calculate_package_stay_times(uuid,timestamp with time zone)','510407cc353d2ad086f178afe3187287','{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',$orig$CREATE OR REPLACE FUNCTION public.calculate_package_stay_times(_package_id uuid, _started_at timestamp with time zone DEFAULT now())
 RETURNS TABLE(started_at timestamp with time zone, ends_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  pkg record;
  local_started timestamp;
  local_date date;
  local_time time;
  local_end timestamp;
  next_midnight timestamp;
  allowed boolean := false;
BEGIN
  SELECT
    p.duration_minutes,
    p.time_mode,
    p.checkin_start_time,
    p.checkin_end_time,
    p.checkout_time
  INTO pkg
  FROM public.packages p
  WHERE p.id = _package_id
    AND p.active;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Paket tidak tersedia';
  END IF;

  IF pkg.time_mode IS NULL THEN
    RAISE EXCEPTION 'Aturan waktu paket belum dikonfigurasi';
  END IF;

  local_started := _started_at AT TIME ZONE 'Asia/Jakarta';
  local_date := local_started::date;
  local_time := local_started::time;

  IF pkg.time_mode = 'duration' THEN
    IF pkg.duration_minutes IS NULL OR pkg.duration_minutes <= 0 THEN
      RAISE EXCEPTION 'Durasi paket tidak valid';
    END IF;

    local_end := local_started + (pkg.duration_minutes * interval '1 minute');

  ELSIF pkg.time_mode = 'duration_midnight_cap' THEN
    IF pkg.duration_minutes IS NULL OR pkg.duration_minutes <= 0 THEN
      RAISE EXCEPTION 'Durasi paket tidak valid';
    END IF;

    IF pkg.checkin_start_time IS NULL OR pkg.checkin_end_time IS NULL THEN
      RAISE EXCEPTION 'Jam check-in paket belum dikonfigurasi';
    END IF;

    allowed :=
      local_time >= pkg.checkin_start_time
      AND local_time <= pkg.checkin_end_time;

    IF NOT allowed THEN
      RAISE EXCEPTION 'Check-in di luar jam yang diizinkan untuk paket ini';
    END IF;

    local_end := local_started + (pkg.duration_minutes * interval '1 minute');

    next_midnight := local_date + interval '1 day';

    IF local_end > next_midnight THEN
      local_end := next_midnight;
    END IF;

  ELSIF pkg.time_mode = 'fixed_window' THEN
    IF pkg.checkin_start_time IS NULL
       OR pkg.checkin_end_time IS NULL
       OR pkg.checkout_time IS NULL THEN
      RAISE EXCEPTION 'Jam paket fixed window belum dikonfigurasi';
    END IF;

    IF pkg.checkin_start_time <= pkg.checkin_end_time THEN
      allowed :=
        local_time >= pkg.checkin_start_time
        AND local_time <= pkg.checkin_end_time;

      IF NOT allowed THEN
        RAISE EXCEPTION 'Check-in di luar jam yang diizinkan untuk paket ini';
      END IF;

      local_end := local_date + pkg.checkout_time;

      IF local_end <= local_started THEN
        local_end := local_end + interval '1 day';
      END IF;

    ELSE
      allowed :=
        local_time >= pkg.checkin_start_time
        OR local_time <= pkg.checkin_end_time;

      IF NOT allowed THEN
        RAISE EXCEPTION 'Check-in di luar jam yang diizinkan untuk paket ini';
      END IF;

      IF local_time >= pkg.checkin_start_time THEN
        local_end := (local_date + 1) + pkg.checkout_time;
      ELSE
        local_end := local_date + pkg.checkout_time;
      END IF;
    END IF;

  ELSIF pkg.time_mode = 'fixed_days_checkout' THEN
    IF pkg.duration_minutes IS NULL
       OR pkg.duration_minutes <= 0
       OR pkg.duration_minutes % 1440 <> 0 THEN
      RAISE EXCEPTION 'Durasi paket harian tidak valid';
    END IF;

    IF pkg.checkout_time IS NULL THEN
      RAISE EXCEPTION 'Jam checkout paket belum dikonfigurasi';
    END IF;

    local_end :=
      (local_date + (pkg.duration_minutes / 1440)::integer)
      + pkg.checkout_time;

  ELSE
    RAISE EXCEPTION 'Mode waktu paket tidak dikenal';
  END IF;

  IF local_end <= local_started THEN
    RAISE EXCEPTION 'Waktu checkout harus setelah waktu check-in';
  END IF;

  started_at := _started_at;
  ends_at := local_end AT TIME ZONE 'Asia/Jakarta';

  RETURN NEXT;
END;
$function$
$orig$),
('public.check_in_booking(uuid)','1101d48535f903c59851ee89d47ebbb1','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',$orig$CREATE OR REPLACE FUNCTION public.check_in_booking(_transaction_id uuid)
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
    -- Owner 03 Dec 2026: P12/P24 full duration starts from actual check-in.
    -- P2/P4/P6 remain midnight-capped and bounded by the booked checkout.
    SELECT CASE
      WHEN selected_package.time_mode = 'duration' THEN LEAST(t.ends_at, selected_transaction.scheduled_check_out)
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

  -- Owner rule: Booking never extends the agreed checkout on arrival.
  actual_ends_at := LEAST(actual_ends_at, selected_transaction.scheduled_check_out);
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
$orig$),
('public.quote_stay_time_action(uuid,text,uuid)','1e92fa95daff05d33f1c1cf563aa59a4','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',$orig$CREATE OR REPLACE FUNCTION public.quote_stay_time_action(_transaction_id uuid, _action text, _package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    due:=GREATEST(required_hours-paid_hours,0)*(CASE WHEN stay.ends_at + interval '15 minutes' >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at + interval '15 minutes' < timestamptz '2027-01-02 00:00:00+07' THEN 70000 ELSE 50000 END);
    next_end:=stay.ends_at;
  ELSIF _action='extend' THEN
    IF _package_id IS NULL THEN RAISE EXCEPTION 'Paket Extend wajib dipilih'; END IF;
    SELECT * INTO priced FROM public.packages WHERE id=_package_id AND active
      AND time_mode IN ('duration','duration_midnight_cap') AND duration_minutes>0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak aktif atau tidak mendukung Extend'; END IF;
    SELECT rt.pricing_group INTO group_name FROM public.room_types rt
      JOIN public.rooms r ON r.room_type_id=rt.id
      WHERE r.id=stay.room_id AND r.status='occupied' AND rt.active;
    SELECT reservation_offer_private.year_end_room_price(priced.duration_minutes, pr.pricing_group, stay.ends_at, CASE stay.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)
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
$function$
$orig$),
('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','94e8f67675d972db337fe34c77063063','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',$orig$CREATE OR REPLACE FUNCTION public.resolve_stay_time_action(_transaction_id uuid, _action text, _package_id uuid, _expected_charge numeric, _payments jsonb, _session_id uuid, _request_idempotency_key uuid)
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
      'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'hours_billed',existing.hours_billed,'replayed',true);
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
    due := additional_hours * (CASE WHEN stay.ends_at + interval '15 minutes' >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at + interval '15 minutes' < timestamptz '2027-01-02 00:00:00+07' THEN 70000 ELSE 50000 END);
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
$orig$),
('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)','886957ed5d0831da495cc881817f4c5d','{postgres=X/postgres}',$orig$CREATE OR REPLACE FUNCTION stay_actions_private.extend_stay(_transaction_id uuid, _action text, _package_id uuid, _expected_charge numeric, _payments jsonb, _session_id uuid, _request_idempotency_key uuid)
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
      'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'hours_billed',existing.hours_billed,'replayed',true);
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
    due := additional_hours * (CASE WHEN stay.ends_at + interval '15 minutes' >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at + interval '15 minutes' < timestamptz '2027-01-02 00:00:00+07' THEN 70000 ELSE 50000 END);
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
$orig$),
('stay_actions_private.quote(uuid,uuid,uuid,integer)','ab4cd184bee4cee77694d49036b50279','{postgres=X/postgres,authenticated=X/postgres}',$orig$CREATE OR REPLACE FUNCTION stay_actions_private.quote(_transaction_id uuid, _package_id uuid, _target_room_id uuid, _add_count integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
END $function$
$orig$)
  ) as p(signature,original_hash,acl,definition) loop
    target := to_regprocedure(item.signature);
    select to_jsonb(p)-'prosrc' into b from pg_proc p where oid=target;
    execute item.definition;
    select to_jsonb(p)-'prosrc' into a from pg_proc p where oid=target;
    if a is distinct from b or (select md5(prosrc) from pg_proc where oid=target) is distinct from item.original_hash
      or (select proacl::text from pg_proc where oid=target) is distinct from item.acl then
      raise exception 'Rollback 0053 gagal diverifikasi: %', item.signature;
    end if;
  end loop;
end $rollback$;
