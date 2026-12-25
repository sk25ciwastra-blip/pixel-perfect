\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE booked uuid:='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
 standard uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb002';
 superior uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb003';
 deluxe uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004';
 short_pkg uuid:='cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
 proposed timestamptz:='2035-12-03 10:00:00+07';
 q jsonb; result jsonb; rejected boolean;
BEGIN
 PERFORM set_config('test.actor','11111111-1111-4111-8111-111111111111',true);
 IF has_function_privilege('anon','public.revise_booking(uuid,uuid,uuid,timestamptz,jsonb,text,text)','EXECUTE') OR
    NOT has_function_privilege('authenticated','public.revise_booking(uuid,uuid,uuid,timestamptz,jsonb,text,text)','EXECUTE') OR
    has_function_privilege('authenticated','public.reschedule_booking_owner(uuid,text,timestamptz,text)','EXECUTE') THEN RAISE EXCEPTION 'RPC grants unsafe'; END IF;
 q:=public.revise_booking(booked,standard,short_pkg,proposed);
 IF (q->>'tariff')::numeric<>90000 OR (q->>'new_total')::numeric<>120000 OR (q->>'remaining')::numeric<>0 OR
    (q->>'administration_fee')::numeric<>0 OR (q->>'check_out')::timestamptz<>proposed+interval '4 hours'
 THEN RAISE EXCEPTION 'Lunas downgrade/checkout incorrect: %',q; END IF;
 IF (SELECT room_id FROM public.transactions WHERE id=booked)=standard THEN RAISE EXCEPTION 'Preview mutated booking'; END IF;
 result:=public.revise_booking(booked,standard,short_pkg,proposed,q,'BTRDTRX-900001','Perubahan atas permintaan tamu');
 IF (SELECT room_id FROM public.transactions WHERE id=booked)<>standard OR
    (SELECT price_snapshot FROM public.transactions WHERE id=booked)<>120000 OR
    (SELECT count(*) FROM public.payments WHERE transaction_id=booked)<>1 OR
    (SELECT count(*) FROM public.booking_owner_events WHERE transaction_id=booked)<>1
 THEN RAISE EXCEPTION 'Save/audit/payment invariants failed'; END IF;
 q:=public.revise_booking(booked,deluxe,short_pkg,proposed);
 IF (q->>'new_total')::numeric<>250000 OR (q->>'remaining')::numeric<>130000 THEN RAISE EXCEPTION 'Upgrade quote invalid'; END IF;
 result:=public.revise_booking(booked,deluxe,short_pkg,proposed,q,'BTRDTRX-900001','Perubahan atas permintaan tamu');
 q:=public.revise_booking(booked,standard,short_pkg,proposed);
 IF (q->>'new_total')::numeric<>120000 OR (q->>'remaining')::numeric<>0 THEN RAISE EXCEPTION 'Partial downgrade paid floor invalid'; END IF;
 -- With 50k already received, an unpaid downgrade can follow new tariff.
 UPDATE public.payments SET amount=50000 WHERE transaction_id=booked;
 q:=public.revise_booking(booked,standard,short_pkg,proposed);
 IF (q->>'new_total')::numeric<>90000 OR (q->>'remaining')::numeric<>40000 THEN RAISE EXCEPTION 'Partial downgrade quote invalid'; END IF;
 UPDATE public.payments SET amount=60000 WHERE transaction_id=booked;
 rejected:=false;
 BEGIN
  PERFORM public.revise_booking(booked,standard,short_pkg,proposed,q,'BTRDTRX-900001','Perubahan atas permintaan tamu');
 EXCEPTION WHEN others THEN IF SQLERRM NOT LIKE '%Data atau tarif telah berubah%' THEN RAISE; END IF; rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Stale payment quote accepted'; END IF;
 INSERT INTO public.transactions(id,transaction_number,room_id,status,package_id,scheduled_check_in,scheduled_check_out,price_snapshot,day_mode)
  VALUES(gen_random_uuid(),'BTRDTRX-990001',superior,'booking',short_pkg,proposed,proposed+interval '4 hours',150000,'weekday');
 rejected:=false;
 BEGIN PERFORM public.revise_booking(booked,superior,short_pkg,proposed);
 EXCEPTION WHEN others THEN IF SQLERRM NOT LIKE '%bentrok%' THEN RAISE; END IF; rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Booking overlap accepted'; END IF;
 UPDATE public.transactions SET scheduled_check_in=clock_timestamp()+interval '1 hour',scheduled_check_out=clock_timestamp()+interval '5 hours' WHERE id=booked;
 rejected:=false;
 BEGIN PERFORM public.revise_booking(booked,standard,short_pkg,proposed);
 EXCEPTION WHEN others THEN IF SQLERRM NOT LIKE '%2 jam%' THEN RAISE; END IF; rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION '2-hour cutoff bypass'; END IF;
 PERFORM set_config('test.actor','22222222-2222-4222-8222-222222222222',true);
 rejected:=false;
 BEGIN PERFORM public.revise_booking(booked,standard,short_pkg,proposed);
 EXCEPTION WHEN others THEN IF SQLERRM NOT LIKE '%Akses perubahan Booking ditolak%' THEN RAISE; END IF; rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Training role accepted'; END IF;
 IF reservation_offer_private.year_end_room_price(240,'standard','2026-12-31 00:00+07',90000)<>120000 OR
    reservation_offer_private.year_end_room_price(240,'standard','2027-01-01 05:00+07',90000)<>90000 THEN RAISE EXCEPTION 'Special tariff boundary incorrect'; END IF;
 RAISE NOTICE 'PASS: paid/partial downgrade, upgrade, checkout, preview, audit, stale payment, overlap, cutoff, training, grants and special tariff';
END $$;
ROLLBACK;
