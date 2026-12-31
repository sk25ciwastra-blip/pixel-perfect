-- DRAFT: requires Owner-approved activation through the normal migration workflow.
-- Permanent closing identifiers, independent of FINAL session snapshot.
BEGIN;
CREATE TABLE public.finance_closing_identifiers (
  session_id uuid PRIMARY KEY REFERENCES public.finance_cash_sessions(id) ON DELETE RESTRICT,
  serial_no bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  closing_number text GENERATED ALWAYS AS
    ('BTRDCLS-' || lpad(serial_no::text, greatest(6,length(serial_no::text)), '0')) STORED UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_closing_identifiers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_closing_identifiers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.finance_closing_identifiers TO authenticated;
CREATE POLICY finance_closing_identifiers_read ON public.finance_closing_identifiers
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.finance_cash_sessions s
      WHERE s.id=finance_closing_identifiers.session_id AND s.status='FINAL')
  );
-- Block concurrent finalization only for the short backfill + trigger install.
LOCK TABLE public.finance_cash_sessions IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO public.finance_closing_identifiers(session_id)
 SELECT id FROM public.finance_cash_sessions WHERE status='FINAL'
 ORDER BY closed_at NULLS LAST, operational_date, id;
CREATE FUNCTION public.finance_assign_closing_identifier()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.status='FINAL' THEN
    INSERT INTO public.finance_closing_identifiers(session_id)
    VALUES (NEW.id) ON CONFLICT (session_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.finance_assign_closing_identifier() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER finance_assign_closing_identifier_trigger
  AFTER INSERT OR UPDATE OF status ON public.finance_cash_sessions
  FOR EACH ROW WHEN (NEW.status='FINAL')
  EXECUTE FUNCTION public.finance_assign_closing_identifier();
COMMIT;
