-- REVIEW ONLY. Apply via native migration only after explicit Owner approval and isolated CI.
set local lock_timeout = '5s';
-- Refuse to overwrite a helper changed after the read-only LIVE audit.
DO $preflight$
DECLARE f record;
BEGIN
 FOR f IN SELECT * FROM (VALUES
  ('public.b25_read_homestay_profile()', '3af301213dbb46f177c75271323979fc'),
  ('public.finance_commission_at(timestamp with time zone)', 'd75010cdd60777f3fc957e917c192e38'),
  ('public.finance_training_session_is_valid(uuid,uuid)', '2b00047c0f04ec36450bc76374832604'),
  ('public.get_finance_training_context()', '58b58fae6e7236775b90e760847416c6'),
  ('public.has_role(uuid,app_role)', '329c61a02658089cb1486c876cc6405d'),
  ('public.resolve_housekeeping_transaction(uuid)', 'f39009d5b77635fe767f716d73e55c05')
 ) AS audit(signature,body_hash)
 LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(f.signature) AND md5(p.prosrc)=f.body_hash) THEN
   RAISE EXCEPTION 'Employee status preflight: helper missing or changed: %', f.signature;
  END IF;
 END LOOP;
END $preflight$;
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
 n.nspname='public' AND c.relname NOT IN ('employees','user_roles')
 LOOP
  EXECUTE format('CREATE POLICY b25_disabled_employee_guard ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.b25_account_not_disabled()) WITH CHECK (public.b25_account_not_disabled())',t.nspname,t.relname);
 END LOOP;
END $guard$;

-- Storage is managed by supabase_storage_admin, not the migration role.
-- Existing employee/staff storage policies already require active employee/role
-- or F&B can_stock/can_read. Preserve public guest catalog/QRIS/proof paths.
-- Limit direct legacy privileged reads without changing their business logic.
CREATE OR REPLACE FUNCTION public.b25_read_homestay_profile()
 RETURNS TABLE(business_name text, address text, phone text, whatsapp text, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.b25_account_not_disabled() THEN
   RAISE EXCEPTION 'Login diperlukan untuk membaca profil';
 END IF;
 RETURN QUERY SELECT p.business_name,p.address,p.phone,p.whatsapp,p.updated_at
 FROM public.b25_homestay_profile p WHERE p.id=true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.finance_commission_at(_at timestamp with time zone)
 RETURNS TABLE(mode text, rate numeric, per_room_amount numeric, rounding_rule text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT c.mode, c.rate, c.per_room_amount, c.rounding_rule
  FROM public.finance_commission_configs c
  WHERE c.effective_from <= _at AND public.b25_account_not_disabled()
  ORDER BY c.effective_from DESC, c.created_at DESC
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_finance_training_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  assignment record;
  operational_date date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  current_session uuid;
  current_status text;
BEGIN
  IF NOT public.b25_account_not_disabled() THEN
    RETURN jsonb_build_object('status', 'NONE', 'is_training', false);
  END IF;
  SELECT *
  INTO assignment
  FROM public.finance_training_assignment_for(auth.uid());

  IF assignment.id IS NULL THEN
    RETURN jsonb_build_object('status', 'NONE', 'is_training', false);
  END IF;

  current_status := CASE
    WHEN assignment.status <> 'ACTIVE' THEN assignment.status
    WHEN operational_date < assignment.starts_on THEN 'PENDING'
    WHEN operational_date > assignment.ends_on THEN 'EXPIRED_PENDING_OWNER'
    ELSE 'ACTIVE'
  END;

  SELECT s.id
  INTO current_session
  FROM public.finance_cash_sessions s
  WHERE s.opened_by = assignment.supervisor_user_id
    AND s.status = 'OPEN'
    AND public.finance_training_session_is_valid(auth.uid(), s.id)
  ORDER BY s.opened_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'status', current_status,
    'is_training', assignment.status <> 'PASSED',
    'can_transact', current_status = 'ACTIVE' AND current_session IS NOT NULL,
    'assignment_id', assignment.id,
    'trainee_user_id', assignment.trainee_user_id,
    'supervisor_user_id', assignment.supervisor_user_id,
    'starts_on', assignment.starts_on,
    'ends_on', assignment.ends_on,
    'label', assignment.label,
    'session_id', current_session
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_housekeeping_transaction(_room_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  candidate_count integer;
  candidate_id uuid;
BEGIN
  IF NOT public.b25_account_not_disabled() THEN
    RAISE EXCEPTION 'Akun karyawan nonaktif.' USING ERRCODE='42501';
  END IF;
  SELECT COUNT(*)::integer
  INTO candidate_count
  FROM public.housekeeping_transaction_resolutions r
  WHERE r.room_id = _room_id
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.id = r.checkout_activity_log_id
        AND l.action IN ('check_out', 'check_out_owner_reconciled')
        AND l.entity_id = r.transaction_id
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = r.transaction_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = r.transaction_id
    );

  IF candidate_count = 1 THEN
    SELECT r.transaction_id
    INTO candidate_id
    FROM public.housekeeping_transaction_resolutions r
    WHERE r.room_id = _room_id
      AND EXISTS (
        SELECT 1
        FROM public.activity_logs l
        WHERE l.id = r.checkout_activity_log_id
          AND l.action IN ('check_out', 'check_out_owner_reconciled')
          AND l.entity_id = r.transaction_id
          AND NOT EXISTS (
            SELECT 1
            FROM public.housekeeping_history h2
            WHERE h2.room_id = _room_id
              AND h2.created_at > l.created_at
          )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_history h
        WHERE h.transaction_id = r.transaction_id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_jobs j
        WHERE j.transaction_id = r.transaction_id
      )
    ORDER BY r.created_at DESC
    LIMIT 1;

    RETURN candidate_id;
  END IF;

  IF candidate_count > 1 THEN
    RAISE EXCEPTION
      'Lebih dari satu pengaitan transaksi Housekeeping masih menunggu verifikasi';
  END IF;

  SELECT COUNT(*)::integer
  INTO candidate_count
  FROM public.transactions t
  WHERE t.room_id = _room_id
    AND t.status = 'check_out'
    AND t.checked_out_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.action IN ('check_out', 'check_out_owner_reconciled')
        AND l.entity_id = t.id
        AND (l.created_at >= t.checked_out_at OR (
          l.action = 'check_out'
          AND l.entity_type = 'transaction'
          AND l.created_at = t.updated_at
          AND l.created_at < t.checked_out_at
          AND t.demo_archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM public.rooms rm
            WHERE rm.id = t.room_id AND rm.active AND rm.status = 'dirty'
              AND rm.updated_at = l.created_at
          )
          AND EXISTS (
            SELECT 1 FROM public.activity_logs w
            WHERE w.entity_id = t.id AND w.entity_type = 'transaction'
              AND w.action = 'owner_overtime_waiver'
              AND w.created_at = l.created_at AND w.user_id = l.user_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.transactions newer
            WHERE newer.room_id = t.room_id AND newer.id <> t.id
              AND newer.demo_archived_at IS NULL
              AND (newer.status = 'check_in'
                   OR (newer.status = 'check_out' AND newer.checked_out_at >= t.checked_out_at))
          )
        ))
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = t.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = t.id
    );

  IF candidate_count = 0 THEN
    RAISE EXCEPTION
      'Transaksi checkout untuk pekerjaan Housekeeping tidak dapat dipastikan';
  END IF;

  IF candidate_count > 1 THEN
    RAISE EXCEPTION
      'Lebih dari satu transaksi checkout belum terhubung ke Housekeeping';
  END IF;

  SELECT t.id
  INTO candidate_id
  FROM public.transactions t
  WHERE t.room_id = _room_id
    AND t.status = 'check_out'
    AND t.checked_out_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.action IN ('check_out', 'check_out_owner_reconciled')
        AND l.entity_id = t.id
        AND (l.created_at >= t.checked_out_at OR (
          l.action = 'check_out'
          AND l.entity_type = 'transaction'
          AND l.created_at = t.updated_at
          AND l.created_at < t.checked_out_at
          AND t.demo_archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM public.rooms rm
            WHERE rm.id = t.room_id AND rm.active AND rm.status = 'dirty'
              AND rm.updated_at = l.created_at
          )
          AND EXISTS (
            SELECT 1 FROM public.activity_logs w
            WHERE w.entity_id = t.id AND w.entity_type = 'transaction'
              AND w.action = 'owner_overtime_waiver'
              AND w.created_at = l.created_at AND w.user_id = l.user_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.transactions newer
            WHERE newer.room_id = t.room_id AND newer.id <> t.id
              AND newer.demo_archived_at IS NULL
              AND (newer.status = 'check_in'
                   OR (newer.status = 'check_out' AND newer.checked_out_at >= t.checked_out_at))
          )
        ))
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = t.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = t.id
    );

  RETURN candidate_id;
END;
$function$;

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

-- Serialize new active training assignments against deactivation. No historical
-- assignments are modified; Owner may be the supervisor without an employee row.
CREATE FUNCTION public.b25_guard_disabled_training() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='ACTIVE' THEN
   PERFORM 1 FROM public.employees e WHERE e.user_id IN (NEW.trainee_user_id,NEW.supervisor_user_id) ORDER BY e.id FOR SHARE;
   IF NOT public.has_role(NEW.trainee_user_id,'employee'::public.app_role) OR NOT (public.has_role(NEW.supervisor_user_id,'owner'::public.app_role) OR public.has_employee_position(NEW.supervisor_user_id,ARRAY['supervisor'::public.employee_position])) THEN
    RAISE EXCEPTION 'Peserta atau penanggung jawab Training tidak aktif.';
   END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.b25_guard_disabled_training() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER b25_guard_disabled_training BEFORE INSERT OR UPDATE OF trainee_user_id,supervisor_user_id,status ON public.finance_training_assignments
 FOR EACH ROW EXECUTE FUNCTION public.b25_guard_disabled_training();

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
