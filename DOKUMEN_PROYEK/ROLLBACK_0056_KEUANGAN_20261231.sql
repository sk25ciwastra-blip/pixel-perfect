-- ROLLBACK TERTARGET 0056. JANGAN dijalankan tanpa izin Owner; terapkan sebagai migrasi native baru.
-- Memulihkan lima fungsi asli. Tabel dan ID BTRDCLS sengaja dipertahankan. Ditolak bila aksi Owner sudah dijalankan.
SET LOCAL lock_timeout='5s';
DO $guard$ BEGIN
 IF EXISTS(SELECT 1 FROM public.finance_percentage_schedule_20261231) OR EXISTS(SELECT 1 FROM public.finance_closing_corrections)
 THEN RAISE EXCEPTION 'Aksi Owner sudah dijalankan; rollback otomatis tidak aman'; END IF;
 IF md5(pg_get_functiondef('public.create_finance_auto_deposit(uuid,uuid)'::regprocedure))<>'74c4f9de091c05715eeb339dfa305944' THEN RAISE EXCEPTION 'Fungsi create_finance_auto_deposit berubah; hentikan rollback'; END IF;
 IF md5(pg_get_functiondef('public.create_finance_refund(uuid,uuid,numeric,text,text,uuid,text)'::regprocedure))<>'0226c23df10040b25db5e6edc1414dad' THEN RAISE EXCEPTION 'Fungsi create_finance_refund berubah; hentikan rollback'; END IF;
 IF md5(pg_get_functiondef('public.finance_prepare_payment()'::regprocedure))<>'fbc664c201bbfddabf1ec6fcce5bd084' THEN RAISE EXCEPTION 'Fungsi finance_prepare_payment berubah; hentikan rollback'; END IF;
 IF md5(pg_get_functiondef('public.get_finance_session_summary(uuid)'::regprocedure))<>'645e26f8e2abfd833584cea92f70cd31' THEN RAISE EXCEPTION 'Fungsi get_finance_session_summary berubah; hentikan rollback'; END IF;
 IF md5(pg_get_functiondef('public.read_finance_retro_commission(uuid)'::regprocedure))<>'ce30964f48ed3982c9361d9e64dc526e' THEN RAISE EXCEPTION 'Fungsi read_finance_retro_commission berubah; hentikan rollback'; END IF;
END $guard$;
REVOKE EXECUTE ON FUNCTION public.apply_finance_percentage_schedule_20261231(integer,numeric,numeric), public.apply_finance_closing_correction_20261230() FROM authenticated;

CREATE OR REPLACE FUNCTION public.create_finance_auto_deposit(_session_id uuid, _idempotency_key uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE actor uuid := auth.uid(); s public.finance_cash_sessions; d public.finance_deposits; amount_due numeric; result_id uuid;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan' USING ERRCODE='42501'; END IF;
 IF public.finance_training_is_restricted(actor) OR public.finance_training_context_valid(actor)
   OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL THEN
   RAISE EXCEPTION 'Training dilarang untuk pengajuan setoran otomatis' USING ERRCODE='42501';
 END IF;
 IF _idempotency_key IS NULL THEN RAISE EXCEPTION 'Kunci idempotensi wajib diisi' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM public.finance_cash_sessions WHERE id=_session_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas tidak ditemukan' USING ERRCODE='22023'; END IF;
 IF s.opened_by IS DISTINCT FROM actor AND NOT (public.has_role(actor,'owner'::public.app_role)
   OR public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position])) THEN
   RAISE EXCEPTION 'Tidak berwenang mengajukan setoran sesi ini' USING ERRCODE='42501';
 END IF;
 IF public.finance_training_is_restricted(s.opened_by) THEN
   RAISE EXCEPTION 'Sesi Training dilarang' USING ERRCODE='42501';
 END IF;
 IF s.status IS DISTINCT FROM 'FINAL' OR s.closing_snapshot->>'settlement_mode' IS DISTINCT FROM 'SYSTEM_CALCULATED' THEN
   RAISE EXCEPTION 'Setoran otomatis hanya untuk sesi FINAL SYSTEM_CALCULATED' USING ERRCODE='22023';
 END IF;
 IF jsonb_typeof(s.closing_snapshot->'wajib_setor_cash') IS DISTINCT FROM 'number' THEN
   RAISE EXCEPTION 'Nominal wajib setor snapshot tidak valid' USING ERRCODE='22023';
 END IF;
 amount_due := (s.closing_snapshot->>'wajib_setor_cash')::numeric;
 IF amount_due::text IN ('NaN','Infinity','-Infinity') OR amount_due<=0 OR amount_due<>trunc(amount_due) THEN
   RAISE EXCEPTION 'Nominal wajib setor harus rupiah bulat positif' USING ERRCODE='22023';
 END IF;
 -- Global key lock also serializes equal UUIDs submitted against different sessions.
 PERFORM pg_advisory_xact_lock(hashtextextended(_idempotency_key::text,0));
 SELECT * INTO d FROM public.finance_deposits WHERE idempotency_key=_idempotency_key;
 IF FOUND THEN
   IF d.session_id IS DISTINCT FROM s.id OR d.amount IS DISTINCT FROM amount_due OR d.method IS DISTINCT FROM 'CASH' THEN
     RAISE EXCEPTION 'Kunci idempotensi tidak cocok dengan sesi, nominal atau metode' USING ERRCODE='22023';
   END IF;
   RETURN d.id;
 END IF;
 IF EXISTS (SELECT 1 FROM public.finance_deposits WHERE session_id=s.id AND method='CASH'
   AND status IN ('DITERIMA','MENUNGGU_KONFIRMASI_OWNER')) THEN
   RAISE EXCEPTION 'Pengajuan Setoran Cash efektif sudah ada' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.finance_deposits(idempotency_key,session_id,method,amount,submitted_by)
 VALUES (_idempotency_key,s.id,'CASH',amount_due,actor)
 ON CONFLICT (idempotency_key) DO NOTHING RETURNING id INTO result_id;
 -- A legacy writer may not use the advisory key lock; verify unique-conflict results too.
 IF result_id IS NULL THEN
   SELECT * INTO d FROM public.finance_deposits WHERE idempotency_key=_idempotency_key;
   IF NOT FOUND OR d.session_id IS DISTINCT FROM s.id OR d.amount IS DISTINCT FROM amount_due OR d.method IS DISTINCT FROM 'CASH' THEN
     RAISE EXCEPTION 'Kunci idempotensi tidak cocok dengan sesi, nominal atau metode' USING ERRCODE='22023';
   END IF;
   result_id := d.id;
 END IF;
 RETURN result_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_finance_refund(_idempotency_key uuid, _transaction_id uuid, _amount numeric, _refund_method text, _source_type text, _source_session_id uuid, _reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  refund_id uuid;
  existing_refund record;
  paid_total numeric;
  refunded_total numeric;
  remaining numeric;
  payment_row record;
  allocation numeric;
  original_commission numeric;
  adjusted_commission numeric;
  total_adjustment numeric := 0;
  transaction_total numeric;
  transaction_row public.transactions;
  source_available numeric;
  commission_mode_value text;
  commission_rate_value numeric := 0;
  commission_before numeric := 0;
  commission_after numeric := 0;
  first_allocation boolean := true;
BEGIN
  IF NOT public.has_role(auth.uid(), 'owner') THEN RAISE EXCEPTION 'Hanya Owner yang dapat melakukan refund'; END IF;
  SELECT * INTO existing_refund FROM public.finance_refunds WHERE idempotency_key = _idempotency_key;
  IF FOUND THEN
    IF existing_refund.transaction_id IS DISTINCT FROM _transaction_id
       OR existing_refund.amount IS DISTINCT FROM _amount
       OR existing_refund.refund_method IS DISTINCT FROM _refund_method
       OR existing_refund.source_type IS DISTINCT FROM _source_type
       OR existing_refund.source_session_id IS DISTINCT FROM _source_session_id
       OR existing_refund.reason IS DISTINCT FROM trim(_reason) THEN
      RAISE EXCEPTION 'Idempotency refund payload berbeda';
    END IF;
    RETURN existing_refund.id;
  END IF;
  IF _amount <= 0 OR _refund_method NOT IN ('CASH', 'QRIS', 'Transfer') OR _source_type NOT IN ('SHIFT_CASH', 'DRAWER', 'OWNER_FUNDS') OR length(trim(_reason)) = 0 THEN RAISE EXCEPTION 'Data refund tidak valid'; END IF;
  IF _source_type = 'OWNER_FUNDS' AND _source_session_id IS NOT NULL THEN
    RAISE EXCEPTION 'Dana Owner tidak boleh membawa source_session_id';
  END IF;
  IF _source_type IN ('SHIFT_CASH', 'DRAWER') AND _source_session_id IS NULL THEN
    RAISE EXCEPTION 'Sumber kas refund wajib memilih sesi';
  END IF;
  IF _source_session_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.finance_cash_sessions s
       WHERE s.id = _source_session_id
         AND s.status IN ('OPEN', 'FINAL')
     ) THEN
    RAISE EXCEPTION 'Sesi sumber refund tidak valid';
  END IF;
  IF _source_type = 'DRAWER'
     AND NOT EXISTS (
       SELECT 1
       FROM public.finance_drawer_handoffs h
       WHERE h.source_session_id = _source_session_id
         AND h.status = 'SELESAI'
     ) THEN
    RAISE EXCEPTION 'Sumber laci belum memiliki serah terima yang selesai';
  END IF;

  SELECT *
  INTO transaction_row
  FROM public.transactions t
  WHERE t.id = _transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi refund tidak ditemukan';
  END IF;

  SELECT * INTO existing_refund FROM public.finance_refunds WHERE idempotency_key = _idempotency_key;
  IF FOUND THEN
    IF existing_refund.transaction_id IS DISTINCT FROM _transaction_id
       OR existing_refund.amount IS DISTINCT FROM _amount
       OR existing_refund.refund_method IS DISTINCT FROM _refund_method
       OR existing_refund.source_type IS DISTINCT FROM _source_type
       OR existing_refund.source_session_id IS DISTINCT FROM _source_session_id
       OR existing_refund.reason IS DISTINCT FROM trim(_reason) THEN
      RAISE EXCEPTION 'Idempotency refund payload berbeda';
    END IF;
    RETURN existing_refund.id;
  END IF;

  transaction_total := transaction_row.price_snapshot;

  IF _source_session_id IS NOT NULL THEN
    PERFORM 1
    FROM public.finance_cash_sessions s
    WHERE s.id = _source_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sesi sumber refund tidak ditemukan';
    END IF;
  END IF;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO paid_total
  FROM public.payments p
  WHERE p.transaction_id = _transaction_id;

  IF _source_type = 'SHIFT_CASH' THEN
    SELECT s.opening_cash
      + COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.cash_session_id = s.id AND p.method = 'Cash'), 0)
      - COALESCE((SELECT SUM(e.amount) FROM public.finance_expenses e WHERE e.session_id = s.id AND e.method = 'CASH'), 0)
      - COALESCE((SELECT SUM(r.amount) FROM public.finance_refunds r WHERE r.source_session_id = s.id AND r.refund_method = 'CASH'), 0)
    INTO source_available
    FROM public.finance_cash_sessions s
    WHERE s.id = _source_session_id;

    IF _amount > COALESCE(source_available, 0) THEN
      RAISE EXCEPTION 'Saldo kas sumber tidak mencukupi untuk refund';
    END IF;
  ELSIF _source_type = 'DRAWER' THEN
    SELECT COALESCE(SUM(h.actual_amount), 0)
      - COALESCE((SELECT SUM(r.amount) FROM public.finance_refunds r WHERE r.source_session_id = _source_session_id AND r.refund_method = 'CASH'), 0)
    INTO source_available
    FROM public.finance_drawer_handoffs h
    WHERE h.source_session_id = _source_session_id
      AND h.status = 'SELESAI';

    IF _amount > COALESCE(source_available, 0) THEN
      RAISE EXCEPTION 'Saldo laci sumber tidak mencukupi untuk refund';
    END IF;
  END IF;

  SELECT COALESCE(SUM(r.amount), 0) INTO refunded_total FROM public.finance_refunds r WHERE r.transaction_id = _transaction_id;
  IF _amount > paid_total - refunded_total THEN RAISE EXCEPTION 'Nominal refund melebihi penerimaan yang sah'; END IF;

  commission_mode_value := COALESCE(transaction_row.commission_mode_snapshot, 'OFF');
  commission_rate_value := COALESCE(transaction_row.commission_rate_snapshot, 0);

  IF transaction_row.commission_mode_snapshot IS NULL THEN
    SELECT COALESCE(p.commission_mode, 'OFF'), COALESCE(p.commission_rate, 0)
    INTO commission_mode_value, commission_rate_value
    FROM public.payments p
    WHERE p.transaction_id = _transaction_id
    ORDER BY p.created_at, p.id
    LIMIT 1;
  END IF;

  IF commission_mode_value = 'PERCENTAGE' THEN
    -- Adjust exact percent commission on refund, defer thousand rounding.
    commission_before := round(((paid_total - refunded_total) * commission_rate_value / 100), 2);
    commission_after := round(((paid_total - refunded_total - _amount) * commission_rate_value / 100), 2);
    total_adjustment := commission_after - commission_before;
  ELSIF commission_mode_value = 'PER_ROOM'
    AND _amount + refunded_total >= paid_total THEN
    SELECT COALESCE(SUM(p.commission_amount), 0)
    INTO commission_before
    FROM public.payments p
    WHERE p.transaction_id = _transaction_id;
    commission_after := 0;
    total_adjustment := commission_after - commission_before;
  END IF;

  INSERT INTO public.finance_refunds (idempotency_key, transaction_id, amount, refund_method, source_type, source_session_id, reason, original_payment_total, created_by)
  VALUES (_idempotency_key, _transaction_id, _amount, _refund_method, _source_type, _source_session_id, trim(_reason), paid_total, auth.uid())
  RETURNING id INTO refund_id;

  UPDATE public.finance_refunds
  SET commission_adjustment = total_adjustment
  WHERE id = refund_id;

  remaining := _amount;
  FOR payment_row IN
    SELECT p.*,
      COALESCE((SELECT SUM(a.refunded_amount) FROM public.finance_refund_allocations a WHERE a.payment_id = p.id), 0) AS already_refunded
    FROM public.payments p
    WHERE p.transaction_id = _transaction_id
    ORDER BY p.created_at, p.id
  LOOP
    EXIT WHEN remaining <= 0;
    allocation := LEAST(remaining, payment_row.amount - payment_row.already_refunded);
    CONTINUE WHEN allocation <= 0;

    IF first_allocation THEN
      original_commission := commission_before;
      adjusted_commission := commission_after;
      first_allocation := false;
    ELSE
      original_commission := 0;
      adjusted_commission := 0;
    END IF;

    INSERT INTO public.finance_refund_allocations (refund_id, payment_id, refunded_amount, original_commission, adjusted_commission, commission_delta)
    VALUES (refund_id, payment_row.id, allocation, original_commission, adjusted_commission, adjusted_commission - original_commission);
    remaining := remaining - allocation;
  END LOOP;
  IF remaining > 0 THEN RAISE EXCEPTION 'Alokasi refund tidak lengkap'; END IF;
  RETURN refund_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.finance_prepare_payment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  selected_session public.finance_cash_sessions;
  selected_transaction public.transactions;
  selected_charge public.finance_charge_events;
  config record;
  payment_count integer;
  paid_before numeric;
  commission_before numeric;
  target_commission numeric;
BEGIN
  IF NEW.idempotency_key IS NULL THEN
    NEW.idempotency_key := gen_random_uuid();
  END IF;

  SELECT * INTO selected_transaction
  FROM public.transactions t
  WHERE t.id = NEW.transaction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi pembayaran tidak ditemukan';
  END IF;

  IF NEW.cash_session_id IS NULL THEN
    SELECT * INTO selected_session
    FROM public.finance_cash_sessions s
    WHERE s.opened_by = NEW.recorded_by
      AND s.status = 'OPEN'
    ORDER BY s.opened_at DESC
    LIMIT 1
    FOR UPDATE;
  ELSE
    SELECT * INTO selected_session
    FROM public.finance_cash_sessions s
    WHERE s.id = NEW.cash_session_id
    FOR UPDATE;
  END IF;

  IF NOT FOUND OR selected_session.status <> 'OPEN' THEN
    RAISE EXCEPTION 'Sesi kas aktif penerima pembayaran tidak ditemukan';
  END IF;

  -- Preserve the approved Owner/Supervisor assisted-session path while
  -- allowing an assigned trainee only through a validated Training context.
  -- Restricted trainees must not inherit the Owner/Supervisor shortcut.
  IF selected_session.opened_by <> NEW.recorded_by
     AND NOT (
       NOT public.finance_training_is_restricted(NEW.recorded_by)
       AND public.finance_is_owner_or_supervisor(NEW.recorded_by)
     )
     AND NOT public.finance_training_context_matches_session(
       auth.uid(), selected_session.id
     ) THEN
    RAISE EXCEPTION 'Operator tidak berwenang membantu sesi kas ini';
  END IF;

  NEW.cash_session_id := selected_session.id;

  IF NEW.charge_event_id IS NOT NULL THEN
    SELECT * INTO selected_charge
    FROM public.finance_charge_events c
    WHERE c.id = NEW.charge_event_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Peristiwa Extend/Overtime tidak ditemukan';
    END IF;
    NEW.commission_mode := selected_charge.commission_mode;
    NEW.commission_rate := selected_charge.commission_rate;
    NEW.commission_per_room_amount := selected_charge.commission_per_room_amount;
    NEW.commission_rounding := selected_charge.commission_rounding;
    NEW.commission_recipient := CASE
      WHEN selected_charge.commission_mode = 'PERCENTAGE' THEN NEW.recorded_by
      WHEN selected_charge.commission_mode = 'PER_ROOM' THEN selected_charge.commission_recipient
      ELSE NULL
    END;
  ELSE
    IF selected_transaction.commission_mode_snapshot IS NULL THEN
      SELECT * INTO config
      FROM public.finance_commission_at(selected_transaction.created_at);
      IF config.mode IS NULL THEN
        config.mode := 'OFF';
        config.rate := 0;
        config.per_room_amount := 0;
        config.rounding_rule := 'FLOOR_RP1000';
      END IF;
      UPDATE public.transactions
      SET commission_mode_snapshot = config.mode,
          commission_rate_snapshot = config.rate,
          commission_per_room_amount_snapshot = config.per_room_amount,
          commission_rounding_snapshot = config.rounding_rule
      WHERE id = selected_transaction.id;
      selected_transaction.commission_mode_snapshot := config.mode;
      selected_transaction.commission_rate_snapshot := config.rate;
      selected_transaction.commission_per_room_amount_snapshot := config.per_room_amount;
      selected_transaction.commission_rounding_snapshot := config.rounding_rule;
    END IF;

    NEW.commission_mode := COALESCE(selected_transaction.commission_mode_snapshot, 'OFF');
    NEW.commission_rate := COALESCE(selected_transaction.commission_rate_snapshot, 0);
    NEW.commission_per_room_amount := COALESCE(selected_transaction.commission_per_room_amount_snapshot, 0);
    NEW.commission_rounding := COALESCE(selected_transaction.commission_rounding_snapshot, 'FLOOR_RP1000');
    NEW.commission_recipient := CASE
      WHEN NEW.commission_mode = 'PERCENTAGE' THEN NEW.recorded_by
      WHEN NEW.commission_mode = 'PER_ROOM'
        AND NOT EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.transaction_id = NEW.transaction_id
        )
        THEN selected_transaction.created_by
      ELSE NULL
    END;
  END IF;

  SELECT COUNT(*)::integer INTO payment_count
  FROM public.payments p
  WHERE p.transaction_id = NEW.transaction_id;

  SELECT COALESCE(SUM(p.amount), 0), COALESCE(SUM(p.commission_amount), 0)
  INTO paid_before, commission_before
  FROM public.payments p
  WHERE p.transaction_id = NEW.transaction_id;

  -- Percentage commission stays exact on each payment; thousand rounding is
  -- applied once to the aggregate session payout, never per transaction.
  target_commission := round(NEW.amount * COALESCE(NEW.commission_rate, 0) / 100, 2);
  NEW.commission_amount := CASE
    WHEN NEW.commission_mode = 'PERCENTAGE' THEN
      GREATEST(target_commission, 0)
    WHEN NEW.commission_mode = 'PER_ROOM'
      AND NEW.commission_recipient IS NOT NULL
      AND (payment_count = 0 OR NEW.charge_event_id IS NOT NULL)
      THEN NEW.commission_per_room_amount
    ELSE 0
  END;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_finance_session_summary(_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  s public.finance_cash_sessions;
  result jsonb;
BEGIN
  IF public.finance_training_is_restricted(auth.uid())
     AND NOT public.finance_training_context_matches_session(auth.uid(), _session_id) THEN
    RAISE EXCEPTION 'Peserta Training hanya dapat melihat sesi kas penanggung jawab';
  END IF;

  SELECT * INTO s
  FROM public.finance_cash_sessions
  WHERE id = _session_id;

  IF NOT FOUND
     OR (
       s.opened_by <> auth.uid()
       AND NOT public.finance_is_owner_or_supervisor(auth.uid())
       AND NOT public.has_role(auth.uid(), 'owner')
       AND NOT public.finance_training_context_matches_session(auth.uid(), _session_id)
     ) THEN
    RAISE EXCEPTION 'Akses sesi ditolak';
  END IF;

  SELECT jsonb_build_object(
    'opening_cash', s.opening_cash,
    -- Preserve the deployed Finance contract: cash-only expected balance
    -- can be negative; QRIS/Transfer must not inflate physical cash.
    'expected_cash', s.opening_cash
      + COALESCE((SELECT SUM(amount) FROM public.payments
                  WHERE cash_session_id = _session_id AND method = 'Cash'), 0)
      - COALESCE((SELECT SUM(amount) FROM public.finance_expenses
                  WHERE session_id = _session_id AND method = 'CASH'), 0)
      - COALESCE((SELECT SUM(amount) FROM public.finance_refunds
                  WHERE source_session_id = _session_id AND refund_method = 'CASH'), 0),
    'payments_total', COALESCE((SELECT SUM(amount) FROM public.payments WHERE cash_session_id = _session_id), 0),
    'cash', COALESCE((SELECT SUM(amount) FROM public.payments WHERE cash_session_id = _session_id AND method = 'Cash'), 0),
    'qris', COALESCE((SELECT SUM(amount) FROM public.payments WHERE cash_session_id = _session_id AND method = 'QRIS'), 0),
    'transfer', COALESCE((SELECT SUM(amount) FROM public.payments WHERE cash_session_id = _session_id AND method = 'Transfer'), 0),
    'commission',
      COALESCE((SELECT SUM(commission_amount) FROM public.payments WHERE cash_session_id = _session_id), 0)
      + COALESCE((SELECT SUM(a.commission_delta)
                  FROM public.finance_refund_allocations a
                  JOIN public.payments p ON p.id = a.payment_id
                  WHERE p.cash_session_id = _session_id), 0),
    'expenses', COALESCE((SELECT SUM(amount) FROM public.finance_expenses WHERE session_id = _session_id), 0),
    'refunds', COALESCE((SELECT SUM(amount) FROM public.finance_refunds WHERE source_session_id = _session_id), 0),
    'status', s.status,
    'snapshot', s.closing_snapshot
  ) INTO result;
  RETURN result;
END;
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
