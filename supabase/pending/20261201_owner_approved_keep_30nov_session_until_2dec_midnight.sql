-- One-time explicit Owner decision 2026-12-01 (12:26 WIB):
-- Do NOT close or split the live session from 2026-11-30. Allow current
-- operator(s) to continue normal operational payments on 1 Dec. At exact
-- 2026-12-02 00:00 WIB, expire the permission and require human Final Closing
-- counting everything in the same original 30 Nov session.
-- DOES NOT update the operational_date, cash session status or money.
DO $approved_continuation$
DECLARE
  _session_id uuid := '9ce70e12-a828-44b6-bd3f-582c959f0aba'::uuid;
  _cutoff timestamptz := '2026-12-02 00:00:00+07'::timestamptz;
  _status text;
  _day date;
BEGIN
  SELECT status, operational_date INTO _status,_day
  FROM public.finance_cash_sessions WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND OR _status <> 'OPEN' OR _day <> '2026-11-30' THEN
    RAISE EXCEPTION 'CONTINUATION BLOCKED: original cash session must still be OPEN with 2026-11-30 operational_date';
  END IF;
  IF now() >= _cutoff THEN
    RAISE EXCEPTION 'CONTINUATION BLOCKED: one-time permission has already expired';
  END IF;
  INSERT INTO public.finance_session_continuation_authorizations(
    session_id,allowed_until,owner_approval_note
  ) VALUES (
    _session_id, _cutoff,
    'Owner request 2026-12-01 12:26 WIB: keep original 30 November session OPEN through all of 1 December for actual customer operations; manually count and Final Close both days at 2026-12-02 00:00 WIB'
  ) ON CONFLICT(session_id) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM public.finance_session_continuation_authorizations x
    WHERE x.session_id = _session_id AND x.allowed_until = _cutoff
  ) THEN
    RAISE EXCEPTION 'CONTINUATION ROLLBACK: existing approved cutoff differs';
  END IF;
END;
$approved_continuation$;
