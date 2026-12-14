-- Isolated fixture only. Exact captured LIVE function definitions (no real rows).
ALTER TABLE public.finance_cash_sessions ADD COLUMN opening_source_session_id uuid REFERENCES public.finance_cash_sessions(id);
CREATE OR REPLACE FUNCTION public.is_receptionist(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.finance_training_context_valid(_user_id)
    OR (
      NOT public.finance_training_is_restricted(_user_id)
      AND public.has_role(_user_id, 'employee')
      AND EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.user_id = _user_id AND e.active AND e.position = 'receptionist'
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.read_finance_retro_commission(_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  _allowed boolean;
  _retro numeric;
  _by_payment jsonb;
  _events integer;
  _legacy_remainder numeric;
  _percentage_payments numeric;
  _other_payments numeric;
  _refund_percentage numeric;
  _refund_other numeric;
  _raw_percentage numeric;
  _raw_other numeric;
  _raw_total numeric;
  _payable numeric;
begin
  select (s.opened_by = auth.uid()
     or public.finance_is_owner_or_supervisor(auth.uid())
     or public.has_role(auth.uid(), 'owner'::public.app_role))
  into _allowed from public.finance_cash_sessions s where s.id = _session_id;
  if auth.uid() is null or coalesce(_allowed,false) = false then
    raise exception 'Tidak berwenang membaca koreksi komisi sesi ini';
  end if;
  -- Retro snapshot marked OFF requires re-review if subsequently refunded.
  if exists (
    select 1 from public.finance_commission_retro_adjustments a
    join public.finance_refund_allocations r on r.payment_id=a.payment_id
    where a.cash_session_id=_session_id
  ) then
    raise exception 'Koreksi komisi retrospektif perlu ditinjau ulang karena ada refund';
  end if;
  select coalesce(sum(a.commission_delta),0), count(*)::integer,
    coalesce(jsonb_object_agg(a.payment_id::text,a.commission_delta),'{}'::jsonb)
  into _retro,_events,_by_payment
  from public.finance_commission_retro_adjustments a where a.cash_session_id=_session_id;
  select coalesce(sum(r.raw_remainder),0) into _legacy_remainder
  from public.finance_commission_session_reconciliation r where r.session_id=_session_id;

  select coalesce(sum(p.commission_amount) filter (where p.commission_mode='PERCENTAGE'),0),
    coalesce(sum(p.commission_amount) filter (where p.commission_mode is distinct from 'PERCENTAGE'),0)
  into _percentage_payments,_other_payments
  from public.payments p where p.cash_session_id=_session_id;
  select
    coalesce(sum(a.commission_delta) filter (where p.commission_mode='PERCENTAGE'),0),
    coalesce(sum(a.commission_delta) filter (where p.commission_mode is distinct from 'PERCENTAGE'),0)
  into _refund_percentage,_refund_other
  from public.finance_refund_allocations a
  join public.payments p on p.id=a.payment_id
  where p.cash_session_id=_session_id;
  _raw_percentage := _percentage_payments + _refund_percentage + _retro + _legacy_remainder;
  _raw_other := _other_payments + _refund_other;
  _raw_total := _raw_percentage + _raw_other;
  _payable := floor(greatest(_raw_percentage,0) / 1000) * 1000 + _raw_other;
  return jsonb_build_object(
    'total_delta',_retro,
    'events',_events,
    'by_payment',_by_payment,
    'session_remainder',_legacy_remainder,
    'percentage_raw_total',_raw_percentage,
    'other_commission_total',_raw_other,
    'raw_total',_raw_total,
    'payable_total',_payable,
    'rounding_reduction',_raw_total-_payable,
    'rounding_scope','SESSION_PERCENTAGE_TOTAL_FLOOR_RP1000'
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.finance_auto_closing_preview(_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 actor uuid := auth.uid(); s public.finance_cash_sessions;
 payment_totals record; expense_totals record; refund_totals record; c jsonb; j jsonb;
 due numeric; reserved numeric; expected numeric;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan' USING ERRCODE='42501'; END IF;
 IF public.finance_training_is_restricted(actor)
    OR public.finance_training_context_valid(actor)
    OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL THEN
   RAISE EXCEPTION 'Training dilarang untuk Closing otomatis' USING ERRCODE='42501';
 END IF;
 SELECT * INTO s FROM public.finance_cash_sessions WHERE id=_session_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas tidak ditemukan' USING ERRCODE='22023'; END IF;
 IF s.opened_by IS DISTINCT FROM actor AND NOT (
    public.has_role(actor,'owner'::public.app_role)
    OR public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position])) THEN
   RAISE EXCEPTION 'Tidak berwenang membaca sesi kas ini' USING ERRCODE='42501';
 END IF;
 IF public.finance_training_is_restricted(s.opened_by) THEN
   RAISE EXCEPTION 'Sesi Training dilarang' USING ERRCODE='42501';
 END IF;
 IF s.status IS DISTINCT FROM 'OPEN' THEN RAISE EXCEPTION 'Sesi kas tidak OPEN' USING ERRCODE='22023'; END IF;
 -- No reconciliation field exists: never infer that an effective CASH deposit was reconciled.
 IF EXISTS (SELECT 1 FROM public.finance_deposits d WHERE d.session_id=s.id
   AND d.method='CASH' AND d.status IN ('DITERIMA','MENUNGGU_KONFIRMASI_OWNER')) THEN
   RAISE EXCEPTION 'Pengajuan Setoran Cash efektif belum direkonsiliasi; Closing otomatis ditolak' USING ERRCODE='22023';
 END IF;
 IF s.opening_cash IS NULL OR s.opening_cash::text IN ('NaN','Infinity','-Infinity')
    OR s.opening_cash<0 OR s.opening_cash<>trunc(s.opening_cash) THEN
   RAISE EXCEPTION 'Saldo awal tidak valid' USING ERRCODE='22023';
 END IF;
 IF EXISTS (SELECT 1 FROM public.finance_session_allocations WHERE session_id=s.id) THEN
   RAISE EXCEPTION 'Sesi OPEN sudah memiliki alokasi; perlu pemeriksaan' USING ERRCODE='22023';
 END IF;
 -- No joins to charges: payments already include extra guests, extend and overtime.
 SELECT count(*) AS gross_count, count(amount) AS amount_count,
   count(*) FILTER (WHERE method='Cash') AS cash_count,
   count(*) FILTER (WHERE method='QRIS') AS qris_count,
   count(*) FILTER (WHERE method='Transfer') AS transfer_count,
   coalesce(sum(amount),0) AS gross,
   coalesce(sum(amount) FILTER (WHERE method='Cash'),0) AS cash,
   coalesce(sum(amount) FILTER (WHERE method='QRIS'),0) AS qris,
   coalesce(sum(amount) FILTER (WHERE method='Transfer'),0) AS transfer,
   count(*) FILTER (WHERE method IS NULL OR method NOT IN ('Cash','QRIS','Transfer')
     OR amount IS NULL OR amount::text IN ('NaN','Infinity','-Infinity')
     OR amount<0 OR amount<>trunc(amount) OR transaction_id IS NULL
     OR commission_amount IS NULL OR commission_amount::text IN ('NaN','Infinity','-Infinity')
     OR commission_amount<0 OR commission_mode IS NULL OR commission_mode NOT IN ('OFF','PERCENTAGE','PER_ROOM')) AS invalid_count
 INTO payment_totals FROM public.payments WHERE cash_session_id=s.id;
 IF payment_totals.invalid_count>0 OR payment_totals.amount_count<>payment_totals.gross_count
   OR payment_totals.gross_count<>payment_totals.cash_count+payment_totals.qris_count+payment_totals.transfer_count
   OR payment_totals.gross<>payment_totals.cash+payment_totals.qris+payment_totals.transfer THEN
   RAISE EXCEPTION 'Ledger pembayaran tidak lengkap atau metode/nominal tidak valid' USING ERRCODE='22023';
 END IF;
 IF EXISTS (SELECT 1 FROM public.payments p LEFT JOIN public.transactions t ON t.id=p.transaction_id
   WHERE p.cash_session_id=s.id AND t.id IS NULL) THEN
   RAISE EXCEPTION 'Transaksi pembayaran tidak lengkap' USING ERRCODE='22023';
 END IF;
 SELECT count(*) AS expenses_count,
   count(*) FILTER (WHERE category='KOMISI') AS commission_paid_cash_count,
   count(*) FILTER (WHERE category<>'KOMISI') AS expenses_noncommission_count,
   coalesce(sum(amount),0) AS expenses_total,
   coalesce(sum(amount) FILTER (WHERE category<>'KOMISI'),0) AS expenses_noncommission,
   coalesce(sum(amount) FILTER (WHERE category='KOMISI'),0) AS commission_paid_cash,
   count(*) FILTER (WHERE method IS DISTINCT FROM 'CASH' OR category IS NULL OR btrim(category)=''
     OR amount IS NULL OR amount::text IN ('NaN','Infinity','-Infinity')
     OR amount<0 OR amount<>trunc(amount)) AS invalid_count
 INTO expense_totals FROM public.finance_expenses WHERE session_id=s.id;
 IF expense_totals.invalid_count>0 OR expense_totals.expenses_count<>expense_totals.expenses_noncommission_count+expense_totals.commission_paid_cash_count
    OR expense_totals.expenses_total<>expense_totals.expenses_noncommission+expense_totals.commission_paid_cash THEN
   RAISE EXCEPTION 'Ledger pengeluaran tidak lengkap atau tidak valid' USING ERRCODE='22023';
 END IF;
 -- Revenue refunds follow original payment allocations, including OWNER_FUNDS.
 -- Cash out follows source_session_id, not original revenue session.
 IF EXISTS (
   SELECT 1 FROM public.finance_refunds f
   WHERE (f.source_session_id=s.id OR EXISTS (SELECT 1 FROM public.payments p
       WHERE p.cash_session_id=s.id AND p.transaction_id=f.transaction_id))
   AND (f.amount IS NULL OR f.amount::text IN ('NaN','Infinity','-Infinity') OR f.amount<0 OR f.amount<>trunc(f.amount)
     OR f.refund_method IS NULL OR f.refund_method NOT IN ('CASH','QRIS','Transfer')
     OR f.source_type IS NULL OR f.source_type NOT IN ('SHIFT_CASH','DRAWER','OWNER_FUNDS')
     OR (f.source_type='OWNER_FUNDS' AND f.source_session_id IS NOT NULL)
     OR (f.source_type<>'OWNER_FUNDS' AND f.source_session_id IS NULL)
     OR NOT EXISTS (SELECT 1 FROM public.finance_refund_allocations a WHERE a.refund_id=f.id)
     OR f.amount IS DISTINCT FROM (SELECT sum(a.refunded_amount) FROM public.finance_refund_allocations a WHERE a.refund_id=f.id)
     OR EXISTS (SELECT 1 FROM public.finance_refund_allocations a LEFT JOIN public.payments p ON p.id=a.payment_id
       WHERE a.refund_id=f.id AND (p.id IS NULL OR p.transaction_id IS DISTINCT FROM f.transaction_id
         OR p.cash_session_id IS NULL OR a.refunded_amount IS NULL
         OR a.refunded_amount::text IN ('NaN','Infinity','-Infinity') OR a.refunded_amount<0
         OR a.refunded_amount<>trunc(a.refunded_amount)))
   )
 ) THEN RAISE EXCEPTION 'Ledger refund tidak lengkap atau tidak valid' USING ERRCODE='22023'; END IF;
 IF EXISTS (SELECT 1 FROM public.payments p WHERE p.cash_session_id=s.id
   AND p.amount < (SELECT coalesce(sum(a.refunded_amount),0) FROM public.finance_refund_allocations a WHERE a.payment_id=p.id)) THEN
   RAISE EXCEPTION 'Refund melebihi pembayaran' USING ERRCODE='22023';
 END IF;
 SELECT coalesce(sum(a.refunded_amount),0) AS refunds_total,
   count(DISTINCT f.id) AS refunds_count,
   count(*) AS refund_allocation_count,
   coalesce(sum(a.refunded_amount) FILTER (WHERE f.refund_method='CASH'),0) AS refunds_cash_revenue,
   coalesce(sum(a.refunded_amount) FILTER (WHERE f.refund_method='QRIS'),0) AS refunds_qris,
   coalesce(sum(a.refunded_amount) FILTER (WHERE f.refund_method='Transfer'),0) AS refunds_transfer,
   count(DISTINCT f.id) FILTER (WHERE f.refund_method='CASH') AS refunds_cash_revenue_count,
   count(DISTINCT f.id) FILTER (WHERE f.refund_method='QRIS') AS refunds_qris_count,
   count(DISTINCT f.id) FILTER (WHERE f.refund_method='Transfer') AS refunds_transfer_count
 INTO refund_totals FROM public.finance_refund_allocations a JOIN public.payments p ON p.id=a.payment_id
 JOIN public.finance_refunds f ON f.id=a.refund_id WHERE p.cash_session_id=s.id;
 c := public.read_finance_retro_commission(s.id);
 IF c IS NULL OR jsonb_typeof(c->'payable_total') IS DISTINCT FROM 'number' THEN
   RAISE EXCEPTION 'Komisi resmi tidak lengkap' USING ERRCODE='22023';
 END IF;
 due := (c->>'payable_total')::numeric;
 IF due::text IN ('NaN','Infinity','-Infinity') OR due<0 OR due<>trunc(due) OR expense_totals.commission_paid_cash>due THEN
   RAISE EXCEPTION 'Komisi resmi tidak valid atau komisi dibayar melebihi kewajiban' USING ERRCODE='22023';
 END IF;
 reserved := greatest(due-expense_totals.commission_paid_cash,0);
 j := jsonb_build_object('contract_version',1,'session_id',s.id,'session_status',s.status,
   'opened_by',s.opened_by,'operational_date',s.operational_date,'opening_cash',s.opening_cash,
   'total_gross',payment_totals.gross,'gross_count',payment_totals.gross_count,'cash',payment_totals.cash,'cash_count',payment_totals.cash_count,
   'qris',payment_totals.qris,'qris_count',payment_totals.qris_count,'transfer',payment_totals.transfer,'transfer_count',payment_totals.transfer_count,
   'cash_expenses_total',expense_totals.expenses_total,'expenses_total',expense_totals.expenses_total,'cash_expenses_count',expense_totals.expenses_count,
   'cash_expenses_noncommission',expense_totals.expenses_noncommission,'expenses_noncommission',expense_totals.expenses_noncommission,'cash_expenses_noncommission_count',expense_totals.expenses_noncommission_count,
   'commission_paid_cash',expense_totals.commission_paid_cash,'commission_paid_cash_count',expense_totals.commission_paid_cash_count,
   'komisi_resmi',due,'commission_due',due,'commission_reserved',reserved,
   'refunds_total',refund_totals.refunds_total,'refunds_count',refund_totals.refunds_count,'refund_allocation_count',refund_totals.refund_allocation_count,
   'refunds_cash_revenue',refund_totals.refunds_cash_revenue,'refunds_cash_revenue_count',refund_totals.refunds_cash_revenue_count,
   'refunds_qris',refund_totals.refunds_qris,'refunds_qris_count',refund_totals.refunds_qris_count,
   'refunds_transfer',refund_totals.refunds_transfer,'refunds_transfer_count',refund_totals.refunds_transfer_count,
   'owner_net',payment_totals.gross-due-refund_totals.refunds_total);
 j := j || (SELECT jsonb_build_object('refunds_cash',coalesce(sum(amount),0),'refunds_cash_count',count(*))
   FROM public.finance_refunds WHERE source_session_id=s.id AND refund_method='CASH' AND source_type<>'OWNER_FUNDS');
 expected := s.opening_cash+payment_totals.cash-expense_totals.expenses_total-(j->>'refunds_cash')::numeric-reserved;
 j := j || jsonb_build_object('cash_expected',expected,'expected_cash',expected,
   'wajib_setor_cash',greatest(expected,0),'deficit',greatest(-expected,0));
 -- UI contract aliases are part of the authoritative fingerprint; retain legacy keys.
 j := j || jsonb_build_object('status',s.status,
   'expenses_cash_total',expense_totals.expenses_total,
   'expenses_cash_noncommission',expense_totals.expenses_noncommission,
   'expense_cash_count',expense_totals.expenses_count,
   'payment_counts',jsonb_build_object('cash',payment_totals.cash_count,'qris',payment_totals.qris_count,
     'transfer',payment_totals.transfer_count,'total',payment_totals.gross_count));
 -- Canonical jsonb plus complete session data and authoritative commission payload.
 RETURN j || jsonb_build_object('fingerprint',encode(sha256(convert_to(
   jsonb_build_object('figures',j,'session',to_jsonb(s),'commission',c)::text,'UTF8')),'hex'));
END;
$function$;

CREATE OR REPLACE FUNCTION public.close_finance_cash_session_allocated(_session_id uuid, _expected_fingerprint text, _setor_method text, _setor_amount numeric, _dibawa_amount numeric, _idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
  s public.finance_cash_sessions;
  j jsonb;
  final_snapshot jsonb;
  required_amount numeric;
  deposit_id uuid := NULL;
  received_method text;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan' USING ERRCODE = '42501';
  END IF;
  IF public.finance_training_is_restricted(actor)
    OR public.finance_training_context_valid(actor)
    OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL
  THEN
    RAISE EXCEPTION 'Training dilarang Final Closing' USING ERRCODE = '42501';
  END IF;

  IF _idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Kunci permintaan Closing wajib ada' USING ERRCODE = '22023';
  END IF;
  -- Serialize Closing and idempotency against concurrent submissions.
  SELECT * INTO s
  FROM public.finance_cash_sessions
  WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi kas tidak ditemukan' USING ERRCODE = '22023';
  END IF;
  -- Exact repeat of a previously successful attempt is safe: no second deposit.
  IF s.status = 'FINAL'
     AND s.closing_snapshot->>'allocation_mode' = 'SETOR_DIBAWA'
     AND s.closing_snapshot->>'allocation_idempotency_key' = _idempotency_key::text
     AND (s.closing_snapshot->>'setoran_terencana')::numeric IS NOT DISTINCT FROM _setor_amount
     AND (s.closing_snapshot->>'dibawa')::numeric IS NOT DISTINCT FROM _dibawa_amount
     AND (
       (coalesce((s.closing_snapshot->>'setor_cash')::numeric,0)>0 AND _setor_method='CASH') OR
       (coalesce((s.closing_snapshot->>'setor_transfer')::numeric,0)>0 AND _setor_method='TRANSFER') OR
       (_setor_amount=0)
     )
  THEN
    RETURN s.closing_snapshot;
  END IF;
  IF s.status IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'Sesi kas bukan OPEN; periksa riwayat Closing' USING ERRCODE = '22023';
  END IF;
  IF s.opened_by IS DISTINCT FROM actor
    AND NOT (public.has_role(actor,'owner'::public.app_role)
      OR public.has_employee_position(actor, ARRAY['supervisor'::public.employee_position]))
  THEN
    RAISE EXCEPTION 'Tidak berwenang menutup sesi kas ini' USING ERRCODE = '42501';
  END IF;
  IF public.finance_training_is_restricted(s.opened_by) THEN
    RAISE EXCEPTION 'Sesi Training tidak dapat difinalkan' USING ERRCODE = '42501';
  END IF;

  -- Same transaction locks used by existing automatic close for refund
  -- allocation and transaction consistency. Prevent a stale gross snapshot.
  PERFORM t.id
  FROM public.transactions t
  WHERE EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.cash_session_id = s.id AND p.transaction_id = t.id
  )
  ORDER BY t.id FOR UPDATE;
  j := public.finance_auto_closing_preview(s.id);
  IF _expected_fingerprint IS NULL OR _expected_fingerprint IS DISTINCT FROM j->>'fingerprint' THEN
    RAISE EXCEPTION 'Angka Closing berubah. Buka kembali rincian terbaru.' USING ERRCODE = '40001';
  END IF;
  IF jsonb_typeof(j->'wajib_setor_cash') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'Wajib Setor sistem tidak lengkap' USING ERRCODE = '22023';
  END IF;
  required_amount := (j->>'wajib_setor_cash')::numeric;

  -- Keep input total conserved. The employee may distribute a fixed number,
  -- but MUST NOT change the amount that finance calculated from the ledger.
  IF _setor_amount IS NULL OR _dibawa_amount IS NULL
    OR _setor_amount::text IN ('NaN','Infinity','-Infinity')
    OR _dibawa_amount::text IN ('NaN','Infinity','-Infinity')
    OR _setor_amount < 0 OR _dibawa_amount < 0
    OR _setor_amount <> trunc(_setor_amount)
    OR _dibawa_amount <> trunc(_dibawa_amount)
    OR _setor_amount + _dibawa_amount <> required_amount
  THEN
    RAISE EXCEPTION 'Pembagian Setor dan Dibawa harus sama persis dengan Wajib Setor Cash' USING ERRCODE = '22023';
  END IF;
  IF _setor_amount > 0 THEN
    IF _setor_method NOT IN ('CASH','TRANSFER') OR _setor_method IS NULL THEN
      RAISE EXCEPTION 'Pilih cara Setor Cash atau Transfer' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.finance_deposits d
      WHERE d.idempotency_key = _idempotency_key
         OR (d.session_id = s.id AND d.status IN ('MENUNGGU_KONFIRMASI_OWNER','DITERIMA'))
    ) THEN
      RAISE EXCEPTION 'Pengajuan Setoran sudah dibuat; periksa Riwayat Setoran' USING ERRCODE = '23505';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.finance_deposits d WHERE d.session_id=s.id
      AND d.status IN ('DITERIMA','MENUNGGU_KONFIRMASI_OWNER')
  ) THEN
    RAISE EXCEPTION 'Masih ada pengajuan Setoran aktif pada sesi ini' USING ERRCODE='22023';
  END IF;

  -- Allocation rows preserve physical responsibility, not new income.
  IF _setor_amount > 0 THEN
    INSERT INTO public.finance_session_allocations (
      session_id, allocation_type, method, amount, created_by
    ) VALUES (s.id,'SETOR',_setor_method,_setor_amount,actor);
  END IF;
  IF _dibawa_amount > 0 THEN
    INSERT INTO public.finance_session_allocations (
      session_id, allocation_type, method, amount, created_by
    ) VALUES (s.id,'DIBAWA','CASH',_dibawa_amount,actor);
  END IF;

  -- An Owner approval is still needed; pending is NOT cash received.
  -- One request per Closing: exactly one method, never a batch of four.
  IF _setor_amount > 0 THEN
    received_method := CASE WHEN _setor_method='CASH' THEN 'CASH' ELSE 'Transfer' END;
    INSERT INTO public.finance_deposits (
      idempotency_key, session_id, method, amount, submitted_by
    ) VALUES (_idempotency_key,s.id,received_method,_setor_amount,actor)
    RETURNING id INTO deposit_id;
  END IF;

  final_snapshot := j || jsonb_build_object(
    'settlement_mode','SYSTEM_CALCULATED',
    'allocation_mode','SETOR_DIBAWA',
    'allocation_version',2,
    'allocation_idempotency_key',_idempotency_key,
    'session_status','FINAL',
    'physical_cash_count',NULL,
    'cash_difference',NULL,
    'setor_cash',CASE WHEN _setor_method='CASH' THEN _setor_amount ELSE 0 END,
    'setor_transfer',CASE WHEN _setor_method='TRANSFER' THEN _setor_amount ELSE 0 END,
    'setoran_terencana',_setor_amount,
    'dibawa',_dibawa_amount,
    'opening_cash_carried',s.opening_cash,
    'opening_source_session_id',s.opening_source_session_id,
    'deposit_request_id',deposit_id,
    'receipt_status',CASE WHEN deposit_id IS NOT NULL
      THEN 'MENUNGGU_KONFIRMASI_OWNER' ELSE 'TIDAK_ADA_SETORAN' END,
    'closed_by',actor,'closed_at',transaction_timestamp()
  );
  UPDATE public.finance_cash_sessions
  SET status='FINAL', closed_by=actor, closed_at=transaction_timestamp(),
      closing_snapshot=final_snapshot
  WHERE id=s.id AND status='OPEN';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi berubah saat Closing' USING ERRCODE='40001';
  END IF;
  -- Opening a new session later already follows DIBAWA from last FINAL;
  -- never create a payment or increment the next day's revenue here.
  RETURN final_snapshot;
END;
$function$;

CREATE OR REPLACE FUNCTION public.decide_finance_deposit(_deposit_id uuid, _status text, _reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_status text;
  deposit_row public.finance_deposits;
  session_row public.finance_cash_sessions;
  allocated_amount numeric;
  accepted_amount numeric;
BEGIN
  IF NOT public.has_role(auth.uid(),'owner') THEN
    RAISE EXCEPTION 'Hanya Owner yang dapat mengonfirmasi setoran';
  END IF;
  IF _status NOT IN ('DITERIMA','DITOLAK','BELUM_DITERIMA') THEN
    RAISE EXCEPTION 'Status setoran tidak valid';
  END IF;
  SELECT * INTO deposit_row FROM public.finance_deposits WHERE id = _deposit_id FOR UPDATE;
  current_status := deposit_row.status;
  IF current_status IS NULL OR current_status <> 'MENUNGGU_KONFIRMASI_OWNER' THEN
    RAISE EXCEPTION 'Setoran sudah diputuskan';
  END IF;

  SELECT * INTO session_row FROM public.finance_cash_sessions
  WHERE id=deposit_row.session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sesi setoran tidak ditemukan'; END IF;

  IF _status='DITERIMA' THEN
    IF session_row.status <> 'FINAL' THEN
      RAISE EXCEPTION 'Setoran hanya dapat diterima setelah sesi kas FINAL';
    END IF;
    SELECT coalesce(sum(a.amount),0) INTO allocated_amount
    FROM public.finance_session_allocations a
    WHERE a.session_id=deposit_row.session_id
      AND a.allocation_type='SETOR'
      AND upper(a.method)=upper(deposit_row.method);
    SELECT coalesce(sum(d.amount),0) INTO accepted_amount
    FROM public.finance_deposits d
    WHERE d.session_id=deposit_row.session_id
      AND upper(d.method)=upper(deposit_row.method)
      AND d.status='DITERIMA'
      AND d.id<>deposit_row.id;
    IF allocated_amount<=0 OR accepted_amount+deposit_row.amount>allocated_amount THEN
      RAISE EXCEPTION 'Nominal setoran tidak sesuai alokasi SETOR pada closing';
    END IF;
  END IF;

  UPDATE public.finance_deposits
  SET status=_status,confirmed_by=auth.uid(),confirmed_at=now(),
      decision_reason=trim(coalesce(_reason,''))
  WHERE id=_deposit_id;
END;
$function$;
