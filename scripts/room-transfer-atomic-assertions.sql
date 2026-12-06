-- Synthetic and rollback-isolated checks. The test's outer transaction is
-- rolled back, so individual scenarios never leak to the next test run.
BEGIN;
DO $verify$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint
  WHERE conname='finance_charge_events_kind_check'
    AND conrelid='public.finance_charge_events'::regclass
    AND pg_get_constraintdef(oid) LIKE '%room_transfer%'
    AND pg_get_constraintdef(oid) LIKE '%extra_guest%'
    AND pg_get_constraintdef(oid) LIKE '%extend%'
    AND pg_get_constraintdef(oid) LIKE '%overtime%')
 THEN RAISE EXCEPTION 'FAIL: finance charge kind overwrites ExtraGuest'; END IF;
END $verify$;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

-- BOOKING Standard -> Deluxe: 10,000 + (240,000-120,000) = 130,000
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004',
 'BTRDTRX-900001','Tamu memilih tipe Deluxe saat tiba',130000,
 '[{"method":"Cash","amount":80000,"idempotency_key":"11111111-2222-4333-8444-555555555551"},{"method":"QRIS","amount":50000,"idempotency_key":"11111111-2222-4333-8444-555555555552"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','44444444-4444-4444-8444-444444444441'
);
DO $verify$
BEGIN
 IF (SELECT price_snapshot FROM public.transactions WHERE transaction_number='BTRDTRX-900001')<>250000
   OR (SELECT room_id FROM public.transactions WHERE transaction_number='BTRDTRX-900001')
      <>'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004'::uuid
   OR (SELECT count(*) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>2
   OR (SELECT coalesce(sum(amount),0) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>130000
   OR (SELECT count(*) FROM public.finance_charge_events WHERE kind='room_transfer')<>1
   OR (SELECT status FROM public.rooms WHERE room_number='01')<>'ready'
   OR (SELECT status FROM public.rooms WHERE room_number='04')<>'ready'
   OR (SELECT count(*) FROM public.room_transfer_events WHERE transaction_number='BTRDTRX-900001'
     AND administration_fee=10000 AND price_difference=120000 AND charge_amount=130000)<>1
 THEN RAISE EXCEPTION 'FAIL booking upgrade / ledger / unchanged physical room'; END IF;
END $verify$;
-- Retry with the same key must return existing transfer, not create new payment.
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004',
 'BTRDTRX-900001','Tamu memilih tipe Deluxe saat tiba',130000,
 '[{"method":"Cash","amount":80000,"idempotency_key":"11111111-2222-4333-8444-555555555551"},{"method":"QRIS","amount":50000,"idempotency_key":"11111111-2222-4333-8444-555555555552"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','44444444-4444-4444-8444-444444444441'
);
DO $verify$ BEGIN
 IF (SELECT count(*) FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>2
 THEN RAISE EXCEPTION 'FAIL idempotent retry duplicated payment'; END IF;
END $verify$;

-- A replay with the same key but a different split is rejected.
DO $deny$ BEGIN
 BEGIN
  PERFORM public.transfer_room_with_charge(
   'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004',
   'BTRDTRX-900001','Tamu memilih tipe Deluxe saat tiba',130000,
   '[{"method":"Cash","amount":130000,"idempotency_key":"11111111-2222-4333-8444-555555555551"}]'::jsonb,
   'dddddddd-dddd-4ddd-8ddd-dddddddddddd','44444444-4444-4444-8444-444444444441');
  RAISE EXCEPTION 'FAIL: reused request key with different payment allocation';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%permintaan berbeda%' THEN RAISE; END IF;
 END;
END $deny$;

-- CHECK-IN Standard -> Superior: 15,000 + (170,000 - 120,000) = 65,000.
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb008','BTRDTRX-900002',
 'Tamu meminta kamar lebih tinggi',65000,
 '[{"method":"QRIS","amount":65000,"idempotency_key":"11111111-2222-4333-8444-555555555553"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','44444444-4444-4444-8444-444444444442'
);
DO $verify$ BEGIN
 IF (SELECT status FROM public.rooms WHERE room_number='06')<>'dirty'
   OR (SELECT status FROM public.rooms WHERE room_number='08')<>'occupied'
   OR (SELECT price_snapshot FROM public.transactions WHERE transaction_number='BTRDTRX-900002')<>185000
   OR (SELECT count(*) FROM public.room_transfer_events WHERE transaction_number='BTRDTRX-900002'
      AND administration_fee=15000 AND price_difference=50000 AND charge_amount=65000)<>1
 THEN RAISE EXCEPTION 'FAIL CHECK-IN transfer status and fee'; END IF;
END $verify$;

-- Inject a payment failure after room updates would have happened:
-- the entire RPC must roll back room identity, both room statuses, invoice and
-- charge event. The move must not partially complete.
DO $rollback$
DECLARE before_payments int; before_charges int;
BEGIN
 SELECT count(*) INTO before_payments FROM public.payments;
 SELECT count(*) INTO before_charges FROM public.finance_charge_events;
 PERFORM set_config('test.fail_payment','yes',true);
 BEGIN
   PERFORM public.transfer_room_with_charge(
     'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
     'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb002',
     'BTRDTRX-900002','Uji rollback ketika pembayaran ditolak',15000,
     '[{"method":"Cash","amount":15000,"idempotency_key":"11111111-2222-4333-8444-555555555554"}]'::jsonb,
     'dddddddd-dddd-4ddd-8ddd-dddddddddddd','44444444-4444-4444-8444-444444444446'
   );
   RAISE EXCEPTION 'FAIL: payment failure not enforced';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%INJECTED PAYMENT FAILURE%' THEN RAISE; END IF;
 END;
 PERFORM set_config('test.fail_payment','no',true);
 IF (SELECT room_id FROM public.transactions WHERE transaction_number='BTRDTRX-900002')
       <> 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb008'::uuid
   OR (SELECT price_snapshot FROM public.transactions WHERE transaction_number='BTRDTRX-900002') <> 185000
   OR (SELECT status FROM public.rooms WHERE room_number='08') <> 'occupied'
   OR (SELECT status FROM public.rooms WHERE room_number='02') <> 'ready'
   OR (SELECT count(*) FROM public.payments) <> before_payments
   OR (SELECT count(*) FROM public.finance_charge_events) <> before_charges
   OR EXISTS(SELECT 1 FROM public.room_transfer_events
      WHERE request_idempotency_key='44444444-4444-4444-8444-444444444446'::uuid)
 THEN RAISE EXCEPTION 'FAIL: payment rollback left partial room or finance changes'; END IF;
END $rollback$;

-- Bad quote cannot move or alter money (transaction statement rolls back).
DO $deny$ BEGIN
 BEGIN
  PERFORM public.transfer_room_with_charge(
   'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb003',
   'BTRDTRX-900001','Tarif tidak sesuai saat konfirmasi',1,'[]'::jsonb,null,
   '44444444-4444-4444-8444-444444444443');
  RAISE EXCEPTION 'FAIL: stale quote accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%berubah%' THEN RAISE; END IF;
 END;
END $deny$;
-- Unauthorized / Training blocked even for zero-fee moves.
DO $deny$ BEGIN
 PERFORM set_config('test.actor','22222222-2222-4222-8222-222222222222',true);
 BEGIN
  PERFORM public.transfer_room_with_charge(
   'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb002',
   'BTRDTRX-900001','Pemindahan harus ditolak Training',0,'[]'::jsonb,null,
   '44444444-4444-4444-8444-444444444444');
  RAISE EXCEPTION 'FAIL: Training was allowed';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%tidak berwenang%' THEN RAISE; END IF;
 END;
END $deny$;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

-- Occupancy/Booking overlap denied for active stay.
DO $deny$ BEGIN
 BEGIN
  PERFORM public.transfer_room_with_charge(
   'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb009',
   'BTRDTRX-900002','Kamar tujuan terhalang Booking lain',135000,
   '[{"method":"Cash","amount":135000,"idempotency_key":"11111111-2222-4333-8444-555555555559"}]'::jsonb,
   'dddddddd-dddd-4ddd-8ddd-dddddddddddd','44444444-4444-4444-8444-444444444445');
  RAISE EXCEPTION 'FAIL: overlapping booking was allowed';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%berbenturan%' THEN RAISE; END IF;
 END;
END $deny$;
-- At least two audit events for first two successful transfers.
DO $verify$ BEGIN
 IF (SELECT count(*) FROM public.activity_logs WHERE action IN ('booking_room_transfer','stay_room_transfer'))<>2
 THEN RAISE EXCEPTION 'FAIL missing append-only audit events'; END IF;
END $verify$;
-- Owner/Supervisor helps an OPEN receptionist session without rewriting
-- the actual recorded_by/payment audit identity. In-stay downgrade: Rp15.000.
SELECT set_config('test.actor','33333333-3333-4333-8333-333333333333',true);
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb002',
 'BTRDTRX-900002','Owner membantu receptionist saat tamu pindah kamar',15000,
 '[{"method":"Cash","amount":15000,"idempotency_key":"11111111-2222-4333-8444-555555555555"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','44444444-4444-4444-8444-444444444447');
DO $verify$ BEGIN
 IF (SELECT recorded_by FROM public.payments
      WHERE idempotency_key='11111111-2222-4333-8444-555555555555')
        <> '33333333-3333-4333-8333-333333333333'::uuid
   OR (SELECT cash_session_id FROM public.payments
      WHERE idempotency_key='11111111-2222-4333-8444-555555555555')
        <> 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid
   OR (SELECT processed_by FROM public.room_transfer_events
      WHERE request_idempotency_key='44444444-4444-4444-8444-444444444447')
        <> '33333333-3333-4333-8333-333333333333'::uuid
   OR (SELECT charge_amount FROM public.room_transfer_events
      WHERE request_idempotency_key='44444444-4444-4444-8444-444444444447') <> 15000
   OR (SELECT status FROM public.rooms WHERE room_number='08') <> 'dirty'
   OR (SELECT status FROM public.rooms WHERE room_number='02') <> 'occupied'
 THEN RAISE EXCEPTION 'FAIL Owner-assisted payment/room move operator vs session attribution'; END IF;
END $verify$;
ROLLBACK;
