-- Isolated DB-only verification of locked, auditable, price-neutral transfer.
-- Execute after fixture and supabase/pending/20261203_booking_room_transfer_same_type.sql.
BEGIN;
INSERT INTO public.rooms VALUES
 ('33333333-3333-4333-8333-333333333333','10','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,'dirty'),
 ('44444444-4444-4444-8444-444444444444','05','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,'ready'),
 ('55555555-5555-4555-8555-555555555555','06','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true,'ready'),
 ('66666666-6666-4666-8666-666666666666','14','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,'occupied');
INSERT INTO public.packages VALUES ('77777777-7777-4777-8777-777777777777',true,'duration',1440);
INSERT INTO public.transactions(id,transaction_number,room_id,status,scheduled_check_in,scheduled_check_out,package_id,price_snapshot)
VALUES ('22222222-2222-4222-8222-222222222222','BTRDTRX-999999',
 '33333333-3333-4333-8333-333333333333','booking',
 '2035-12-03 07:00+07','2035-12-04 07:00+07',
 '77777777-7777-4777-8777-777777777777',220000);
INSERT INTO public.payments VALUES ('22222222-2222-4222-8222-222222222222',220000);

-- Anonymous and unauthorized actors cannot move this booking.
DO $deny$ BEGIN
 BEGIN
  PERFORM public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
   '44444444-4444-4444-8444-444444444444','BTRDTRX-999999','Kamar awal masih dibersihkan');
  RAISE EXCEPTION 'FAIL: anonymous actor allowed transfer';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Akses pindah kamar%' THEN RAISE; END IF;
 END;
END $deny$;
SELECT set_config('test.actor','11111111-1111-4111-8111-111111111111',true);

-- Confirmation, reason and category must be verified on the server.
DO $deny$ BEGIN
 BEGIN
  PERFORM public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
   '44444444-4444-4444-8444-444444444444','WRONG-TRX','Kamar awal masih dibersihkan');
  RAISE EXCEPTION 'FAIL: wrong ID accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Konfirmasi nomor transaksi%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
   '44444444-4444-4444-8444-444444444444','BTRDTRX-999999','pendek');
  RAISE EXCEPTION 'FAIL: short reason accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Alasan pemindahan%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
   '55555555-5555-4555-8555-555555555555','BTRDTRX-999999','Kamar awal masih dibersihkan');
  RAISE EXCEPTION 'FAIL: different room category accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%tipe kamar yang sama%' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
   '66666666-6666-4666-8666-666666666666','BTRDTRX-999999','Kamar awal masih dibersihkan');
  RAISE EXCEPTION 'FAIL: occupied room accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%berstatus READY%' THEN RAISE; END IF;
 END;
END $deny$;

-- A competing booking in the target room blocks reassignment.
INSERT INTO public.transactions(id,transaction_number,room_id,status,scheduled_check_in,scheduled_check_out,package_id,price_snapshot)
VALUES ('88888888-8888-4888-8888-888888888888','BTRDTRX-888888',
 '44444444-4444-4444-8444-444444444444','booking',
 '2035-12-04 06:50+07','2035-12-04 09:00+07',
 '77777777-7777-4777-8777-777777777777',120000);
DO $deny$ BEGIN
 BEGIN
  PERFORM public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
   '44444444-4444-4444-8444-444444444444','BTRDTRX-999999','Kamar awal masih dibersihkan');
  RAISE EXCEPTION 'FAIL: overlapping Booking accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%berbenturan%' THEN RAISE; END IF;
 END;
END $deny$;
DELETE FROM public.transactions WHERE id='88888888-8888-4888-8888-888888888888';

-- A source room still being cleaned is a legitimate reason to transfer.
SELECT public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
 '44444444-4444-4444-8444-444444444444','BTRDTRX-999999',
 'Kamar 10 belum selesai dibersihkan pada waktu kedatangan.');
DO $verify$
DECLARE t record; logs integer;
BEGIN
 SELECT * INTO t FROM public.transactions WHERE transaction_number='BTRDTRX-999999';
 IF t.room_id <> '44444444-4444-4444-8444-444444444444'::uuid OR t.status<>'booking'
   OR t.price_snapshot<>220000 OR t.scheduled_check_in<>'2035-12-03 07:00+07'::timestamptz
   OR t.scheduled_check_out<>'2035-12-04 07:00+07'::timestamptz
   OR t.started_at IS NOT NULL OR t.checked_out_at IS NOT NULL THEN
  RAISE EXCEPTION 'FAIL: Booking history or cash fields changed';
 END IF;
 IF (SELECT status FROM public.rooms WHERE room_number='10')<>'dirty'
   OR (SELECT status FROM public.rooms WHERE room_number='05')<>'ready'
   OR (SELECT SUM(amount) FROM public.payments WHERE transaction_id=t.id)<>220000 THEN
  RAISE EXCEPTION 'FAIL: physical room or payments were modified';
 END IF;
 SELECT COUNT(*) INTO logs FROM public.activity_logs
  WHERE entity_id=t.id AND action='booking_room_reassigned'
    AND description LIKE '%kamar 10 ke kamar 05%';
 IF logs<>1 THEN RAISE EXCEPTION 'FAIL: append-only transfer audit not recorded'; END IF;
END $verify$;
-- Re-submitting must not silently mutate the confirmed Booking.
DO $deny$ BEGIN
 BEGIN
  PERFORM public.reassign_booking_room('22222222-2222-4222-8222-222222222222',
   '44444444-4444-4444-8444-444444444444','BTRDTRX-999999','Salah pencet');
  RAISE EXCEPTION 'FAIL: repeated move accepted';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE '%Alasan pemindahan%' AND SQLERRM NOT LIKE '%sama dengan kamar Booking%'
   THEN RAISE; END IF;
 END;
END $deny$;
COMMIT;
