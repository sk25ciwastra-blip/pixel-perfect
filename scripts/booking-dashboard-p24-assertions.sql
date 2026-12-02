-- Disposable PostgreSQL ONLY. Must run after fixture + package engine +
-- old function + patched migration, with deterministic test clock.
BEGIN;
TRUNCATE TABLE public.payments,public.transactions,public.rooms,public.packages;
INSERT INTO public.rooms VALUES ('11111111-1111-4111-8111-111111111111',true,'ready');
INSERT INTO public.packages VALUES
('22222222-2222-4222-8222-222222222222','P24',true,'duration',1440,NULL,NULL,NULL);
INSERT INTO public.transactions VALUES
('33333333-3333-4333-8333-333333333333','ISOLATED-P24',
'44444444-4444-4444-8444-444444444444',
'11111111-1111-4111-8111-111111111111',
'22222222-2222-4222-8222-222222222222',
'booking',220000,'weekday','2026-12-03 07:00+07','2026-12-04 07:00+07',NULL,NULL);
INSERT INTO public.payments VALUES ('33333333-3333-4333-8333-333333333333',220000);
SELECT set_config('test.booking_clock','2026-12-03 07:20+07',false);
SELECT public.check_in_booking('33333333-3333-4333-8333-333333333333'::uuid);
DO $check$
DECLARE x record; st text;
BEGIN
 SELECT t.status,t.started_at,t.ends_at,t.scheduled_check_in,t.scheduled_check_out,r.status room_status
 INTO x FROM public.transactions t JOIN public.rooms r ON r.id=t.room_id
 WHERE t.transaction_number='ISOLATED-P24';
 IF x.status <> 'check_in' OR x.room_status <> 'occupied'
 OR x.started_at <> '2026-12-03 07:20+07'::timestamptz
 OR x.ends_at <> '2026-12-04 07:20+07'::timestamptz
 OR x.scheduled_check_in <> '2026-12-03 07:00+07'::timestamptz
 OR x.scheduled_check_out <> '2026-12-04 07:00+07'::timestamptz
 THEN RAISE EXCEPTION 'P24 full duration or booked history not preserved'; END IF;
END $check$;

TRUNCATE TABLE public.payments,public.transactions,public.rooms,public.packages;
INSERT INTO public.rooms VALUES ('11111111-1111-4111-8111-111111111111',true,'ready');
INSERT INTO public.packages VALUES
('22222222-2222-4222-8222-222222222222','P2',true,'duration_midnight_cap',120,'06:00','23:30',NULL);
INSERT INTO public.transactions VALUES
('33333333-3333-4333-8333-333333333333','ISOLATED-P2',
'44444444-4444-4444-8444-444444444444',
'11111111-1111-4111-8111-111111111111',
'22222222-2222-4222-8222-222222222222',
'booking',80000,'weekday','2026-12-03 06:58+07','2026-12-03 08:58+07',NULL,NULL);
INSERT INTO public.payments VALUES ('33333333-3333-4333-8333-333333333333',80000);
SELECT set_config('test.booking_clock','2026-12-03 07:13+07',false);
SELECT public.check_in_booking('33333333-3333-4333-8333-333333333333'::uuid);
DO $check$
BEGIN
 IF (SELECT ends_at FROM public.transactions WHERE transaction_number='ISOLATED-P2')
 <> '2026-12-03 08:58+07'::timestamptz
 THEN RAISE EXCEPTION 'P2 cap regression'; END IF;
END $check$;

TRUNCATE TABLE public.payments,public.transactions,public.rooms,public.packages;
INSERT INTO public.rooms VALUES ('11111111-1111-4111-8111-111111111111',true,'ready');
INSERT INTO public.packages VALUES
('22222222-2222-4222-8222-222222222222','Paket Malam',true,'fixed_window',600,'21:30','04:00','08:00');
INSERT INTO public.transactions VALUES
('33333333-3333-4333-8333-333333333333','ISOLATED-PM',
'44444444-4444-4444-8444-444444444444',
'11111111-1111-4111-8111-111111111111',
'22222222-2222-4222-8222-222222222222',
'booking',130000,'weekday','2026-12-03 22:00+07','2026-12-04 08:00+07',NULL,NULL);
INSERT INTO public.payments VALUES ('33333333-3333-4333-8333-333333333333',130000);
SELECT set_config('test.booking_clock','2026-12-03 22:25+07',false);
SELECT public.check_in_booking('33333333-3333-4333-8333-333333333333'::uuid);
DO $check$
BEGIN
 IF (SELECT ends_at FROM public.transactions WHERE transaction_number='ISOLATED-PM')
 <> '2026-12-04 08:00+07'::timestamptz
 THEN RAISE EXCEPTION 'Fixed-window checkout regression'; END IF;
END $check$;

TRUNCATE TABLE public.payments,public.transactions,public.rooms,public.packages;
INSERT INTO public.rooms VALUES ('11111111-1111-4111-8111-111111111111',true,'ready');
INSERT INTO public.packages VALUES
('22222222-2222-4222-8222-222222222222','P24',true,'duration',1440,NULL,NULL,NULL);
INSERT INTO public.transactions VALUES
('33333333-3333-4333-8333-333333333333','ISOLATED-P24-BLOCK',
'44444444-4444-4444-8444-444444444444',
'11111111-1111-4111-8111-111111111111',
'22222222-2222-4222-8222-222222222222',
'booking',220000,'weekday','2026-12-03 07:00+07','2026-12-04 07:00+07',NULL,NULL);
INSERT INTO public.transactions VALUES
('55555555-5555-4555-8555-555555555555','ISOLATED-NEXT-BOOKING',
'44444444-4444-4444-8444-444444444444',
'11111111-1111-4111-8111-111111111111',
'22222222-2222-4222-8222-222222222222',
'booking',220000,'weekday','2026-12-04 07:10+07','2026-12-05 07:10+07',NULL,NULL);
INSERT INTO public.payments VALUES ('33333333-3333-4333-8333-333333333333',220000);
SELECT set_config('test.booking_clock','2026-12-03 07:20+07',false);
DO $reject$
BEGIN
 BEGIN
   PERFORM public.check_in_booking('33333333-3333-4333-8333-333333333333'::uuid);
   RAISE EXCEPTION 'Wrongly allowed overlapping next booking';
 EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE '%Jadwal kamar bentrok%' THEN RAISE; END IF;
 END;
 IF (SELECT status FROM public.transactions WHERE transaction_number='ISOLATED-P24-BLOCK') <> 'booking'
 OR (SELECT status FROM public.rooms WHERE id='11111111-1111-4111-8111-111111111111') <> 'ready'
 THEN RAISE EXCEPTION 'Overlap rejection altered booking/room'; END IF;
END $reject$;
COMMIT;
