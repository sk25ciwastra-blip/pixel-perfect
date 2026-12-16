-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 04_Closing_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- REVIEW ONLY. Do not run on LIVE. Original finance archive stays unchanged.
-- Candidate after 0023-0026 only; no active journal entry yet.
-- Preserve actual current closing preview and its commission computation.
DO $guard$
BEGIN
  IF md5(pg_get_functiondef('public.close_finance_cash_session_allocated(uuid,text,text,numeric,numeric,uuid)'::regprocedure)) IS DISTINCT FROM '5996b34b12943ec6d752fe1afddad378'
    OR md5(pg_get_functiondef('public.decide_finance_deposit(uuid,text,text)'::regprocedure)) IS DISTINCT FROM '722fee61df40e8cc78df2e4bbde71264'
    OR md5(pg_get_functiondef('public.finance_auto_closing_preview(uuid)'::regprocedure)) IS DISTINCT FROM 'fbf99390c062d0d44dec10fb74e19c5c'
    OR md5(pg_get_functiondef('public.is_receptionist(uuid)'::regprocedure)) IS DISTINCT FROM 'df0f60ac09108af98c9786f359cd8231'
    OR to_regclass('public.finance_carry_remittance_offsets') IS NOT NULL
    OR to_regprocedure('public.request_finance_carried_deposit(uuid,text,uuid)') IS NOT NULL
  THEN RAISE EXCEPTION 'B25 Closing baseline changed: STOP and review'; END IF;
END;
$guard$;
-- B25 | 2026-12-09 | Wajib Setor penuh + rekonsiliasi aman Closing lama seluruhnya dibawa.
-- Existing FINAL snapshots and financial records remain immutable. No financial data seeded.
-- The reconciler transfers liability only after physical receipt confirmed by Owner.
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
  -- Authenticate and authorize before returning even a successful replay.
  IF NOT COALESCE(public.has_role(actor,'owner'::public.app_role),false)
     AND NOT COALESCE(public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position]),false)
     AND NOT (s.opened_by IS NOT DISTINCT FROM actor AND COALESCE(public.is_receptionist(actor),false))
  THEN RAISE EXCEPTION 'Tidak berwenang menutup sesi kas ini' USING ERRCODE='42501'; END IF;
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
  -- Owner decision 2026-12-09: no new Closing may silently carry cash.
  -- Historical FINAL Closing snapshots are never changed here.
  IF _setor_amount IS DISTINCT FROM required_amount OR _dibawa_amount <> 0 THEN
    RAISE EXCEPTION 'Seluruh Wajib Setor Cash harus diajukan sebagai Setor Cash atau Setor Transfer' USING ERRCODE='22023';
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



CREATE TABLE IF NOT EXISTS public.finance_carry_remittance_offsets (
  source_session_id uuid PRIMARY KEY REFERENCES public.finance_cash_sessions(id),
  receiving_session_id uuid NOT NULL REFERENCES public.finance_cash_sessions(id),
  deposit_id uuid NOT NULL UNIQUE REFERENCES public.finance_deposits(id),
  amount numeric NOT NULL CHECK (amount > 0 AND amount = trunc(amount)),
  opening_cash_before numeric NOT NULL,
  opening_cash_after numeric NOT NULL,
  confirmed_by uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT positive_cash_offset CHECK (opening_cash_before - amount = opening_cash_after AND opening_cash_after >= 0)
);
ALTER TABLE public.finance_carry_remittance_offsets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.finance_carry_remittance_offsets FROM PUBLIC, anon, authenticated;

-- Request physical cash from an older FINAL, full-carry Closing. Request is
-- never receipt; it merely alerts Owner using existing pending-deposit UI.
CREATE OR REPLACE FUNCTION public.request_finance_carried_deposit(
  _session_id uuid, _method text, _idempotency_key uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $b25$
DECLARE
  actor uuid := auth.uid();
  old_session public.finance_cash_sessions;
  next_session public.finance_cash_sessions;
  old_deposit public.finance_deposits;
  owed numeric;
  method_label text;
  request_id uuid;
BEGIN
  IF actor IS NULL OR public.finance_training_is_restricted(actor)
    OR public.finance_training_context_valid(actor)
    OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL
  THEN RAISE EXCEPTION 'Tidak berwenang mengajukan Setoran Wajib' USING ERRCODE='42501'; END IF;
  IF _idempotency_key IS NULL OR _method NOT IN ('CASH','TRANSFER') OR _method IS NULL THEN
    RAISE EXCEPTION 'Metode dan kunci permintaan wajib valid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO old_session FROM public.finance_cash_sessions WHERE id=_session_id FOR UPDATE;
  IF NOT FOUND OR old_session.status <> 'FINAL' THEN
    RAISE EXCEPTION 'Closing FINAL tidak tersedia' USING ERRCODE='22023'; END IF;
  IF NOT COALESCE(public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position]),false)
    AND NOT (old_session.opened_by IS NOT DISTINCT FROM actor AND COALESCE(public.is_receptionist(actor),false))
  THEN RAISE EXCEPTION 'Bukan petugas berwenang pada sesi ini' USING ERRCODE='42501'; END IF;
  owed := (old_session.closing_snapshot->>'wajib_setor_cash')::numeric;
  IF old_session.closing_snapshot->>'settlement_mode' IS DISTINCT FROM 'SYSTEM_CALCULATED'
    OR old_session.closing_snapshot->>'allocation_mode' IS DISTINCT FROM 'SETOR_DIBAWA'
    OR owed IS NULL OR owed <= 0 OR owed<>trunc(owed)
    OR (old_session.closing_snapshot->>'dibawa')::numeric IS DISTINCT FROM owed
    OR (old_session.closing_snapshot->>'setoran_terencana')::numeric IS DISTINCT FROM 0
  THEN RAISE EXCEPTION 'Sesi bukan Closing lama dengan seluruh cash dibawa' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.finance_carry_remittance_offsets WHERE source_session_id=_session_id)
  THEN RAISE EXCEPTION 'Setoran cash lama sudah direkonsiliasi' USING ERRCODE='23505'; END IF;
  SELECT * INTO next_session FROM public.finance_cash_sessions
    WHERE opening_source_session_id=_session_id AND status='OPEN'
    ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR next_session.opening_cash IS DISTINCT FROM owed
    OR (SELECT count(*) FROM public.finance_cash_sessions WHERE opening_source_session_id=_session_id)<>1 THEN
    RAISE EXCEPTION 'Saldo dibawa sudah berada pada sesi berikutnya yang tidak OPEN atau tidak mencukupi; perlu rekonsiliasi khusus Owner' USING ERRCODE='22023'; END IF;
  SELECT * INTO old_deposit FROM public.finance_deposits WHERE idempotency_key=_idempotency_key;
  IF FOUND THEN
    IF old_deposit.session_id=_session_id AND old_deposit.amount=owed
      AND upper(old_deposit.method)=_method AND old_deposit.status='MENUNGGU_KONFIRMASI_OWNER'
    THEN RETURN old_deposit.id; END IF;
    RAISE EXCEPTION 'Permintaan lama memiliki parameter atau status berbeda' USING ERRCODE='23505';
  END IF;
  IF EXISTS (SELECT 1 FROM public.finance_deposits
    WHERE session_id=_session_id AND status IN ('MENUNGGU_KONFIRMASI_OWNER','DITERIMA'))
  THEN RAISE EXCEPTION 'Setoran sesi ini sudah menunggu Owner atau telah diterima' USING ERRCODE='23505'; END IF;
  method_label := CASE WHEN _method='CASH' THEN 'CASH' ELSE 'Transfer' END;
  INSERT INTO public.finance_deposits(idempotency_key,session_id,method,amount,submitted_by)
    VALUES(_idempotency_key,_session_id,method_label,owed,actor)
    RETURNING id INTO request_id;
  RETURN request_id;
END; $b25$;
REVOKE ALL ON FUNCTION public.request_finance_carried_deposit(uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_finance_carried_deposit(uuid,text,uuid) TO authenticated;

-- Owner approval is an atomic receipt AND transfer-out of the same money from
-- the still-OPEN successor session. This avoids double-counting carried cash.
CREATE OR REPLACE FUNCTION public.decide_finance_deposit(
  _deposit_id uuid, _status text, _reason text DEFAULT ''
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $b25$
DECLARE
  actor uuid := auth.uid();
  deposit_row public.finance_deposits;
  old_session public.finance_cash_sessions;
  next_session public.finance_cash_sessions;
  allocated_amount numeric;
  accepted_amount numeric;
  old_owed numeric;
  legacy_carry boolean;
BEGIN
  IF actor IS NULL OR NOT COALESCE(public.has_role(actor,'owner'::public.app_role),false) THEN
    RAISE EXCEPTION 'Hanya Owner yang dapat mengonfirmasi setoran' USING ERRCODE='42501'; END IF;
  IF _status NOT IN ('DITERIMA','DITOLAK','BELUM_DITERIMA') OR _status IS NULL THEN
    RAISE EXCEPTION 'Status setoran tidak valid' USING ERRCODE='22023'; END IF;
  SELECT * INTO deposit_row FROM public.finance_deposits WHERE id=_deposit_id FOR UPDATE;
  IF NOT FOUND OR deposit_row.status<>'MENUNGGU_KONFIRMASI_OWNER' THEN
    RAISE EXCEPTION 'Setoran sudah diputuskan atau tidak ditemukan' USING ERRCODE='22023'; END IF;
  SELECT * INTO old_session FROM public.finance_cash_sessions WHERE id=deposit_row.session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sesi setoran tidak ditemukan' USING ERRCODE='22023'; END IF;
  IF _status='DITERIMA' THEN
    IF old_session.status<>'FINAL' THEN RAISE EXCEPTION 'Setoran hanya dapat diterima setelah Closing FINAL' USING ERRCODE='22023'; END IF;
    old_owed := (old_session.closing_snapshot->>'wajib_setor_cash')::numeric;
    legacy_carry := old_session.closing_snapshot->>'settlement_mode'='SYSTEM_CALCULATED'
      AND old_session.closing_snapshot->>'allocation_mode'='SETOR_DIBAWA'
      AND old_owed IS NOT NULL AND old_owed>0
      AND (old_session.closing_snapshot->>'dibawa')::numeric=old_owed
      AND (old_session.closing_snapshot->>'setoran_terencana')::numeric=0;
    IF legacy_carry THEN
      IF deposit_row.amount IS DISTINCT FROM old_owed
        OR upper(deposit_row.method) NOT IN ('CASH','TRANSFER') THEN
        RAISE EXCEPTION 'Permintaan berbeda dari seluruh Wajib Setor lama' USING ERRCODE='22023'; END IF;
      IF EXISTS (SELECT 1 FROM public.finance_carry_remittance_offsets WHERE source_session_id=old_session.id)
        OR EXISTS (SELECT 1 FROM public.finance_deposits WHERE session_id=old_session.id
        AND id<>deposit_row.id AND status='DITERIMA') THEN
        RAISE EXCEPTION 'Setoran lama sudah diterima. Jangan hitung dua kali.' USING ERRCODE='23505'; END IF;
      SELECT * INTO next_session FROM public.finance_cash_sessions
        WHERE opening_source_session_id=old_session.id AND status='OPEN'
        ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
      IF NOT FOUND OR next_session.opening_cash IS DISTINCT FROM deposit_row.amount
        OR (SELECT count(*) FROM public.finance_cash_sessions WHERE opening_source_session_id=old_session.id)<>1 THEN
        RAISE EXCEPTION 'Saldo dibawa sudah berpindah ke sesi lain; penerimaan belum aman. Perlu audit Owner.' USING ERRCODE='22023'; END IF;
      UPDATE public.finance_cash_sessions SET opening_cash=opening_cash-deposit_row.amount
        WHERE id=next_session.id AND status='OPEN' AND opening_cash>=deposit_row.amount;
      IF NOT FOUND THEN RAISE EXCEPTION 'Saldo sesi penerus berubah, ulangi pemeriksaan.' USING ERRCODE='40001'; END IF;
      INSERT INTO public.finance_carry_remittance_offsets
        (source_session_id,receiving_session_id,deposit_id,amount,opening_cash_before,opening_cash_after,confirmed_by)
        VALUES(old_session.id,next_session.id,deposit_row.id,deposit_row.amount,
               next_session.opening_cash,next_session.opening_cash-deposit_row.amount,actor);
    ELSE
      SELECT coalesce(sum(a.amount),0) INTO allocated_amount FROM public.finance_session_allocations a
        WHERE a.session_id=deposit_row.session_id AND a.allocation_type='SETOR'
        AND upper(a.method)=upper(deposit_row.method);
      SELECT coalesce(sum(d.amount),0) INTO accepted_amount FROM public.finance_deposits d
        WHERE d.session_id=deposit_row.session_id AND upper(d.method)=upper(deposit_row.method)
        AND d.status='DITERIMA' AND d.id<>deposit_row.id;
      IF allocated_amount<=0 OR accepted_amount+deposit_row.amount>allocated_amount THEN
        RAISE EXCEPTION 'Nominal setoran tidak sesuai alokasi SETOR pada Closing' USING ERRCODE='22023'; END IF;
    END IF;
  END IF;
  UPDATE public.finance_deposits SET status=_status, confirmed_by=actor,
    confirmed_at=now(),decision_reason=trim(coalesce(_reason,'')) WHERE id=_deposit_id;
END; $b25$;
REVOKE ALL ON FUNCTION public.decide_finance_deposit(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.decide_finance_deposit(uuid,text,text) TO authenticated;


