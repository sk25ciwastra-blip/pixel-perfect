-- One-time Owner authorization in chat on 2026-12-01:
-- apply 7% to real receipts from 2026-11-30 00:00 WIB through
-- 2026-12-01 11:07 WIB, using existing FLOOR_RP1000 and original
-- finance commission attribution (recorded_by).
-- SAFETY GATE: abort if cohort/rates/refunds/OPEN sessions differ.
-- Does NOT update payments, transactions or cash-session snapshots.
-- Unique(payment_id) makes retries idempotent.
DO $backfill$
DECLARE
  _records integer;
  _transactions integer;
  _sessions integer;
  _gross numeric;
  _delta numeric;
  _nonoff integer;
  _notopen integer;
  _refund_rows integer;
  _missing_recipient integer;
  _negative_retro integer;
  _existing_mismatch integer;
  _committed_records integer;
  _committed_total numeric;
BEGIN
  IF to_regclass('public.finance_commission_retro_adjustments') IS NULL THEN
    RAISE EXCEPTION 'Retro ledger missing: apply additive migration first';
  END IF;
  WITH paid AS (
    SELECT p.id, p.transaction_id, p.cash_session_id, p.recorded_by, p.amount,
      p.commission_mode, p.commission_amount, p.created_at,
      FLOOR(SUM(p.amount) OVER (PARTITION BY p.transaction_id
        ORDER BY p.created_at,p.id ROWS UNBOUNDED PRECEDING) * 0.07 / 1000) * 1000 AS cumulative
    FROM public.payments p
    WHERE p.created_at >= '2026-11-30T00:00:00+07:00'::timestamptz
      AND p.created_at < '2026-12-01T11:07:00+07:00'::timestamptz
  ), differences AS (
    SELECT *, cumulative - LAG(cumulative,1,0)
      OVER (PARTITION BY transaction_id ORDER BY created_at,id) AS retro
    FROM paid
  )
  SELECT COUNT(*), COUNT(DISTINCT transaction_id), COUNT(DISTINCT cash_session_id),
    COALESCE(SUM(amount),0), COALESCE(SUM(retro),0),
    COUNT(*) FILTER (WHERE commission_mode <> 'OFF' OR commission_amount <> 0),
    COUNT(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM public.finance_cash_sessions s
      WHERE s.id = differences.cash_session_id AND s.status = 'OPEN')),
    COUNT(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM public.finance_refund_allocations a WHERE a.payment_id = differences.id)),
    COUNT(*) FILTER (WHERE recorded_by IS NULL),
    COUNT(*) FILTER (WHERE retro < 0)
  INTO _records,_transactions,_sessions,_gross,_delta,_nonoff,_notopen,_refund_rows,
    _missing_recipient,_negative_retro
  FROM differences;
  IF _records <> 16 OR _transactions <> 15 OR _sessions <> 1
      OR _gross <> 1920000 OR _delta <> 128000
      OR _nonoff <> 0 OR _notopen <> 0 OR _refund_rows <> 0
      OR _missing_recipient <> 0 OR _negative_retro <> 0 THEN
    RAISE EXCEPTION 'RECONCILIATION BLOCKED: records %, transactions %, sessions %, gross %, target %, nonoff %, nonopen %, refund %',
      _records,_transactions,_sessions,_gross,_delta,_nonoff,_notopen,_refund_rows;
  END IF;
  -- If this is retried, an existing ledger entry must match this precise
  -- cohort and correction formula, never merely be skipped by ON CONFLICT.
  WITH paid AS (
    SELECT p.id, p.transaction_id, p.created_at,
      FLOOR(SUM(p.amount) OVER (PARTITION BY p.transaction_id
        ORDER BY p.created_at,p.id ROWS UNBOUNDED PRECEDING) * 0.07 / 1000) * 1000 AS cumulative
    FROM public.payments p
    WHERE p.created_at >= '2026-11-30T00:00:00+07:00'::timestamptz
      AND p.created_at < '2026-12-01T11:07:00+07:00'::timestamptz
  ), differences AS (
    SELECT *, cumulative - LAG(cumulative,1,0)
      OVER (PARTITION BY transaction_id ORDER BY created_at,id) AS retro
    FROM paid
  )
  SELECT count(*) INTO _existing_mismatch
  FROM differences d
  JOIN public.finance_commission_retro_adjustments a ON a.payment_id=d.id
  WHERE a.corrected_commission <> d.retro OR a.rate <> 7
    OR a.rounding_rule <> 'FLOOR_RP1000';
  IF _existing_mismatch <> 0 THEN
    RAISE EXCEPTION 'RECONCILIATION BLOCKED: existing retro ledger conflicts with approved amount';
  END IF;
  WITH paid AS (
    SELECT p.id,p.transaction_id,p.cash_session_id,p.recorded_by,p.amount,
      p.commission_amount, p.created_at,
      FLOOR(SUM(p.amount) OVER (PARTITION BY p.transaction_id
        ORDER BY p.created_at,p.id ROWS UNBOUNDED PRECEDING) * 0.07 / 1000) * 1000 AS cumulative
    FROM public.payments p
    WHERE p.created_at >= '2026-11-30T00:00:00+07:00'::timestamptz
      AND p.created_at < '2026-12-01T11:07:00+07:00'::timestamptz
  ), differences AS (
    SELECT *, cumulative - LAG(cumulative,1,0)
      OVER (PARTITION BY transaction_id ORDER BY created_at,id) AS retro
    FROM paid
  )
  INSERT INTO public.finance_commission_retro_adjustments(
    payment_id,transaction_id,cash_session_id,recipient_user_id,
    original_commission,corrected_commission,commission_delta,rate,rounding_rule,approval_note
  )
  SELECT id,transaction_id,cash_session_id,recorded_by,commission_amount,
    retro,retro-commission_amount,7,'FLOOR_RP1000',
    'Owner: apply 7% retroactively to real 30 Nov–1 Dec 2026 payments, through 11:07 WIB; verified 16 payments / 15 transactions'
  FROM differences
  ON CONFLICT(payment_id) DO NOTHING;
  SELECT COUNT(*),COALESCE(SUM(commission_delta),0)
  INTO _committed_records,_committed_total
  FROM public.finance_commission_retro_adjustments
  WHERE payment_id IN (
    SELECT id FROM public.payments
    WHERE created_at >= '2026-11-30T00:00:00+07:00'::timestamptz
      AND created_at < '2026-12-01T11:07:00+07:00'::timestamptz
  );
  IF _committed_records <> 16 OR _committed_total <> 128000 THEN
    RAISE EXCEPTION 'RECONCILIATION ROLLBACK: stored % rows totaling %, expected 16 and 128000',
      _committed_records,_committed_total;
  END IF;
END;
$backfill$;
