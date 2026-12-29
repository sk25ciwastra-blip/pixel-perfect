-- REVIEW ONLY. Apply via native migration only after explicit Owner approval and isolated CI.
BEGIN;
CREATE TABLE public.employee_account_status_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid NOT NULL REFERENCES public.employees(id),
 user_id uuid NOT NULL, actor_id uuid NOT NULL, employee_code text NOT NULL, employee_name text NOT NULL,
 position text NOT NULL, active boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 email_status text NOT NULL DEFAULT 'pending' CHECK(email_status IN ('pending','accepted','failed','not_sent','disabled'))
);
ALTER TABLE public.employee_account_status_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_account_status_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.employee_account_status_events TO authenticated;
CREATE POLICY employee_status_events_owner_read ON public.employee_account_status_events FOR SELECT TO authenticated
 USING (public.has_role(auth.uid(),'owner'::public.app_role));
CREATE INDEX employee_account_status_events_latest ON public.employee_account_status_events(employee_id,created_at DESC,id DESC);

-- Preserve Owner and unrelated roles; disable only employee authorization.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid,_role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role)
 AND (_role <> 'employee'::public.app_role OR EXISTS(SELECT 1 FROM public.employees e WHERE e.user_id=_user_id AND e.active AND e.deleted_at IS NULL));
$$;
CREATE OR REPLACE FUNCTION public.finance_training_session_is_valid(_user_id uuid,_session_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT public.has_role(_user_id,'employee'::public.app_role) AND EXISTS (
 SELECT 1 FROM public.finance_training_assignments a JOIN public.finance_cash_sessions s
 ON s.id=_session_id AND s.opened_by=a.supervisor_user_id AND s.status='OPEN'
 WHERE a.trainee_user_id=_user_id AND a.status='ACTIVE'
 AND ((now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN a.starts_on AND a.ends_on)
 AND (public.has_role(a.supervisor_user_id,'owner') OR public.has_employee_position(a.supervisor_user_id,ARRAY['supervisor'::public.employee_position])));
$$;

-- Restrictive RLS composes with existing policies; own identity reads remain for
-- the login/access gate. This does not grant any new permission.
CREATE FUNCTION public.b25_account_not_disabled() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.employees e WHERE e.user_id=auth.uid() AND (NOT e.active OR e.deleted_at IS NOT NULL))
 OR public.has_role(auth.uid(),'owner'::public.app_role);
$$;
REVOKE ALL ON FUNCTION public.b25_account_not_disabled() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.b25_account_not_disabled() TO authenticated;
DO $guard$
DECLARE t record;
BEGIN
 FOR t IN SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind IN ('r','p') AND c.relrowsecurity AND
 ((n.nspname='public' AND c.relname NOT IN ('employees','user_roles')) OR (n.nspname='storage' AND c.relname='objects'))
 LOOP
  EXECUTE format('CREATE POLICY b25_disabled_employee_guard ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.b25_account_not_disabled()) WITH CHECK (public.b25_account_not_disabled())',t.nspname,t.relname);
 END LOOP;
END $guard$;

-- Serialize cash opening with account deactivation on the same employee row.
CREATE FUNCTION public.b25_guard_disabled_cash_open() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.employees%ROWTYPE;
BEGIN
 IF NEW.status='OPEN' THEN
   SELECT * INTO e FROM public.employees WHERE user_id=NEW.opened_by FOR SHARE;
   IF FOUND AND (NOT e.active OR e.deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'Akun karyawan nonaktif.'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.b25_guard_disabled_cash_open() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER b25_guard_disabled_cash_open BEFORE INSERT OR UPDATE OF opened_by,status ON public.finance_cash_sessions
 FOR EACH ROW EXECUTE FUNCTION public.b25_guard_disabled_cash_open();

CREATE FUNCTION public.set_employee_account_status(_id uuid,_expected_active boolean,_active boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.employees%ROWTYPE; ev public.employee_account_status_events%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'owner') THEN RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE='42501'; END IF;
 IF _id IS NULL OR _active IS NULL OR _expected_active IS NULL OR _active=_expected_active THEN RAISE EXCEPTION 'Perubahan status tidak valid.'; END IF;
 SELECT * INTO e FROM public.employees WHERE id=_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR e.user_id IS NULL OR e.user_id=auth.uid() OR public.has_role(e.user_id,'owner') THEN RAISE EXCEPTION 'Akun ini tidak dapat diubah.'; END IF;
 IF e.active IS DISTINCT FROM _expected_active THEN RAISE EXCEPTION 'Status sudah berubah. Muat ulang daftar.'; END IF;
 IF NOT _active AND EXISTS(SELECT 1 FROM public.finance_cash_sessions s WHERE s.opened_by=e.user_id AND s.status='OPEN') THEN
  RAISE EXCEPTION 'Selesaikan sesi kas aktif karyawan terlebih dahulu.';
 END IF;
 IF NOT _active AND EXISTS(SELECT 1 FROM public.finance_training_assignments a WHERE a.status='ACTIVE' AND (a.trainee_user_id=e.user_id OR a.supervisor_user_id=e.user_id)) THEN
  RAISE EXCEPTION 'Selesaikan penugasan pelatihan aktif karyawan terlebih dahulu.';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=e.user_id AND r.role='employee') THEN RAISE EXCEPTION 'Role akun karyawan tidak tersedia.'; END IF;
 UPDATE public.employees SET active=_active WHERE id=e.id;
 INSERT INTO public.employee_account_status_events(employee_id,user_id,actor_id,employee_code,employee_name,position,active)
 VALUES(e.id,e.user_id,auth.uid(),e.employee_id,e.name,e.position::text,_active) RETURNING * INTO ev;
 INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
 VALUES(auth.uid(),CASE WHEN _active THEN 'aktifkan akun' ELSE 'nonaktifkan akun' END,'employees',e.id,'Perubahan status akun oleh Owner');
 RETURN to_jsonb(ev);
END $$;
REVOKE ALL ON FUNCTION public.set_employee_account_status(uuid,boolean,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_employee_account_status(uuid,boolean,boolean) TO authenticated;

-- Do not allow direct client status changes that bypass the official RPC.
CREATE FUNCTION public.b25_protect_employee_status() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF OLD.active IS DISTINCT FROM NEW.active AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
 AND current_user <> (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.set_employee_account_status(uuid,boolean,boolean)'::regprocedure) THEN
  RAISE EXCEPTION 'Gunakan aksi status akun resmi.' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.b25_protect_employee_status() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER b25_protect_employee_status BEFORE UPDATE OF active ON public.employees FOR EACH ROW EXECUTE FUNCTION public.b25_protect_employee_status();

CREATE FUNCTION public.read_employee_account_status_event(_employee_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE ev public.employee_account_status_events%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'owner') THEN RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE='42501'; END IF;
 SELECT x.* INTO ev FROM public.employee_account_status_events x JOIN public.employees e ON e.id=x.employee_id
 WHERE x.employee_id=_employee_id AND e.deleted_at IS NULL AND e.active=x.active AND e.user_id=x.user_id
 ORDER BY x.created_at DESC,x.id DESC LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN to_jsonb(ev);
END $$;
REVOKE ALL ON FUNCTION public.read_employee_account_status_event(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_employee_account_status_event(uuid) TO authenticated;

CREATE FUNCTION public.record_employee_account_status_email(_event uuid,_status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF _status NOT IN ('accepted','failed','not_sent','disabled') THEN RAISE EXCEPTION 'Status email tidak valid.'; END IF;
 UPDATE public.employee_account_status_events SET email_status=_status WHERE id=_event AND email_status<>'accepted';
END $$;
REVOKE ALL ON FUNCTION public.record_employee_account_status_email(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_employee_account_status_email(uuid,text) TO service_role;
COMMIT;
