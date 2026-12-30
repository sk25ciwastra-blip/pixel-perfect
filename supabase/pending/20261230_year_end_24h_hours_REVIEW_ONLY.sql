-- REVIEW ONLY: explicit Owner LIVE activation required after CI and backup/rollback checks.
-- No row writes; preserve all historical prices, reservations, payments, package settings.
-- One-off P2/P4/P6 full-duration 24h availability, 31 Dec–1 Jan WIB.
BEGIN;
DO $patch$
DECLARE
 item record; target regprocedure; original text; replacement text; definition text;
 metadata_before jsonb; metadata_after jsonb;
BEGIN
 FOR item IN SELECT * FROM (VALUES
  ('public.calculate_package_stay_times(uuid,timestamp with time zone)', '510407cc353d2ad086f178afe3187287', '43bef201db37eb02949a18edfb88e560', $old$IF pkg.time_mode = 'duration' THEN$old$, $new$IF pkg.time_mode = 'duration' OR (pkg.time_mode = 'duration_midnight_cap' AND pkg.duration_minutes IN (120,240,360) AND _started_at >= timestamptz '2026-12-31 00:00:00+07' AND _started_at < timestamptz '2027-01-02 00:00:00+07') THEN$new$),
  ('public.check_in_booking(uuid)', '1101d48535f903c59851ee89d47ebbb1', 'de9b6174f423c5cb9d4e0d7a1bcd9b7e', $old$  IF is_duration_package THEN$old$, $new$  -- A full-duration holiday booking that crosses the end of the holiday
  -- must remain usable for a late arrival after the holiday ends.
  IF selected_package.time_mode = 'duration_midnight_cap'
     AND selected_package.duration_minutes IN (120,240,360)
     AND selected_transaction.scheduled_check_in >= timestamptz '2026-12-31 00:00:00+07' AND selected_transaction.scheduled_check_in < timestamptz '2027-01-02 00:00:00+07'
     AND selected_transaction.scheduled_check_out = selected_transaction.scheduled_check_in + selected_package.duration_minutes * interval '1 minute'
     AND server_now >= timestamptz '2027-01-02 00:00:00+07'
     AND server_now < selected_transaction.scheduled_check_out THEN
    actual_ends_at := selected_transaction.scheduled_check_out;
  ELSIF is_duration_package THEN$new$),
  ('public.quote_stay_time_action(uuid,text,uuid)', '1e92fa95daff05d33f1c1cf563aa59a4', 'cef31d1883f9de6832eee232b5220a8d', $old$IF priced.time_mode='duration_midnight_cap' AND next_end >$old$, $new$IF priced.time_mode='duration_midnight_cap' AND NOT (priced.duration_minutes IN (120,240,360) AND stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07') AND next_end >$new$),
  ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '94e8f67675d972db337fe34c77063063', '88c1039ba7ad205c3da44f5d69c0c6c2', $old$IF package_record.time_mode='duration_midnight_cap' AND next_deadline >$old$, $new$IF package_record.time_mode='duration_midnight_cap' AND NOT (package_record.duration_minutes IN (120,240,360) AND stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07') AND next_deadline >$new$),
  ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '886957ed5d0831da495cc881817f4c5d', '1d0326ce8f84cf971fdbcd40b32827e4', $old$IF package_record.time_mode='duration_midnight_cap' AND next_deadline >$old$, $new$IF package_record.time_mode='duration_midnight_cap' AND NOT (package_record.duration_minutes IN (120,240,360) AND stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07') AND next_deadline >$new$),
  ('stay_actions_private.quote(uuid,uuid,uuid,integer)', 'ab4cd184bee4cee77694d49036b50279', '5048a3c372a1262921a3a1b72ebd94c7', $old$IF p.time_mode='duration_midnight_cap' AND deadline>$old$, $new$IF p.time_mode='duration_midnight_cap' AND NOT (p.duration_minutes IN (120,240,360) AND t.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND t.ends_at < timestamptz '2027-01-02 00:00:00+07') AND deadline>$new$)
 ) AS p(signature,before_hash,after_hash,old_text,new_text) LOOP
   target:=to_regprocedure(item.signature);
   IF target IS NULL OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IS DISTINCT FROM item.before_hash THEN
     RAISE EXCEPTION 'Holiday hours preflight mismatch: %',item.signature;
   END IF;
 END LOOP;
 FOR item IN SELECT * FROM (VALUES
  ('public.calculate_package_stay_times(uuid,timestamp with time zone)', '510407cc353d2ad086f178afe3187287', '43bef201db37eb02949a18edfb88e560', $old$IF pkg.time_mode = 'duration' THEN$old$, $new$IF pkg.time_mode = 'duration' OR (pkg.time_mode = 'duration_midnight_cap' AND pkg.duration_minutes IN (120,240,360) AND _started_at >= timestamptz '2026-12-31 00:00:00+07' AND _started_at < timestamptz '2027-01-02 00:00:00+07') THEN$new$),
  ('public.check_in_booking(uuid)', '1101d48535f903c59851ee89d47ebbb1', 'de9b6174f423c5cb9d4e0d7a1bcd9b7e', $old$  IF is_duration_package THEN$old$, $new$  -- A full-duration holiday booking that crosses the end of the holiday
  -- must remain usable for a late arrival after the holiday ends.
  IF selected_package.time_mode = 'duration_midnight_cap'
     AND selected_package.duration_minutes IN (120,240,360)
     AND selected_transaction.scheduled_check_in >= timestamptz '2026-12-31 00:00:00+07' AND selected_transaction.scheduled_check_in < timestamptz '2027-01-02 00:00:00+07'
     AND selected_transaction.scheduled_check_out = selected_transaction.scheduled_check_in + selected_package.duration_minutes * interval '1 minute'
     AND server_now >= timestamptz '2027-01-02 00:00:00+07'
     AND server_now < selected_transaction.scheduled_check_out THEN
    actual_ends_at := selected_transaction.scheduled_check_out;
  ELSIF is_duration_package THEN$new$),
  ('public.quote_stay_time_action(uuid,text,uuid)', '1e92fa95daff05d33f1c1cf563aa59a4', 'cef31d1883f9de6832eee232b5220a8d', $old$IF priced.time_mode='duration_midnight_cap' AND next_end >$old$, $new$IF priced.time_mode='duration_midnight_cap' AND NOT (priced.duration_minutes IN (120,240,360) AND stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07') AND next_end >$new$),
  ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '94e8f67675d972db337fe34c77063063', '88c1039ba7ad205c3da44f5d69c0c6c2', $old$IF package_record.time_mode='duration_midnight_cap' AND next_deadline >$old$, $new$IF package_record.time_mode='duration_midnight_cap' AND NOT (package_record.duration_minutes IN (120,240,360) AND stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07') AND next_deadline >$new$),
  ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '886957ed5d0831da495cc881817f4c5d', '1d0326ce8f84cf971fdbcd40b32827e4', $old$IF package_record.time_mode='duration_midnight_cap' AND next_deadline >$old$, $new$IF package_record.time_mode='duration_midnight_cap' AND NOT (package_record.duration_minutes IN (120,240,360) AND stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07') AND next_deadline >$new$),
  ('stay_actions_private.quote(uuid,uuid,uuid,integer)', 'ab4cd184bee4cee77694d49036b50279', '5048a3c372a1262921a3a1b72ebd94c7', $old$IF p.time_mode='duration_midnight_cap' AND deadline>$old$, $new$IF p.time_mode='duration_midnight_cap' AND NOT (p.duration_minutes IN (120,240,360) AND t.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND t.ends_at < timestamptz '2027-01-02 00:00:00+07') AND deadline>$new$)
 ) AS p(signature,before_hash,after_hash,old_text,new_text) LOOP
   target:=to_regprocedure(item.signature);
   SELECT prosrc,pg_get_functiondef(oid),to_jsonb(pg_proc)-'prosrc'
   INTO original,definition,metadata_before FROM pg_proc WHERE oid=target;
   IF (length(original)-length(replace(original,item.old_text,'')))<>length(item.old_text) THEN
     RAISE EXCEPTION 'Expected one edit: %',item.signature;
   END IF;
   replacement:=replace(original,item.old_text,item.new_text);
   IF md5(replacement) IS DISTINCT FROM item.after_hash THEN
     RAISE EXCEPTION 'Prospective hash mismatch: %',item.signature;
   END IF;
   EXECUTE replace(definition,item.old_text,item.new_text);
   SELECT prosrc,to_jsonb(pg_proc)-'prosrc' INTO original,metadata_after FROM pg_proc WHERE oid=target;
   IF original IS DISTINCT FROM replacement OR metadata_after IS DISTINCT FROM metadata_before THEN
     RAISE EXCEPTION 'Function metadata/ACL mismatch: %',item.signature;
   END IF;
 END LOOP;
END $patch$;
COMMIT;
