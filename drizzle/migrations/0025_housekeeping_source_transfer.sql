-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 02_HK_pindah_kamar_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- Release candidate: use verified room-transfer event as separate housekeeping identity.
-- No automatic changes to existing rooms, stays, finance, or history.
DO $guard$
BEGIN
  IF md5(pg_get_functiondef('public.advance_room_cleaning(uuid,text)'::regprocedure)) <> 'a9f7daace3f791ac7b47826c6e045055'
  OR md5(pg_get_functiondef('public.override_room_ready(uuid,text)'::regprocedure)) <> '95f2f0809a93fcad803fde433ecf8e4a'
  OR md5(pg_get_functiondef('public.resolve_housekeeping_transaction(uuid)'::regprocedure)) <> '018e8595fcff2bd5283e23408d77b82e'
  THEN RAISE EXCEPTION 'Housekeeping baseline changed; stop release and review';
  END IF;
END;
$guard$;

ALTER TABLE public.housekeeping_jobs
  ADD COLUMN source_transfer_event_id uuid REFERENCES public.room_transfer_events(id),
  ADD CONSTRAINT housekeeping_jobs_transfer_event_unique UNIQUE (source_transfer_event_id),
  ADD CONSTRAINT housekeeping_jobs_transfer_excludes_checkout CHECK
    (source_transfer_event_id IS NULL OR transaction_id IS NULL);

CREATE FUNCTION public.resolve_housekeeping_source_transfer(_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO pg_catalog, public
AS $function$
DECLARE
  candidate_id uuid;
  candidate_count integer;
  checkout_id uuid;
BEGIN
  -- Caller already holds the dirty room's row lock and has checked role.
  -- Require the transfer and the dirty-state write to share the exact
  -- server transaction timestamp, plus authoritative transfer audit evidence.
  SELECT count(*)::integer, (array_agg(e.id))[1]
  INTO candidate_count, candidate_id
  FROM public.room_transfer_events e
  JOIN public.rooms r ON r.id=e.source_room_id
  WHERE r.id=_room_id AND r.active AND r.status='dirty'
    AND e.transfer_status='check_in'
    AND e.created_at=r.updated_at
    AND EXISTS (SELECT 1 FROM public.activity_logs l
      WHERE l.action='stay_room_transfer' AND l.entity_id=e.transaction_id
        AND l.created_at=e.created_at)
    AND NOT EXISTS (SELECT 1 FROM public.housekeeping_history h
      WHERE h.room_id=_room_id AND h.created_at>=e.created_at)
    AND NOT EXISTS (SELECT 1 FROM public.housekeeping_jobs j
      WHERE j.source_transfer_event_id=e.id)
    AND NOT EXISTS (SELECT 1 FROM public.transactions t
      WHERE t.room_id=_room_id AND t.status='check_in');
  IF candidate_count=0 THEN RETURN NULL; END IF;
  IF candidate_count<>1 THEN RAISE EXCEPTION 'Bukti pindah kamar ambigu'; END IF;
  -- Refuse mixed/ambiguous checkout evidence rather than guessing.
  BEGIN
    checkout_id := public.resolve_housekeeping_transaction(_room_id);
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Transaksi checkout untuk pekerjaan Housekeeping tidak dapat dipastikan' THEN RAISE; END IF;
    checkout_id := NULL;
  END;
  IF checkout_id IS NOT NULL THEN
    RAISE EXCEPTION 'Bukti checkout dan pindah kamar bertentangan; perlu verifikasi';
  END IF;
  RETURN candidate_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.resolve_housekeeping_source_transfer(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_housekeeping_source_transfer(uuid) TO postgres;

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
  source_transfer_id uuid;
  source_transfer_note text;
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

  source_transfer_id := public.resolve_housekeeping_source_transfer(_room_id);
    IF source_transfer_id IS NULL THEN
      related_transaction := public.resolve_housekeeping_transaction(_room_id);
    ELSE
      related_transaction := NULL;
      SELECT 'Pindah kamar · ' || e.transaction_number || ' · event ' || e.id::text
        INTO source_transfer_note FROM public.room_transfer_events e WHERE e.id=source_transfer_id;
    END IF;
  job_code := public.next_housekeeping_number();

  INSERT INTO public.housekeeping_jobs (
    job_number,
    room_id,
    transaction_id,
    created_by,
    created_by_name,
    source_transfer_event_id
  )
  VALUES (
    job_code,
    _room_id,
    related_transaction,
    auth.uid(),
    employee_name,
    source_transfer_id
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
    concat_ws(' · ', source_transfer_note, NULLIF(trim(coalesce(_note, '')), '')),
    auth.uid(),
    employee_name
  );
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
  source_transfer_id uuid;
  source_transfer_note text;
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
    source_transfer_id := public.resolve_housekeeping_source_transfer(_room_id);
    IF source_transfer_id IS NULL THEN
      related_transaction := public.resolve_housekeeping_transaction(_room_id);
    ELSE
      related_transaction := NULL;
      SELECT 'Pindah kamar · ' || e.transaction_number || ' · event ' || e.id::text
        INTO source_transfer_note FROM public.room_transfer_events e WHERE e.id=source_transfer_id;
    END IF;
    job_code := public.next_housekeeping_number();

    INSERT INTO public.housekeeping_jobs (
      job_number,
      room_id,
      transaction_id,
      created_by,
      created_by_name,
    source_transfer_event_id
    )
    VALUES (
      job_code,
      _room_id,
      related_transaction,
      auth.uid(),
      employee_name,
    source_transfer_id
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
    concat_ws(' · ', source_transfer_note, COALESCE(NULLIF(trim(_note), ''), 'Override READY')),
    auth.uid(),
    employee_name
  );
END;
$function$

;

