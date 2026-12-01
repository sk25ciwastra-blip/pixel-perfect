-- Baturaden 25 Homestay — one-time Owner-approved operational exception,
-- 2026-12-01: keep the 2026-11-30 OPEN session for real 30 Nov + 1 Dec
-- activity until 2026-12-02 00:00 WIB. NO close or cash modification.
-- Authorization is a separate, scoped, append-only record and expires.
CREATE TABLE IF NOT EXISTS public.finance_session_continuation_authorizations (
  session_id uuid PRIMARY KEY REFERENCES public.finance_cash_sessions(id) ON DELETE RESTRICT,
  allowed_until timestamptz NOT NULL,
  owner_approval_note text NOT NULL CHECK (length(trim(owner_approval_note)) > 0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (allowed_until > recorded_at)
);
ALTER TABLE public.finance_session_continuation_authorizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_session_continuation_authorizations FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.finance_session_continuation_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $immutable$
BEGIN
  RAISE EXCEPTION 'Pengecualian sesi kas hanya dapat dicatat sekali; tidak boleh diubah atau dihapus';
END;
$immutable$;
DROP TRIGGER IF EXISTS finance_session_continuation_immutable_guard
  ON public.finance_session_continuation_authorizations;
CREATE TRIGGER finance_session_continuation_immutable_guard
BEFORE UPDATE OR DELETE ON public.finance_session_continuation_authorizations
FOR EACH ROW EXECUTE FUNCTION public.finance_session_continuation_immutable();

-- Only the session operator or authorized Owner/Supervisor may use this
-- read-only exception. Never exposes payment amounts, customer data or staff
-- identity. The UI fails closed when this RPC is unavailable.
CREATE OR REPLACE FUNCTION public.read_finance_session_continuation(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $continuation$
DECLARE
  _s public.finance_cash_sessions;
  _allowed_until timestamptz;
  _last_day text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi sesi kas wajib';
  END IF;
  SELECT * INTO _s FROM public.finance_cash_sessions s WHERE s.id = _session_id;
  IF NOT FOUND OR (
    _s.opened_by <> auth.uid()
    AND NOT public.finance_is_owner_or_supervisor(auth.uid())
  ) THEN
    RAISE EXCEPTION 'Akses informasi sesi kas ditolak';
  END IF;
  SELECT x.allowed_until INTO _allowed_until
  FROM public.finance_session_continuation_authorizations x
  WHERE x.session_id = _session_id;
  IF _s.status <> 'OPEN' OR _allowed_until IS NULL OR now() >= _allowed_until THEN
    RETURN jsonb_build_object('continue_through_wib', NULL);
  END IF;
  -- A midnight cutoff means the last permissible day is its prior WIB date.
  _last_day := to_char((_allowed_until - interval '1 microsecond') AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD');
  RETURN jsonb_build_object('continue_through_wib', _last_day);
END;
$continuation$;
REVOKE ALL ON FUNCTION public.read_finance_session_continuation(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.read_finance_session_continuation(uuid) TO authenticated;
