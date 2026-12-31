-- REVIEW ONLY: coordinate frontend publication and backend activation.
-- No DML; preserve original bookings, payments and regular catalog.
set local lock_timeout = '5s';
DO $patch$
DECLARE target regprocedure; body_before text; definition text; metadata_before jsonb; metadata_after jsonb;
BEGIN
 target := to_regprocedure('reservation_offer_private.year_end_room_price(integer,text,timestamp with time zone,numeric)');
 SELECT prosrc,pg_get_functiondef(oid),to_jsonb(pg_proc)-'prosrc' INTO body_before,definition,metadata_before FROM pg_proc WHERE oid=target;
 IF body_before IS NULL OR md5(body_before) <> '37cf3ae40e6bc820bb4ce9d0de76e760' THEN
  RAISE EXCEPTION 'New Year price preflight mismatch';
 END IF;
 definition := replace(replace(definition,'(240,120000,130000,140000)','(240,140000,150000,160000)'),'(360,140000,150000,160000)','(360,180000,190000,200000)');
 IF position('(240,140000,150000,160000)' in definition)=0 OR position('(360,180000,190000,200000)' in definition)=0 THEN RAISE EXCEPTION 'Rate substitution failed'; END IF;
 EXECUTE definition;
 SELECT to_jsonb(pg_proc)-'prosrc' INTO metadata_after FROM pg_proc WHERE oid=target;
 IF metadata_before IS DISTINCT FROM metadata_after THEN RAISE EXCEPTION 'Pricing metadata changed'; END IF;
END $patch$;
-- Hours and existing-booking compatibility require a separate audited patch.
-- Do not activate this file independently before that patch and CI are complete.
