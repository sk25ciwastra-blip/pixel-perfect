-- Isolated PostgreSQL only. Synthetic actors and money.
DO $test$
DECLARE
  a uuid := 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  b uuid := 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
  own uuid := 'cccccccc-cccc-4ccc-cccc-cccccccccccc';
  s uuid := '11111111-1111-4111-8111-111111111111';
  old_s uuid := '22222222-2222-4222-8222-222222222222';
  next_s uuid := '33333333-3333-4333-8333-333333333333';
  deficit_s uuid := '44444444-4444-4444-8444-444444444444';
  tx uuid := '55555555-5555-4555-8555-555555555555';
  k uuid := '66666666-6666-4666-8666-666666666666';
  k2 uuid := '77777777-7777-4777-8777-777777777777';
  k3 uuid := '88888888-8888-4888-8888-888888888888';
  j jsonb; result jsonb; saved jsonb; dep uuid; old_dep uuid;
BEGIN
  INSERT INTO public.finance_cash_sessions(id,opened_by,opening_cash) VALUES(s,a,217000),(deficit_s,a,0);
  INSERT INTO public.transactions(id) VALUES(tx);
  INSERT INTO public.payments(transaction_id,cash_session_id,method,amount,commission_mode,commission_amount)
  VALUES(tx,s,'Cash',100000,'PERCENTAGE',7000),(tx,s,'QRIS',20000,'PERCENTAGE',1400);
  INSERT INTO public.finance_expenses(session_id,amount,category) VALUES(s,3000,'KOMISI'),(deficit_s,50000,'OPERASIONAL');
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  j:=public.finance_auto_closing_preview(s);
  IF (j->>'wajib_setor_cash')::numeric<>309000 OR (j->>'commission_due')::numeric<>8000 OR (j->>'total_gross')::numeric<>120000 THEN
    RAISE EXCEPTION 'opening balance or commission changed: %',j;
  END IF;
  BEGIN
    PERFORM public.close_finance_cash_session_allocated(s,j->>'fingerprint','CASH',0,309000,k);
    RAISE EXCEPTION 'unexpected carry success';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    IF SQLERRM NOT LIKE 'Seluruh Wajib Setor%' THEN RAISE; END IF;
  END;
  result:=public.close_finance_cash_session_allocated(s,j->>'fingerprint','CASH',309000,0,k);
  saved:=result;
  dep:=(result->>'deposit_request_id')::uuid;
  IF dep IS NULL OR NOT EXISTS(SELECT 1 FROM public.finance_deposits WHERE id=dep AND status='MENUNGGU_KONFIRMASI_OWNER' AND amount=309000)
    OR (SELECT count(*) FROM public.finance_session_allocations WHERE session_id=s)<>1
  THEN RAISE EXCEPTION 'full closing failed'; END IF;
  IF public.close_finance_cash_session_allocated(s,j->>'fingerprint','CASH',309000,0,k) IS DISTINCT FROM saved THEN RAISE EXCEPTION 'replay mismatch'; END IF;
  PERFORM set_config('request.jwt.claim.sub',b::text,true);
  BEGIN
    PERFORM public.close_finance_cash_session_allocated(s,j->>'fingerprint','CASH',309000,0,k);
    RAISE EXCEPTION 'unauthorized replay';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  BEGIN
    PERFORM public.decide_finance_deposit(dep,'DITERIMA','');
    RAISE EXCEPTION 'unauthorized approval';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub',own::text,true);
  PERFORM public.decide_finance_deposit(dep,'DITERIMA','fixture only');
  IF (SELECT status FROM public.finance_deposits WHERE id=dep)<>'DITERIMA'
    OR (SELECT closing_snapshot FROM public.finance_cash_sessions WHERE id=s) IS DISTINCT FROM saved
  THEN RAISE EXCEPTION 'approval altered snapshot'; END IF;
  -- Negative cash obligation remains zero with no pending deposit.
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  j:=public.finance_auto_closing_preview(deficit_s);
  result:=public.close_finance_cash_session_allocated(deficit_s,j->>'fingerprint','CASH',0,0,k2);
  IF (result->>'deficit')::numeric<>50000 OR result->>'deposit_request_id' IS NOT NULL THEN RAISE EXCEPTION 'deficit regression'; END IF;
  -- Legacy full carry: no income created and no historical snapshot rewrite.
  saved:=jsonb_build_object('settlement_mode','SYSTEM_CALCULATED','allocation_mode','SETOR_DIBAWA','wajib_setor_cash',105000,'dibawa',105000,'setoran_terencana',0);
  INSERT INTO public.finance_cash_sessions(id,opened_by,opening_cash,status,closing_snapshot) VALUES(old_s,a,0,'FINAL',saved);
  INSERT INTO public.finance_cash_sessions(id,opened_by,opening_cash,opening_source_session_id) VALUES(next_s,a,105000,old_s);
  old_dep:=public.request_finance_carried_deposit(old_s,'TRANSFER',k3);
  IF public.request_finance_carried_deposit(old_s,'TRANSFER',k3) IS DISTINCT FROM old_dep OR
    (SELECT opening_cash FROM public.finance_cash_sessions WHERE id=next_s)<>105000 THEN RAISE EXCEPTION 'request changed cash or duplicate'; END IF;
  PERFORM set_config('request.jwt.claim.sub',own::text,true);
  PERFORM public.decide_finance_deposit(old_dep,'DITERIMA','fixture only');
  IF (SELECT opening_cash FROM public.finance_cash_sessions WHERE id=next_s)<>0 OR
    (SELECT closing_snapshot FROM public.finance_cash_sessions WHERE id=old_s) IS DISTINCT FROM saved OR
    NOT EXISTS(SELECT 1 FROM public.finance_carry_remittance_offsets WHERE source_session_id=old_s AND receiving_session_id=next_s AND amount=105000)
    OR (SELECT count(*) FROM public.payments)<>2 OR (SELECT count(*) FROM public.transactions)<>1
  THEN RAISE EXCEPTION 'legacy carry offset changed historical money'; END IF;
  IF has_function_privilege('anon','public.close_finance_cash_session_allocated(uuid,text,text,numeric,numeric,uuid)','EXECUTE') OR
     has_table_privilege('authenticated','public.finance_carry_remittance_offsets','INSERT') THEN RAISE EXCEPTION 'ACL regression'; END IF;
  RAISE NOTICE 'PASS actual LIVE preview/commission: full setor, pending/Owner approval, unauthorized replay, deficit, carry once, immutable snapshots';
END;
$test$;
