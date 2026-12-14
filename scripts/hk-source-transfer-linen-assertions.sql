-- Joint runtime: prior source-transfer cases ran under legacy checklist first.
DO $test$
DECLARE
  src uuid := '10000000-0000-0000-0000-000000000012';
  dst uuid := '10000000-0000-0000-0000-000000000015';
  tx uuid := '20000000-0000-0000-0000-000000000012';
  ev uuid := '30000000-0000-0000-0000-000000000012';
  failed_key uuid := '40000000-0000-0000-0000-000000000012';
  changed_key uuid := '40000000-0000-0000-0000-000000000013';
  final_key uuid := '40000000-0000-0000-0000-000000000015';
  old_key uuid := '40000000-0000-0000-0000-000000000016';
  stamp timestamptz := now()-interval '2 hours';
  checkout_stamp timestamptz := now()-interval '1 hour';
BEGIN
  IF (SELECT enforce_ready FROM public.hk_linen_policy_config WHERE singleton) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'installation must leave gate OFF';
  END IF;
  INSERT INTO public.rooms(id,status,updated_at,room_number) VALUES
    (src,'dirty',stamp,'12'),(dst,'dirty',checkout_stamp,'15');
  INSERT INTO public.transactions(id,room_id,status,checked_out_at) VALUES (tx,dst,'check_out',checkout_stamp);
  INSERT INTO public.room_transfer_events VALUES (ev,tx,'BTRDTRX-TEST012',src,dst,'check_in',stamp);
  INSERT INTO public.activity_logs(entity_id,action,created_at) VALUES
    (tx,'stay_room_transfer',stamp),(tx,'check_out',checkout_stamp);
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  -- Simulated post-cutover gate; only in isolated database.
  UPDATE public.hk_linen_policy_config SET enforce_ready=true WHERE singleton;
  PERFORM public.advance_room_cleaning(src,'Transfer fixture');
  BEGIN
    PERFORM public.complete_housekeeping_checklist(src,old_key,true,true,true,true,true,true,true,'');
    RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Pemeriksaan sprei 72 jam%' THEN RAISE; END IF;
  END;
  IF EXISTS(SELECT 1 FROM public.housekeeping_checklists WHERE id=old_key) THEN
    RAISE EXCEPTION 'legacy checklist bypass left an audit row';
  END IF;
  BEGIN
    PERFORM public.complete_housekeeping_checklist_with_linen(src,old_key,'still_clean',true,true,true,true,true,true,true,'{}');
    RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%Wajib Ganti Sprei%' THEN RAISE; END IF;
  END;
  PERFORM public.complete_housekeeping_checklist_with_linen(src,failed_key,'changed',false,true,true,true,true,true,true,'{"towel":"rusak"}');
  IF (SELECT status FROM public.rooms WHERE id=src)<>'cleaning'
     OR NOT EXISTS(SELECT 1 FROM public.hk_linen_inspections WHERE id=failed_key AND result='needs_action')
  THEN RAISE EXCEPTION 'failed inspection must not mark READY'; END IF;
  PERFORM public.complete_housekeeping_checklist_with_linen(src,changed_key,'still_clean',true,true,true,true,true,true,true,'{}');
  PERFORM public.complete_housekeeping_checklist_with_linen(src,changed_key,'still_clean',true,true,true,true,true,true,true,'{}');
  IF (SELECT status FROM public.rooms WHERE id=src)<>'ready'
     OR (SELECT count(*) FROM public.housekeeping_jobs WHERE room_id=src)<>1
     OR (SELECT count(*) FROM public.housekeeping_maintenance WHERE room_id=src)<>1
     OR (SELECT count(*) FROM public.hk_linen_inspections WHERE room_id=src)<>2
     OR NOT EXISTS(SELECT 1 FROM public.housekeeping_jobs WHERE room_id=src AND source_transfer_event_id=ev AND transaction_id IS NULL)
     OR NOT EXISTS(SELECT 1 FROM public.housekeeping_checklists WHERE id=changed_key AND room_id=src AND transaction_id IS NULL)
  THEN RAISE EXCEPTION 'source job, maintenance or retry identity failed'; END IF;
  PERFORM public.advance_room_cleaning(dst);
  PERFORM public.complete_housekeeping_checklist_with_linen(dst,final_key,'changed',true,true,true,true,true,true,true,'{}');
  IF (SELECT status FROM public.rooms WHERE id=dst)<>'ready'
     OR NOT EXISTS(SELECT 1 FROM public.housekeeping_jobs WHERE room_id=dst AND transaction_id=tx AND source_transfer_event_id IS NULL)
     OR NOT EXISTS(SELECT 1 FROM public.housekeeping_checklists WHERE id=final_key AND transaction_id=tx)
     OR (SELECT count(*) FROM public.housekeeping_maintenance WHERE room_id=dst)<>1
  THEN RAISE EXCEPTION 'destination checkout identity failed'; END IF;
  IF (SELECT count(*) FROM public.transactions WHERE id=tx AND room_id=dst AND status='check_out')<>1
     OR has_function_privilege('anon','public.complete_housekeeping_checklist_with_linen(uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text)','EXECUTE')
     OR has_table_privilege('authenticated','public.hk_linen_inspections','INSERT')
  THEN RAISE EXCEPTION 'business or ACL invariant failed'; END IF;
  UPDATE public.hk_linen_policy_config SET enforce_ready=false WHERE singleton;
  RAISE NOTICE 'PASS transfer and linen interoperability: independent HK identities, no legacy bypass, X audit, exact retry, separate destination checkout, gate OFF';
END;
$test$;
