\set ON_ERROR_STOP on
-- ONLY on a synthetic PostgreSQL CI service. No production connection.
\i scripts/whatsapp-overtime-rehearsal-bootstrap.sql

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.owner_save_whatsapp_template('PENAWARAN_RESERVASI','Penawaran [NAMA_TAMU]');
SELECT public.owner_save_whatsapp_template('KONFIRMASI_BOOKING','Booking [DP_DITERIMA]');
SELECT public.owner_save_whatsapp_template('KONFIRMASI_PEMBAYARAN','Bayar [TOTAL_DIBAYAR_BERSIH]');
SELECT public.owner_save_whatsapp_reminder_template('PENGINGAT_BOOKING_30_MENIT','Booking [CHECKIN_WIB]');
SELECT public.owner_save_whatsapp_reminder_template('PENGINGAT_WAKTU_HABIS','Habis [BATAS_CHECKOUT_WIB]');
RESET ROLE;
CREATE TEMP TABLE before_versions AS TABLE public.whatsapp_template_versions;
CREATE TEMP TABLE before_audit AS TABLE public.whatsapp_template_audit;

\i supabase/pending/20261229_smart_whatsapp_templates_REVIEW_ONLY.sql

DO $$
BEGIN
  IF EXISTS (SELECT * FROM before_versions EXCEPT SELECT * FROM public.whatsapp_template_versions)
     OR EXISTS (SELECT * FROM public.whatsapp_template_versions EXCEPT SELECT * FROM before_versions)
     OR EXISTS (SELECT * FROM before_audit EXCEPT SELECT * FROM public.whatsapp_template_audit)
     OR EXISTS (SELECT * FROM public.whatsapp_template_audit EXCEPT SELECT * FROM before_audit)
  THEN RAISE EXCEPTION 'FAIL: migration changed existing versions/audit or seeded templates'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT set_config('request.jwt.claim.training','none',false);
SELECT public.owner_save_whatsapp_template('KONFIRMASI_BOOKING','Dibayar [TOTAL_DIBAYAR_BERSIH] [DP_DITERIMA]');
SELECT public.owner_save_whatsapp_reminder_template('PENGINGAT_WAKTU_HABIS','Toleransi [BATAS_TOLERANSI_WIB]');
SELECT public.owner_save_whatsapp_reminder_template('PEMBERITAHUAN_OVERTIME','Overtime [DURASI_OVERTIME] [BIAYA_OVERTIME]');
SELECT public.owner_save_whatsapp_reminder_template('UCAPAN_TERIMA_KASIH','Hatur nuhun [NAMA_TAMU] [NOMOR_TRANSAKSI]');
SELECT public.owner_save_whatsapp_reminder_template('UCAPAN_TERIMA_KASIH','Hatur nuhun [NAMA_TAMU] kamar [NOMOR_KAMAR]');
DO $$
DECLARE k text; n int;
BEGIN
  FOREACH k IN ARRAY ARRAY['PENGINGAT_WAKTU_HABIS','PEMBERITAHUAN_OVERTIME','UCAPAN_TERIMA_KASIH'] LOOP
    SELECT count(*) INTO n FROM public.read_active_whatsapp_reminder_template(k);
    IF n<>1 THEN RAISE EXCEPTION 'FAIL: Owner missing active template %',k; END IF;
    BEGIN
      PERFORM public.owner_save_whatsapp_reminder_template(k,'Tidak valid [UNAPPROVED]');
      RAISE EXCEPTION 'FAIL: invalid token accepted';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM='FAIL: invalid token accepted' THEN RAISE; END IF;
    END;
  END LOOP;
  IF (SELECT revision FROM public.read_active_whatsapp_reminder_template('UCAPAN_TERIMA_KASIH'))<>2
    OR (SELECT count(*) FROM public.whatsapp_template_audit WHERE kind='UCAPAN_TERIMA_KASIH')<>3
    OR (SELECT revision FROM public.read_active_whatsapp_template('KONFIRMASI_BOOKING'))<>2
  THEN RAISE EXCEPTION 'FAIL: wrong version/audit history'; END IF;
  IF (SELECT body FROM public.read_active_whatsapp_template('PENAWARAN_RESERVASI'))<>'Penawaran [NAMA_TAMU]'
    OR (SELECT body FROM public.read_active_whatsapp_template('KONFIRMASI_PEMBAYARAN'))<>'Bayar [TOTAL_DIBAYAR_BERSIH]'
    OR (SELECT body FROM public.read_active_whatsapp_reminder_template('PENGINGAT_BOOKING_30_MENIT'))<>'Booking [CHECKIN_WIB]'
  THEN RAISE EXCEPTION 'FAIL: legacy templates changed'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$
DECLARE k text;
BEGIN
  FOREACH k IN ARRAY ARRAY['PENGINGAT_WAKTU_HABIS','PEMBERITAHUAN_OVERTIME','UCAPAN_TERIMA_KASIH'] LOOP
    IF (SELECT count(*) FROM public.read_active_whatsapp_reminder_template(k))<>1 THEN
      RAISE EXCEPTION 'FAIL: receptionist cannot read %',k;
    END IF;
    BEGIN
      PERFORM public.owner_save_whatsapp_reminder_template(k,'Try [NAMA_TAMU]');
      RAISE EXCEPTION 'FAIL: receptionist write';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  IF (SELECT count(*) FROM public.whatsapp_template_versions)<>0 OR
     (SELECT count(*) FROM public.whatsapp_template_audit)<>0 THEN
    RAISE EXCEPTION 'FAIL: receptionist can see version/audit history';
  END IF;
  BEGIN
    PERFORM public.owner_save_whatsapp_template('KONFIRMASI_BOOKING','[TOTAL_DIBAYAR_BERSIH]');
    RAISE EXCEPTION 'FAIL: receptionist booking write';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claim.training','restricted',false);
DO $$
DECLARE k text;
BEGIN
  FOREACH k IN ARRAY ARRAY['PENGINGAT_WAKTU_HABIS','PEMBERITAHUAN_OVERTIME','UCAPAN_TERIMA_KASIH'] LOOP
    BEGIN
      PERFORM public.read_active_whatsapp_reminder_template(k);
      RAISE EXCEPTION 'FAIL: training reads %',k;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.training','none',false);
-- Exercise every unauthorised role, including supervisor as per current policy.
DO $$
DECLARE p public.employee_position; k text;
BEGIN
  FOREACH p IN ARRAY ARRAY['housekeeping','supervisor','inspector','investor']::public.employee_position[] LOOP
    UPDATE public.employees SET position=p WHERE user_id='10000000-0000-0000-0000-000000000002';
    SET LOCAL ROLE authenticated;
    FOREACH k IN ARRAY ARRAY['PEMBERITAHUAN_OVERTIME','UCAPAN_TERIMA_KASIH'] LOOP
      BEGIN
        PERFORM public.read_active_whatsapp_reminder_template(k);
        RAISE EXCEPTION 'FAIL: restricted position % reads %',p,k;
      EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    END LOOP;
    RESET ROLE;
  END LOOP;
END $$;
UPDATE public.employees SET position='receptionist',active=false WHERE user_id='10000000-0000-0000-0000-000000000002';
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.read_active_whatsapp_reminder_template('UCAPAN_TERIMA_KASIH');
    RAISE EXCEPTION 'FAIL: inactive receptionist';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM public.read_active_whatsapp_reminder_template('UCAPAN_TERIMA_KASIH');
    RAISE EXCEPTION 'FAIL: anonymous read';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.owner_save_whatsapp_reminder_template('UCAPAN_TERIMA_KASIH','Try [NAMA_TAMU]');
    RAISE EXCEPTION 'FAIL: anonymous write';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT 'PASS: Smart WhatsApp isolated migration preserves history; Owner versioning and role gates';
