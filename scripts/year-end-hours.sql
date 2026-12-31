\set ON_ERROR_STOP on
-- Disposable fixture only. No production data, no network calls.
\i scripts/booking-dashboard-p24-fixture.sql
\i scripts/year-end-extended-fixture.sql
\i drizzle/migrations/0052_year_end_extended_overtime.sql
\i scripts/fixtures/walkin-live-package-calculator.sql
DROP FUNCTION public.check_in_booking(uuid);
\i DOKUMEN_PROYEK/ROLLBACK_PRA_0050_CHECK_IN_BOOKING_20261229.sql
\i drizzle/migrations/0050_booking_early_duration.sql
\i scripts/year-end-hours-quote-fixture.sql
REVOKE ALL ON FUNCTION public.check_in_booking(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.check_in_booking(uuid) TO authenticated;
INSERT INTO public.packages VALUES
 ('00000000-0000-0000-0000-000000000002','Paket 2 Jam',true,'duration_midnight_cap',120,'06:00','23:30',NULL),
 ('00000000-0000-0000-0000-000000000004','Paket 4 Jam',true,'duration_midnight_cap',240,'06:00','21:30',NULL),
 ('00000000-0000-0000-0000-000000000006','Paket 6 Jam',true,'duration_midnight_cap',360,'04:30','19:30',NULL),
 ('00000000-0000-0000-0000-000000000012','Paket 12 Jam',true,'duration',720,NULL,NULL,NULL),
 ('00000000-0000-0000-0000-000000000024','Paket 24 Jam',true,'duration',1440,NULL,NULL,NULL),
 ('00000000-0000-0000-0000-000000000007','Paket Pagi',true,'fixed_window',450,'08:30','12:00','16:00'),
 ('00000000-0000-0000-0000-000000000010','Paket Malam',true,'fixed_window',600,'21:30','04:00','08:00'),
 ('00000000-0000-0000-0000-000000000023','Paket Harian',true,'fixed_window',1380,'13:00','04:00','12:00'),
 ('00000000-0000-0000-0000-000000000008','Paket Mingguan',true,'fixed_days_checkout',10080,NULL,NULL,'12:00');
INSERT INTO public.rooms VALUES
 ('10000000-0000-0000-0000-000000000001',true,'ready'),
 ('10000000-0000-0000-0000-000000000002',true,'ready'),
 ('10000000-0000-0000-0000-000000000003',true,'ready');
-- Synthetic old fully paid Pagi booking, crossing holiday booking, unpaid booking.
INSERT INTO public.transactions VALUES
 ('20000000-0000-0000-0000-000000000001','FIXTURE-OLD','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000007','booking',135000,'weekend','2027-01-01 08:30+07','2027-01-01 16:00+07',NULL,NULL),
 ('20000000-0000-0000-0000-000000000002','FIXTURE-LATE','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','booking',100000,'weekend','2027-01-01 23:59+07','2027-01-02 01:59+07',NULL,NULL),
 ('20000000-0000-0000-0000-000000000003','FIXTURE-UNPAID','30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','booking',100000,'weekend','2027-01-01 23:59+07','2027-01-02 01:59+07',NULL,NULL);
INSERT INTO public.payments VALUES
 ('20000000-0000-0000-0000-000000000001',135000),
 ('20000000-0000-0000-0000-000000000002',100000),
 ('20000000-0000-0000-0000-000000000003',50000);
CREATE TEMP TABLE before_rows AS SELECT
 (SELECT jsonb_agg(to_jsonb(pack) ORDER BY pack.id) FROM packages pack) packages,
 (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM transactions t) transactions,
 (SELECT jsonb_agg(to_jsonb(pay) ORDER BY pay.transaction_id) FROM payments pay) payments;
\i supabase/pending/20261230_year_end_24h_hours_REVIEW_ONLY.sql
DO $test$
DECLARE p record; d timestamptz; e timestamptz; checked record; guard text; denied boolean; expected boolean; limit_flag boolean;
BEGIN
 IF EXISTS (SELECT 1 FROM before_rows b WHERE
    b.packages IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(pack) ORDER BY pack.id) FROM packages pack)
 OR b.transactions IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM transactions t)
 OR b.payments IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(pay) ORDER BY pay.transaction_id) FROM payments pay)) THEN RAISE EXCEPTION 'Unexpected historical data change'; END IF;
 FOR p IN SELECT * FROM packages WHERE duration_minutes IN (120,240,360) LOOP
  FOREACH d IN ARRAY ARRAY['2026-12-31 00:00+07'::timestamptz,'2026-12-31 23:59+07','2027-01-01 04:00+07','2027-01-01 23:59:59.999999+07'] LOOP
   SELECT ends_at INTO e FROM public.calculate_package_stay_times(p.id,d);
   IF e IS DISTINCT FROM d + p.duration_minutes * interval '1 minute' THEN RAISE EXCEPTION 'Holiday full duration failed'; END IF;
  END LOOP;
  FOREACH d IN ARRAY ARRAY['2026-12-30 23:59:59+07'::timestamptz,'2027-01-02 00:00+07','2027-12-31 00:00+07'] LOOP
   denied:=false;
   BEGIN PERFORM * FROM public.calculate_package_stay_times(p.id,d); EXCEPTION WHEN raise_exception THEN denied:=true; END;
   IF NOT denied THEN RAISE EXCEPTION 'Ordinary hour rule bypassed'; END IF;
  END LOOP;
 END LOOP;
 FOR checked IN SELECT * FROM (VALUES
   (450,'2027-01-01 08:30+07'::timestamptz,'2027-01-01 16:00+07'::timestamptz),
   (600,'2027-01-01 21:30+07','2027-01-02 08:00+07'),
   (1380,'2027-01-01 13:00+07','2027-01-02 12:00+07'),
   (720,'2027-01-01 23:59+07','2027-01-02 11:59+07'),
   (1440,'2027-01-01 23:59+07','2027-01-02 23:59+07'),
   (10080,'2027-01-01 13:00+07','2027-01-08 12:00+07')
 ) AS v(minutes,starts,ends) LOOP
  SELECT t.ends_at INTO e FROM packages pack CROSS JOIN LATERAL public.calculate_package_stay_times(pack.id,checked.starts) t WHERE pack.duration_minutes=checked.minutes;
  IF e IS DISTINCT FROM checked.ends THEN RAISE EXCEPTION 'Unchanged package failed: %',checked.minutes; END IF;
 END LOOP;
 -- Test exact guard from every patched Extend quote/commit path, with fixture values.
 FOR checked IN SELECT * FROM (VALUES
  ('public.quote_stay_time_action(uuid,text,uuid)','priced','stay.ends_at','next_end'),
  ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','package_record','stay.ends_at','next_deadline'),
  ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)','package_record','stay.ends_at','next_deadline'),
  ('stay_actions_private.quote(uuid,uuid,uuid,integer)','p','t.ends_at','deadline')
 ) AS v(signature,pkg,starts,deadline) LOOP
  SELECT split_part(split_part(prosrc,'IF '||checked.pkg||'.time_mode=''duration_midnight_cap'' AND NOT (',2),') AND '||checked.deadline,1) INTO guard FROM pg_proc WHERE oid=to_regprocedure(checked.signature);
  IF guard IS NULL OR guard='' OR position('THEN' in guard)>0 THEN RAISE EXCEPTION 'Extend predicate missing: %',checked.signature; END IF;
  guard:=replace(replace(guard,checked.pkg||'.duration_minutes','$1'),checked.starts,'$2');
  FOREACH d IN ARRAY ARRAY['2026-12-30 23:59:59+07'::timestamptz,'2026-12-31 00:00+07','2027-01-01 23:59:59+07','2027-01-02 00:00+07'] LOOP
   expected:=d >= '2026-12-31 00:00+07'::timestamptz AND d < '2027-01-02 00:00+07'::timestamptz;
   EXECUTE 'SELECT '||guard INTO limit_flag USING 120,d;
   IF limit_flag IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Extend special period mismatch'; END IF;
  END LOOP;
 END LOOP;
END $test$;
\i supabase/pending/20261231_new_year_revised_rates_REVIEW_ONLY.sql
\i supabase/pending/20261231_new_year_revised_hours_REVIEW_ONLY.sql
DO $revised$
DECLARE p record; d date; m integer; e timestamptz; s timestamptz; denied boolean; g text; expected integer; i integer;
BEGIN
 FOR p IN SELECT * FROM packages WHERE duration_minutes IN (240,360) LOOP
  FOR d IN SELECT generate_series(date '2026-12-31',date '2027-01-01',interval '1 day')::date LOOP
   FOREACH m IN ARRAY CASE WHEN p.duration_minutes=240 THEN ARRAY[240,1260] ELSE ARRAY[300,1140] END LOOP
    s:=(d::timestamp+m*interval '1 minute') AT TIME ZONE 'Asia/Jakarta';
    SELECT ends_at INTO e FROM public.calculate_package_stay_times(p.id,s);
    IF e IS DISTINCT FROM s+p.duration_minutes*interval '1 minute' THEN RAISE EXCEPTION 'Revised duration failed'; END IF;
   END LOOP;
   FOREACH m IN ARRAY CASE WHEN p.duration_minutes=240 THEN ARRAY[239,1261] ELSE ARRAY[299,1141] END LOOP
    s:=(d::timestamp+m*interval '1 minute') AT TIME ZONE 'Asia/Jakarta';
    denied:=false;
    BEGIN PERFORM * FROM public.calculate_package_stay_times(p.id,s); EXCEPTION WHEN raise_exception THEN denied:=true; END;
    IF NOT denied THEN RAISE EXCEPTION 'Revised hour guard failed'; END IF;
   END LOOP;
  END LOOP;
  i:=0;
  FOREACH g IN ARRAY ARRAY['standard','superior','deluxe'] LOOP
   expected:=CASE WHEN p.duration_minutes=240 THEN 140000 ELSE 180000 END+i*10000;
   IF reservation_offer_private.year_end_room_price(p.duration_minutes,g,'2026-12-31 10:00+07',1) IS DISTINCT FROM expected::numeric THEN RAISE EXCEPTION 'Revised price failed'; END IF;
   i:=i+1;
  END LOOP;
 END LOOP;
END $revised$;

-- Clock override only on disposable fixture AFTER exact migration hashes are validated.
DO $clock$
DECLARE d text;
BEGIN
 SELECT pg_get_functiondef('public.check_in_booking(uuid)'::regprocedure) INTO d;
 EXECUTE replace(d,'server_now timestamptz := now();','server_now timestamptz := current_setting(''test.booking_clock'')::timestamptz;');
END $clock$;
SELECT set_config('test.booking_clock','2027-01-01 08:30+07',false);
SELECT public.check_in_booking('20000000-0000-0000-0000-000000000001');
SELECT set_config('test.booking_clock','2027-01-02 00:05+07',false);
SELECT public.check_in_booking('20000000-0000-0000-0000-000000000002');
DO $check$
DECLARE denied boolean:=false;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM transactions WHERE transaction_number='FIXTURE-OLD' AND status='check_in' AND price_snapshot=135000 AND ends_at='2027-01-01 16:00+07') THEN RAISE EXCEPTION 'Old fixed booking broken'; END IF;
 IF NOT EXISTS (SELECT 1 FROM transactions WHERE transaction_number='FIXTURE-LATE' AND status='check_in' AND ends_at='2027-01-02 01:59+07') THEN RAISE EXCEPTION 'Holiday crossing booking broken'; END IF;
 BEGIN PERFORM public.check_in_booking('20000000-0000-0000-0000-000000000003'); EXCEPTION WHEN raise_exception THEN
  IF SQLERRM NOT LIKE '%dilunasi%' THEN RAISE; END IF; denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Unpaid booking passed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM transactions WHERE transaction_number='FIXTURE-UNPAID' AND status='booking') THEN RAISE EXCEPTION 'Unpaid booking changed'; END IF;
END $check$;

-- Existing paid holiday bookings must remain usable after the revised cutoff.
INSERT INTO public.rooms VALUES
 ('10000000-0000-0000-0000-000000000004',true,'ready'),
 ('10000000-0000-0000-0000-000000000006',true,'ready');
INSERT INTO public.transactions VALUES
 ('20000000-0000-0000-0000-000000000004','FIXTURE-OLD-P4','30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000004','booking',120000,'weekend','2026-12-31 22:00+07','2027-01-01 02:00+07',NULL,NULL),
 ('20000000-0000-0000-0000-000000000006','FIXTURE-OLD-P6','30000000-0000-0000-0000-000000000006','10000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000006','booking',140000,'weekend','2026-12-31 20:00+07','2027-01-01 02:00+07',NULL,NULL);
INSERT INTO public.payments VALUES
 ('20000000-0000-0000-0000-000000000004',120000),
 ('20000000-0000-0000-0000-000000000006',140000);
SELECT set_config('test.booking_clock','2026-12-31 22:05+07',false);
SELECT public.check_in_booking('20000000-0000-0000-0000-000000000004');
SELECT set_config('test.booking_clock','2026-12-31 20:05+07',false);
SELECT public.check_in_booking('20000000-0000-0000-0000-000000000006');
DO $legacy$
BEGIN
 IF (SELECT count(*) FROM transactions WHERE transaction_number IN ('FIXTURE-OLD-P4','FIXTURE-OLD-P6') AND status='check_in' AND ends_at='2027-01-01 02:00+07' AND price_snapshot=CASE WHEN transaction_number='FIXTURE-OLD-P4' THEN 120000 ELSE 140000 END)<>2 THEN RAISE EXCEPTION 'Existing P4/P6 booking compatibility failed'; END IF;
END $legacy$;

-- Execute the exact new Extend predicates from all four audited RPC bodies.
DO $extend_windows$
DECLARE r record; guard text; d date; m integer; duration integer; s timestamptz; denied boolean; expected boolean;
BEGIN
 FOR r IN SELECT * FROM (VALUES
 ('public.quote_stay_time_action(uuid,text,uuid)','priced','stay.ends_at'),
 ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','package_record','stay.ends_at'),
 ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)','package_record','stay.ends_at'),
 ('stay_actions_private.quote(uuid,uuid,uuid,integer)','p','t.ends_at')
 ) AS v(signature,pkg,starts) LOOP
 SELECT split_part(split_part(prosrc,'IF '||r.starts||' >= timestamptz ''2026-12-31 00:00:00+07''',2),' THEN RAISE EXCEPTION ''Extend di luar jam paket New Year Edition''',1) INTO guard FROM pg_proc WHERE oid=to_regprocedure(r.signature);
 IF guard IS NULL OR guard='' THEN RAISE EXCEPTION 'Extend window guard missing: %',r.signature; END IF;
 guard:=r.starts||' >= timestamptz ''2026-12-31 00:00:00+07'''||guard;
 guard:=replace(replace(guard,r.pkg||'.duration_minutes','$1'),r.starts,'$2');
 FOREACH duration IN ARRAY ARRAY[120,240,360] LOOP
 FOR d IN SELECT generate_series(date '2026-12-30',date '2027-01-02',interval '1 day')::date LOOP
 FOREACH m IN ARRAY ARRAY[0,239,240,299,300,1140,1141,1260,1261,1439] LOOP
 s:=(d::timestamp+m*interval '1 minute') AT TIME ZONE 'Asia/Jakarta';
 expected:=d BETWEEN date '2026-12-31' AND date '2027-01-01' AND ((duration=240 AND m NOT BETWEEN 240 AND 1260) OR (duration=360 AND m NOT BETWEEN 300 AND 1140));
 EXECUTE 'SELECT '||guard INTO denied USING duration,s;
 IF denied IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Extend window mismatch: %, %, %',r.signature,duration,s; END IF;
 END LOOP;
 END LOOP;
 END LOOP;
 END LOOP;
END $extend_windows$;
