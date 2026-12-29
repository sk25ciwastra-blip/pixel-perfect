-- REVIEW ONLY: Owner confirmation required for LIVE activation.
-- Restore actual duration for early arrivals while retaining the Dec 18
-- agreed-checkout ceiling for all booking arrivals. No row/data writes.
DO $repair$
DECLARE
 f oid := to_regprocedure('public.check_in_booking(uuid)');
 original text; revised text; fingerprint text; old_acl aclitem[];
 anchor constant text := 'WHEN selected_package.time_mode = ''duration'' THEN selected_transaction.scheduled_check_out';
 replacement constant text := 'WHEN selected_package.time_mode = ''duration'' THEN LEAST(t.ends_at, selected_transaction.scheduled_check_out)';
BEGIN
 IF f IS NULL THEN RAISE EXCEPTION 'Booking RPC missing'; END IF;
 SELECT md5(prosrc),pg_get_functiondef(f),proacl INTO fingerprint,original,old_acl FROM pg_proc WHERE oid=f;
 IF fingerprint IS DISTINCT FROM 'a4bee780c2c4a63f2811fafb5c22f9a3' THEN
  RAISE EXCEPTION 'Booking RPC drift: %; review exact deployed definition',fingerprint;
 END IF;
 IF position(anchor in original)=0 OR position('actual_ends_at := LEAST(actual_ends_at, selected_transaction.scheduled_check_out);' in original)=0 THEN
  RAISE EXCEPTION 'Expected timing anchors missing';
 END IF;
 revised := replace(original,anchor,replacement);
 EXECUTE revised;
 IF (SELECT proacl FROM pg_proc WHERE oid=f) IS DISTINCT FROM old_acl
   OR NOT (SELECT prosecdef AND position(replacement in prosrc)>0 AND position('actual_ends_at := LEAST(actual_ends_at, selected_transaction.scheduled_check_out);' in prosrc)>0 FROM pg_proc WHERE oid=f)
 THEN RAISE EXCEPTION 'RPC postcheck failed'; END IF;
END
$repair$;
