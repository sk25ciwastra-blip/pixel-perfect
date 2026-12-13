-- Synthetic source/target room transfer, independent from LIVE data.
DO $test$
DECLARE
  src uuid := '10000000-0000-0000-0000-000000000002';
  dst uuid := '10000000-0000-0000-0000-000000000005';
  src2 uuid := '10000000-0000-0000-0000-000000000006';
  missing uuid := '10000000-0000-0000-0000-000000000007';
  booking_room uuid := '10000000-0000-0000-0000-000000000008';
  t1 uuid := '20000000-0000-0000-0000-000000000001';
  t2 uuid := '20000000-0000-0000-0000-000000000002';
  t3 uuid := '20000000-0000-0000-0000-000000000003';
  e1 uuid := '30000000-0000-0000-0000-000000000001';
  e2 uuid := '30000000-0000-0000-0000-000000000002';
  stamp timestamptz := now()-interval '2 hours';
  checkout_stamp timestamptz := now()-interval '1 hour';
BEGIN
  INSERT INTO public.rooms(id,status,updated_at) VALUES
    (src,'dirty',stamp),(dst,'dirty',checkout_stamp),(src2,'dirty',stamp),(missing,'dirty',stamp),(booking_room,'dirty',stamp);
  INSERT INTO public.transactions VALUES (t1,dst,'check_out',checkout_stamp),(t2,dst,'check_in',NULL),(t3,dst,'booking',NULL);
  INSERT INTO public.room_transfer_events VALUES
    (e1,t1,'BTRDTRX-TEST001',src,dst,'check_in',stamp),
    (e2,t2,'BTRDTRX-TEST002',src2,dst,'check_in',stamp),
    ('30000000-0000-0000-0000-000000000003',t3,'BTRDTRX-TEST003',booking_room,dst,'booking',stamp);
  INSERT INTO public.activity_logs(entity_id,action,created_at) VALUES
    (t1,'stay_room_transfer',stamp),(t2,'stay_room_transfer',stamp),(t3,'stay_room_transfer',stamp),(t1,'check_out',checkout_stamp);
  IF has_function_privilege('authenticated','public.resolve_housekeeping_source_transfer(uuid)','EXECUTE')
    OR has_function_privilege('anon','public.resolve_housekeeping_source_transfer(uuid)','EXECUTE')
    THEN RAISE EXCEPTION 'private helper exposed'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
  BEGIN
    PERFORM public.advance_room_cleaning(src);
    RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Akses ditolak' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  BEGIN
    PERFORM public.override_room_ready(src2,'not allowed');
    RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Akses ditolak' THEN RAISE; END IF;
  END;
  PERFORM public.advance_room_cleaning(src);
  IF (SELECT status FROM public.rooms WHERE id=src)<>'cleaning'
     OR NOT EXISTS (SELECT 1 FROM public.housekeeping_jobs WHERE room_id=src AND source_transfer_event_id=e1 AND transaction_id IS NULL)
     OR NOT EXISTS (SELECT 1 FROM public.housekeeping_history WHERE room_id=src AND action='start_cleaning' AND note LIKE '%BTRDTRX-TEST001%')
  THEN RAISE EXCEPTION 'source start missing'; END IF;
  BEGIN
    PERFORM public.advance_room_cleaning(src);
    RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Checklist akhir wajib diselesaikan sebelum kamar SIAP' THEN RAISE; END IF;
  END;
  PERFORM public.complete_housekeeping_checklist(src,'40000000-0000-0000-0000-000000000001',true,true,true,true,true,true,true,'');
  IF (SELECT status FROM public.rooms WHERE id=src)<>'ready'
     OR (SELECT count(*) FROM public.housekeeping_jobs WHERE room_id=src)<>1
     OR (SELECT count(*) FROM public.housekeeping_history WHERE room_id=src)<>2
     OR NOT EXISTS (SELECT 1 FROM public.housekeeping_checklists WHERE room_id=src AND transaction_id IS NULL)
  THEN RAISE EXCEPTION 'source checklist missing'; END IF;
  -- Destination checkout uses the same stay's transaction identity, separately.
  PERFORM public.advance_room_cleaning(dst);
  IF NOT EXISTS (SELECT 1 FROM public.housekeeping_jobs WHERE room_id=dst AND transaction_id=t1 AND source_transfer_event_id IS NULL)
  THEN RAISE EXCEPTION 'destination checkout lost'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  PERFORM public.override_room_ready(src2,'Kebersihan sudah diperiksa');
  IF (SELECT status FROM public.rooms WHERE id=src2)<>'ready'
     OR NOT EXISTS (SELECT 1 FROM public.housekeeping_jobs WHERE room_id=src2 AND source_transfer_event_id=e2 AND transaction_id IS NULL)
     OR NOT EXISTS (SELECT 1 FROM public.housekeeping_history WHERE room_id=src2 AND action='override_ready' AND note LIKE '%Kebersihan sudah diperiksa%')
  THEN RAISE EXCEPTION 'dirty override missing'; END IF;
  PERFORM public.override_room_ready(dst,'Kebersihan sudah diperiksa');
  IF (SELECT status FROM public.rooms WHERE id=dst)<>'ready'
     OR (SELECT count(*) FROM public.housekeeping_jobs WHERE room_id=dst)<>1
  THEN RAISE EXCEPTION 'cleaning override duplicate'; END IF;
  FOREACH src IN ARRAY ARRAY[missing,booking_room] LOOP
    BEGIN
      PERFORM public.advance_room_cleaning(src);
      RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'Transaksi checkout untuk pekerjaan Housekeeping tidak dapat dipastikan' THEN RAISE; END IF;
    END;
    IF (SELECT status FROM public.rooms WHERE id=src)<>'dirty' OR EXISTS (SELECT 1 FROM public.housekeeping_jobs WHERE room_id=src)
    THEN RAISE EXCEPTION 'missing/booking evidence allowed'; END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.transactions)<>3 OR (SELECT count(*) FROM public.housekeeping_jobs)<>3
  THEN RAISE EXCEPTION 'unexpected transaction or job changes'; END IF;
  RAISE NOTICE 'PASS source cleaning, source override, legacy checklist, normal destination checkout, authorization, duplicate and missing evidence guards';
END;
$test$;
