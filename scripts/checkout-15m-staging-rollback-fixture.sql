-- STAGING test only, run inside migration's transaction BEFORE ROLLBACK.
-- Requires exactly one synthetic Owner identity; do not run in LIVE.
DO $fixture$
DECLARE
  actor uuid := '6124b1cc-7af3-47b0-9512-f2289254f687';
  guest_id uuid; room_one uuid; room_two uuid; p12 uuid; p2 uuid;
  cash_session uuid; tx1 uuid; tx2 uuid; trx_number text;
  old_end timestamptz; quote jsonb; outcome jsonb; second_outcome jsonb;
  expected numeric; rate numeric; key1 uuid; key2 uuid;
  paid_count int; charge_count int; blocked boolean:=false;
  settled text;
BEGIN
  IF (SELECT enabled FROM public.stay_checkout_release_guard WHERE only_row=true) THEN
    RAISE EXCEPTION 'Backend release gate must default disabled before frontend publication';
  END IF;
  -- Simulate the explicitly approved publish gate in this rollback-only fixture.
  UPDATE public.stay_checkout_release_guard
    SET enabled=true, activated_at=clock_timestamp() WHERE only_row=true;
  IF NOT (SELECT enabled FROM public.stay_checkout_release_guard WHERE only_row=true) THEN
    RAISE EXCEPTION 'Unable to simulate checked-out policy activation'; END IF;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  IF NOT public.finance_is_booking_operator(actor) OR
    NOT public.finance_is_owner_or_supervisor(actor) OR
    public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Fixture Owner RBAC missing'; END IF;
  SELECT id INTO room_one FROM public.rooms WHERE active AND status='ready'
    ORDER BY room_number LIMIT 1;
  SELECT id INTO room_two FROM public.rooms WHERE active AND status='ready'
    AND id<>room_one ORDER BY room_number LIMIT 1;
  SELECT id INTO p12 FROM public.packages WHERE name='Paket 12 Jam' AND active LIMIT 1;
  SELECT id INTO p2 FROM public.packages WHERE name='Paket 2 Jam' AND active LIMIT 1;
  IF room_one IS NULL OR room_two IS NULL OR p12 IS NULL OR p2 IS NULL
  THEN RAISE EXCEPTION 'Fixture rooms/packages missing'; END IF;

  INSERT INTO public.guests(full_name,address,phone)
  VALUES('STAGING CHECKOUT TEST','STAGING ISOLATED','081231112222')
  RETURNING id INTO guest_id;
  INSERT INTO public.finance_cash_sessions(opened_by,operational_date,status,opening_cash)
  VALUES(actor,(now() AT TIME ZONE 'Asia/Jakarta')::date,'OPEN',0)
  RETURNING id INTO cash_session;

  UPDATE public.rooms SET status='occupied' WHERE id=room_one;
  INSERT INTO public.transactions(
    transaction_number,guest_id,room_id,status,created_by,price_snapshot,
    package_id,started_at,ends_at,day_mode,
    commission_mode_snapshot,commission_rate_snapshot,commission_rounding_snapshot
  ) VALUES (
    'STAGING-TIME-001',guest_id,room_one,'check_in',actor,120000,
    p12,now()-interval '12 hours 30 minutes',now()-interval '30 minutes','weekend',
    'PERCENTAGE',7,'FLOOR_RP1000'
  ) RETURNING id,transaction_number,ends_at INTO tx1,trx_number,old_end;
  INSERT INTO public.payments(transaction_id,amount,method,kind,recorded_by,cash_session_id,idempotency_key)
  VALUES(tx1,120000,'Cash','payment',actor,cash_session,gen_random_uuid());
  BEGIN
    PERFORM public.check_out_transaction(tx1);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%Overtime atau Extend%' THEN blocked:=true;
    ELSE RAISE; END IF;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Unpaid post-grace checkout not blocked'; END IF;

  quote:=public.quote_stay_time_action(tx1,'overtime',NULL);
  IF (quote->>'charge')::numeric<>50000 OR (quote->>'hours_billed')::int<>1
  THEN RAISE EXCEPTION 'Overtime quote mismatch %',quote; END IF;
  key1:=gen_random_uuid(); key2:=gen_random_uuid();
  outcome:=public.resolve_stay_time_action(
    tx1,'overtime',NULL,50000,
    jsonb_build_array(jsonb_build_object(
      'method','QRIS','amount',50000,'idempotency_key',key2
    )),cash_session,key1
  );
  second_outcome:=public.resolve_stay_time_action(
    tx1,'overtime',NULL,50000,
    jsonb_build_array(jsonb_build_object(
      'method','QRIS','amount',50000,'idempotency_key',key2
    )),cash_session,key1
  );
  IF (outcome->>'charge')::numeric<>50000
    OR (second_outcome->>'replayed')::boolean IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Overtime payment or idempotence mismatch'; END IF;
  SELECT count(*) INTO paid_count FROM public.payments WHERE transaction_id=tx1;
  SELECT count(*) INTO charge_count FROM public.finance_charge_events WHERE transaction_id=tx1;
  IF paid_count<>2 OR charge_count<>1 THEN
    RAISE EXCEPTION 'Duplicate payment or charge: %, %',paid_count,charge_count; END IF;
  SELECT public.check_out_transaction(tx1) INTO settled;
  IF settled IS DISTINCT FROM trx_number THEN
    RAISE EXCEPTION 'Overtime paid checkout failed'; END IF;
  IF (SELECT status FROM public.rooms WHERE id=room_one)<>'dirty' OR
     (SELECT status::text FROM public.transactions WHERE id=tx1)<>'check_out'
  THEN RAISE EXCEPTION 'Checkout did not dirty room and close transaction'; END IF;

  UPDATE public.rooms SET status='occupied' WHERE id=room_two;
  INSERT INTO public.transactions(
    transaction_number,guest_id,room_id,status,created_by,price_snapshot,
    package_id,started_at,ends_at,day_mode,
    commission_mode_snapshot,commission_rate_snapshot,commission_rounding_snapshot
  ) VALUES (
    'STAGING-TIME-002',guest_id,room_two,'check_in',actor,90000,
    p12,now()-interval '12 hours 45 minutes',now()-interval '45 minutes','weekend',
    'PERCENTAGE',7,'FLOOR_RP1000'
  ) RETURNING id,transaction_number,ends_at INTO tx2,trx_number,old_end;
  INSERT INTO public.payments(transaction_id,amount,method,kind,recorded_by,cash_session_id,idempotency_key)
  VALUES(tx2,90000,'Cash','payment',actor,cash_session,gen_random_uuid());
  SELECT pr.weekend_price INTO rate FROM public.package_room_type_prices pr
  JOIN public.rooms r ON r.id=room_two
  JOIN public.room_types rt ON rt.id=r.room_type_id
  WHERE pr.package_id=p2 AND pr.pricing_group=rt.pricing_group;
  quote:=public.quote_stay_time_action(tx2,'extend',p2);
  IF (quote->>'charge')::numeric<>rate OR
    (quote->>'new_deadline')::timestamptz<>old_end+interval '120 minutes'
  THEN RAISE EXCEPTION 'Extend official quote mismatch % rate %',quote,rate; END IF;
  key1:=gen_random_uuid();
  outcome:=public.resolve_stay_time_action(
    tx2,'extend',p2,rate,
    jsonb_build_array(
      jsonb_build_object('method','Cash','amount',rate/2,'idempotency_key',gen_random_uuid()),
      jsonb_build_object('method','QRIS','amount',rate/2,'idempotency_key',gen_random_uuid())
    ),cash_session,key1);
  IF (outcome->>'charge')::numeric<>rate OR
    (SELECT ends_at FROM public.transactions WHERE id=tx2)<>old_end+interval '120 minutes'
  THEN RAISE EXCEPTION 'Extend did not move official Checkout deadline'; END IF;
  SELECT count(*) INTO paid_count FROM public.payments WHERE transaction_id=tx2;
  IF paid_count<>3 THEN RAISE EXCEPTION 'Split Extend missing payments: %',paid_count; END IF;
  IF (SELECT SUM(amount) FROM public.finance_charge_events WHERE transaction_id=tx2 AND kind='extend')<>rate
  THEN RAISE EXCEPTION 'Extend charge event missing'; END IF;
  -- Safety: a previously paid overtime belongs to the old deadline only.
  PERFORM public.guard_checkout_grace_resolution(tx2);
END;
$fixture$;
SELECT
  'PASS: STAGING rollback-only Overtime+Extend+Checkout integration' result,
  (SELECT count(*) FROM public.stay_time_actions) synthetic_actions,
  (SELECT count(*) FROM public.transactions) synthetic_transactions,
  (SELECT count(*) FROM public.payments) synthetic_payments;
