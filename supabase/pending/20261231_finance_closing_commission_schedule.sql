-- REVIEW ONLY: apply after independent PostgreSQL tests and explicit Owner approval.
-- Installing this schema does not change live rates or payment history. The Owner
-- RPC below is a separate, explicit activation with fresh ledger expectations.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $fingerprints$
BEGIN
 IF md5(pg_get_functiondef('public.finance_prepare_payment()'::regprocedure)) <> '85ac60f724bdc70aeade63c2cff59094'
 OR md5(pg_get_functiondef('public.create_finance_refund(uuid,uuid,numeric,text,text,uuid,text)'::regprocedure)) <> 'b7e668269de645378b150a94d11549a1'
 OR md5(pg_get_functiondef('public.read_finance_retro_commission(uuid)'::regprocedure)) <> '52d7657988179f308e42244dd1566c93'
 OR md5(pg_get_functiondef('public.finance_commission_at(timestamptz)'::regprocedure)) <> '2f68f8da17e9c23bc0fa6b178f465b09'
 THEN RAISE EXCEPTION 'Fingerprint backend berubah: audit ulang sebelum instalasi'; END IF;
END $fingerprints$;

CREATE TABLE public.finance_percentage_schedule_20261231 (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 activated_by uuid NOT NULL REFERENCES auth.users(id),
 activated_at timestamptz NOT NULL DEFAULT now(),
 original_count integer NOT NULL,
 original_gross numeric NOT NULL,
 original_commission numeric NOT NULL
);
ALTER TABLE public.finance_percentage_schedule_20261231 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_percentage_schedule_20261231 FROM PUBLIC,anon,authenticated;

-- A late receipt belongs to its operational day, not the next calendar day.
-- Never look ahead to a future config for an ordinary current-day payment.
CREATE FUNCTION public.finance_receipt_config_time(_day date,_at timestamptz)
RETURNS timestamptz LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT least(_at,((_day+1)::timestamp AT TIME ZONE 'Asia/Jakarta')-interval '1 microsecond')
$$;
REVOKE ALL ON FUNCTION public.finance_receipt_config_time(date,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.apply_finance_percentage_schedule_20261231(
 _expected_count integer,_expected_gross numeric,_expected_commission numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor uuid:=auth.uid(); n integer; g numeric; c numeric; delta numeric;
BEGIN
 IF actor IS NULL OR NOT public.has_role(actor,'owner'::public.app_role)
 OR public.finance_training_is_restricted(actor) OR public.finance_training_context_valid(actor)
 OR NOT public.b25_account_not_disabled() THEN RAISE EXCEPTION 'Akses Owner diperlukan'; END IF;
 IF _expected_count IS NULL OR _expected_gross IS NULL OR _expected_commission IS NULL
 OR _expected_count<0 OR _expected_gross<0 OR _expected_commission<0
 THEN RAISE EXCEPTION 'Ekspektasi audit wajib diisi'; END IF;
 PERFORM set_config('lock_timeout','5s',true);
 -- These locks serialize the preflight with even legacy payment/refund writers.
 -- Lock timeout aborts the whole RPC; retry only after a fresh read-only audit.
 LOCK TABLE public.payments, public.finance_refund_allocations,
 public.finance_cash_sessions, public.finance_commission_configs IN SHARE ROW EXCLUSIVE MODE;
 IF EXISTS(SELECT 1 FROM public.finance_percentage_schedule_20261231) THEN
  RETURN jsonb_build_object('status','ALREADY_APPLIED');
 END IF;
 IF (now() AT TIME ZONE 'Asia/Jakarta')::date <> DATE '2026-12-31'
 OR NOT EXISTS(SELECT 1 FROM public.finance_cash_sessions WHERE operational_date=DATE '2026-12-31' AND status='OPEN')
 OR EXISTS(SELECT 1 FROM public.finance_cash_sessions WHERE operational_date>=DATE '2026-12-31' AND status IS DISTINCT FROM 'OPEN')
 THEN RAISE EXCEPTION 'Sesi/ tanggal aktivasi berubah; audit ulang'; END IF;
 IF EXISTS(SELECT 1 FROM public.finance_commission_configs WHERE effective_from >= TIMESTAMPTZ '2026-12-31 00:00:00+07')
 OR NOT EXISTS(SELECT 1 FROM public.finance_commission_at(TIMESTAMPTZ '2026-12-30 23:59:59.999999+07') WHERE mode='PERCENTAGE' AND rate=7)
 THEN RAISE EXCEPTION 'Konfigurasi komisi berubah; audit ulang'; END IF;
 SELECT count(*),coalesce(sum(p.amount),0),coalesce(sum(p.commission_amount),0)
 INTO n,g,c FROM public.payments p JOIN public.finance_cash_sessions s ON s.id=p.cash_session_id
 WHERE s.operational_date=DATE '2026-12-31';
 IF n IS DISTINCT FROM _expected_count OR g IS DISTINCT FROM _expected_gross OR c IS DISTINCT FROM _expected_commission
 OR EXISTS(SELECT 1 FROM public.payments p JOIN public.finance_cash_sessions s ON s.id=p.cash_session_id
 WHERE s.operational_date=DATE '2026-12-31' AND
 (p.commission_mode IS DISTINCT FROM 'PERCENTAGE' OR p.commission_rate IS DISTINCT FROM 7
 OR p.amount<=0 OR p.commission_recipient IS NULL OR p.commission_amount IS DISTINCT FROM round(p.amount*0.07,2)
 OR EXISTS(SELECT 1 FROM public.finance_refund_allocations r WHERE r.payment_id=p.id)
 OR EXISTS(SELECT 1 FROM public.finance_commission_retro_adjustments a WHERE a.payment_id=p.id)))
 OR EXISTS(SELECT 1 FROM public.finance_commission_session_reconciliation r JOIN public.finance_cash_sessions s ON s.id=r.session_id WHERE s.operational_date=DATE '2026-12-31')
 THEN RAISE EXCEPTION 'Buku komisi berubah; audit ulang'; END IF;
 INSERT INTO public.finance_commission_configs(mode,rate,per_room_amount,rounding_rule,effective_from,created_by)
 VALUES ('PERCENTAGE',10,0,'FLOOR_RP1000','2026-12-31 00:00:00+07',actor),
 ('PERCENTAGE',8,0,'FLOOR_RP1000','2027-01-02 00:00:00+07',actor);
 INSERT INTO public.finance_commission_retro_adjustments(payment_id,transaction_id,cash_session_id,recipient_user_id,original_commission,corrected_commission,commission_delta,rate,rounding_rule,approval_note)
 SELECT p.id,p.transaction_id,p.cash_session_id,p.commission_recipient,p.commission_amount,round(p.amount*0.10,2),
 round(p.amount*0.10,2)-p.commission_amount,10,'FLOOR_RP1000','Owner: jadwal komisi 31 Desember 2026'
 FROM public.payments p JOIN public.finance_cash_sessions s ON s.id=p.cash_session_id WHERE s.operational_date=DATE '2026-12-31';
 SELECT coalesce(sum(commission_delta),0) INTO delta FROM public.finance_commission_retro_adjustments
 WHERE approval_note='Owner: jadwal komisi 31 Desember 2026';
 INSERT INTO public.finance_percentage_schedule_20261231(activated_by,original_count,original_gross,original_commission)
 VALUES(actor,n,g,c);
 RETURN jsonb_build_object('status','APPLIED','count',n,'gross',g,'original_commission',c,'commission_delta',delta);
END $$;
REVOKE ALL ON FUNCTION public.apply_finance_percentage_schedule_20261231(integer,numeric,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_finance_percentage_schedule_20261231(integer,numeric,numeric) TO authenticated;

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

  -- Only percentage snapshots are repriced. Fixed/OFF contracts remain unchanged.
  IF NEW.commission_mode = 'PERCENTAGE'
     AND selected_session.operational_date >= DATE '2026-12-31'
     AND EXISTS(SELECT 1 FROM public.finance_percentage_schedule_20261231) THEN
    SELECT * INTO config FROM public.finance_commission_at(
      public.finance_receipt_config_time(selected_session.operational_date,now()));
    IF config.mode='PERCENTAGE' THEN
      NEW.commission_rate := config.rate;
      NEW.commission_rounding := config.rounding_rule;
    END IF;
  END IF;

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
  receipt_based boolean;
  credited numeric;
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

  SELECT EXISTS(
    SELECT 1 FROM public.payments p JOIN public.finance_cash_sessions s ON s.id=p.cash_session_id
    LEFT JOIN public.finance_commission_retro_adjustments a ON a.payment_id=p.id
    WHERE p.transaction_id=_transaction_id AND (
      a.approval_note IN ('Owner: koreksi sesi 30 Desember 2026','Owner: jadwal komisi 31 Desember 2026')
      OR (s.operational_date>=DATE '2026-12-31' AND p.commission_mode='PERCENTAGE'
          AND EXISTS(SELECT 1 FROM public.finance_percentage_schedule_20261231))
    )) INTO receipt_based;
  IF receipt_based AND EXISTS(
    SELECT 1 FROM public.payments p LEFT JOIN public.finance_commission_retro_adjustments a ON a.payment_id=p.id
    WHERE p.transaction_id=_transaction_id AND (p.commission_mode IS DISTINCT FROM 'PERCENTAGE'
      OR p.amount<=0 OR p.commission_amount IS NULL
      OR (a.id IS NOT NULL AND a.approval_note NOT IN ('Owner: koreksi sesi 30 Desember 2026','Owner: jadwal komisi 31 Desember 2026')))
  ) THEN RAISE EXCEPTION 'Refund komisi campuran/legacy perlu audit Owner'; END IF;
  IF NOT receipt_based AND commission_mode_value = 'PERCENTAGE' THEN
    -- Adjust exact percent commission on refund, defer thousand rounding.
    commission_before := round(((paid_total - refunded_total) * commission_rate_value / 100), 2);
    commission_after := round(((paid_total - refunded_total - _amount) * commission_rate_value / 100), 2);
    total_adjustment := commission_after - commission_before;
  ELSIF NOT receipt_based AND commission_mode_value = 'PER_ROOM'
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

  remaining := _amount;
  FOR payment_row IN
    SELECT p.*,
      COALESCE((SELECT SUM(a.refunded_amount) FROM public.finance_refund_allocations a WHERE a.payment_id = p.id), 0) AS already_refunded,
      COALESCE((SELECT SUM(a.commission_delta) FROM public.finance_refund_allocations a WHERE a.payment_id = p.id), 0) AS already_delta,
      COALESCE((SELECT a.corrected_commission FROM public.finance_commission_retro_adjustments a WHERE a.payment_id=p.id), p.commission_amount) AS credited
    FROM public.payments p
    WHERE p.transaction_id = _transaction_id
    ORDER BY p.created_at, p.id
  LOOP
    EXIT WHEN remaining <= 0;
    allocation := LEAST(remaining, payment_row.amount - payment_row.already_refunded);
    CONTINUE WHEN allocation <= 0;

    IF receipt_based THEN
      credited := payment_row.credited;
      original_commission := round(credited*(payment_row.amount-payment_row.already_refunded)/payment_row.amount,2);
      IF credited+payment_row.already_delta IS DISTINCT FROM original_commission THEN
        RAISE EXCEPTION 'Alokasi refund lama tidak cocok dengan komisi pembayaran; audit Owner';
      END IF;
      adjusted_commission := round(credited*(payment_row.amount-payment_row.already_refunded-allocation)/payment_row.amount,2);
      total_adjustment := total_adjustment+adjusted_commission-original_commission;
    ELSIF first_allocation THEN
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
  UPDATE public.finance_refunds SET commission_adjustment=total_adjustment WHERE id=refund_id;
  RETURN refund_id;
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
    join public.payments p on p.id=a.payment_id
    where a.cash_session_id=_session_id AND (
      a.approval_note NOT IN ('Owner: koreksi sesi 30 Desember 2026','Owner: jadwal komisi 31 Desember 2026')
      OR p.commission_mode IS DISTINCT FROM 'PERCENTAGE' OR p.amount<=0
      OR a.corrected_commission + (SELECT coalesce(sum(x.commission_delta),0) FROM public.finance_refund_allocations x WHERE x.payment_id=p.id)
         IS DISTINCT FROM round(a.corrected_commission * (p.amount-(SELECT coalesce(sum(x.refunded_amount),0) FROM public.finance_refund_allocations x WHERE x.payment_id=p.id))/nullif(p.amount,0),2)
    )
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


COMMIT;
