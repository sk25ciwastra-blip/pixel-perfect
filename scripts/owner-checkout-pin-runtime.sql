\set ON_ERROR_STOP on
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
DO $$ BEGIN
 BEGIN PERFORM public.owner_checkout_pin_status(); RAISE EXCEPTION 'staff status accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.owner_checkout_pin_set(NULL,'804297'); RAISE EXCEPTION 'staff setup accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.owner_checkout_without_overtime('00000000-0000-0000-0000-000000000021','804297','fixture reason'); RAISE EXCEPTION 'staff waiver accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.check_out_transaction('00000000-0000-0000-0000-000000000021'); RAISE EXCEPTION 'staff grace bypass'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Check-out ditolak: toleransi%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
DO $$ BEGIN
 IF public.owner_checkout_pin_status()->>'configured' <> 'false' THEN RAISE EXCEPTION 'unexpected PIN'; END IF;
 IF public.owner_checkout_pin_set(NULL,'123456')->>'code' <> 'PIN_WEAK' THEN RAISE EXCEPTION 'weak PIN accepted'; END IF;
 IF public.owner_checkout_pin_set(NULL,'804297')->>'ok' <> 'true' THEN RAISE EXCEPTION 'setup failed'; END IF;
 IF public.owner_checkout_pin_set(NULL,'732895')->>'code' <> 'PIN_INVALID' THEN RAISE EXCEPTION 'change bypass'; END IF;
END $$;
-- Separate RPC-equivalent statements; failure counter must persist.
DO $$ DECLARE result jsonb; BEGIN
 FOR i IN 1..4 LOOP
 result:=public.owner_checkout_without_overtime('00000000-0000-0000-0000-000000000021','999999','fixture reason');
 IF result->>'code' <> (CASE WHEN i=4 THEN 'PIN_LOCKED' ELSE 'PIN_INVALID' END) THEN RAISE EXCEPTION 'failure counter mismatch %',result; END IF;
 END LOOP;
END $$;
DO $$ BEGIN
 IF public.owner_checkout_without_overtime('00000000-0000-0000-0000-000000000021','804297','fixture reason')->>'code' <> 'PIN_LOCKED' THEN RAISE EXCEPTION 'lock bypass'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT failures FROM b25_owner_checkout_private.pins)<>5 OR (SELECT pin_hash FROM b25_owner_checkout_private.pins)='804297' THEN RAISE EXCEPTION 'PIN storage mismatch'; END IF;
 IF has_table_privilege('authenticated','b25_owner_checkout_private.pins','SELECT') OR has_function_privilege('anon','public.owner_checkout_without_overtime(uuid,text,text)','EXECUTE') THEN RAISE EXCEPTION 'ACL mismatch'; END IF;
 IF (SELECT status FROM public.transactions WHERE transaction_number='SYNTH-1')<>'check_in' THEN RAISE EXCEPTION 'wrong PIN wrote transaction'; END IF;
END $$;
UPDATE b25_owner_checkout_private.pins SET locked_until=clock_timestamp()-interval '1 second';
SET ROLE authenticated;
DO $$ BEGIN
 IF public.owner_checkout_pin_set('804297','732895')->>'ok' <> 'true' THEN RAISE EXCEPTION 'change failed'; END IF;
 BEGIN PERFORM public.owner_checkout_without_overtime('00000000-0000-0000-0000-000000000022','732895','fixture reason'); RAISE EXCEPTION 'unpaid accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Check-out ditolak: sisa settlement%' THEN RAISE; END IF; END;
 IF public.owner_checkout_without_overtime('00000000-0000-0000-0000-000000000021','732895','fixture reason')->>'ok' <> 'true' THEN RAISE EXCEPTION 'override failed'; END IF;
 BEGIN PERFORM public.owner_checkout_without_overtime('00000000-0000-0000-0000-000000000021','732895','fixture reason'); RAISE EXCEPTION 'duplicate accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Hanya transaksi CHECK-IN%' THEN RAISE; END IF; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT status FROM public.transactions WHERE transaction_number='SYNTH-1')<>'check_out'
 OR (SELECT status FROM public.rooms WHERE id='00000000-0000-0000-0000-000000000011')<>'dirty'
 OR (SELECT status FROM public.transactions WHERE transaction_number='SYNTH-2')<>'check_in'
 OR (SELECT count(*) FROM public.activity_logs WHERE action='owner_overtime_waiver')<>1
 OR (SELECT count(*) FROM public.payments)<>2 OR EXISTS(SELECT 1 FROM public.finance_charge_events)
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.check_out_transaction(uuid)'::regprocedure)<>'b4571b07755cce469d9e2697fd43b067'
 THEN RAISE EXCEPTION 'checkout or audit mismatch'; END IF;
END $$;
SELECT 'PASS owner PIN and staff denial, lockout, settlement, audit, duplicate denial';
