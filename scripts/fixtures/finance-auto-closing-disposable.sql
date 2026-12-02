-- Synthetic PostgreSQL fixture only, never for Cloud. No real identities/data.
CREATE SCHEMA auth;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon;
CREATE TYPE public.app_role AS ENUM ('owner','employee');
CREATE TYPE public.employee_position AS ENUM ('receptionist','housekeeping','supervisor','inspector','investor');
CREATE TABLE public.user_roles(user_id uuid,role public.app_role);
CREATE TABLE public.employees(user_id uuid,position public.employee_position,active boolean);
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role)
$$;
CREATE FUNCTION public.has_employee_position(_user_id uuid,_positions public.employee_position[])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role(_user_id,'employee'::public.app_role) AND EXISTS (
 SELECT 1 FROM public.employees WHERE user_id=_user_id AND active AND position=ANY(_positions))
$$;
CREATE TABLE public.finance_training_assignments(trainee_user_id uuid,status text,starts_on date,created_at timestamptz);
CREATE FUNCTION public.finance_training_is_restricted(_user_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce((SELECT a.status<>'PASSED' FROM public.finance_training_assignments a
 WHERE a.trainee_user_id=_user_id ORDER BY a.starts_on DESC,a.created_at DESC LIMIT 1),false)
$$;
-- Context ID stands in for the separate Training assignment/context validator.
CREATE FUNCTION public.finance_training_context_valid(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL
$$;
CREATE FUNCTION public.finance_is_owner_or_supervisor(_user_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT NOT public.finance_training_is_restricted(_user_id) AND
 (public.has_role(_user_id,'owner') OR public.has_employee_position(_user_id,ARRAY['supervisor'::public.employee_position]))
$$;
CREATE TABLE public.finance_cash_sessions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),opened_by uuid NOT NULL,
 operational_date date NOT NULL DEFAULT '2026-12-02',opened_at timestamptz DEFAULT '2026-12-02T00:00:00Z',
 opening_cash numeric,status text DEFAULT 'OPEN',closed_at timestamptz,closed_by uuid,
 closing_reason text DEFAULT '',closing_snapshot jsonb,created_at timestamptz DEFAULT '2026-12-02T00:00:00Z');
CREATE TABLE public.transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),transaction_id uuid,
 cash_session_id uuid,method text,amount numeric,commission_mode text DEFAULT 'OFF',commission_amount numeric DEFAULT 0);
CREATE TABLE public.finance_expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid REFERENCES public.finance_cash_sessions,
 amount numeric,method text DEFAULT 'CASH',category text DEFAULT 'OPERASIONAL');
CREATE TABLE public.finance_refunds(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),transaction_id uuid,amount numeric,
 refund_method text,source_type text,source_session_id uuid);
CREATE TABLE public.finance_refund_allocations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),refund_id uuid,payment_id uuid,
 refunded_amount numeric,commission_delta numeric DEFAULT 0);
CREATE TABLE public.finance_session_allocations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid NOT NULL REFERENCES public.finance_cash_sessions,
 allocation_type text CHECK(allocation_type IN ('SETOR','DI_LACI','DIBAWA')),method text CHECK(method IN ('CASH','TRANSFER')),
 amount numeric CHECK(amount>0),created_by uuid,recipient_user_id uuid);
CREATE TABLE public.finance_commission_retro_adjustments(payment_id uuid,cash_session_id uuid,commission_delta numeric);
CREATE TABLE public.finance_commission_session_reconciliation(session_id uuid,raw_remainder numeric);
CREATE TABLE public.finance_closing_count_audit(id uuid);
CREATE TABLE public.finance_deposits(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),idempotency_key uuid NOT NULL UNIQUE,
 session_id uuid NOT NULL REFERENCES public.finance_cash_sessions(id),
 method text NOT NULL CHECK(method IN ('CASH','Transfer')),amount numeric(12,2) NOT NULL CHECK(amount>0),
 bank_account_id uuid,proof_ref text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'MENUNGGU_KONFIRMASI_OWNER'
 CHECK(status IN ('MENUNGGU_KONFIRMASI_OWNER','DITERIMA','DITOLAK','BELUM_DITERIMA')),
 submitted_by uuid NOT NULL,confirmed_by uuid,confirmed_at timestamptz,
 decision_reason text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.finance_deposits ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.finance_deposits TO authenticated;
CREATE POLICY finance_deposits_read ON public.finance_deposits FOR SELECT TO authenticated
 USING(submitted_by=auth.uid() OR public.finance_is_owner_or_supervisor(auth.uid()));
-- Existing LIVE pending guard body, retaining session lock and status semantics.
CREATE FUNCTION public.b25_guard_one_pending_finance_deposit() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM 'MENUNGGU_KONFIRMASI_OWNER' THEN RETURN NEW; END IF;
 PERFORM 1 FROM public.finance_cash_sessions s WHERE s.id=NEW.session_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas untuk setoran tidak ditemukan'; END IF;
 IF EXISTS(SELECT 1 FROM public.finance_deposits d WHERE d.session_id=NEW.session_id
   AND d.status='MENUNGGU_KONFIRMASI_OWNER' AND (TG_OP<>'UPDATE' OR d.id<>NEW.id)) THEN
   RAISE EXCEPTION 'Masih ada pengajuan Setoran menunggu keputusan Owner untuk sesi ini';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER b25_one_pending_finance_deposit BEFORE INSERT OR UPDATE OF status,session_id
 ON public.finance_deposits FOR EACH ROW EXECUTE FUNCTION public.b25_guard_one_pending_finance_deposit();
ALTER TABLE public.finance_cash_sessions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.finance_cash_sessions TO authenticated;
CREATE POLICY finance_sessions_read ON public.finance_cash_sessions FOR SELECT TO authenticated USING (
 (opened_by=auth.uid() AND NOT public.finance_training_is_restricted(auth.uid())) OR public.finance_is_owner_or_supervisor(auth.uid()));
ALTER TABLE public.finance_expenses ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.finance_expenses TO authenticated;
CREATE POLICY finance_expenses_read ON public.finance_expenses FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.finance_cash_sessions s WHERE s.id=session_id));
ALTER TABLE public.finance_session_allocations ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.finance_session_allocations TO authenticated;
CREATE POLICY finance_allocations_read ON public.finance_session_allocations FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.finance_cash_sessions s WHERE s.id=session_id));
INSERT INTO public.user_roles VALUES
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','employee'),
 ('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','employee'),
 ('cccccccc-cccc-4ccc-cccc-cccccccccccc','owner'),
 ('dddddddd-dddd-4ddd-dddd-dddddddddddd','employee');
INSERT INTO public.employees VALUES
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','receptionist',true),
 ('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','receptionist',true),
 ('dddddddd-dddd-4ddd-dddd-dddddddddddd','supervisor',true);
