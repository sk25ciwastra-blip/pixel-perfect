-- Owner 18 Dec 2026: late arrival never extends a confirmed Booking.
-- Supersedes pending 20261203 and 20261205 timing changes; never replay them.
-- LIVE verified before: a869ffdcfc3057bfb75c3a3c5f18d101.
-- LIVE verified after:  a4bee780c2c4a63f2811fafb5c22f9a3.
-- Already applied in LIVE via the Lovable database connector. This is the
-- reproducible, fingerprint-guarded source record, NOT a historical data update.
-- STAGING has a different, older function: do not force-apply this patch there.
DO $repair$
DECLARE
  f oid := to_regprocedure('public.check_in_booking(uuid)');
  original text;
  revised text;
  fingerprint text;
  old_acl aclitem[];
BEGIN
  IF f IS NULL THEN RAISE EXCEPTION 'Booking RPC missing'; END IF;
  SELECT md5(prosrc),pg_get_functiondef(f),proacl INTO fingerprint,original,old_acl FROM pg_proc WHERE oid=f;
  IF fingerprint = 'a4bee780c2c4a63f2811fafb5c22f9a3' THEN RETURN; END IF;
  IF fingerprint IS DISTINCT FROM 'a869ffdcfc3057bfb75c3a3c5f18d101' THEN
    RAISE EXCEPTION 'Booking RPC drift: %; review exact deployed definition',fingerprint;
  END IF;
  IF position('WHEN selected_package.time_mode = ''duration'' THEN t.ends_at' in original)=0
    OR position('  SELECT COALESCE(SUM(p.amount), 0)' in original)=0 THEN
    RAISE EXCEPTION 'Expected exact timing anchors missing';
  END IF;
  revised := replace(original,
    'WHEN selected_package.time_mode = ''duration'' THEN t.ends_at',
    'WHEN selected_package.time_mode = ''duration'' THEN selected_transaction.scheduled_check_out');
  revised := replace(revised,
    '  SELECT COALESCE(SUM(p.amount), 0)',
    '  -- Owner rule: Booking never extends the agreed checkout on arrival.' || chr(10) ||
    '  actual_ends_at := LEAST(actual_ends_at, selected_transaction.scheduled_check_out);' || chr(10) ||
    '  SELECT COALESCE(SUM(p.amount), 0)');
  EXECUTE revised;
  IF (SELECT proacl FROM pg_proc WHERE oid=f) IS DISTINCT FROM old_acl
     OR NOT (SELECT prosecdef AND position('WHEN selected_package.time_mode = ''duration'' THEN selected_transaction.scheduled_check_out' in prosrc)>0 AND position('actual_ends_at := LEAST(actual_ends_at, selected_transaction.scheduled_check_out);' in prosrc)>0 FROM pg_proc WHERE oid=f) THEN
    RAISE EXCEPTION 'RPC postcheck failed';
  END IF;
END
$repair$;
