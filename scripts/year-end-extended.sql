\set ON_ERROR_STOP on
\i scripts/year-end-extended-fixture.sql
\i supabase/pending/20261230_year_end_extended_overtime_REVIEW_ONLY.sql
DO $assert$
DECLARE
  v record;
  g text;
  expected numeric;
  expr text;
  actual numeric;
  deadline timestamptz;
  f record;
BEGIN
  FOR v IN SELECT * FROM (VALUES (120,100000,110000,120000),(240,120000,130000,140000),(360,140000,150000,160000),(720,340000,350000,360000),(1440,440000,450000,460000),(600,290000,300000,310000),(450,270000,280000,290000),(1380,380000,390000,400000)) AS rates(minutes,standard,superior,deluxe) LOOP
    FOREACH g IN ARRAY ARRAY['standard','superior','deluxe'] LOOP
      expected := CASE g WHEN 'standard' THEN v.standard WHEN 'superior' THEN v.superior ELSE v.deluxe END;
      IF reservation_offer_private.year_end_room_price(v.minutes,g,'2026-12-31 00:00:00+07',1) <> expected OR
         reservation_offer_private.year_end_room_price(v.minutes,g,'2027-01-01 05:00:00+07',1) <> expected OR
         reservation_offer_private.year_end_room_price(v.minutes,g,'2027-01-01 23:59:59.999999+07',1) <> expected OR
         reservation_offer_private.year_end_room_price(v.minutes,g,'2026-12-30 23:59:59.999999+07',1) <> 1 OR
         reservation_offer_private.year_end_room_price(v.minutes,g,'2027-01-02 00:00:00+07',1) <> 1 THEN
        RAISE EXCEPTION 'Unexpected extended tariff for % / %',v.minutes,g;
      END IF;
    END LOOP;
  END LOOP;
  IF reservation_offer_private.year_end_room_price(10080,'standard','2027-01-01 12:00:00+07',800000) <> 800000 THEN RAISE EXCEPTION 'Weekly price changed'; END IF;
  -- Exercise the actual rate expression extracted from each patched function.
  FOR f IN SELECT prosrc,oid::regprocedure::text signature FROM pg_proc WHERE oid IN (
    'public.quote_stay_time_action(uuid,text,uuid)'::regprocedure,
    'public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)'::regprocedure,
    'stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)'::regprocedure
  ) LOOP
    expr := substring(f.prosrc from '\(CASE WHEN stay\.ends_at \+ interval ''15 minutes''[^;]*?END\)');
    IF expr IS NULL THEN RAISE EXCEPTION 'Overtime price expression missing: %', f.signature; END IF;
    expr := replace(expr,'stay.ends_at','$1');
    FOR v IN SELECT * FROM (VALUES
      ('2026-12-30 23:44:59+07'::timestamptz,50000),
      ('2026-12-30 23:45:00+07'::timestamptz,70000),
      ('2027-01-01 23:44:59+07'::timestamptz,70000),
      ('2027-01-01 23:45:00+07'::timestamptz,50000)
    ) AS boundaries(deadline,rate) LOOP
      EXECUTE 'SELECT '||expr INTO actual USING v.deadline;
      IF actual<>v.rate THEN RAISE EXCEPTION 'Overtime rate mismatch %: %',f.signature,v.deadline; END IF;
    END LOOP;
  END LOOP;
END $assert$;
