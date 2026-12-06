-- Test the real read-only STAGING receipt function, wrapped by the audited
-- compatibility patch, on synthetic PG17 only. Every mutation rolled back.
BEGIN;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

-- A checked-in synthetic stay already contains 3 people (170k invoice and 170k payment).
UPDATE public.transactions SET guest_count=3,extra_guest_count=1,
 extra_guest_unit_price=50000,extra_guest_charge=50000
WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',3,1,50000,
 '[{"method":"Cash","amount":50000,"idempotency_key":"56785678-1234-4234-8234-000000000001"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','56785678-1234-4234-8234-000000000002');
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb008',
 'BTRDTRX-900002','Tamu memilih pindah kamar saat menginap',65000,
 '[{"method":"QRIS","amount":65000,"idempotency_key":"56785678-1234-4234-8234-000000000003"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','56785678-1234-4234-8234-000000000004');

-- Extend is a separate charge, not embedded in transactions.price_snapshot.
INSERT INTO public.finance_charge_events(
 idempotency_key,transaction_id,kind,amount,processed_by,
 commission_mode,commission_rate,commission_per_room_amount,commission_rounding,commission_recipient)
VALUES(
 '56785678-1234-4234-8234-000000000005',
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','extend',30000,
 '11111111-1111-4111-8111-111111111111','PERCENTAGE',7,0,'FLOOR_RP1000',
 '11111111-1111-4111-8111-111111111111');
INSERT INTO public.payments(
 transaction_id,amount,method,kind,recorded_by,idempotency_key,cash_session_id,charge_event_id)
VALUES(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',30000,'Transfer','payment',
 '11111111-1111-4111-8111-111111111111','56785678-1234-4234-8234-000000000006',
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
 (SELECT id FROM public.finance_charge_events WHERE idempotency_key='56785678-1234-4234-8234-000000000005'));

-- Issue three individual immutable POS58 receipts (one per payment).
SELECT public.issue_payment_receipt(id) FROM public.payments
 WHERE idempotency_key IN (
 '56785678-1234-4234-8234-000000000001',
 '56785678-1234-4234-8234-000000000003',
 '56785678-1234-4234-8234-000000000006') ORDER BY id;
DO $verify$
DECLARE original uuid; old_snapshot jsonb;
BEGIN
 IF has_function_privilege('anon','public.issue_payment_receipt(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.issue_payment_receipt(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'FAIL POS58 issuer direct EXECUTE exposed'; END IF;
 IF (SELECT count(*) FROM public.payment_receipts)<>3
    OR EXISTS(SELECT 1 FROM public.payment_receipts r
      WHERE (r.receipt_snapshot->>'total_bill')::numeric <> 315000
        OR (r.receipt_snapshot->>'total_paid')::numeric <> 315000
        OR (r.receipt_snapshot->>'outstanding_balance')::numeric <> 0
        OR (r.receipt_snapshot->>'room_transfer_charge')::numeric <> 65000
        OR (r.receipt_snapshot->>'extra_guest_charge')::numeric <> 100000
        OR (r.receipt_snapshot->>'extend_charge')::numeric <> 30000
        OR (r.receipt_snapshot->>'overtime_charge')::numeric <> 0
        OR r.receipt_snapshot->>'payment_status' <> 'PAID IN FULL'
        OR r.snapshot_hash IS NULL
        OR length(r.snapshot_hash)<>64
        OR r.served_by <> '11111111-1111-4111-8111-111111111111'::uuid
    ) THEN RAISE EXCEPTION 'FAIL receipt totals, original operator or immutable snapshot hash'; END IF;
 IF (SELECT r.receipt_snapshot#>>'{current_payment,charge_kind}' FROM public.payment_receipts r
     JOIN public.payments p ON p.id=r.payment_id
     WHERE p.idempotency_key='56785678-1234-4234-8234-000000000001') <> 'extra_guest'
   OR (SELECT r.receipt_snapshot#>>'{current_payment,charge_kind}' FROM public.payment_receipts r
     JOIN public.payments p ON p.id=r.payment_id
     WHERE p.idempotency_key='56785678-1234-4234-8234-000000000003') <> 'room_transfer'
   OR (SELECT r.receipt_snapshot#>>'{current_payment,charge_kind}' FROM public.payment_receipts r
     JOIN public.payments p ON p.id=r.payment_id
     WHERE p.idempotency_key='56785678-1234-4234-8234-000000000006') <> 'extend'
 THEN RAISE EXCEPTION 'FAIL receipt payment category missing'; END IF;

 SELECT r.id,r.receipt_snapshot INTO original,old_snapshot FROM public.payment_receipts r LIMIT 1;
 BEGIN
   UPDATE public.payment_receipts SET receipt_snapshot='{}'::jsonb WHERE id=original;
   RAISE EXCEPTION 'FAIL immutable old issued receipt changed';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%Immutable receipt%' THEN RAISE; END IF;
 END;
 IF (SELECT receipt_snapshot FROM public.payment_receipts WHERE id=original) IS DISTINCT FROM old_snapshot
 THEN RAISE EXCEPTION 'FAIL immutable snapshot modified'; END IF;
END $verify$;

-- Duplicate request returns same frozen receipt, no duplicated counter.
SELECT public.issue_payment_receipt(p.id) FROM public.payments p
 WHERE p.idempotency_key='56785678-1234-4234-8234-000000000001';
DO $verify$ BEGIN
 IF (SELECT count(*) FROM public.payment_receipts)<>3
 THEN RAISE EXCEPTION 'FAIL same payment produced duplicate receipts'; END IF;
END $verify$;

-- Inject an unbalanced ExtraGuest event: future receipt must fail closed.
INSERT INTO public.finance_charge_events(
 idempotency_key,transaction_id,kind,amount,processed_by,
 commission_mode,commission_rate,commission_per_room_amount,commission_rounding,commission_recipient)
VALUES(
 '56785678-1234-4234-8234-000000000007',
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','extra_guest',5000,
 '11111111-1111-4111-8111-111111111111','PERCENTAGE',7,0,'FLOOR_RP1000',
 '11111111-1111-4111-8111-111111111111');
DO $deny$ DECLARE initial_payment uuid;
BEGIN
 SELECT id INTO initial_payment FROM public.payments
  WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2' AND amount=170000;
 BEGIN
  PERFORM public.issue_payment_receipt(initial_payment);
  RAISE EXCEPTION 'FAIL unmatched charge event allowed struk';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%Ledger biaya tambahan%' THEN RAISE; END IF;
 END;
END $deny$;
DO $verify$ BEGIN
 IF (SELECT count(*) FROM public.payment_receipts)<>3
 THEN RAISE EXCEPTION 'FAIL rejected receipt still persisted'; END IF;
END $verify$;

ROLLBACK;
