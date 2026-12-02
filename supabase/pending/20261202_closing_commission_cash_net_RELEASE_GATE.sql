-- Draft RELEASE GATE. Apply only after LIVE schema+hash preflight,
-- disposable DB verification and Owner approval. Historic FINAL sessions unaffected.
BEGIN;
DO $guard$
BEGIN
 IF to_regprocedure('public.close_finance_cash_session(uuid,jsonb,text)') IS NULL
 OR to_regprocedure('public.read_finance_retro_commission(uuid)') IS NULL
 OR to_regclass('public.finance_closing_count_audit') IS NULL THEN
 RAISE EXCEPTION 'STOP: missing verified Closing baseline';
 END IF;
END
$guard$;

CREATE TABLE IF NOT EXISTS public.finance_closing_commission_payouts (
  session_id uuid PRIMARY KEY REFERENCES public.finance_cash_sessions(id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  source_method text NOT NULL CHECK (source_method = 'CASH'),
  recorded_by uuid NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_closing_commission_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_closing_commission_payouts FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.finance_closing_commission_payouts_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public AS $locked$
BEGIN
 RAISE EXCEPTION 'Riwayat pembayaran komisi Closing tidak dapat diubah';
END
$locked$;
DROP TRIGGER IF EXISTS finance_closing_commission_payouts_immutable_trigger ON public.finance_closing_commission_payouts;
CREATE TRIGGER finance_closing_commission_payouts_immutable_trigger
BEFORE UPDATE OR DELETE ON public.finance_closing_commission_payouts
FOR EACH ROW EXECUTE FUNCTION public.finance_closing_commission_payouts_immutable();

CREATE OR REPLACE FUNCTION public.finance_closing_commission_contract_version()
RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public AS $probe$
 SELECT 1
$probe$;
REVOKE ALL ON FUNCTION public.finance_closing_commission_contract_version() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finance_closing_commission_contract_version() TO authenticated;

CREATE OR REPLACE FUNCTION public.close_finance_cash_session(_session_id uuid, _allocation jsonb, _reason text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  selected_session public.finance_cash_sessions;
  cash_received numeric;
  transfer_received numeric;
  cash_expenses numeric;
  cash_refunds numeric;
  expected_cash numeric;
  gross_expected_cash numeric;
  commission_total numeric;
  commission_paid_cash numeric;
  commission_payload jsonb;
  possible_prior_commission_expenses integer;
  setor_cash numeric := COALESCE((_allocation->>'setor_cash')::numeric, 0);
  setor_transfer numeric := COALESCE((_allocation->>'setor_transfer')::numeric, 0);
  di_laci numeric := COALESCE((_allocation->>'di_laci')::numeric, 0);
  dibawa numeric := COALESCE((_allocation->>'dibawa')::numeric, 0);
  di_laci_allocation_id uuid;
  total_allocated numeric;
  physical_cash_count numeric;
  cash_difference numeric;
  snapshot jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: identitas operator wajib';
  END IF;
  SELECT * INTO selected_session
  FROM public.finance_cash_sessions s
  WHERE s.id = _session_id
  FOR UPDATE;

  IF NOT FOUND OR selected_session.status <> 'OPEN' THEN
    RAISE EXCEPTION 'Sesi kas tidak aktif';
  END IF;

  IF selected_session.opened_by <> auth.uid()
     AND NOT public.finance_is_owner_or_supervisor(auth.uid()) THEN
    RAISE EXCEPTION 'Tidak berwenang menutup sesi kas ini';
  END IF;

  IF selected_session.opened_by <> auth.uid()
     AND length(trim(coalesce(_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'Alasan closing khusus wajib diisi';
  END IF;

  -- A Closing must contain a real operator-entered physical count, not a
  -- number inferred from allocations or the expected session balance.
  IF _allocation IS NULL OR jsonb_typeof(_allocation) <> 'object'
     OR NOT (_allocation ? 'physical_cash_count')
     OR jsonb_typeof(_allocation->'physical_cash_count') <> 'number' THEN
    RAISE EXCEPTION 'Hitung kas fisik wajib diisi sebelum Closing';
  END IF;
  physical_cash_count := (_allocation->>'physical_cash_count')::numeric;
  IF physical_cash_count < 0 OR physical_cash_count <> trunc(physical_cash_count) THEN
    RAISE EXCEPTION 'Hitung kas fisik wajib nominal rupiah bulat dan tidak negatif';
  END IF;

  IF setor_cash < 0 OR setor_transfer < 0 OR di_laci < 0 OR dibawa < 0 THEN
    RAISE EXCEPTION 'Nominal alokasi closing tidak boleh negatif';
  END IF;

  SELECT COALESCE(SUM(p.amount), 0) INTO cash_received
  FROM public.payments p
  WHERE p.cash_session_id = _session_id AND p.method = 'Cash';

  SELECT COALESCE(SUM(p.amount), 0) INTO transfer_received
  FROM public.payments p
  WHERE p.cash_session_id = _session_id AND p.method = 'Transfer';

  SELECT COALESCE(SUM(e.amount), 0) INTO cash_expenses
  FROM public.finance_expenses e
  WHERE e.session_id = _session_id AND e.method = 'CASH';

  SELECT COALESCE(SUM(r.amount), 0) INTO cash_refunds
  FROM public.finance_refunds r
  WHERE r.source_session_id = _session_id AND r.refund_method = 'CASH';

  gross_expected_cash := selected_session.opening_cash + cash_received - cash_expenses - cash_refunds;
  commission_payload := public.read_finance_retro_commission(_session_id);
  IF commission_payload->>'rounding_scope' IS DISTINCT FROM 'SESSION_PERCENTAGE_TOTAL_FLOOR_RP1000' THEN
    RAISE EXCEPTION 'Kontrak perhitungan komisi belum sesuai';
  END IF;
  commission_total := (commission_payload->>'payable_total')::numeric;
  IF commission_total IS NULL OR commission_total < 0 OR commission_total <> trunc(commission_total) THEN
    RAISE EXCEPTION 'Komisi sesi tidak valid';
  END IF;
  IF _allocation IS NULL OR jsonb_typeof(_allocation) <> 'object'
    OR jsonb_typeof(_allocation->'commission_paid_cash') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'Komisi dibayar dari Cash saat Closing wajib dikonfirmasi';
  END IF;
  commission_paid_cash := (_allocation->>'commission_paid_cash')::numeric;
  IF commission_paid_cash <> commission_total THEN
    RAISE EXCEPTION 'Nominal komisi dibayar tidak cocok dengan komisi resmi sesi';
  END IF;
  SELECT count(*) INTO possible_prior_commission_expenses
  FROM public.finance_expenses e
  WHERE e.session_id = _session_id AND (
    upper(coalesce(e.category,'')) LIKE '%KOMISI%' OR
    upper(coalesce(e.note,'')) LIKE '%KOMISI%'
  );
  IF possible_prior_commission_expenses > 0 THEN
    RAISE EXCEPTION 'Komisi mungkin sudah tercatat sebagai pengeluaran. Rekonsiliasi oleh Owner diperlukan agar tidak dipotong dua kali';
  END IF;
  IF commission_paid_cash > greatest(gross_expected_cash,0) THEN
    RAISE EXCEPTION 'Cash tidak mencukupi untuk pembayaran komisi pada Closing';
  END IF;
  expected_cash := gross_expected_cash - commission_paid_cash;
  total_allocated := setor_cash + di_laci + dibawa;
  cash_difference := physical_cash_count - expected_cash;
  IF cash_difference <> 0 AND length(trim(coalesce(_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'Selisih uang fisik wajib disertai alasan Closing';
  END IF;

  -- Saldo kas negatif adalah defisit sesi (bukan uang tunai fisik).
  -- Simpan expected_cash negatif di closing_snapshot; jangan membuat
  -- alokasi negatif atau catatan talangan pribadi terpisah.
  -- Nilai alokasi fisik harus nol saat expected_cash <= 0.
  IF expected_cash < 0 THEN
    -- Deficit is retained in the expected_cash snapshot, never clamped.
    -- With a deficit, existing policy allocates zero physical cash.
    IF physical_cash_count <> 0 THEN
      RAISE EXCEPTION 'Saldo kas minus: hitung fisik harus nol sebelum Closing';
    END IF;
    IF total_allocated <> 0 THEN
      RAISE EXCEPTION 'Saldo kas minus: alokasi CASH harus nol';
    END IF;
  ELSIF physical_cash_count <> total_allocated THEN
    RAISE EXCEPTION 'Alokasi kas tidak sama dengan hasil hitung uang fisik';
  END IF;

  IF setor_transfer <> transfer_received THEN
    RAISE EXCEPTION 'Alokasi SETOR transfer harus sama dengan penerimaan transfer sesi';
  END IF;

  IF di_laci > 0 AND NULLIF(_allocation->>'recipient_user_id', '') IS NULL THEN
    RAISE EXCEPTION 'Penerima DI LACI wajib dicatat';
  END IF;

  IF setor_cash > 0 THEN
    INSERT INTO public.finance_session_allocations
      (session_id, allocation_type, method, amount, created_by)
    VALUES (_session_id, 'SETOR', 'CASH', setor_cash, auth.uid());
  END IF;

  IF setor_transfer > 0 THEN
    INSERT INTO public.finance_session_allocations
      (session_id, allocation_type, method, amount, created_by)
    VALUES (_session_id, 'SETOR', 'TRANSFER', setor_transfer, auth.uid());
  END IF;

  IF di_laci > 0 THEN
    INSERT INTO public.finance_session_allocations
      (session_id, allocation_type, method, amount, recipient_user_id, created_by)
    VALUES (_session_id, 'DI_LACI', 'CASH', di_laci,
      NULLIF(_allocation->>'recipient_user_id', '')::uuid, auth.uid())
    RETURNING id INTO di_laci_allocation_id;

    INSERT INTO public.finance_drawer_handoffs
      (allocation_id, source_session_id, recipient_user_id, expected_amount, created_by)
    VALUES (
      di_laci_allocation_id,
      _session_id,
      NULLIF(_allocation->>'recipient_user_id', '')::uuid,
      di_laci,
      auth.uid()
    );
  END IF;

  IF dibawa > 0 THEN
    INSERT INTO public.finance_session_allocations
      (session_id, allocation_type, method, amount, recipient_user_id, created_by)
    VALUES (_session_id, 'DIBAWA', 'CASH', dibawa, selected_session.opened_by, auth.uid());
  END IF;

  INSERT INTO public.finance_closing_commission_payouts
  (session_id, amount, recorded_by, source_method)
  VALUES (_session_id, commission_paid_cash, auth.uid(), 'CASH');
  snapshot := jsonb_build_object(
    'cash_before_commission', gross_expected_cash,
    'commission_due', commission_total,
    'commission_paid_cash', commission_paid_cash,
    'opening_cash', selected_session.opening_cash,
    'cash_received', cash_received,
    'transfer_received', transfer_received,
    'cash_expenses', cash_expenses,
    'cash_refunds', cash_refunds,
    'expected_cash', expected_cash,
    'physical_cash_count', physical_cash_count,
    'cash_difference', cash_difference,
    'setor_cash', setor_cash,
    'setor_transfer', setor_transfer,
    'di_laci', di_laci,
    'dibawa', dibawa,
    'closed_by', auth.uid(),
    'closed_at', now()
  );

  UPDATE public.finance_cash_sessions
  SET status = 'FINAL',
      closed_at = now(),
      closed_by = auth.uid(),
      closing_reason = trim(coalesce(_reason, '')),
      closing_snapshot = snapshot
  WHERE id = _session_id;

  INSERT INTO public.finance_closing_count_audit
    (session_id, actor_id, expected_cash, physical_cash_count, cash_difference, reason)
  VALUES
    (_session_id, auth.uid(), expected_cash, physical_cash_count, cash_difference,
     trim(coalesce(_reason, '')));

  RETURN snapshot;
END;
$function$;

COMMIT;
