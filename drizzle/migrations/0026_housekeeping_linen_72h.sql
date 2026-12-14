-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 03_HK_sprei_72_jam_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- P26 Baturaden 25: 72-hour linen inspections before the seven housekeeping checks.
-- STAGING REVIEW ONLY. NOT APPLIED TO LIVE by a GitHub merge.
-- Replaces the previous 20261210 mandatory-checkout linen proposal. DO NOT apply both.
-- Coordinated rollout: gate is OFF initially, preserving old UI until 72h frontend
-- is verified; then turn enforcement ON to block skipping the linen check.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $preflight$
BEGIN
  IF to_regclass('public.housekeeping_history') IS NULL
    OR to_regclass('public.housekeeping_checklists') IS NULL
    OR to_regclass('public.housekeeping_maintenance') IS NULL
    OR to_regprocedure('public.complete_housekeeping_checklist(uuid,uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text)') IS NULL
    OR to_regprocedure('public.record_housekeeping_maintenance(uuid,text,uuid,text,uuid,text)') IS NULL
    OR to_regprocedure('public.can_housekeeping(uuid)') IS NULL THEN
    RAISE EXCEPTION 'P26 preflight: prerequisite tables or RPCs missing';
  END IF;
  IF md5(pg_get_functiondef('public.complete_housekeeping_checklist(uuid,uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text)'::regprocedure)) <> '0472f445c458d2496962f11374eefc80'
    OR md5(pg_get_functiondef('public.record_housekeeping_maintenance(uuid,text,uuid,text,uuid,text)'::regprocedure)) <> '2175f333b7d46960827ac18ec9ecccd3'
    OR md5(pg_get_functiondef('public.can_housekeeping(uuid)'::regprocedure)) <> '5afe3ee13081581008abb83ef10d04cc' THEN
    RAISE EXCEPTION 'P26: LIVE housekeeping contract drift';
  END IF;
  IF to_regclass('public.hk_checkout_linen_obligations') IS NOT NULL THEN
    RAISE EXCEPTION 'P26: old mandatory-per-checkout proposal is installed, reconcile before activating 72h policy';
  END IF;
END $preflight$;

CREATE TABLE IF NOT EXISTS public.hk_linen_inspections (
  id uuid PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES public.rooms(id),
  cleaning_history_id uuid NOT NULL REFERENCES public.housekeeping_history(id),
  choice text NOT NULL CHECK (choice IN ('still_clean','changed')),
  result text NOT NULL CHECK (result IN ('passed','needs_action')),
  maintenance_id uuid REFERENCES public.housekeeping_maintenance(id),
  previous_change_at timestamptz,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  performed_by uuid NOT NULL REFERENCES auth.users(id),
  performed_by_name text NOT NULL,
  inspected_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((choice = 'changed') = (maintenance_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hk_linen_inspections_room_inspected_idx
  ON public.hk_linen_inspections (room_id, inspected_at DESC);
CREATE INDEX IF NOT EXISTS hk_linen_inspections_cleaning_idx
  ON public.hk_linen_inspections (cleaning_history_id, inspected_at DESC);
ALTER TABLE public.hk_linen_inspections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hk_linen_inspections_read ON public.hk_linen_inspections;
CREATE POLICY hk_linen_inspections_read ON public.hk_linen_inspections
  FOR SELECT TO authenticated USING (public.can_housekeeping(auth.uid()));
REVOKE ALL ON TABLE public.hk_linen_inspections FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.hk_linen_inspections TO authenticated;

-- Narrow read-only RPC: no guest, transaction, or payment information.
CREATE OR REPLACE FUNCTION public.hk_linen_status(_room_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE latest record; inspected record;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.rooms WHERE id=_room_id AND active) THEN
    RAISE EXCEPTION 'Kamar tidak ditemukan atau tidak aktif';
  END IF;
  SELECT performed_at, performed_by_name INTO latest
    FROM public.housekeeping_maintenance
    WHERE room_id=_room_id AND work_type='linen'
    ORDER BY performed_at DESC,id DESC LIMIT 1;
  SELECT choice,result,inspected_at,performed_by_name INTO inspected
    FROM public.hk_linen_inspections WHERE room_id=_room_id
    ORDER BY inspected_at DESC,id DESC LIMIT 1;
  RETURN jsonb_build_object(
    'server_now',now(),
    'last_changed_at',latest.performed_at,
    'last_changed_by',latest.performed_by_name,
    'deadline', CASE WHEN latest.performed_at IS NOT NULL
      THEN latest.performed_at + INTERVAL '72 hours' ELSE NULL END,
    'last_choice',inspected.choice,
    'last_result',inspected.result,
    'last_inspected_at',inspected.inspected_at,
    'last_inspected_by',inspected.performed_by_name
  );
END $fn$;
REVOKE ALL ON FUNCTION public.hk_linen_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hk_linen_status(uuid) TO authenticated;

-- Cutover gate: existing LIVE clients may still use the old checklist RPC.
-- Activate only AFTER the 72h frontend is published and verified.
CREATE TABLE IF NOT EXISTS public.hk_linen_policy_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enforce_ready boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.hk_linen_policy_config(singleton,enforce_ready)
  VALUES(true,false) ON CONFLICT(singleton) DO NOTHING;
ALTER TABLE public.hk_linen_policy_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hk_linen_policy_config FROM PUBLIC,anon,authenticated;

-- Server READY guard: any cleaning->READY transition, including old RPC and
-- supervisor override, requires a PASSED checklist with a valid linen decision
-- from this same cleaning cycle. Earlier historical rooms are unchanged.
CREATE OR REPLACE FUNCTION public.hk_guard_ready_linen_72h()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE cycle_id uuid; valid_check boolean; latest_change timestamptz; checked_at timestamptz := clock_timestamp();
BEGIN
  IF OLD.status::text <> 'cleaning' OR NEW.status::text <> 'ready' THEN
    RETURN NEW;
  END IF;
  -- Disabled during coordinated deployment, so old PWA sessions are not
  -- abruptly blocked before the latest frontend has been published.
  IF NOT COALESCE((SELECT enforce_ready FROM public.hk_linen_policy_config
                   WHERE singleton=true),false) THEN
    RETURN NEW;
  END IF;
  -- Preserve the existing explicitly audited Owner/Supervisor emergency override.
  -- Never interpret this exception as a Housekeeping linen inspection.
  IF current_setting('app.room_ready_override',true)='true'
    AND (public.has_role(auth.uid(),'owner') OR
      public.has_employee_position(auth.uid(),
        array['supervisor'::public.employee_position])) THEN
    RETURN NEW;
  END IF;
  SELECT h.id INTO cycle_id FROM public.housekeeping_history h
    WHERE h.room_id=NEW.id AND h.action='start_cleaning'
    ORDER BY h.created_at DESC,h.id DESC LIMIT 1;
  SELECT m.performed_at INTO latest_change FROM public.housekeeping_maintenance m
    WHERE m.room_id=NEW.id AND m.work_type='linen'
    ORDER BY m.performed_at DESC,m.id DESC LIMIT 1;
  SELECT EXISTS(
    SELECT 1 FROM public.hk_linen_inspections inspection
    JOIN public.housekeeping_checklists checklist ON checklist.id=inspection.id
    WHERE inspection.room_id=NEW.id
      AND inspection.cleaning_history_id=cycle_id
      AND inspection.result='passed'
      AND checklist.result='passed'
      AND checklist.housekeeping_history_id=cycle_id
      AND (
        (inspection.choice='changed' AND inspection.maintenance_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM public.housekeeping_maintenance m
            WHERE m.id=inspection.maintenance_id AND m.room_id=NEW.id AND m.work_type='linen'
              AND m.performed_at <= checked_at AND m.performed_at > checked_at-INTERVAL '72 hours'))
        OR
        (inspection.choice='still_clean' AND latest_change <= checked_at
          AND latest_change > checked_at-INTERVAL '72 hours')
      )
  ) INTO valid_check;
  IF NOT COALESCE(valid_check,false) THEN
    RAISE EXCEPTION 'Pemeriksaan sprei 72 jam dan 7 checklist wajib lulus sebelum kamar SIAP';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.hk_guard_ready_linen_72h() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS hk_guard_ready_linen_72h ON public.rooms;
CREATE TRIGGER hk_guard_ready_linen_72h
  BEFORE UPDATE OF status ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.hk_guard_ready_linen_72h();

-- One atomic command for linen + seven checks, including a persisted audit of
-- failed checklist attempts that deliberately DOES NOT change the room to READY.
-- The historical complete_housekeeping_checklist RPC is reused for PASSED checks,
-- so existing 7-item validation and finish_cleaning history remain authoritative.
CREATE OR REPLACE FUNCTION public.complete_housekeeping_checklist_with_linen(
  _room_id uuid,
  _checklist_id uuid,
  _linen_choice text,
  _towel_ok boolean,
  _mineral_water_ok boolean,
  _tissue_ok boolean,
  _ashtray_ok boolean,
  _tv_remote_ok boolean,
  _fan_ok boolean,
  _exhaust_fan_ok boolean,
  _issue_note text DEFAULT ''
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public
AS $fn$
DECLARE
  room_record record;
  current_cycle record;
  already record;
  last_change timestamptz;
  performer_name text;
  maintenance_record_id uuid;
  all_passed boolean;
  answers jsonb;
  request_answers jsonb;
  official_id uuid;
  checked_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  IF _linen_choice NOT IN ('still_clean','changed') OR _linen_choice IS NULL THEN
    RAISE EXCEPTION 'Pilih Masih Bersih atau Ganti Sprei terlebih dahulu';
  END IF;
  IF _towel_ok IS NULL OR _mineral_water_ok IS NULL OR _tissue_ok IS NULL
    OR _ashtray_ok IS NULL OR _tv_remote_ok IS NULL
    OR _fan_ok IS NULL OR _exhaust_fan_ok IS NULL THEN
    RAISE EXCEPTION 'Semua tujuh checklist wajib dijawab';
  END IF;
  BEGIN
    answers := CASE WHEN trim(COALESCE(_issue_note,''))='' THEN '{}'::jsonb
      ELSE _issue_note::jsonb END;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Format alasan checklist tidak valid';
  END;
  IF jsonb_typeof(answers) <> 'object' THEN
    RAISE EXCEPTION 'Alasan checklist harus berbentuk objek';
  END IF;
  -- If any item is X, require a reason for that particular item.
  IF (NOT _towel_ok AND trim(COALESCE(answers->>'towel',''))='')
    OR (NOT _mineral_water_ok AND trim(COALESCE(answers->>'mineral_water',''))='')
    OR (NOT _tissue_ok AND trim(COALESCE(answers->>'tissue',''))='')
    OR (NOT _ashtray_ok AND trim(COALESCE(answers->>'ashtray',''))='')
    OR (NOT _tv_remote_ok AND trim(COALESCE(answers->>'tv_remote',''))='')
    OR (NOT _fan_ok AND trim(COALESCE(answers->>'fan',''))='')
    OR (NOT _exhaust_fan_ok AND trim(COALESCE(answers->>'exhaust_fan',''))='') THEN
    RAISE EXCEPTION 'Setiap item checklist bertanda X wajib memiliki alasan';
  END IF;

  SELECT id,room_number,status INTO room_record FROM public.rooms
    WHERE id=_room_id AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak sedang dibersihkan'; END IF;
  request_answers := jsonb_build_object(
      'towel',_towel_ok,'mineral_water',_mineral_water_ok,'tissue',_tissue_ok,
      'ashtray',_ashtray_ok,'tv_remote',_tv_remote_ok,'fan',_fan_ok,
      'exhaust_fan',_exhaust_fan_ok,'reasons',answers);
  -- Recheck after locking room: an identical request may have finished it.
  SELECT i.* INTO already FROM public.hk_linen_inspections i WHERE i.id=_checklist_id;
  IF FOUND THEN
    IF already.room_id IS DISTINCT FROM _room_id
       OR already.choice IS DISTINCT FROM _linen_choice
       OR already.performed_by IS DISTINCT FROM auth.uid()
       OR already.answers IS DISTINCT FROM request_answers THEN
      RAISE EXCEPTION 'ID pemeriksaan sudah digunakan untuk tindakan berbeda';
    END IF;
    RETURN already.id;
  END IF;
  IF room_record.status::text <> 'cleaning' THEN RAISE EXCEPTION 'Kamar tidak sedang dibersihkan'; END IF;
  IF _checklist_id IS NULL OR EXISTS(SELECT 1 FROM public.housekeeping_checklists WHERE id=_checklist_id)
    OR EXISTS(SELECT 1 FROM public.housekeeping_maintenance WHERE id=_checklist_id) THEN
    RAISE EXCEPTION 'ID pemeriksaan tidak valid atau sudah digunakan';
  END IF;
  SELECT id,transaction_id INTO current_cycle FROM public.housekeeping_history
    WHERE room_id=_room_id AND action='start_cleaning'
    ORDER BY created_at DESC,id DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Riwayat mulai pembersihan tidak ditemukan';
  END IF;
  -- Serialize actions on the room row; age check uses database time, never a client clock.
  SELECT performed_at INTO last_change FROM public.housekeeping_maintenance
    WHERE room_id=_room_id AND work_type='linen'
    ORDER BY performed_at DESC,id DESC LIMIT 1;
  checked_at := clock_timestamp();
  IF _linen_choice='still_clean'
    AND (last_change IS NULL OR last_change > checked_at OR last_change <= checked_at-INTERVAL '72 hours') THEN
    RAISE EXCEPTION 'Sprei telah mencapai 72 jam atau riwayat belum ada. Wajib Ganti Sprei.';
  END IF;
  SELECT COALESCE(
    (SELECT name FROM public.employees WHERE user_id=auth.uid() AND active LIMIT 1),
    CASE WHEN public.has_role(auth.uid(),'owner') THEN 'Owner' ELSE 'Petugas Housekeeping' END
  ) INTO performer_name;
  all_passed := _towel_ok AND _mineral_water_ok AND _tissue_ok AND _ashtray_ok
    AND _tv_remote_ok AND _fan_ok AND _exhaust_fan_ok;

  IF _linen_choice='changed' THEN
    -- Reuse the audited official perawatan table; idempotence key is the checklist UUID.
    maintenance_record_id := public.record_housekeeping_maintenance(
      _checklist_id,'linen',_room_id,room_record.room_number,NULL,
      'Ganti Sprei melalui Checklist Kamar'
    );
  END IF;

  INSERT INTO public.hk_linen_inspections(
    id,room_id,cleaning_history_id,choice,result,maintenance_id,
    previous_change_at,answers,performed_by,performed_by_name
  ) VALUES (
    _checklist_id,_room_id,current_cycle.id,_linen_choice,
    CASE WHEN all_passed THEN 'passed' ELSE 'needs_action' END,
    maintenance_record_id,last_change,
    request_answers,auth.uid(),performer_name
  );

  IF all_passed THEN
    -- Existing checklist RPC adds the passed official checklist and moves room
    -- to READY; the above server trigger checks linen + 7-item authorization.
    official_id := public.complete_housekeeping_checklist(
      _room_id,_checklist_id,
      _towel_ok,_mineral_water_ok,_tissue_ok,_ashtray_ok,
      _tv_remote_ok,_fan_ok,_exhaust_fan_ok,_issue_note
    );
  END IF;
  IF all_passed AND (official_id IS DISTINCT FROM _checklist_id OR NOT EXISTS(
      SELECT 1 FROM public.housekeeping_checklists c JOIN public.rooms r ON r.id=c.room_id
      WHERE c.id=_checklist_id AND c.housekeeping_history_id=current_cycle.id
        AND c.result='passed' AND r.id=_room_id AND r.status::text='ready'
    )) THEN RAISE EXCEPTION 'Checklist resmi belum menyelesaikan siklus ini'; END IF;
  -- An X result is audited in hk_linen_inspections, and room remains cleaning;
  -- a later corrected attempt with a NEW UUID may pass the same cleaning cycle.
  RETURN _checklist_id;
END $fn$;
REVOKE ALL ON FUNCTION public.complete_housekeeping_checklist_with_linen(
  uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_housekeeping_checklist_with_linen(
  uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text
) TO authenticated;


-- Confirm the exact idempotency key after network uncertainty; never guess
-- from a local success modal or retry with a fresh UUID.
CREATE OR REPLACE FUNCTION public.hk_linen_inspection_status(_inspection_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public
AS $fn$
DECLARE row_record record;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  SELECT room_id,choice,result,inspected_at,performed_by_name INTO row_record
    FROM public.hk_linen_inspections WHERE id=_inspection_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'room_id',row_record.room_id,
    'choice',row_record.choice,
    'result',row_record.result,
    'inspected_at',row_record.inspected_at,
    'performed_by_name',row_record.performed_by_name
  );
END $fn$;
REVOKE ALL ON FUNCTION public.hk_linen_inspection_status(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hk_linen_inspection_status(uuid) TO authenticated;

-- HK-only occupancy times; no guest identity, phone or payment data.
-- Staging may lack demo_archived_at; production has it.
CREATE OR REPLACE FUNCTION public.hk_maintenance_transaction_events()
RETURNS TABLE(room_id uuid, status text, started_at timestamptz, checked_out_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  IF EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='transactions'
      AND column_name='demo_archived_at') THEN
    RETURN QUERY EXECUTE
      'SELECT t.room_id,t.status::text,t.started_at,t.checked_out_at
       FROM public.transactions t
       WHERE t.status::text = ''check_in'' AND t.started_at IS NOT NULL
         AND t.demo_archived_at IS NULL';
  ELSE
    RETURN QUERY
      SELECT t.room_id,t.status::text,t.started_at,t.checked_out_at
      FROM public.transactions t WHERE t.status::text='check_in'
        AND t.started_at IS NOT NULL;
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.hk_maintenance_transaction_events()
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hk_maintenance_transaction_events() TO authenticated;


-- Rollback (requires supervised review to preserve audit data):
-- DROP TRIGGER IF EXISTS hk_guard_ready_linen_72h ON public.rooms;
-- REVOKE EXECUTE ON FUNCTION public.complete_housekeeping_checklist_with_linen(
--   uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text) FROM authenticated;
-- Keep inspection audit rows; do not delete occupied/live financial data.
