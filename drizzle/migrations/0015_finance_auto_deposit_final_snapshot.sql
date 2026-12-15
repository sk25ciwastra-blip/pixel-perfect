-- Function-only additive JSON contract; no session or ledger mutations.
CREATE OR REPLACE FUNCTION public.finance_auto_closing_preview(_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $fn$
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
$fn$;
REVOKE ALL ON FUNCTION public.finance_auto_closing_preview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_auto_closing_preview(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.close_finance_cash_session_auto(_session_id uuid,_expected_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $fn$
DECLARE actor uuid := auth.uid(); s public.finance_cash_sessions; j jsonb; snapshot jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Login diperlukan' USING ERRCODE='42501'; END IF;
 IF public.finance_training_is_restricted(actor) OR public.finance_training_context_valid(actor)
   OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL THEN
   RAISE EXCEPTION 'Training dilarang untuk Closing otomatis' USING ERRCODE='42501';
 END IF;
 SELECT * INTO s FROM public.finance_cash_sessions WHERE id=_session_id FOR UPDATE;
 IF NOT FOUND OR s.status IS DISTINCT FROM 'OPEN' THEN RAISE EXCEPTION 'Sesi kas tidak OPEN' USING ERRCODE='22023'; END IF;
 IF s.opened_by IS DISTINCT FROM actor AND NOT (public.has_role(actor,'owner'::public.app_role)
   OR public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position])) THEN
   RAISE EXCEPTION 'Tidak berwenang menutup sesi kas ini' USING ERRCODE='42501';
 END IF;
 -- Serialize OWNER_FUNDS refunds (their source_session_id is deliberately NULL).
 PERFORM t.id FROM public.transactions t WHERE EXISTS (
   SELECT 1 FROM public.payments p WHERE p.cash_session_id=s.id AND p.transaction_id=t.id)
 ORDER BY t.id FOR UPDATE;
 j := public.finance_auto_closing_preview(s.id);
 IF _expected_fingerprint IS NULL OR _expected_fingerprint IS DISTINCT FROM j->>'fingerprint' THEN
   RAISE EXCEPTION 'Fingerprint Closing berubah; muat ulang preview' USING ERRCODE='40001';
 END IF;
 IF (j->>'wajib_setor_cash')::numeric>0 THEN
   INSERT INTO public.finance_session_allocations(session_id,allocation_type,method,amount,created_by)
   VALUES (s.id,'SETOR','CASH',(j->>'wajib_setor_cash')::numeric,actor);
 END IF;
 IF (j->>'transfer')::numeric>0 THEN
   INSERT INTO public.finance_session_allocations(session_id,allocation_type,method,amount,created_by)
   VALUES (s.id,'SETOR','TRANSFER',(j->>'transfer')::numeric,actor);
 END IF;
 snapshot := j || jsonb_build_object('settlement_mode','SYSTEM_CALCULATED',
   'session_status','FINAL','physical_cash_count',NULL,'cash_difference',NULL,'setor_cash',(j->>'wajib_setor_cash')::numeric,
   'setor_transfer',(j->>'transfer')::numeric,'closed_by',actor,'closed_at',transaction_timestamp(),
   'receipt_status','BELUM_DIAJUKAN');
 UPDATE public.finance_cash_sessions SET status='FINAL',closed_by=actor,closed_at=transaction_timestamp(),
   closing_snapshot=snapshot WHERE id=s.id AND status='OPEN';
 IF NOT FOUND THEN RAISE EXCEPTION 'Sesi berubah saat Closing' USING ERRCODE='40001'; END IF;
 RETURN snapshot;
END;
$fn$;
REVOKE ALL ON FUNCTION public.close_finance_cash_session_auto(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_finance_cash_session_auto(uuid,text) TO authenticated;

-- New submission RPC only: no user amount, no session/snapshot UPDATE, no automatic receipt.
CREATE FUNCTION public.create_finance_auto_deposit(_session_id uuid,_idempotency_key uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public
AS $fn$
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
$fn$;
REVOKE ALL ON FUNCTION public.create_finance_auto_deposit(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_finance_auto_deposit(uuid,uuid) TO authenticated;
