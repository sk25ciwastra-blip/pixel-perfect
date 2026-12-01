-- Owner final rule: exact percentage per payment (including combined methods),
-- round down ONCE after the total commission of a cash session is summed.
-- Example 1,920,000 * 7% = 134,400 => payout Rp134,000.
-- PER_ROOM commissions remain fixed and are not rounded as percentage.
-- No historical payments, refunds or FINAL snapshots are changed.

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
$function$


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
$function$



create table if not exists public.finance_commission_session_reconciliation (
  session_id uuid primary key references public.finance_cash_sessions(id) on delete restrict,
  source_payment_count integer not null check (source_payment_count = 16),
  source_transaction_count integer not null check (source_transaction_count = 15),
  source_gross numeric(14,2) not null check (source_gross = 1920000),
  commission_rate numeric(8,4) not null check (commission_rate = 7),
  historical_commission numeric(14,2) not null check (historical_commission = 128000),
  raw_remainder numeric(14,2) not null check (raw_remainder = 6400),
  total_unrounded numeric(14,2) not null check (total_unrounded = 134400),
  payable_rounded numeric(14,2) not null check (payable_rounded = 134000),
  approved_note text not null,
  created_at timestamptz not null default now(),
  check (total_unrounded = historical_commission + raw_remainder),
  check (payable_rounded = floor(total_unrounded / 1000) * 1000)
);
alter table public.finance_commission_session_reconciliation enable row level security;
revoke all on table public.finance_commission_session_reconciliation from anon,authenticated;
create or replace function public.finance_commission_session_reconciliation_immutable()
returns trigger language plpgsql security definer set search_path = public as $locked$
begin
  raise exception 'Rekonsiliasi komisi sesi historis tidak dapat diubah atau dihapus';
end;
$locked$;
drop trigger if exists finance_commission_session_reconciliation_immutable_guard
  on public.finance_commission_session_reconciliation;
create trigger finance_commission_session_reconciliation_immutable_guard
before update or delete on public.finance_commission_session_reconciliation
for each row execute function public.finance_commission_session_reconciliation_immutable();

-- The existing summary API still reports raw commission snapshots for legacy
-- callers. This authorized API is the authoritative aggregate payout:
-- floor only the percentage pool, leave PER_ROOM earnings unchanged.
create or replace function public.read_finance_retro_commission(_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $commission$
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
$commission$;
revoke all on function public.read_finance_retro_commission(uuid) from public;
grant execute on function public.read_finance_retro_commission(uuid) to authenticated;

comment on column public.finance_commission_configs.rounding_rule is
  'FLOOR_RP1000 applies once to total PERCENTAGE commission per cash session, not per transaction.';
