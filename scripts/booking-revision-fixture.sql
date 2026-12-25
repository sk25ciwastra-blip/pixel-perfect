-- Run after the existing disposable room-transfer fixture and transfer migration.
ALTER TABLE public.transactions ADD COLUMN updated_at timestamptz DEFAULT now(),
 ADD COLUMN demo_archived_at timestamptz, ADD COLUMN base_price_snapshot numeric,
 ADD COLUMN extra_guest_charge numeric DEFAULT 0, ADD COLUMN minimum_dp_amount_snapshot numeric;
ALTER TABLE public.packages ADD COLUMN checkin_start_time time, ADD COLUMN checkin_end_time time, ADD COLUMN checkout_time time;
CREATE TABLE public.finance_refunds(transaction_id uuid);
CREATE TABLE public.booking_owner_events(transaction_id uuid,action text,performed_by uuid,confirmed_number text,reason text,prior_status text,
 before_check_in timestamptz,before_check_out timestamptz,after_check_in timestamptz,after_check_out timestamptz,original_price_snapshot numeric,received_amount_snapshot numeric);
CREATE TABLE public.operational_calendar(calendar_date date,owner_override text,event_type text,is_national_holiday boolean);
CREATE SCHEMA reservation_offer_private;
CREATE OR REPLACE FUNCTION reservation_offer_private.year_end_room_price(duration_minutes integer, pricing_group text, started timestamp with time zone, regular_price numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
SELECT CASE WHEN started >= timestamptz '2026-12-31 00:00:00+07'
             AND started < timestamptz '2027-01-01 05:00:00+07'
 THEN COALESCE((SELECT CASE pricing_group WHEN 'standard' THEN v.standard WHEN 'superior' THEN v.superior WHEN 'deluxe' THEN v.deluxe END
   FROM (VALUES (120,100000,110000,120000),
     (240,120000,130000,140000),
     (360,140000,150000,160000),
     (720,340000,350000,360000),
     (1440,440000,450000,460000),
     (600,290000,300000,310000),
     (450,270000,280000,290000),
     (1380,380000,390000,400000)) AS v(minutes,standard,superior,deluxe)
   WHERE v.minutes=duration_minutes),regular_price) ELSE regular_price END
$function$
;
CREATE OR REPLACE FUNCTION public.calculate_package_stay_times(_package_id uuid, _started_at timestamp with time zone DEFAULT now())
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
;
CREATE OR REPLACE FUNCTION public.get_operational_day_mode(_calendar_date date)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  calendar_row public.operational_calendar%ROWTYPE;
BEGIN
  SELECT *
  INTO calendar_row
  FROM public.operational_calendar
  WHERE calendar_date = _calendar_date;

  -- Highest priority: Owner decision.
  IF calendar_row.owner_override IS NOT NULL THEN
    RETURN calendar_row.owner_override;
  END IF;

  -- National holidays automatically use weekend pricing.
  -- Keep the old boolean compatible with migration 00011.
  IF (calendar_row.event_type = 'national_holiday' OR (calendar_row.event_type = 'collective_leave' AND _calendar_date >= DATE '2026-12-24'))
     OR COALESCE(calendar_row.is_national_holiday, false) THEN
    RETURN 'weekend';
  END IF;

  -- Cuti bersama uses weekend pricing for check-in dates from 24 Dec 2026.

  -- Monday (1) through Thursday (4) = weekday.
  IF EXTRACT(ISODOW FROM _calendar_date) BETWEEN 1 AND 4 THEN
    RETURN 'weekday';
  END IF;

  -- Friday (5) through Sunday (7) = weekend.
  RETURN 'weekend';
END;
$function$
;
CREATE OR REPLACE FUNCTION public.calculate_scheduled_booking_times(_package_id uuid, _scheduled_check_in timestamp with time zone)
 RETURNS TABLE(scheduled_check_in timestamp with time zone, scheduled_check_out timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  calculated_started_at timestamptz;
  calculated_ends_at timestamptz;
BEGIN

  IF _scheduled_check_in IS NULL THEN
    RAISE EXCEPTION 'Tanggal dan jam check-in wajib dipilih';
  END IF;

  SELECT
    t.started_at,
    t.ends_at
  INTO
    calculated_started_at,
    calculated_ends_at
  FROM public.calculate_package_stay_times(
    _package_id,
    _scheduled_check_in
  ) t;

  IF calculated_started_at IS NULL
     OR calculated_ends_at IS NULL
     OR calculated_ends_at <= calculated_started_at THEN
    RAISE EXCEPTION 'Jadwal booking tidak valid';
  END IF;

  scheduled_check_in := calculated_started_at;
  scheduled_check_out := calculated_ends_at;

  RETURN NEXT;

END;
$function$
;
CREATE OR REPLACE FUNCTION public.finance_booking_payment_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  total_paid numeric;
BEGIN
  IF NEW.status <> 'booking' THEN
    RETURN NEW;
  END IF;

  IF NEW.price_snapshot IS NULL OR NEW.price_snapshot <= 0 THEN
    RAISE EXCEPTION 'Booking wajib memiliki tagihan valid';
  END IF;

  -- Legacy bookings created before the snapshot column existed are not
  -- retroactively reinterpreted by a later Owner setting change.
  IF NEW.minimum_dp_amount_snapshot IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO total_paid
  FROM public.payments p
  WHERE p.transaction_id = NEW.id;

  IF total_paid < NEW.minimum_dp_amount_snapshot THEN
    RAISE EXCEPTION 'Booking wajib memiliki DP minimum sesuai snapshot transaksi';
  END IF;

  IF total_paid > NEW.price_snapshot THEN
    RAISE EXCEPTION 'Total pembayaran melebihi tagihan transaksi';
  END IF;

  RETURN NEW;
END;
$function$
;
CREATE CONSTRAINT TRIGGER finance_booking_payment_guard_trigger AFTER INSERT OR UPDATE OF status,price_snapshot ON public.transactions
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.finance_booking_payment_guard();
CREATE FUNCTION public.reschedule_booking_owner(uuid,text,timestamptz,text) RETURNS text LANGUAGE sql AS $$ SELECT 'legacy'::text $$;
INSERT INTO public.packages(id,active,time_mode,duration_minutes) VALUES('cccccccc-cccc-4ccc-8ccc-ccccccccccc2',true,'duration',240);
INSERT INTO public.package_room_type_prices(package_id,pricing_group,weekday_price,weekend_price) VALUES
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','standard',90000,90000),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','superior',150000,150000),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','deluxe',250000,250000);
INSERT INTO public.payments(transaction_id,amount,method,kind,recorded_by,cash_session_id)
 VALUES('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',120000,'Cash','payment','11111111-1111-4111-8111-111111111111','dddddddd-dddd-4ddd-8ddd-dddddddddddd');
