-- Smart WhatsApp templates — 29 December 2026. Supersedes unapplied 20261126 Overtime migration.
-- PENDING ONLY. DO NOT APPLY TO CLOUD WITHOUT SPECIFIC OWNER APPROVAL.
-- Adds Overtime + Thank-you, new data tokens; never seeds active versions. No schedule jobs, WA sending,
-- price calculation, charge events, refunds, or other finance writes.
-- Preflight pinned to the verified LIVE definitions on 29 December 2026.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $preflight$
DECLARE
  definition text;
  save_body text;
  read_body text;
BEGIN
  IF pg_catalog.to_regclass('public.whatsapp_template_versions') IS NULL
     OR pg_catalog.to_regclass('public.whatsapp_template_audit') IS NULL
     OR pg_catalog.to_regprocedure('public.owner_save_whatsapp_reminder_template(text,text)') IS NULL
     OR pg_catalog.to_regprocedure('public.read_active_whatsapp_reminder_template(text)') IS NULL
     OR pg_catalog.to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
     OR pg_catalog.to_regprocedure('public.finance_training_current_user_is_restricted()') IS NULL
  THEN
    RAISE EXCEPTION 'STOP: required existing WhatsApp or role/training schema missing';
  END IF;
  SELECT pg_catalog.pg_get_constraintdef(oid) INTO definition
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.whatsapp_template_versions'::regclass
      AND conname = 'whatsapp_template_versions_kind_check';
  IF definition IS NULL
    OR definition NOT LIKE '%PENAWARAN_RESERVASI%'
    OR definition NOT LIKE '%KONFIRMASI_BOOKING%'
    OR definition NOT LIKE '%KONFIRMASI_PEMBAYARAN%'
    OR definition NOT LIKE '%PENGINGAT_BOOKING_30_MENIT%'
    OR definition NOT LIKE '%PENGINGAT_WAKTU_HABIS%'
    OR definition LIKE '%UCAPAN_TERIMA_KASIH%'
  THEN RAISE EXCEPTION 'STOP: unexpected template-kind constraint; independently review LIVE'; END IF;
  SELECT pg_catalog.pg_get_functiondef('public.owner_save_whatsapp_reminder_template(text,text)'::regprocedure)
    INTO save_body;
  SELECT pg_catalog.pg_get_functiondef('public.read_active_whatsapp_reminder_template(text)'::regprocedure)
    INTO read_body;
  -- The exact function bodies match the audited repository baseline. Any drift must stop.
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.owner_save_whatsapp_reminder_template(text,text)'::regprocedure) IS DISTINCT FROM '29e4c4eb3eda9957d632cccc536fced2'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.read_active_whatsapp_reminder_template(text)'::regprocedure) IS DISTINCT FROM 'a94c71c4a716ce156d697b4771796fd6'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.owner_save_whatsapp_template(text,text)'::regprocedure) IS DISTINCT FROM 'ffbcfcd4852a5acc926a8e6d677894e1'
  THEN RAISE EXCEPTION 'STOP: baseline function source changed; re-audit before activation'; END IF;
  IF save_body NOT LIKE '%PENGINGAT_WAKTU_HABIS%'
    OR save_body NOT LIKE '%pg_advisory_xact_lock%'
    OR save_body NOT LIKE '%whatsapp_template_audit%'
    OR save_body LIKE '%UCAPAN_TERIMA_KASIH%'
    OR read_body NOT LIKE '%finance_training_current_user_is_restricted%'
    OR read_body NOT LIKE '%emp.position::text=''receptionist''%'
    OR read_body LIKE '%UCAPAN_TERIMA_KASIH%'
  THEN RAISE EXCEPTION 'STOP: existing reminder RPCs differ; audit first'; END IF;
END
$preflight$;

-- Extend only the Booking token whitelist in the existing Owner save function.
-- Preserve all other existing logic and grants; stop on unexpected source.
DO $booking$
DECLARE
  original text;
  needle constant text := '''TOTAL_TAGIHAN'',''DP_DITERIMA'',''SISA_TAGIHAN'',''STATUS_PEMBAYARAN''';
  replacement constant text := '''TOTAL_TAGIHAN'',''DP_DITERIMA'',''TOTAL_DIBAYAR_BERSIH'',''SISA_TAGIHAN'',''STATUS_PEMBAYARAN''';
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.owner_save_whatsapp_template(text,text)'::regprocedure) INTO original;
  IF original IS NULL OR original NOT LIKE '%whatsapp_template_audit%'
     OR original NOT LIKE '%pg_advisory_xact_lock%' OR original NOT LIKE '%has_role%'
     OR (length(original)-length(replace(original,needle,'')))/length(needle) <> 1
  THEN RAISE EXCEPTION 'STOP: Booking save whitelist differs; review LIVE'; END IF;
  EXECUTE replace(original,needle,replacement);
END
$booking$;

-- Append new kind: never delete or replace any historical template rows.
ALTER TABLE public.whatsapp_template_versions
  DROP CONSTRAINT whatsapp_template_versions_kind_check;
ALTER TABLE public.whatsapp_template_versions
  ADD CONSTRAINT whatsapp_template_versions_kind_check CHECK (kind IN (
    'PENAWARAN_RESERVASI','KONFIRMASI_BOOKING','KONFIRMASI_PEMBAYARAN',
    'PENGINGAT_BOOKING_30_MENIT','PENGINGAT_WAKTU_HABIS',
    'PEMBERITAHUAN_OVERTIME','UCAPAN_TERIMA_KASIH'
  ));

-- Preserve owner-only audited writes and every existing validation guard.
CREATE OR REPLACE FUNCTION public.owner_save_whatsapp_reminder_template(_kind text,_body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $save$
DECLARE
  actor uuid := auth.uid();
  allowed text[];
  token text;
  remaining text;
  next_revision integer;
  previous_id uuid;
  new_id uuid;
BEGIN
  IF actor IS NULL OR NOT public.has_role(actor,'owner'::public.app_role) THEN
    RAISE EXCEPTION 'Hanya Owner boleh menyimpan pengingat WhatsApp' USING ERRCODE='42501';
  END IF;
  IF _kind NOT IN (
    'PENGINGAT_BOOKING_30_MENIT','PENGINGAT_WAKTU_HABIS','PEMBERITAHUAN_OVERTIME','UCAPAN_TERIMA_KASIH'
  ) OR _kind IS NULL THEN
    RAISE EXCEPTION 'Jenis pengingat tidak diizinkan';
  END IF;
  IF _body IS NULL OR length(btrim(_body))=0 OR length(_body)>4000 OR
    replace(_body,chr(10),'') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Teks pengingat tidak valid';
  END IF;
  allowed := CASE _kind
    WHEN 'PENGINGAT_BOOKING_30_MENIT' THEN ARRAY[
      'NAMA_TAMU','NOMOR_TRANSAKSI','TIPE_KAMAR','NOMOR_KAMAR','CHECKIN_WIB']
    WHEN 'PENGINGAT_WAKTU_HABIS' THEN ARRAY['NAMA_TAMU','NOMOR_TRANSAKSI','NOMOR_KAMAR','BATAS_CHECKOUT_WIB','BATAS_TOLERANSI_WIB']
    WHEN 'PEMBERITAHUAN_OVERTIME' THEN ARRAY['NAMA_TAMU','NOMOR_TRANSAKSI','NOMOR_KAMAR','BATAS_CHECKOUT_WIB','DURASI_OVERTIME','BIAYA_OVERTIME']
    ELSE ARRAY['NAMA_TAMU','NOMOR_TRANSAKSI','NOMOR_KAMAR']
  END;
  remaining := regexp_replace(_body,'\[[A-Z][A-Z0-9_]*\]','','g');
  IF remaining ~ '[\[\]]' OR NOT (_body ~ '\[[A-Z][A-Z0-9_]*\]') THEN
    RAISE EXCEPTION 'Variabel pengingat tidak valid';
  END IF;
  FOR token IN
    SELECT hit[1] FROM regexp_matches(_body,'\[([A-Z][A-Z0-9_]*)\]','g') AS hits(hit)
  LOOP
    IF NOT (token=ANY(allowed)) THEN RAISE EXCEPTION 'Variabel tidak diizinkan'; END IF;
  END LOOP;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('whatsapp_template:'||_kind,0)
  );
  SELECT coalesce(max(revision),0)+1 INTO next_revision
    FROM public.whatsapp_template_versions WHERE kind=_kind;
  SELECT id INTO previous_id FROM public.whatsapp_template_versions
    WHERE kind=_kind AND status='ACTIVE' FOR UPDATE;
  IF previous_id IS NOT NULL THEN
    UPDATE public.whatsapp_template_versions SET status='SUPERSEDED' WHERE id=previous_id;
    INSERT INTO public.whatsapp_template_audit(version_id,kind,action,actor_id)
    VALUES(previous_id,_kind,'SUPERSEDE',actor);
  END IF;
  INSERT INTO public.whatsapp_template_versions(kind,revision,body,status,created_by)
  VALUES(_kind,next_revision,_body,'ACTIVE',actor) RETURNING id INTO new_id;
  INSERT INTO public.whatsapp_template_audit(version_id,kind,action,actor_id)
  VALUES(new_id,_kind,'CREATE',actor);
  RETURN new_id;
END;
$save$;

-- Owner or active, non-training receptionist can ONLY read an ACTIVE text.
CREATE OR REPLACE FUNCTION public.read_active_whatsapp_reminder_template(_kind text)
RETURNS TABLE(kind text,revision integer,body text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $read$
DECLARE
  actor uuid:=auth.uid();
  active_staff boolean;
  restricted boolean:=true;
BEGIN
  IF actor IS NULL OR _kind IS NULL
    OR _kind NOT IN (
      'PENGINGAT_BOOKING_30_MENIT','PENGINGAT_WAKTU_HABIS','PEMBERITAHUAN_OVERTIME','UCAPAN_TERIMA_KASIH'
    ) THEN
    RAISE EXCEPTION 'Akses pengingat ditolak' USING ERRCODE='42501';
  END IF;
  IF NOT public.has_role(actor,'owner'::public.app_role) THEN
    SELECT EXISTS(
      SELECT 1 FROM public.user_roles roles
      JOIN public.employees emp ON emp.user_id=roles.user_id
      WHERE roles.user_id=actor AND roles.role='employee'::public.app_role
        AND emp.active=true AND emp.position::text='receptionist'
    ) INTO active_staff;
    IF NOT active_staff THEN RAISE EXCEPTION 'Akses pengingat ditolak' USING ERRCODE='42501'; END IF;
    IF pg_catalog.to_regprocedure('public.finance_training_current_user_is_restricted()') IS NULL THEN
      RAISE EXCEPTION 'Pengaman Training belum tersedia' USING ERRCODE='42501';
    END IF;
    EXECUTE 'SELECT public.finance_training_current_user_is_restricted()' INTO restricted;
    IF restricted IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Pengingat dibatasi selama Training' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN QUERY SELECT t.kind,t.revision,t.body FROM public.whatsapp_template_versions t
    WHERE t.kind=_kind AND t.status='ACTIVE' ORDER BY t.revision DESC LIMIT 1;
END;
$read$;

-- Keep grants restricted; no anon, no table writes, no new privileges.
REVOKE ALL ON FUNCTION public.owner_save_whatsapp_reminder_template(text,text)
  FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.read_active_whatsapp_reminder_template(text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.owner_save_whatsapp_reminder_template(text,text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.read_active_whatsapp_reminder_template(text)
  TO authenticated;

COMMIT;

-- RELEASE GATE (not performed by this file):
-- 1. Independently re-check LIVE definitions and backup/rollback strategy.
-- 2. Run isolated role tests: anon/HK/Training deny, Receptionist read only,
--    Owner save version+audiTrail and concurrent updates, existing kinds parity.
-- 3. Owner explicitly approves APPLY TO CLOUD separately from GitHub merge.
-- 4. Owner explicitly saves all revised drafts via Settings; no seed/auto-activate.
-- 5. UAT manual message at exactly 15-min boundary, check-out/extension effects.
