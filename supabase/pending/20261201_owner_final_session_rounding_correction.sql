-- Approved Owner correction: 7% computed on total session receipts and rounded once.
-- The 16 historical payments had already been recorded at Rp128,000 due to old
-- per-transaction rounding. Their exact 7% sum is Rp134,400 and the single
-- session-level floor makes the payable commission Rp134,000.
-- Store only the remaining RAW Rp6,400 as an additive audit entry; the
-- payable difference is Rp6,000 after the one-time Rp400 final floor.
-- Do not change original payments, per-payment retro entries or cash snapshots.
DO $session_rounding$
DECLARE
  _session_id uuid;
  _payments integer;
  _transactions integer;
  _gross numeric;
  _original numeric;
  _retro numeric;
  _refunded integer;
  _nonoff integer;
  _extra_payments integer;
  _existing integer;
  _remainder numeric;
  _raw numeric;
  _payable numeric;
BEGIN
  SELECT s.id INTO _session_id FROM public.finance_cash_sessions s
  WHERE s.operational_date = '2026-11-30'
    AND s.status = 'OPEN'
    AND EXISTS (SELECT 1 FROM public.finance_commission_retro_adjustments a WHERE a.cash_session_id = s.id)
  ORDER BY s.opened_at LIMIT 1 FOR UPDATE;
  IF _session_id IS NULL THEN
    RAISE EXCEPTION 'RECONCILIATION BLOCKED: original cash session no longer OPEN';
  END IF;
  SELECT count(*), count(distinct p.transaction_id), coalesce(sum(p.amount),0),
    coalesce(sum(p.commission_amount),0),
    count(*) filter (where p.commission_mode is distinct from 'OFF'),
    count(*) filter (where p.created_at >= '2026-12-01T11:07:00+07:00'::timestamptz
                  or p.created_at < '2026-11-30T00:00:00+07:00'::timestamptz)
  INTO _payments,_transactions,_gross,_original,_nonoff,_extra_payments
  FROM public.payments p WHERE p.cash_session_id = _session_id;

  SELECT coalesce(sum(a.commission_delta),0),count(*) INTO _retro,_existing
  FROM public.finance_commission_retro_adjustments a
  WHERE a.cash_session_id=_session_id;

  SELECT count(*) INTO _refunded
  FROM public.finance_refund_allocations r
  JOIN public.payments p ON p.id=r.payment_id
  WHERE p.cash_session_id=_session_id;

  IF _payments <> 16 OR _transactions <> 15 OR _gross <> 1920000
    OR _original <> 0 OR _retro <> 128000 OR _existing <> 16
    OR _nonoff <> 0 OR _extra_payments <> 0 OR _refunded <> 0 THEN
    RAISE EXCEPTION 'RECONCILIATION BLOCKED: actual payments %, TRX %, gross %, initial %, retro %, events %, mode %, outside-window %, refund %',
      _payments,_transactions,_gross,_original,_retro,_existing,_nonoff,_extra_payments,_refunded;
  END IF;

  _raw := round(_gross * 7 / 100,2);
  _remainder := _raw-(_original+_retro);
  _payable := floor(_raw/1000)*1000;
  IF _raw <> 134400 OR _remainder <> 6400 OR _payable <> 134000 THEN
    RAISE EXCEPTION 'RECONCILIATION BLOCKED: raw %, supplement %, payable %',
      _raw,_remainder,_payable;
  END IF;

  INSERT INTO public.finance_commission_session_reconciliation
    (session_id,source_payment_count,source_transaction_count,source_gross,
     commission_rate,historical_commission,raw_remainder,total_unrounded,
     payable_rounded,approved_note)
  VALUES (_session_id,16,15,1920000,7,128000,6400,134400,134000,
     'Owner 2026-12-01: komisi 7 persen dihitung dari total akhir sesi, dibulatkan sekali ke bawah Rp1.000; koreksi ekstra bayar Rp6.000 setelah floor')
  ON CONFLICT (session_id) DO NOTHING;

  IF NOT EXISTS (
    SELECT 1 FROM public.finance_commission_session_reconciliation r
    WHERE r.session_id=_session_id AND r.source_payment_count=16
      AND r.source_transaction_count=15 AND r.source_gross=1920000
      AND r.historical_commission=128000 AND r.raw_remainder=6400
      AND r.total_unrounded=134400 AND r.payable_rounded=134000
  ) THEN
    RAISE EXCEPTION 'RECONCILIATION ROLLBACK: final reconciliation row inconsistent';
  END IF;
END;
$session_rounding$;