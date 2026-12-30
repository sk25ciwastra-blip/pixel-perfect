-- REVIEW ONLY. Requires verified active PR 572 backend, runtime tests and coordinated publication.
BEGIN;
DO $patch$
DECLARE item record; f regprocedure; src text; def text; meta jsonb; after_meta jsonb;
BEGIN
 FOR item IN SELECT * FROM (VALUES
 ('public.calculate_package_stay_times(uuid,timestamp with time zone)','43bef201db37eb02949a18edfb88e560',
 $old$  IF pkg.time_mode = 'duration' OR$old$,
 $new$  IF _started_at >= timestamptz '2026-12-31 00:00+07' AND _started_at < timestamptz '2027-01-02 00:00+07' AND (
 (pkg.duration_minutes=240 AND date_trunc('minute',local_started)::time NOT BETWEEN time '04:00' AND time '21:00') OR
 (pkg.duration_minutes=360 AND date_trunc('minute',local_started)::time NOT BETWEEN time '05:00' AND time '19:00')) THEN
 RAISE EXCEPTION 'Check-in di luar jam paket New Year Edition';
 END IF;
  IF pkg.time_mode = 'duration' OR$new$),
 ('public.check_in_booking(uuid)','de9b6174f423c5cb9d4e0d7a1bcd9b7e',
 $old$     AND server_now >= timestamptz '2027-01-02 00:00:00+07'$old$,
 $new$     AND (server_now >= timestamptz '2027-01-02 00:00+07' OR (
 server_now >= selected_transaction.scheduled_check_in AND
 ((selected_package.duration_minutes=240 AND date_trunc('minute',server_now AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '04:00' AND time '21:00') OR
 (selected_package.duration_minutes=360 AND date_trunc('minute',server_now AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '05:00' AND time '19:00'))))$new$)
 ) AS v(signature,fingerprint,old_text,new_text) LOOP
 f:=to_regprocedure(item.signature);
 SELECT prosrc,pg_get_functiondef(oid),to_jsonb(pg_proc)-'prosrc' INTO src,def,meta FROM pg_proc WHERE oid=f;
 IF src IS NULL OR md5(src) IS DISTINCT FROM item.fingerprint THEN RAISE EXCEPTION 'Function drift: %',item.signature; END IF;
 IF length(src)-length(replace(src,item.old_text,''))<>length(item.old_text) THEN RAISE EXCEPTION 'Anchor mismatch: %',item.signature; END IF;
 EXECUTE replace(def,item.old_text,item.new_text);
 SELECT to_jsonb(pg_proc)-'prosrc' INTO after_meta FROM pg_proc WHERE oid=f;
 IF meta IS DISTINCT FROM after_meta THEN RAISE EXCEPTION 'Metadata drift: %',item.signature; END IF;
 END LOOP;
END $patch$;
-- Extend quote/commit and early-arrival compatibility still require audit and tests.
-- Do not activate independently.
COMMIT;
