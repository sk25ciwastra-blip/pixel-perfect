-- Isolated, synthetic PostgreSQL fixture; never point at LIVE.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TYPE public.room_status AS ENUM ('dirty','cleaning','ready','occupied','maintenance');
CREATE TYPE public.employee_position AS ENUM ('housekeeping','supervisor','receptionist');
CREATE TYPE public.app_role AS ENUM ('owner','employee');
CREATE FUNCTION public.has_role(_uid uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(_uid='00000000-0000-0000-0000-000000000001'::uuid AND _role='owner',false) $$;
CREATE FUNCTION public.has_employee_position(_uid uuid,_positions public.employee_position[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce((_uid='00000000-0000-0000-0000-000000000002'::uuid AND 'housekeeping'::public.employee_position=ANY(_positions)) OR (_uid='00000000-0000-0000-0000-000000000004'::uuid AND 'supervisor'::public.employee_position=ANY(_positions)),false) $$;
CREATE FUNCTION public.can_housekeeping(_uid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.has_role(_uid,'owner') OR public.has_employee_position(_uid,ARRAY['housekeeping','supervisor']::public.employee_position[]) $$;
CREATE TABLE public.rooms(id uuid PRIMARY KEY,status public.room_status NOT NULL,active boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.employees(user_id uuid,name text,active boolean);
CREATE TABLE public.transactions(id uuid PRIMARY KEY,room_id uuid,status text,checked_out_at timestamptz);
CREATE TABLE public.activity_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entity_id uuid,action text,created_at timestamptz);
CREATE TABLE public.housekeeping_transaction_resolutions(id uuid PRIMARY KEY,room_id uuid,transaction_id uuid,checkout_activity_log_id uuid,created_at timestamptz);
CREATE SEQUENCE public.owner_housekeeping_number_seq;
CREATE TABLE public.room_transfer_events(id uuid PRIMARY KEY,transaction_id uuid REFERENCES public.transactions(id),transaction_number text NOT NULL,source_room_id uuid REFERENCES public.rooms(id),target_room_id uuid REFERENCES public.rooms(id),transfer_status text,created_at timestamptz);
CREATE TABLE public.housekeeping_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),job_number text UNIQUE NOT NULL,room_id uuid REFERENCES public.rooms(id),transaction_id uuid UNIQUE REFERENCES public.transactions(id),created_by uuid NOT NULL,created_by_name text,created_at timestamptz DEFAULT now(),UNIQUE(id,job_number));
CREATE TABLE public.housekeeping_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),room_id uuid,transaction_id uuid,job_id uuid,job_number text,action text,from_status public.room_status,to_status public.room_status,note text,performed_by uuid,performed_by_name text,created_at timestamptz DEFAULT now(),FOREIGN KEY(job_id,job_number) REFERENCES public.housekeeping_jobs(id,job_number));
CREATE TABLE public.housekeeping_checklists(id uuid PRIMARY KEY,housekeeping_history_id uuid UNIQUE REFERENCES public.housekeeping_history(id),room_id uuid,transaction_id uuid,towel_ok boolean,mineral_water_ok boolean,tissue_ok boolean,ashtray_ok boolean,tv_remote_ok boolean,fan_ok boolean,exhaust_fan_ok boolean,issue_note text,towel_reason text,mineral_water_reason text,tissue_reason text,ashtray_reason text,tv_remote_reason text,fan_reason text,exhaust_fan_reason text,result text,performed_by uuid,performed_by_name text);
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
        AND l.created_at >= t.checked_out_at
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
        AND l.created_at >= t.checked_out_at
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
$function$
;

CREATE OR REPLACE FUNCTION public.next_housekeeping_number()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  sequence_value bigint;
BEGIN
  sequence_value := nextval('public.owner_housekeeping_number_seq');
  RETURN format(
    'BTRDHK-%s',
    CASE
      WHEN sequence_value < 1000000 THEN lpad(sequence_value::text, 6, '0')
      ELSE sequence_value::text
    END
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.advance_room_cleaning(_room_id uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_status public.room_status;
  employee_name text;
  related_transaction uuid;
  job_code text;
  new_job_id uuid;
BEGIN
  IF NOT public.can_housekeeping(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT status
  INTO current_status
  FROM public.rooms
  WHERE id = _room_id
    AND active
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kamar tidak ditemukan atau tidak aktif';
  END IF;

  IF current_status <> 'dirty' THEN
    IF current_status = 'cleaning' THEN
      RAISE EXCEPTION 'Checklist akhir wajib diselesaikan sebelum kamar SIAP';
    END IF;

    RAISE EXCEPTION 'Status kamar tidak dapat diubah';
  END IF;

  SELECT COALESCE(
    (
      SELECT e.name
      FROM public.employees e
      WHERE e.user_id = auth.uid()
        AND e.active
      LIMIT 1
    ),
    CASE
      WHEN public.has_role(auth.uid(), 'owner') THEN 'Owner'
      ELSE 'Petugas Housekeeping'
    END
  )
  INTO employee_name;

  related_transaction := public.resolve_housekeeping_transaction(_room_id);
  job_code := public.next_housekeeping_number();

  INSERT INTO public.housekeeping_jobs (
    job_number,
    room_id,
    transaction_id,
    created_by,
    created_by_name
  )
  VALUES (
    job_code,
    _room_id,
    related_transaction,
    auth.uid(),
    employee_name
  )
  RETURNING id INTO new_job_id;

  UPDATE public.rooms
  SET status = 'cleaning'
  WHERE id = _room_id;

  INSERT INTO public.housekeeping_history (
    room_id,
    transaction_id,
    job_id,
    job_number,
    action,
    from_status,
    to_status,
    note,
    performed_by,
    performed_by_name
  )
  VALUES (
    _room_id,
    related_transaction,
    new_job_id,
    job_code,
    'start_cleaning',
    'dirty',
    'cleaning',
    trim(coalesce(_note, '')),
    auth.uid(),
    employee_name
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.advance_room_cleaning(_room_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.advance_room_cleaning(_room_id, '');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.override_room_ready(_room_id uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_status public.room_status;
  employee_name text;
  related_transaction uuid;
  job_code text;
  new_job_id uuid;
BEGIN
  IF NOT (
    public.has_role(auth.uid(), 'owner')
    OR public.has_employee_position(
      auth.uid(),
      array['supervisor'::public.employee_position]
    )
  ) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT status
  INTO current_status
  FROM public.rooms
  WHERE id = _room_id
    AND active
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kamar tidak ditemukan atau tidak aktif';
  END IF;

  IF current_status NOT IN ('dirty', 'cleaning') THEN
    RAISE EXCEPTION 'Override READY hanya untuk kamar yang perlu atau sedang dibersihkan';
  END IF;

  SELECT COALESCE(
    (
      SELECT e.name
      FROM public.employees e
      WHERE e.user_id = auth.uid()
        AND e.active
      LIMIT 1
    ),
    CASE
      WHEN public.has_role(auth.uid(), 'owner') THEN 'Owner'
      ELSE 'Supervisor'
    END
  )
  INTO employee_name;

  IF current_status = 'cleaning' THEN
    SELECT h.job_id, h.job_number, h.transaction_id
    INTO new_job_id, job_code, related_transaction
    FROM public.housekeeping_history h
    WHERE h.room_id = _room_id
      AND h.action = 'start_cleaning'
    ORDER BY h.created_at DESC
    LIMIT 1;
  END IF;

  IF current_status = 'dirty' THEN
    related_transaction := public.resolve_housekeeping_transaction(_room_id);
    job_code := public.next_housekeeping_number();

    INSERT INTO public.housekeeping_jobs (
      job_number,
      room_id,
      transaction_id,
      created_by,
      created_by_name
    )
    VALUES (
      job_code,
      _room_id,
      related_transaction,
      auth.uid(),
      employee_name
    )
    RETURNING id INTO new_job_id;
  END IF;

  PERFORM set_config('app.room_ready_override', 'true', true);

  UPDATE public.rooms
  SET status = 'ready'
  WHERE id = _room_id;

  INSERT INTO public.housekeeping_history (
    room_id,
    transaction_id,
    job_id,
    job_number,
    action,
    from_status,
    to_status,
    note,
    performed_by,
    performed_by_name
  )
  VALUES (
    _room_id,
    related_transaction,
    new_job_id,
    job_code,
    'override_ready',
    current_status,
    'ready',
    COALESCE(NULLIF(trim(_note), ''), 'Override READY'),
    auth.uid(),
    employee_name
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.override_room_ready(_room_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.override_room_ready(_room_id, '');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.complete_housekeeping_checklist(_room_id uuid, _checklist_id uuid, _towel_ok boolean, _mineral_water_ok boolean, _tissue_ok boolean, _ashtray_ok boolean, _tv_remote_ok boolean, _fan_ok boolean, _exhaust_fan_ok boolean, _issue_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_status public.room_status;
  start_history record;
  existing_checklist record;
  employee_name text;
  result_name text;
  checklist_id uuid;
  job_code text;
  item_payload jsonb;
  towel_reason_value text;
  mineral_water_reason_value text;
  tissue_reason_value text;
  ashtray_reason_value text;
  tv_remote_reason_value text;
  fan_reason_value text;
  exhaust_fan_reason_value text;
  history_note text;
BEGIN
  IF NOT public.can_housekeeping(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT id, room_id
  INTO existing_checklist
  FROM public.housekeeping_checklists
  WHERE id = _checklist_id;

  IF FOUND THEN
    IF existing_checklist.room_id <> _room_id THEN
      RAISE EXCEPTION 'Checklist idempotency key sudah digunakan untuk kamar lain';
    END IF;

    RETURN existing_checklist.id;
  END IF;

  BEGIN
    item_payload := CASE
      WHEN trim(coalesce(_issue_note, '')) = '' THEN '{}'::jsonb
      ELSE trim(_issue_note)::jsonb
    END;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Alasan checklist tidak valid';
  END;

  IF jsonb_typeof(item_payload) <> 'object' THEN
    RAISE EXCEPTION 'Alasan checklist harus berbentuk object';
  END IF;

  towel_reason_value := trim(coalesce(item_payload->>'towel', ''));
  mineral_water_reason_value := trim(coalesce(item_payload->>'mineral_water', ''));
  tissue_reason_value := trim(coalesce(item_payload->>'tissue', ''));
  ashtray_reason_value := trim(coalesce(item_payload->>'ashtray', ''));
  tv_remote_reason_value := trim(coalesce(item_payload->>'tv_remote', ''));
  fan_reason_value := trim(coalesce(item_payload->>'fan', ''));
  exhaust_fan_reason_value := trim(coalesce(item_payload->>'exhaust_fan', ''));

  IF _towel_ok IS NULL
     OR _mineral_water_ok IS NULL
     OR _tissue_ok IS NULL
     OR _ashtray_ok IS NULL
     OR _tv_remote_ok IS NULL
     OR _fan_ok IS NULL
     OR _exhaust_fan_ok IS NULL THEN
    RAISE EXCEPTION 'Semua item checklist wajib dijawab';
  END IF;

  IF NOT _towel_ok AND towel_reason_value = '' THEN
    RAISE EXCEPTION 'Alasan Handuk wajib diisi';
  END IF;

  IF NOT _mineral_water_ok AND mineral_water_reason_value = '' THEN
    RAISE EXCEPTION 'Alasan Air mineral wajib diisi';
  END IF;

  IF NOT _tissue_ok AND tissue_reason_value = '' THEN
    RAISE EXCEPTION 'Alasan Tisu wajib diisi';
  END IF;

  IF NOT _ashtray_ok AND ashtray_reason_value = '' THEN
    RAISE EXCEPTION 'Alasan Asbak wajib diisi';
  END IF;

  IF NOT _tv_remote_ok AND tv_remote_reason_value = '' THEN
    RAISE EXCEPTION 'Alasan TV + Remot wajib diisi';
  END IF;

  IF NOT _fan_ok AND fan_reason_value = '' THEN
    RAISE EXCEPTION 'Alasan Kipas Angin wajib diisi';
  END IF;

  IF NOT _exhaust_fan_ok AND exhaust_fan_reason_value = '' THEN
    RAISE EXCEPTION 'Alasan Exhaust Fan wajib diisi';
  END IF;

  SELECT status
  INTO current_status
  FROM public.rooms
  WHERE id = _room_id
    AND active
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kamar tidak sedang dibersihkan';
  END IF;

  -- Another request may have committed this exact key while we waited for
  -- the room lock. Recheck before rejecting the now-READY room.
  SELECT id, room_id
  INTO existing_checklist
  FROM public.housekeeping_checklists
  WHERE id = _checklist_id;

  IF FOUND THEN
    IF existing_checklist.room_id <> _room_id THEN
      RAISE EXCEPTION 'Checklist idempotency key sudah digunakan untuk kamar lain';
    END IF;
    RETURN existing_checklist.id;
  END IF;

  IF current_status <> 'cleaning' THEN
    RAISE EXCEPTION 'Kamar tidak sedang dibersihkan';
  END IF;

  SELECT h.id, h.job_id, h.transaction_id, h.job_number
  INTO start_history
  FROM public.housekeeping_history h
  WHERE h.room_id = _room_id
    AND h.action = 'start_cleaning'
  ORDER BY h.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Riwayat mulai pembersihan tidak ditemukan';
  END IF;

  job_code := start_history.job_number;

  SELECT COALESCE(
    (
      SELECT e.name
      FROM public.employees e
      WHERE e.user_id = auth.uid()
        AND e.active
      LIMIT 1
    ),
    CASE
      WHEN public.has_role(auth.uid(), 'owner') THEN 'Owner'
      ELSE 'Petugas Housekeeping'
    END
  )
  INTO employee_name;

  result_name := CASE
    WHEN _towel_ok
     AND _mineral_water_ok
     AND _tissue_ok
     AND _ashtray_ok
     AND _tv_remote_ok
     AND _fan_ok
     AND _exhaust_fan_ok
    THEN 'passed'
    ELSE 'needs_action'
  END;

  history_note := concat_ws(
    '; ',
    'Handuk: ' || CASE WHEN _towel_ok THEN 'CENTANG' ELSE 'X - ' || towel_reason_value END,
    'Air mineral: ' || CASE WHEN _mineral_water_ok THEN 'CENTANG' ELSE 'X - ' || mineral_water_reason_value END,
    'Tisu: ' || CASE WHEN _tissue_ok THEN 'CENTANG' ELSE 'X - ' || tissue_reason_value END,
    'Asbak: ' || CASE WHEN _ashtray_ok THEN 'CENTANG' ELSE 'X - ' || ashtray_reason_value END,
    'TV + Remot: ' || CASE WHEN _tv_remote_ok THEN 'CENTANG' ELSE 'X - ' || tv_remote_reason_value END,
    'Kipas Angin: ' || CASE WHEN _fan_ok THEN 'CENTANG' ELSE 'X - ' || fan_reason_value END,
    'Exhaust Fan: ' || CASE WHEN _exhaust_fan_ok THEN 'CENTANG' ELSE 'X - ' || exhaust_fan_reason_value END
  );

  history_note := COALESCE(
    NULLIF(history_note, ''),
    'Checklist akhir seluruh item sesuai'
  );

  INSERT INTO public.housekeeping_checklists (
    id,
    housekeeping_history_id,
    room_id,
    transaction_id,
    towel_ok,
    mineral_water_ok,
    tissue_ok,
    ashtray_ok,
    tv_remote_ok,
    fan_ok,
    exhaust_fan_ok,
    issue_note,
    towel_reason,
    mineral_water_reason,
    tissue_reason,
    ashtray_reason,
    tv_remote_reason,
    fan_reason,
    exhaust_fan_reason,
    result,
    performed_by,
    performed_by_name
  )
  VALUES (
    _checklist_id,
    start_history.id,
    _room_id,
    start_history.transaction_id,
    _towel_ok,
    _mineral_water_ok,
    _tissue_ok,
    _ashtray_ok,
    _tv_remote_ok,
    _fan_ok,
    _exhaust_fan_ok,
    history_note,
    towel_reason_value,
    mineral_water_reason_value,
    tissue_reason_value,
    ashtray_reason_value,
    tv_remote_reason_value,
    fan_reason_value,
    exhaust_fan_reason_value,
    result_name,
    auth.uid(),
    employee_name
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO checklist_id;

  IF checklist_id IS NULL THEN
    SELECT id
    INTO checklist_id
    FROM public.housekeeping_checklists
    WHERE housekeeping_history_id = start_history.id;

    IF checklist_id IS NULL THEN
      RAISE EXCEPTION 'Checklist gagal dicatat karena konflik id';
    END IF;

    RETURN checklist_id;
  END IF;

  UPDATE public.rooms
  SET status = 'ready'
  WHERE id = _room_id;

  INSERT INTO public.housekeeping_history (
    room_id,
    transaction_id,
    job_id,
    job_number,
    action,
    from_status,
    to_status,
    note,
    performed_by,
    performed_by_name
  )
  VALUES (
    _room_id,
    start_history.transaction_id,
    start_history.job_id,
    job_code,
    'finish_cleaning',
    'cleaning',
    'ready',
    history_note,
    auth.uid(),
    employee_name
  );

  RETURN checklist_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN NEW.updated_at := now(); RETURN NEW; END $function$
;

CREATE OR REPLACE FUNCTION public.validate_room_transition()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  allow_ready_override boolean;
begin
  allow_ready_override :=
    coalesce(current_setting('app.room_ready_override', true), '') = 'true';

  if NEW.status <> OLD.status
     and not (
       (OLD.status = 'ready' and NEW.status = 'occupied')
       or (OLD.status = 'occupied' and NEW.status = 'dirty')
       or (OLD.status = 'dirty' and NEW.status = 'cleaning')
       or (OLD.status = 'cleaning' and NEW.status = 'ready')
       or (
         allow_ready_override
         and OLD.status in ('dirty', 'cleaning')
         and NEW.status = 'ready'
       )
     )
  then
    raise exception 'Perubahan status kamar tidak sesuai urutan';
  end if;

  return NEW;
end;
$function$
;

CREATE TRIGGER room_transition BEFORE UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.validate_room_transition();
CREATE TRIGGER touch_rooms BEFORE UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
