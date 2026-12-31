-- DRAFT: run only after runtime testing and coordinated client publication.
-- Schema activation alone does not modify operational data. The explicit Owner
-- RPC is transactional, idempotent and rejects any changed source evidence.
BEGIN;
CREATE TABLE public.finance_closing_corrections (
 session_id uuid PRIMARY KEY REFERENCES public.finance_cash_sessions(id) ON DELETE RESTRICT,
 corrected_snapshot jsonb NOT NULL,
 original_allocation jsonb NOT NULL,
 original_deposit jsonb NOT NULL,
 corrected_by uuid NOT NULL REFERENCES auth.users(id),
 reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_closing_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_closing_corrections FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.finance_closing_corrections TO authenticated;
CREATE POLICY finance_closing_corrections_visible ON public.finance_closing_corrections
 FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.finance_cash_sessions s WHERE s.id=finance_closing_corrections.session_id));
CREATE FUNCTION public.apply_finance_closing_correction_20261230()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 actor uuid:=auth.uid(); s public.finance_cash_sessions;
 d public.finance_deposits; a public.finance_session_allocations;
 snap jsonb; n integer; g numeric; c numeric;
BEGIN
 IF actor IS NULL OR NOT public.has_role(actor,'owner'::public.app_role)
 OR public.finance_training_is_restricted(actor) OR public.finance_training_context_valid(actor)
 OR NOT public.b25_account_not_disabled() THEN RAISE EXCEPTION 'Akses Owner diperlukan'; END IF;
 PERFORM set_config('lock_timeout','5s',true);
 LOCK TABLE public.payments, public.finance_refund_allocations IN SHARE ROW EXCLUSIVE MODE;
 SELECT * INTO STRICT s FROM public.finance_cash_sessions WHERE id='9a5af75f-f775-409f-9047-9efe67ff8e44' FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.finance_closing_corrections WHERE session_id=s.id) THEN
  RETURN jsonb_build_object('status','ALREADY_APPLIED','commission',149000,'deposit',637000);
 END IF;
 IF s.operational_date<>DATE '2026-12-30' OR s.status<>'FINAL'
 OR s.closing_snapshot->>'fingerprint' IS DISTINCT FROM 'c92b67de4bbef9b1f68a261b7f8a5aa9c8a4d6d9cba77cd8017817f3f613f354'
 OR (s.closing_snapshot->>'commission_due')::numeric IS DISTINCT FROM 130000
 OR (s.closing_snapshot->>'wajib_setor_cash')::numeric IS DISTINCT FROM 656000
 OR (s.closing_snapshot->>'commission_paid_cash')::numeric IS DISTINCT FROM 0
 OR (s.closing_snapshot->>'dibawa')::numeric IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Snapshot berubah; hentikan koreksi'; END IF;
 SELECT * INTO STRICT d FROM public.finance_deposits WHERE session_id=s.id FOR UPDATE;
 SELECT * INTO STRICT a FROM public.finance_session_allocations WHERE session_id=s.id FOR UPDATE;
 IF d.status<>'MENUNGGU_KONFIRMASI_OWNER' OR d.amount<>656000 OR d.method<>'CASH'
 OR a.amount<>656000 OR a.method<>'CASH' OR a.allocation_type<>'SETOR' THEN
  RAISE EXCEPTION 'Setoran/alokasi berubah; tidak boleh mengoreksi penerimaan Owner';
 END IF;
 SELECT count(*),sum(amount),sum(commission_amount) INTO n,g,c FROM public.payments WHERE cash_session_id=s.id;
 IF n<>15 OR g IS DISTINCT FROM 1865000 OR c IS DISTINCT FROM 130550
 OR EXISTS(SELECT 1 FROM public.payments p WHERE p.cash_session_id=s.id AND
  (p.commission_mode IS DISTINCT FROM 'PERCENTAGE' OR p.commission_rate IS DISTINCT FROM 7 OR p.commission_recipient IS NULL
   OR p.commission_amount IS DISTINCT FROM round(p.amount*0.07,2)))
 OR EXISTS(SELECT 1 FROM public.finance_refund_allocations r JOIN public.payments p ON p.id=r.payment_id WHERE p.cash_session_id=s.id)
 OR EXISTS(SELECT 1 FROM public.finance_commission_retro_adjustments WHERE cash_session_id=s.id)
 OR EXISTS(SELECT 1 FROM public.finance_commission_session_reconciliation WHERE session_id=s.id)
 THEN RAISE EXCEPTION 'Buku komisi berubah; hentikan koreksi'; END IF;
 INSERT INTO public.finance_commission_retro_adjustments(payment_id,transaction_id,cash_session_id,recipient_user_id,original_commission,corrected_commission,commission_delta,rate,rounding_rule,approval_note)
 SELECT p.id,p.transaction_id,s.id,p.commission_recipient,p.commission_amount,round(p.amount*0.08,2),round(p.amount*0.08,2)-p.commission_amount,8,'FLOOR_RP1000','Owner: koreksi sesi 30 Desember 2026'
 FROM public.payments p WHERE p.cash_session_id=s.id;
 snap:=s.closing_snapshot || jsonb_build_object(
  'commission_due',149000,'komisi_resmi',149000,'commission_reserved',149000,
  'cash_expected',637000,'expected_cash',637000,'wajib_setor_cash',637000,
  'setor_cash',637000,'setoran_terencana',637000,'owner_net',1716000,
  'commission_correction',jsonb_build_object('rate',8,'previous_commission',130000,'previous_deposit',656000,'approved_at',now()));
 INSERT INTO public.finance_closing_corrections(session_id,corrected_snapshot,original_allocation,original_deposit,corrected_by,reason)
 VALUES(s.id,snap,to_jsonb(a),to_jsonb(d),actor,'Koreksi 7% menjadi 8%, setoran belum diterima Owner');
 UPDATE public.finance_session_allocations SET amount=637000 WHERE id=a.id;
 UPDATE public.finance_deposits SET amount=637000 WHERE id=d.id AND status='MENUNGGU_KONFIRMASI_OWNER';
 IF NOT FOUND THEN RAISE EXCEPTION 'Setoran berubah'; END IF;
 RETURN jsonb_build_object('status','APPLIED','commission',149000,'deposit',637000);
END $$;
REVOKE ALL ON FUNCTION public.apply_finance_closing_correction_20261230() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_finance_closing_correction_20261230() TO authenticated;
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
 s.closing_snapshot := coalesce((SELECT corrected_snapshot FROM public.finance_closing_corrections WHERE session_id=s.id),s.closing_snapshot);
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
  IF auth.uid() IS NULL OR NOT public.b25_account_not_disabled() THEN
    RAISE EXCEPTION 'Akses sesi ditolak' USING ERRCODE='42501';
  END IF;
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
    'snapshot', coalesce((SELECT corrected_snapshot FROM public.finance_closing_corrections WHERE session_id=s.id),s.closing_snapshot)
  ) INTO result;
  RETURN result;
END;
$function$;

COMMIT;
