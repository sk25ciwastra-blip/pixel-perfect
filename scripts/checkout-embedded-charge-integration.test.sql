-- Only run on disposable PG with synthetic fixture and BOTH draft ledgers
-- plus the audited STAGING checkout compatibility patch. Nothing persists.
BEGIN;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

DO $preflight$
BEGIN
 IF pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure)
     NOT LIKE '%AND c.kind IN (''extend'', ''overtime'')%'
 THEN RAISE EXCEPTION 'FAIL: checkout still includes embedded ExtraGuest/room transfer charges'; END IF;
END $preflight$;

-- The active stay already includes 3 paid people (Rp170k invoice, paid).
UPDATE public.transactions
SET guest_count=3,extra_guest_count=1,extra_guest_unit_price=50000,
    extra_guest_charge=50000
WHERE transaction_number='BTRDTRX-900002';
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',3,1,50000,
 '[{"method":"Cash","amount":50000,"idempotency_key":"12312312-1231-4231-8231-111111111111"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','12312312-1231-4231-8231-222222222221');
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb008',
 'BTRDTRX-900002','Tamu pindah kamar saat sedang menginap',65000,
 '[{"method":"QRIS","amount":65000,"idempotency_key":"12312312-1231-4231-8231-111111111112"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','12312312-1231-4231-8231-222222222222');

-- Legacy Extend is NOT embedded in price_snapshot; it remains additive.
INSERT INTO public.finance_charge_events(
 idempotency_key,transaction_id,kind,amount,processed_by,
 commission_mode,commission_rate,commission_per_room_amount,commission_rounding,commission_recipient)
VALUES(
 '12312312-1231-4231-8231-333333333333',
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','extend',30000,
 '11111111-1111-4111-8111-111111111111',
 'PERCENTAGE',7,0,'FLOOR_RP1000','11111111-1111-4111-8111-111111111111');
INSERT INTO public.payments(
 transaction_id,amount,method,kind,recorded_by,idempotency_key,cash_session_id,charge_event_id)
VALUES(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',30000,'Cash','payment',
 '11111111-1111-4111-8111-111111111111',
 '12312312-1231-4231-8231-444444444444',
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
 (SELECT id FROM public.finance_charge_events WHERE idempotency_key='12312312-1231-4231-8231-333333333333'));

-- Before checkout: base invoice 170+50+65=285k, Extend charge 30k,
-- total paid 170+50+65+30=315k. An unpatched checkout would demand 430k.
DO $verify$
DECLARE paid numeric; base numeric; legacy_charge numeric; new_charges numeric;
BEGIN
 SELECT price_snapshot INTO base FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
 SELECT COALESCE(sum(amount),0) INTO paid FROM public.payments WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
 SELECT COALESCE(sum(amount),0) INTO legacy_charge FROM public.finance_charge_events
  WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2' AND kind IN ('extend','overtime');
 SELECT COALESCE(sum(amount),0) INTO new_charges FROM public.finance_charge_events
  WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2' AND kind IN ('room_transfer','extra_guest');
 IF base<>285000 OR legacy_charge<>30000 OR new_charges<>115000
   OR paid<>315000 OR base+legacy_charge<>paid OR base+legacy_charge+new_charges<=paid
 THEN RAISE EXCEPTION 'FAIL checkout fixture did not isolate embedded versus additive charges'; END IF;
END $verify$;

SELECT public.check_out_transaction('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2');
DO $verify$
BEGIN
 IF (SELECT status FROM public.transactions WHERE transaction_number='BTRDTRX-900002')<>'check_out'
   OR (SELECT checked_out_at FROM public.transactions WHERE transaction_number='BTRDTRX-900002') IS NULL
   OR (SELECT status FROM public.rooms WHERE room_number='08')<>'dirty'
   OR (SELECT count(*) FROM public.activity_logs WHERE action='check_out')<>1
 THEN RAISE EXCEPTION 'FAIL checkout rejected fully paid stay or failed to release room for HK'; END IF;
END $verify$;

ROLLBACK;
