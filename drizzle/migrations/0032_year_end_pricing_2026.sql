-- B25 one-off New Year pricing. Check-in timestamps are absolute; WIB is explicit.
-- No regular catalog values or historical transactions are modified.
CREATE OR REPLACE FUNCTION reservation_offer_private.year_end_room_price(
  duration_minutes integer, pricing_group text, started timestamptz, regular_price numeric
) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $ny$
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
$ny$;
REVOKE ALL ON FUNCTION reservation_offer_private.year_end_room_price(integer,text,timestamptz,numeric) FROM PUBLIC,anon,authenticated;

--> statement-breakpoint
-- Patch the installed authoritative functions with exact-match guards. A drifted
-- definition fails the migration atomically rather than weakening payment checks.
DO $patch$
DECLARE
  def text;
  old_part text;
  new_part text;
  actual_count integer;
  step record;
BEGIN
  FOR step IN SELECT * FROM (VALUES
    ($sig$public.get_operational_day_mode(date)$sig$, $old$calendar_row.event_type = 'national_holiday'$old$, $new$(calendar_row.event_type = 'national_holiday' OR (calendar_row.event_type = 'collective_leave' AND _calendar_date >= DATE '2026-12-24'))$new$, 1),
    ($sig$public.get_operational_day_mode(date)$sig$, $old$-- collective_leave intentionally has no automatic pricing effect.
  -- It falls through to the normal day-of-week rule.$old$, $new$-- Cuti bersama uses weekend pricing for check-in dates from 24 Dec 2026.$new$, 1),
    ($sig$public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer)$sig$, $old$CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END$old$, $new$reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, CASE WHEN _mode = 'booking' THEN planned_check_in ELSE actual_started_at END, CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)$new$, 2),
    ($sig$public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer)$sig$, $old$OR total_price IS DISTINCT FROM q.total_price OR public.get_operational_day_mode$old$, $new$OR total_price IS DISTINCT FROM q.total_price OR (current_started >= timestamptz '2026-12-31 00:00:00+07' AND current_started < timestamptz '2027-01-01 05:00:00+07') IS DISTINCT FROM (actual_started_at >= timestamptz '2026-12-31 00:00:00+07' AND actual_started_at < timestamptz '2027-01-01 05:00:00+07') OR public.get_operational_day_mode$new$, 1),
    ($sig$public.create_reservation_combined(text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer)$sig$, $old$CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END$old$, $new$reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, CASE WHEN _mode = 'booking' THEN planned_check_in ELSE actual_started_at END, CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)$new$, 1),
    ($sig$public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamp with time zone,uuid,uuid,integer)$sig$, $old$CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END$old$, $new$reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, CASE WHEN _mode = 'booking' THEN planned_check_in ELSE actual_started_at END, CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)$new$, 1),
    ($sig$public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamp with time zone,uuid,uuid)$sig$, $old$CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END$old$, $new$reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, CASE WHEN _mode = 'booking' THEN planned_check_in ELSE actual_started_at END, CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)$new$, 1),
    ($sig$public.quote_limited_walkin(uuid,uuid,uuid,integer)$sig$, $old$case when season='weekday' then pr.weekday_price else pr.weekend_price end$old$, $new$reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, s, case when season='weekday' then pr.weekday_price else pr.weekend_price end)$new$, 1),
    ($sig$reservation_offer_private.terms(uuid,uuid,timestamp with time zone)$sig$, $old$case day when 'weekday' then pr.weekday_price when 'weekend' then pr.weekend_price end$old$, $new$reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, starts, case day when 'weekday' then pr.weekday_price when 'weekend' then pr.weekend_price end)$new$, 1),
    ($sig$public.transfer_room_with_charge(uuid,uuid,text,text,numeric,jsonb,uuid,uuid)$sig$, $old$CASE booked.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END$old$, $new$reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, COALESCE(booked.scheduled_check_in,booked.started_at), CASE booked.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)$new$, 2)
  ) AS patches(signature, old_part, new_part, expected_count) LOOP
    SELECT pg_get_functiondef(to_regprocedure(step.signature)) INTO def;
    IF def IS NULL THEN RAISE EXCEPTION 'Missing expected pricing function: %', step.signature; END IF;
    old_part := step.old_part; new_part := step.new_part;
    actual_count := (length(def) - length(replace(def, old_part, ''))) / length(old_part);
    IF actual_count <> step.expected_count THEN
      RAISE EXCEPTION 'Pricing migration guard: % expected % matches, got %', step.signature, step.expected_count, actual_count;
    END IF;
    EXECUTE replace(def, old_part, new_part);
  END LOOP;
END
$patch$;
