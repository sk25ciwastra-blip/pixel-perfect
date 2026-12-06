-- Synthetic, rollback-only tests for incremental guest addition.
BEGIN;
-- After the pending migration, legacy transactions now have guest count
-- columns without rewriting the original invoice or historical payments.
UPDATE public.transactions SET guest_count=3,extra_guest_count=1,extra_guest_charge=50000
 WHERE transaction_number='BTRDTRX-900002';
UPDATE public.transactions SET guest_count=1 WHERE transaction_number='BTRDTRX-900003';
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

-- Booking 2 -> 3: +50k, two methods, unchanged original payment.
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',2,1,50000,
 '[{"method":"Cash","amount":20000,"idempotency_key":"cccccccc-1111-4111-8111-111111111111"},{"method":"QRIS","amount":30000,"idempotency_key":"cccccccc-1111-4111-8111-111111111112"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111111');
-- Deferred DP guard is forced here to verify it also sees the new payment.
SET CONSTRAINTS finance_booking_payment_guard_trigger IMMEDIATE;
SET CONSTRAINTS finance_booking_payment_guard_trigger DEFERRED;
DO $verify$ BEGIN
 IF (SELECT guest_count FROM public.transactions WHERE transaction_number='BTRDTRX-900001') <> 3
   OR (SELECT extra_guest_count FROM public.transactions WHERE transaction_number='BTRDTRX-900001') <> 1
   OR (SELECT extra_guest_charge FROM public.transactions WHERE transaction_number='BTRDTRX-900001') <> 50000
   OR (SELECT price_snapshot FROM public.transactions WHERE transaction_number='BTRDTRX-900001') <> 170000
   OR (SELECT count(*) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1') <> 3
   OR (SELECT sum(amount) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1') <> 110000
   OR (SELECT count(*) FROM public.finance_charge_events WHERE kind='extra_guest') <> 1
   OR (SELECT count(*) FROM public.activity_logs WHERE action='extra_guests_added') <> 1
   OR (SELECT COALESCE(sum(commission_amount),0) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1') <> 7000
 THEN RAISE EXCEPTION 'FAIL booking 2 -> 3, two payments, ledger or audit'; END IF;
END $verify$;

-- Exact retry is accepted without double charging.
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',2,1,50000,
 '[{"method":"Cash","amount":20000,"idempotency_key":"cccccccc-1111-4111-8111-111111111111"},{"method":"QRIS","amount":30000,"idempotency_key":"cccccccc-1111-4111-8111-111111111112"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111111');
DO $verify$ BEGIN
 IF (SELECT count(*) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>3
 THEN RAISE EXCEPTION 'FAIL duplicate payments on retry'; END IF;
END $verify$;
-- Same key with tampered payment split is denied.
DO $deny$ BEGIN
 BEGIN
 PERFORM public.add_extra_guests(
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',2,1,50000,
  '[{"method":"Cash","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111111"}]'::jsonb,
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111111');
 RAISE EXCEPTION 'FAIL changed retry payment accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%rincian berbeda%' THEN RAISE; END IF;
 END;
END $deny$;

-- Booking 3 -> 4 adds only 50k (does not re-bill prior 50k).
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',3,1,50000,
 '[{"method":"Cash","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111113"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111112');
DO $verify$ BEGIN
 IF (SELECT extra_guest_charge FROM public.transactions WHERE transaction_number='BTRDTRX-900001')<>100000
   OR (SELECT extra_guest_count FROM public.transactions WHERE transaction_number='BTRDTRX-900001')<>2
   OR (SELECT price_snapshot FROM public.transactions WHERE transaction_number='BTRDTRX-900001')<>220000
 THEN RAISE EXCEPTION 'FAIL fourth guest double charged'; END IF;
END $verify$;

-- Sum original DP and both guest-add payments before commission rounding.
DO $verify$ BEGIN
 IF (SELECT COALESCE(sum(commission_amount),0) FROM public.payments
  WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1') <> 11000
 THEN RAISE EXCEPTION 'FAIL commission not based on cumulative payments'; END IF;
END $verify$;

-- Stay 3 -> 4, same physical room and checkout deadline unchanged.
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',3,1,50000,
 '[{"method":"QRIS","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111114"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111113');
DO $verify$ BEGIN
 IF (SELECT extra_guest_charge FROM public.transactions WHERE transaction_number='BTRDTRX-900002')<>100000
  OR (SELECT guest_count FROM public.transactions WHERE transaction_number='BTRDTRX-900002')<>4
  OR (SELECT status FROM public.rooms WHERE room_number='06')<>'occupied'
  OR (SELECT ends_at < now() FROM public.transactions WHERE transaction_number='BTRDTRX-900002')
 THEN RAISE EXCEPTION 'FAIL CHECK-IN guest addition changed room or time'; END IF;
END $verify$;

-- Booking 1 -> 2 remains free, with no finance charge or payment.
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3',1,1,0,'[]'::jsonb,null,
 '99999999-1111-4111-8111-111111111114');
DO $verify$ BEGIN
 IF (SELECT guest_count FROM public.transactions WHERE transaction_number='BTRDTRX-900003')<>2
   OR (SELECT price_snapshot FROM public.transactions WHERE transaction_number='BTRDTRX-900003')<>240000
   OR (SELECT count(*) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3')<>0
   OR (SELECT count(*) FROM public.transaction_extra_guest_events WHERE charge_amount=0)<>1
 THEN RAISE EXCEPTION 'FAIL free guest 1 -> 2'; END IF;
END $verify$;

-- Owner helps Receptionist's OPEN session. The operator is the Owner,
-- while the cash_session_id stays owned by Receptionist.
SELECT set_config('test.actor','33333333-3333-4333-8333-333333333333',true);
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',4,1,50000,
 '[{"method":"Cash","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111119"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111119');
DO $verify$ BEGIN
 IF (SELECT recorded_by FROM public.payments WHERE idempotency_key='cccccccc-1111-4111-8111-111111111119')
       <> '33333333-3333-4333-8333-333333333333'::uuid
   OR (SELECT cash_session_id FROM public.payments WHERE idempotency_key='cccccccc-1111-4111-8111-111111111119')
       <> 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid
   OR (SELECT processed_by FROM public.transaction_extra_guest_events WHERE idempotency_key='99999999-1111-4111-8111-111111111119')
       <> '33333333-3333-4333-8333-333333333333'::uuid
   OR (SELECT status FROM public.finance_cash_sessions WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd') <> 'OPEN'
 THEN RAISE EXCEPTION 'FAIL assisted session operator vs cash owner'; END IF;
END $verify$;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

-- Stale headcount and tampered total fail-closed.
DO $deny$ BEGIN
 BEGIN
 PERFORM public.add_extra_guests(
   'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',2,1,50000,'[]'::jsonb,null,
   '99999999-1111-4111-8111-111111111115');
 RAISE EXCEPTION 'FAIL stale occupancy accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%telah berubah%' THEN RAISE; END IF;
 END;
 BEGIN
 PERFORM public.add_extra_guests(
   'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',4,1,0,'[]'::jsonb,null,
   '99999999-1111-4111-8111-111111111116');
 RAISE EXCEPTION 'FAIL tampered fee accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%harga%' AND SQLERRM NOT LIKE '%Harga%' THEN RAISE; END IF;
 END;
END $deny$;

-- Reject Training actor and unauthorized actor.
DO $deny$ BEGIN
 PERFORM set_config('test.actor','22222222-2222-4222-8222-222222222222',true);
 BEGIN
  PERFORM public.add_extra_guests('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',4,1,50000,'[]'::jsonb,null,
   '99999999-1111-4111-8111-111111111117');
  RAISE EXCEPTION 'FAIL Training allowed';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Akses Tambah Tamu ditolak%' THEN RAISE; END IF;
 END;
END $deny$;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

-- Payment failure MUST roll back booking count, charge and all payment effects.
DO $rollback$
DECLARE before_payments int; before_events int;
BEGIN
 SELECT count(*) INTO before_payments FROM public.payments;
 SELECT count(*) INTO before_events FROM public.transaction_extra_guest_events;
 PERFORM set_config('test.fail_payment','yes',true);
 BEGIN
  PERFORM public.add_extra_guests(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',4,1,50000,
    '[{"method":"Cash","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111118"}]'::jsonb,
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111118');
  RAISE EXCEPTION 'FAIL injected payment was not rejected';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%INJECTED PAYMENT FAILURE%' THEN RAISE; END IF;
 END;
 PERFORM set_config('test.fail_payment','no',true);
 IF (SELECT guest_count FROM public.transactions WHERE transaction_number='BTRDTRX-900001')<>4
  OR (SELECT price_snapshot FROM public.transactions WHERE transaction_number='BTRDTRX-900001')<>220000
  OR (SELECT count(*) FROM public.payments)<>before_payments
  OR (SELECT count(*) FROM public.transaction_extra_guest_events)<>before_events
 THEN RAISE EXCEPTION 'FAIL rollback altered guests or money'; END IF;
END $rollback$;

-- A FINAL (closed) cash session must not accept new paid guest additions.
INSERT INTO public.finance_cash_sessions(id,opened_by,status)
VALUES('dddddddd-dddd-4ddd-8ddd-dddddddddd02','11111111-1111-4111-8111-111111111111','FINAL');
DO $deny$ BEGIN
 BEGIN
  PERFORM public.add_extra_guests(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',4,1,50000,
    '[{"method":"Cash","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111120"}]'::jsonb,
    'dddddddd-dddd-4ddd-8ddd-dddddddddd02','99999999-1111-4111-8111-111111111120');
  RAISE EXCEPTION 'FAIL FINAL session accepted a payment';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Sesi kas tidak aktif%' THEN RAISE; END IF;
 END;
END $deny$;

-- Corrupted legacy guest headcount and cumulative extra fee must fail closed.
DO $deny$
DECLARE txid uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
BEGIN
 UPDATE public.transactions SET extra_guest_charge=0 WHERE id=txid;
 BEGIN
  PERFORM public.add_extra_guests(txid,4,1,50000,
    '[{"method":"Cash","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111121"}]'::jsonb,
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111121');
  RAISE EXCEPTION 'FAIL corrupted headcount/charge accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%tidak konsisten%' THEN RAISE; END IF;
 END;
 UPDATE public.transactions SET extra_guest_charge=100000 WHERE id=txid;
END $deny$;

-- Completed transactions are read-only for extra guests, even with an open session.
DO $deny$
DECLARE txid uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3';
BEGIN
 UPDATE public.transactions SET status='check_out' WHERE id=txid;
 BEGIN
  PERFORM public.add_extra_guests(txid,2,1,50000,
    '[{"method":"Cash","amount":50000,"idempotency_key":"cccccccc-1111-4111-8111-111111111122"}]'::jsonb,
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd','99999999-1111-4111-8111-111111111122');
  RAISE EXCEPTION 'FAIL completed transaction accepted additional guests';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%hanya untuk Booking atau Check-in aktif%' THEN RAISE; END IF;
 END;
END $deny$;

ROLLBACK;
