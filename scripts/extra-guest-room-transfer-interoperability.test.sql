-- Execute only in an isolated synthetic PostgreSQL fixture, never on STAGING/LIVE.
-- This test checks both draft migrations in either order (Pindah Kamar + ExtraGuest).
BEGIN;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

DO $gate$
BEGIN
 IF to_regprocedure('public.transfer_room_with_charge(uuid,uuid,text,text,numeric,jsonb,uuid,uuid)') IS NULL
    OR to_regprocedure('public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'FAIL: both RPCs must be present'; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM pg_constraint
    WHERE conrelid='public.finance_charge_events'::regclass
    AND conname='finance_charge_events_kind_check'
    AND pg_get_constraintdef(oid) LIKE '%extend%'
    AND pg_get_constraintdef(oid) LIKE '%overtime%'
    AND pg_get_constraintdef(oid) LIKE '%room_transfer%'
    AND pg_get_constraintdef(oid) LIKE '%extra_guest%'
 ) THEN RAISE EXCEPTION 'FAIL: installing one migration overwrote the other charge kind'; END IF;
END $gate$;

-- The fixture includes an original 60k Booking DP and an original 170k paid stay.
-- Booking guest addition: original 2 -> 3, charge +50k; then transfer
-- Standard to Deluxe +10k handling +120k tariff difference = +130k.
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',2,1,50000,
 '[{"method":"QRIS","amount":50000,"idempotency_key":"77777777-1111-4111-8111-111111111111"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','88888888-1111-4111-8111-111111111111');
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004',
 'BTRDTRX-900001','Tamu memilih upgrade kamar sebelum check-in',130000,
 '[{"method":"Cash","amount":130000,"idempotency_key":"77777777-1111-4111-8111-111111111112"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','88888888-1111-4111-8111-111111111112');

-- Force the STAGING-like deferrable Booking DP check after both payments.
SET CONSTRAINTS finance_booking_payment_guard_trigger IMMEDIATE;
SET CONSTRAINTS finance_booking_payment_guard_trigger DEFERRED;
DO $assert_booking$
BEGIN
 IF (SELECT guest_count FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>3
 OR (SELECT extra_guest_count FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>1
 OR (SELECT price_snapshot FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>300000
 OR (SELECT room_id FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')
    <> 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004'::uuid
 OR (SELECT COALESCE(sum(amount),0) FROM public.payments
     WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>240000
 OR (SELECT COALESCE(sum(commission_amount),0) FROM public.payments
     WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>16000
 OR (SELECT status FROM public.rooms WHERE id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004')<>'ready'
 OR (SELECT count(*) FROM public.finance_charge_events
     WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1')<>2
 THEN RAISE EXCEPTION 'FAIL combined Booking guest+move violates invoice, payment, commission or READY state'; END IF;
END $assert_booking$;

-- Checked-in guest addition followed by active-stay room transfer.
-- Fixture already has a previously paid third guest (total 3, +50k in
-- invoice), while the stay payment was collected before today's add-on.
UPDATE public.transactions SET guest_count=3,extra_guest_count=1,
 extra_guest_unit_price=50000,extra_guest_charge=50000
WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
SELECT public.add_extra_guests(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',3,1,50000,
 '[{"method":"Cash","amount":50000,"idempotency_key":"77777777-1111-4111-8111-111111111113"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','88888888-1111-4111-8111-111111111113');
SELECT public.transfer_room_with_charge(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb008',
 'BTRDTRX-900002','Tamu pindah kamar saat menginap karena permintaan',65000,
 '[{"method":"QRIS","amount":65000,"idempotency_key":"77777777-1111-4111-8111-111111111114"}]'::jsonb,
 'dddddddd-dddd-4ddd-8ddd-dddddddddddd','88888888-1111-4111-8111-111111111114');
DO $assert_stay$
BEGIN
 IF (SELECT guest_count FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2')<>4
 OR (SELECT price_snapshot FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2')<>285000
 OR (SELECT extra_guest_charge FROM public.transactions WHERE id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2')<>100000
 OR (SELECT status FROM public.rooms WHERE id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb006')<>'dirty'
 OR (SELECT status FROM public.rooms WHERE id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb008')<>'occupied'
 OR (SELECT COALESCE(sum(amount),0) FROM public.payments
      WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2')<>285000
 OR (SELECT COALESCE(sum(commission_amount),0) FROM public.payments
      WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2')<>19000
 OR (SELECT count(*) FROM public.finance_charge_events
      WHERE transaction_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2')<>2
 THEN RAISE EXCEPTION 'FAIL combined occupied stay guest+transfer, invoice/commission/HK status'; END IF;
END $assert_stay$;

ROLLBACK;
