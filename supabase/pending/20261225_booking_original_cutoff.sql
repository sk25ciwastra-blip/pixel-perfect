-- Correct original check-in cutoff; preserve existing RPC grants and PIN wrapper.
CREATE OR REPLACE FUNCTION booking_revision_private.revise(
 _transaction_id uuid, _room_id uuid, _package_id uuid, _scheduled_check_in timestamptz,
 _expected jsonb, _confirmation text, _reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
 actor uuid:=auth.uid();
 booked public.transactions%ROWTYPE;
 destination public.rooms%ROWTYPE;
 source_group text;
 target_group text;
 pkg public.packages%ROWTYPE;
 new_in timestamptz;
 new_out timestamptz;
 comparison_end timestamptz;
 new_day text;
 base_rate numeric;
 extras numeric;
 paid numeric;
 new_total numeric;
 quote jsonb;
 changed_schedule boolean;
 previous_special boolean;
 next_special boolean;
BEGIN
 IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor) THEN
   RAISE EXCEPTION 'Akses perubahan Booking ditolak';
 END IF;
 IF _transaction_id IS NULL OR _room_id IS NULL OR _package_id IS NULL OR _scheduled_check_in IS NULL THEN
   RAISE EXCEPTION 'Lengkapi jadwal, kamar dan paket';
 END IF;
 SELECT * INTO booked FROM public.transactions WHERE id=_transaction_id FOR UPDATE;
 IF NOT FOUND OR booked.status<>'booking' OR booked.started_at IS NOT NULL
   OR booked.checked_out_at IS NOT NULL OR booked.demo_archived_at IS NOT NULL THEN
   RAISE EXCEPTION 'Hanya Booking aktif yang belum Check-in dapat diubah';
 END IF;
 IF booked.scheduled_check_in IS NULL OR booked.scheduled_check_out IS NULL OR
   booked.scheduled_check_out<=booked.scheduled_check_in OR booked.scheduled_check_out<=clock_timestamp()
   OR booked.price_snapshot IS NULL OR booked.price_snapshot<=0 THEN
   RAISE EXCEPTION 'Jadwal atau tagihan Booking tidak valid; hubungi Owner';
 END IF;
 changed_schedule := _scheduled_check_in IS DISTINCT FROM booked.scheduled_check_in
    OR _package_id IS DISTINCT FROM booked.package_id;
 IF changed_schedule AND clock_timestamp()>booked.scheduled_check_in-interval '2 hours' THEN
   RAISE EXCEPTION 'Perubahan jadwal/paket maksimal 2 jam sebelum Check-in awal';
 END IF;
 IF NOT changed_schedule AND _room_id=booked.room_id THEN
   RAISE EXCEPTION 'Belum ada perubahan Booking';
 END IF;
 -- Lock physical rooms in deterministic order, as in existing Booking creation and transfers.
 PERFORM 1 FROM public.rooms r WHERE r.id IN (booked.room_id,_room_id) ORDER BY r.id FOR UPDATE;
 SELECT * INTO destination FROM public.rooms WHERE id=_room_id;
 IF NOT FOUND OR destination.active IS DISTINCT FROM true OR
    (_room_id<>booked.room_id AND destination.status<>'ready') THEN
   RAISE EXCEPTION 'Kamar tujuan harus aktif dan READY';
 END IF;
 SELECT rt.pricing_group INTO source_group FROM public.rooms r JOIN public.room_types rt ON rt.id=r.room_type_id
   WHERE r.id=booked.room_id;
 SELECT rt.pricing_group INTO target_group FROM public.room_types rt WHERE rt.id=destination.room_type_id AND rt.active;
 SELECT * INTO pkg FROM public.packages WHERE id=_package_id AND active;
 IF NOT FOUND OR source_group IS NULL OR target_group IS NULL THEN RAISE EXCEPTION 'Paket atau tipe kamar tidak aktif'; END IF;
 IF changed_schedule THEN
   SELECT t.scheduled_check_in,t.scheduled_check_out INTO new_in,new_out
     FROM public.calculate_scheduled_booking_times(_package_id,_scheduled_check_in) t;
 ELSE
   new_in:=booked.scheduled_check_in; new_out:=booked.scheduled_check_out;
 END IF;
 IF new_in IS NULL OR new_out IS NULL OR new_out<=new_in THEN RAISE EXCEPTION 'Jadwal paket tidak valid'; END IF;
 IF changed_schedule AND (new_in<date_trunc('minute',clock_timestamp()) OR new_out<=clock_timestamp()) THEN RAISE EXCEPTION 'Jadwal baru tidak boleh berada di masa lampau'; END IF;
 comparison_end:=new_out;
 IF NOT changed_schedule AND pkg.time_mode='duration' THEN
   comparison_end:=GREATEST(new_out,GREATEST(new_in,clock_timestamp())+make_interval(mins=>pkg.duration_minutes));
 END IF;
 IF EXISTS (SELECT 1 FROM public.transactions t WHERE t.id<>booked.id AND t.room_id=_room_id AND
    ((t.status='booking' AND (t.scheduled_check_in IS NULL OR t.scheduled_check_out IS NULL
       OR t.scheduled_check_out<=t.scheduled_check_in
       OR (t.scheduled_check_in<comparison_end AND t.scheduled_check_out>new_in)))
    OR (t.status='check_in' AND (NOT changed_schedule OR t.started_at IS NULL OR t.ends_at IS NULL
       OR t.ends_at<=t.started_at OR (t.started_at<comparison_end AND (t.ends_at>new_in OR t.ends_at<=clock_timestamp()))))))
    OR (destination.status='occupied' AND NOT EXISTS (SELECT 1 FROM public.transactions t WHERE t.room_id=_room_id AND t.status='check_in'))
 THEN RAISE EXCEPTION 'Kamar bentrok dengan Booking atau hunian aktif'; END IF;
 -- Existing charge/refund rows are not reinterpreted or silently removed.
 IF EXISTS (SELECT 1 FROM public.finance_charge_events WHERE transaction_id=booked.id)
    OR EXISTS (SELECT 1 FROM public.finance_refunds WHERE transaction_id=booked.id) THEN
   RAISE EXCEPTION 'Booking memiliki riwayat biaya/refund khusus; perlu penanganan Owner terpisah';
 END IF;
 SELECT coalesce(sum(p.amount),0) INTO paid FROM public.payments p WHERE p.transaction_id=booked.id;
 extras:=coalesce(booked.extra_guest_charge,0);
 IF paid<0 OR paid>booked.price_snapshot OR extras<0 OR extras>booked.price_snapshot
   OR (booked.minimum_dp_amount_snapshot IS NOT NULL AND paid<booked.minimum_dp_amount_snapshot) THEN
   RAISE EXCEPTION 'Pembayaran Booking tidak konsisten; hubungi Owner';
 END IF;
 new_day:=CASE WHEN NOT changed_schedule AND target_group=source_group THEN booked.day_mode
   ELSE public.get_operational_day_mode((new_in AT TIME ZONE 'Asia/Jakarta')::date) END;
 IF new_day NOT IN ('weekday','weekend') OR new_day IS NULL THEN RAISE EXCEPTION 'Kategori tarif tidak valid'; END IF;
 previous_special:=booked.scheduled_check_in>=timestamptz '2026-12-31 00:00:00+07' AND booked.scheduled_check_in<timestamptz '2027-01-01 05:00:00+07';
 next_special:=new_in>=timestamptz '2026-12-31 00:00:00+07' AND new_in<timestamptz '2027-01-01 05:00:00+07';
 IF _package_id=booked.package_id AND target_group=source_group
    AND new_day=booked.day_mode AND previous_special=next_special THEN
   -- Same package, price class and tariff season: keep the agreed room price.
   base_rate:=booked.price_snapshot-extras;
 ELSE
   SELECT reservation_offer_private.year_end_room_price(pkg.duration_minutes,target_group,new_in,
      CASE new_day WHEN 'weekday' THEN p.weekday_price ELSE p.weekend_price END)
      INTO base_rate FROM public.package_room_type_prices p
      WHERE p.package_id=_package_id AND p.pricing_group=target_group FOR SHARE OF p;
 END IF;
 IF base_rate IS NULL OR base_rate<=0 THEN RAISE EXCEPTION 'Tarif resmi tidak ditemukan'; END IF;
 new_total:=GREATEST(base_rate+extras,paid,
   CASE WHEN paid>=booked.price_snapshot THEN booked.price_snapshot ELSE 0 END);
 quote:=jsonb_build_object(
  'transaction_number',booked.transaction_number,'room_id',_room_id,'package_id',_package_id,
  'check_in',new_in,'check_out',new_out,'day_mode',new_day,
  'old_total',booked.price_snapshot,'tariff',base_rate+extras,'extra_guest_charge',extras,
  'paid',paid,'new_total',new_total,'remaining',new_total-paid,'administration_fee',0,
  'before_room_id',booked.room_id,'before_package_id',booked.package_id,
  'before_check_in',booked.scheduled_check_in,'before_check_out',booked.scheduled_check_out,
  'version',booked.updated_at);
 IF _expected IS NULL THEN RETURN quote; END IF;
 IF _expected IS DISTINCT FROM quote THEN RAISE EXCEPTION 'Data atau tarif telah berubah. Hitung ulang sebelum menyimpan'; END IF;
 IF _confirmation IS DISTINCT FROM booked.transaction_number OR _reason IS NULL
    OR length(btrim(_reason)) NOT BETWEEN 10 AND 500 THEN
   RAISE EXCEPTION 'Konfirmasi nomor transaksi dan alasan 10–500 karakter wajib diisi';
 END IF;
 UPDATE public.transactions SET room_id=_room_id,package_id=_package_id,
   scheduled_check_in=new_in,scheduled_check_out=new_out,day_mode=new_day,
   price_snapshot=new_total,base_price_snapshot=new_total-extras
 WHERE id=booked.id AND status='booking';
 IF NOT FOUND THEN RAISE EXCEPTION 'Booking telah berubah'; END IF;
 INSERT INTO public.booking_owner_events(transaction_id,action,performed_by,confirmed_number,reason,prior_status,
  before_check_in,before_check_out,after_check_in,after_check_out,original_price_snapshot,received_amount_snapshot)
 VALUES(booked.id,'reschedule',actor,booked.transaction_number,btrim(_reason),booked.status,
  booked.scheduled_check_in,booked.scheduled_check_out,new_in,new_out,booked.price_snapshot,paid);
 INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
 VALUES(actor,'booking_revised','transaction',booked.id,(quote||jsonb_build_object('reason',btrim(_reason)))::text);
 -- No payment, refund, commission, cash-session or housekeeping writes.
 RETURN quote;
END
$fn$;
CREATE OR REPLACE FUNCTION booking_revision_private.revise_owner(
 _transaction_id uuid, _room_id uuid, _package_id uuid, _scheduled_check_in timestamptz,
 _expected jsonb, _confirmation text, _reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
 actor uuid:=b25_owner_checkout_private.require_owner();
 booked public.transactions%ROWTYPE;
 destination public.rooms%ROWTYPE;
 source_group text;
 target_group text;
 pkg public.packages%ROWTYPE;
 new_in timestamptz;
 new_out timestamptz;
 comparison_end timestamptz;
 new_day text;
 base_rate numeric;
 extras numeric;
 paid numeric;
 new_total numeric;
 quote jsonb;
 changed_schedule boolean;
 previous_special boolean;
 next_special boolean;
BEGIN
 IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor) THEN
   RAISE EXCEPTION 'Akses perubahan Booking ditolak';
 END IF;
 IF _transaction_id IS NULL OR _room_id IS NULL OR _package_id IS NULL OR _scheduled_check_in IS NULL THEN
   RAISE EXCEPTION 'Lengkapi jadwal, kamar dan paket';
 END IF;
 SELECT * INTO booked FROM public.transactions WHERE id=_transaction_id FOR UPDATE;
 IF NOT FOUND OR booked.status<>'booking' OR booked.started_at IS NOT NULL
   OR booked.checked_out_at IS NOT NULL OR booked.demo_archived_at IS NOT NULL THEN
   RAISE EXCEPTION 'Hanya Booking aktif yang belum Check-in dapat diubah';
 END IF;
 IF booked.scheduled_check_in IS NULL OR booked.scheduled_check_out IS NULL OR
   booked.scheduled_check_out<=booked.scheduled_check_in OR booked.scheduled_check_out<=clock_timestamp()
   OR booked.price_snapshot IS NULL OR booked.price_snapshot<=0 THEN
   RAISE EXCEPTION 'Jadwal atau tagihan Booking tidak valid; hubungi Owner';
 END IF;
 changed_schedule := _scheduled_check_in IS DISTINCT FROM booked.scheduled_check_in
    OR _package_id IS DISTINCT FROM booked.package_id;
 -- Owner-only path; PIN checked by public wrapper before any write.
 IF NOT changed_schedule AND _room_id=booked.room_id THEN
   RAISE EXCEPTION 'Belum ada perubahan Booking';
 END IF;
 -- Lock physical rooms in deterministic order, as in existing Booking creation and transfers.
 PERFORM 1 FROM public.rooms r WHERE r.id IN (booked.room_id,_room_id) ORDER BY r.id FOR UPDATE;
 SELECT * INTO destination FROM public.rooms WHERE id=_room_id;
 IF NOT FOUND OR destination.active IS DISTINCT FROM true OR
    (_room_id<>booked.room_id AND destination.status<>'ready') THEN
   RAISE EXCEPTION 'Kamar tujuan harus aktif dan READY';
 END IF;
 SELECT rt.pricing_group INTO source_group FROM public.rooms r JOIN public.room_types rt ON rt.id=r.room_type_id
   WHERE r.id=booked.room_id;
 SELECT rt.pricing_group INTO target_group FROM public.room_types rt WHERE rt.id=destination.room_type_id AND rt.active;
 SELECT * INTO pkg FROM public.packages WHERE id=_package_id AND active;
 IF NOT FOUND OR source_group IS NULL OR target_group IS NULL THEN RAISE EXCEPTION 'Paket atau tipe kamar tidak aktif'; END IF;
 IF changed_schedule THEN
   SELECT t.scheduled_check_in,t.scheduled_check_out INTO new_in,new_out
     FROM public.calculate_scheduled_booking_times(_package_id,_scheduled_check_in) t;
 ELSE
   new_in:=booked.scheduled_check_in; new_out:=booked.scheduled_check_out;
 END IF;
 IF new_in IS NULL OR new_out IS NULL OR new_out<=new_in OR (changed_schedule AND new_out<=clock_timestamp()) THEN RAISE EXCEPTION 'Jadwal paket tidak valid'; END IF;
 IF changed_schedule AND (new_in<date_trunc('minute',clock_timestamp()) OR new_out<=clock_timestamp()) THEN RAISE EXCEPTION 'Jadwal baru tidak boleh berada di masa lampau'; END IF;
 comparison_end:=new_out;
 IF NOT changed_schedule AND pkg.time_mode='duration' THEN
   comparison_end:=GREATEST(new_out,GREATEST(new_in,clock_timestamp())+make_interval(mins=>pkg.duration_minutes));
 END IF;
 IF EXISTS (SELECT 1 FROM public.transactions t WHERE t.id<>booked.id AND t.room_id=_room_id AND
    ((t.status='booking' AND (t.scheduled_check_in IS NULL OR t.scheduled_check_out IS NULL
       OR t.scheduled_check_out<=t.scheduled_check_in
       OR (t.scheduled_check_in<comparison_end AND t.scheduled_check_out>new_in)))
    OR (t.status='check_in' AND (NOT changed_schedule OR t.started_at IS NULL OR t.ends_at IS NULL
       OR t.ends_at<=t.started_at OR (t.started_at<comparison_end AND (t.ends_at>new_in OR t.ends_at<=clock_timestamp()))))))
    OR (destination.status='occupied' AND NOT EXISTS (SELECT 1 FROM public.transactions t WHERE t.room_id=_room_id AND t.status='check_in'))
 THEN RAISE EXCEPTION 'Kamar bentrok dengan Booking atau hunian aktif'; END IF;
 -- Existing charge/refund rows are not reinterpreted or silently removed.
 IF EXISTS (SELECT 1 FROM public.finance_charge_events WHERE transaction_id=booked.id)
    OR EXISTS (SELECT 1 FROM public.finance_refunds WHERE transaction_id=booked.id) THEN
   RAISE EXCEPTION 'Booking memiliki riwayat biaya/refund khusus; perlu penanganan Owner terpisah';
 END IF;
 SELECT coalesce(sum(p.amount),0) INTO paid FROM public.payments p WHERE p.transaction_id=booked.id;
 extras:=coalesce(booked.extra_guest_charge,0);
 IF paid<0 OR paid>booked.price_snapshot OR extras<0 OR extras>booked.price_snapshot
   OR (booked.minimum_dp_amount_snapshot IS NOT NULL AND paid<booked.minimum_dp_amount_snapshot) THEN
   RAISE EXCEPTION 'Pembayaran Booking tidak konsisten; hubungi Owner';
 END IF;
 new_day:=CASE WHEN NOT changed_schedule AND target_group=source_group THEN booked.day_mode
   ELSE public.get_operational_day_mode((new_in AT TIME ZONE 'Asia/Jakarta')::date) END;
 IF new_day NOT IN ('weekday','weekend') OR new_day IS NULL THEN RAISE EXCEPTION 'Kategori tarif tidak valid'; END IF;
 previous_special:=booked.scheduled_check_in>=timestamptz '2026-12-31 00:00:00+07' AND booked.scheduled_check_in<timestamptz '2027-01-01 05:00:00+07';
 next_special:=new_in>=timestamptz '2026-12-31 00:00:00+07' AND new_in<timestamptz '2027-01-01 05:00:00+07';
 IF _package_id=booked.package_id AND target_group=source_group
    AND new_day=booked.day_mode AND previous_special=next_special THEN
   -- Same package, price class and tariff season: keep the agreed room price.
   base_rate:=booked.price_snapshot-extras;
 ELSE
   SELECT reservation_offer_private.year_end_room_price(pkg.duration_minutes,target_group,new_in,
      CASE new_day WHEN 'weekday' THEN p.weekday_price ELSE p.weekend_price END)
      INTO base_rate FROM public.package_room_type_prices p
      WHERE p.package_id=_package_id AND p.pricing_group=target_group FOR SHARE OF p;
 END IF;
 IF base_rate IS NULL OR base_rate<=0 THEN RAISE EXCEPTION 'Tarif resmi tidak ditemukan'; END IF;
 new_total:=GREATEST(base_rate+extras,paid,
   CASE WHEN paid>=booked.price_snapshot THEN booked.price_snapshot ELSE 0 END);
 quote:=jsonb_build_object(
  'transaction_number',booked.transaction_number,'room_id',_room_id,'package_id',_package_id,
  'check_in',new_in,'check_out',new_out,'day_mode',new_day,
  'old_total',booked.price_snapshot,'tariff',base_rate+extras,'extra_guest_charge',extras,
  'paid',paid,'new_total',new_total,'remaining',new_total-paid,'administration_fee',0,
  'before_room_id',booked.room_id,'before_package_id',booked.package_id,
  'before_check_in',booked.scheduled_check_in,'before_check_out',booked.scheduled_check_out,
  'version',booked.updated_at);
 IF _expected IS NULL THEN RETURN quote; END IF;
 IF _expected IS DISTINCT FROM quote THEN RAISE EXCEPTION 'Data atau tarif telah berubah. Hitung ulang sebelum menyimpan'; END IF;
 IF _confirmation IS DISTINCT FROM booked.transaction_number OR _reason IS NULL
    OR length(btrim(_reason)) NOT BETWEEN 10 AND 500 THEN
   RAISE EXCEPTION 'Konfirmasi nomor transaksi dan alasan 10–500 karakter wajib diisi';
 END IF;
 UPDATE public.transactions SET room_id=_room_id,package_id=_package_id,
   scheduled_check_in=new_in,scheduled_check_out=new_out,day_mode=new_day,
   price_snapshot=new_total,base_price_snapshot=new_total-extras
 WHERE id=booked.id AND status='booking';
 IF NOT FOUND THEN RAISE EXCEPTION 'Booking telah berubah'; END IF;
 INSERT INTO public.booking_owner_events(transaction_id,action,performed_by,confirmed_number,reason,prior_status,
  before_check_in,before_check_out,after_check_in,after_check_out,original_price_snapshot,received_amount_snapshot)
 VALUES(booked.id,'reschedule',actor,booked.transaction_number,btrim(_reason),booked.status,
  booked.scheduled_check_in,booked.scheduled_check_out,new_in,new_out,booked.price_snapshot,paid);
 INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
 VALUES(actor,'owner_booking_revision_override','transaction',booked.id,(quote||jsonb_build_object('reason',btrim(_reason)))::text);
 -- No payment, refund, commission, cash-session or housekeeping writes.
 RETURN quote;
END
$fn$;
