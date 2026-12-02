-- B25 | 2026-12-03 | Finite, atomic Closing + exactly one Setoran request.
-- ADDITIVE migration; does not modify any existing real finance rows.
-- A staff remittance method 'Transfer' below denotes CASH handed over via bank
-- transfer. It is NOT a second count of the guest's already-paid Transfer/QRIS.
CREATE OR REPLACE FUNCTION public.close_finance_cash_session_allocated(
  _session_id uuid,
  _expected_fingerprint text,
  _setor_method text,
  _setor_amount numeric,
  _dibawa_amount numeric,
  _idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $b25$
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
$b25$;

REVOKE ALL ON FUNCTION public.close_finance_cash_session_allocated(
  uuid,text,text,numeric,numeric,uuid
) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.close_finance_cash_session_allocated(
  uuid,text,text,numeric,numeric,uuid
) TO authenticated;

-- Session-scoped, read-only totals for Cash AND Transfer remittances.
-- Old read_visible_finance_deposit_totals() remains unchanged for consumers.
CREATE OR REPLACE FUNCTION public.read_visible_finance_deposit_totals_v2()
RETURNS TABLE(
  session_id uuid,
  accepted_cash numeric,
  accepted_transfer numeric,
  accepted_total numeric,
  pending_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $b25$
  SELECT s.id,
    COALESCE(SUM(d.amount) FILTER (
      WHERE d.status = 'DITERIMA' AND d.method = 'CASH'),0)::numeric,
    COALESCE(SUM(d.amount) FILTER (
      WHERE d.status = 'DITERIMA' AND d.method = 'Transfer'),0)::numeric,
    COALESCE(SUM(d.amount) FILTER (
      WHERE d.status = 'DITERIMA' AND d.method IN ('CASH','Transfer')),0)::numeric,
    COUNT(d.id) FILTER (WHERE d.status='MENUNGGU_KONFIRMASI_OWNER')::bigint
  FROM public.finance_cash_sessions s
  LEFT JOIN public.finance_deposits d ON d.session_id=s.id
  WHERE auth.uid() IS NOT NULL
    AND (
      (s.opened_by=auth.uid()
        AND NOT public.finance_training_current_user_is_restricted())
      OR public.finance_is_owner_or_supervisor(auth.uid())
      OR public.finance_training_current_user_can_read_session(s.id)
    )
  GROUP BY s.id;
$b25$;
REVOKE ALL ON FUNCTION public.read_visible_finance_deposit_totals_v2() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_visible_finance_deposit_totals_v2() TO authenticated;

-- Owner acceptance correctness: finance_session_allocations.method stores
-- uppercase 'TRANSFER', while finance_deposits.method stores 'Transfer'.
-- Normalize on comparison only. Preserve the legacy decision guard,
-- lock order, status workflow, and all existing/previous deposit rows.
CREATE OR REPLACE FUNCTION public.decide_finance_deposit(
  _deposit_id uuid, _status text, _reason text DEFAULT ''
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $b25$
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
$b25$;
