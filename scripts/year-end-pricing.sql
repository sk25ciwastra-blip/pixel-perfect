\set ON_ERROR_STOP on
CREATE SCHEMA reservation_offer_private;
CREATE ROLE anon;
CREATE ROLE authenticated;
\i /tmp/b25-year-end-helper.sql
DO $assert$
DECLARE
  v record;
  g text;
  expected numeric;
  actual numeric;
BEGIN
  FOR v IN SELECT * FROM (VALUES (120,100000,110000,120000),(240,120000,130000,140000),(360,140000,150000,160000),(720,340000,350000,360000),(1440,440000,450000,460000),(600,290000,300000,310000),(450,270000,280000,290000),(1380,380000,390000,400000)) AS rates(minutes,standard,superior,deluxe)
  LOOP
    FOREACH g IN ARRAY ARRAY['standard','superior','deluxe'] LOOP
      expected := CASE g WHEN 'standard' THEN v.standard WHEN 'superior' THEN v.superior ELSE v.deluxe END;
      IF reservation_offer_private.year_end_room_price(v.minutes,g,'2026-12-31 00:00:00+07',1) <> expected OR
         reservation_offer_private.year_end_room_price(v.minutes,g,'2027-01-01 04:59:59+07',1) <> expected OR
         reservation_offer_private.year_end_room_price(v.minutes,g,'2026-12-30 23:59:59+07',1) <> 1 OR
         reservation_offer_private.year_end_room_price(v.minutes,g,'2027-01-01 05:00:00+07',1) <> 1 THEN
        RAISE EXCEPTION 'Unexpected tariff for % / %', v.minutes,g;
      END IF;
    END LOOP;
  END LOOP;
  IF reservation_offer_private.year_end_room_price(10080,'standard','2026-12-31 10:00:00+07',800000) <> 800000 THEN RAISE EXCEPTION 'Weekly price changed'; END IF;
END $assert$;
