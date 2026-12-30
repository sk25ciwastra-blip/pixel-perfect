-- ROLLBACK 0052 (tarif khusus sampai 1 Jan 2027 23.59 WIB + Overtime Rp70.000).
-- JANGAN dijalankan tanpa persetujuan khusus Owner. Hanya lewat migrasi resmi baru, satu transaksi.
-- Berisi definisi LIVE persis tujuh fungsi sebelum 0052 (diambil 30 Des 2026 15:05 UTC).
-- Ini bukan pemulihan backup dan tidak mengubah data. Menolak bila fungsi sudah berubah lagi
-- atau bila tarif baru mungkin sudah dipakai; dalam keadaan itu perbaiki dengan migrasi maju.
-- Backup Owner 29 Des 2026 20:03:11 UTC belum diuji pulih dan lebih lama dari BTRDTRX-000488:
-- JANGAN PERNAH memulihkan seluruh database.
-- Pemilik tujuh fungsi: postgres; tanpa komentar. Hak akses asli:
--   booking_revision_private.revise_owner(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text): {postgres=X/postgres} | md5 metadata LIVE e03e28eeb4ad97bd7205fc197fd9bccd
--   booking_revision_private.revise(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text): {postgres=X/postgres,authenticated=X/postgres} | md5 metadata LIVE de671ae42cf7bfbad5cf438c4fae59c2
--   public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer): {postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres} | md5 metadata LIVE a1d0bf3edea51f42d0f9745fbf1e5d9b
--   public.quote_stay_time_action(uuid,text,uuid): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} | md5 metadata LIVE 2af65a0b783b803e1c995968e72700ac
--   reservation_offer_private.year_end_room_price(integer,text,timestamp with time zone,numeric): {postgres=X/postgres} | md5 metadata LIVE 65ae0c5361bb7aa494c5b7786417a5ec
--   public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} | md5 metadata LIVE 63dc23e82bdc1844019aa4071551adc0
--   stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid): {postgres=X/postgres} | md5 metadata LIVE 55ffe1d750be632ea0c0775feb90f5f5
set local lock_timeout = '5s';
lock table public.transactions, public.stay_time_actions, public.room_transfer_events,
  public.booking_owner_events, public.reservation_offers in share row exclusive mode;
do $rollback$
declare
  item record; target regprocedure; b jsonb; a jsonb; since timestamptz;
  s0 constant timestamptz := '2026-12-31 00:00:00+07';
  s1 constant timestamptz := '2027-01-01 05:00:00+07';
  s2 constant timestamptz := '2027-01-02 00:00:00+07';
begin
  select to_timestamp(created_at/1000.0) into since from drizzle.__drizzle_migrations
    where hash='08f7dba89fb240952e325a241361977e5e5fb839aeae211d106df60700043ea2';
  if since is null then raise exception 'Rollback 0052 ditolak: 0052 tidak tercatat'; end if;
  if exists(select 1 from public.transactions t where t.created_at>=since
       and coalesce(t.scheduled_check_in,t.started_at)>=s1 and coalesce(t.scheduled_check_in,t.started_at)<s2)
  or exists(select 1 from public.reservation_offers r where r.created_at>=since
       and r.check_in_at>=s1 and r.check_in_at<s2)
  or exists(select 1 from public.booking_owner_events e where e.created_at>=since
       and ((e.before_check_in>=s1 and e.before_check_in<s2) or (e.after_check_in>=s1 and e.after_check_in<s2)))
  or exists(select 1 from public.stay_time_actions x where x.created_at>=since
       and x.deadline_before+interval '15 minutes'>=s0 and x.deadline_before<s2)
  or exists(select 1 from public.room_transfer_events m join public.transactions t on t.id=m.transaction_id
       where m.created_at>=since and coalesce(t.scheduled_check_in,t.started_at)>=s1
       and coalesce(t.scheduled_check_in,t.started_at)<s2) then
    raise exception 'Rollback 0052 ditolak: tarif baru mungkin sudah dipakai; gunakan migrasi maju';
  end if;
  -- Semua fungsi diperiksa dulu sebelum ada yang diganti.
  for item in select * from (values
    ('booking_revision_private.revise(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)','b065d90abf3a83ee669d9e58f559fbe0'),
    ('booking_revision_private.revise_owner(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)','cbac533e4892d6ed0583d709327305d5'),
    ('public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer)','96f7015fe2f0911d4d78a831f3699e8b'),
    ('public.quote_stay_time_action(uuid,text,uuid)','1e92fa95daff05d33f1c1cf563aa59a4'),
    ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','94e8f67675d972db337fe34c77063063'),
    ('reservation_offer_private.year_end_room_price(integer,text,timestamp with time zone,numeric)','37cf3ae40e6bc820bb4ce9d0de76e760'),
    ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)','886957ed5d0831da495cc881817f4c5d')
  ) as p(signature,current_hash) loop
    if (select md5(prosrc) from pg_proc where oid=to_regprocedure(item.signature)) is distinct from item.current_hash then
      raise exception 'Rollback 0052 ditolak, fungsi sudah berubah: %', item.signature;
    end if;
  end loop;
  for item in select * from (values
('booking_revision_private.revise_owner(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)','5cf1d22cf07a8822b397daf3b32df18a','{postgres=X/postgres}',$orig$CREATE OR REPLACE FUNCTION booking_revision_private.revise_owner(_transaction_id uuid, _room_id uuid, _package_id uuid, _scheduled_check_in timestamp with time zone, _expected jsonb, _confirmation text, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
$orig$),
('booking_revision_private.revise(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)','f4f5b155edff2f813fcf2b7c72ab1127','{postgres=X/postgres,authenticated=X/postgres}',$orig$CREATE OR REPLACE FUNCTION booking_revision_private.revise(_transaction_id uuid, _room_id uuid, _package_id uuid, _scheduled_check_in timestamp with time zone, _expected jsonb, _confirmation text, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
$orig$),
('public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer)','42aeee538019d33501304ef283a90cd7','{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}',$orig$CREATE OR REPLACE FUNCTION public.commit_limited_walkin(_quote_id uuid, _consent boolean, _mode text, _room_id uuid, _package_id uuid, _name text, _phone text, _address text, _payments jsonb, _day_mode text, _scheduled_check_in timestamp with time zone, _request_idempotency_key uuid, _request_fingerprint text, _session_id uuid, _guest_count integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  selected_price numeric(12,2); total_price numeric(12,2); extra_count integer; extra_charge numeric(12,2); payment_total numeric(12,2);
  selected_guest uuid; selected_transaction uuid; selected_number text; actual_started_at timestamptz; actual_ends_at timestamptz; planned_check_in timestamptz; planned_check_out timestamptz;
  computed_fingerprint text; q b25_limited_walkin.quotes; current_booking record; current_started timestamptz; current_normal_end timestamptz;
  authoritative_day_mode text; operational_date date; minimum_dp numeric(12,2); batch_row public.finance_payment_batch_idempotency; component record; payment_id uuid; created_payment_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF auth.uid() IS NULL OR coalesce(public.finance_training_is_restricted(auth.uid()),true) OR NOT coalesce(public.finance_is_booking_operator(auth.uid()),false) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
  IF _consent IS DISTINCT FROM true OR _quote_id IS NULL OR _mode IS DISTINCT FROM 'check_in' OR _scheduled_check_in IS NOT NULL THEN RAISE EXCEPTION 'Persetujuan durasi wajib diisi'; END IF;
  IF _request_idempotency_key IS NULL OR length(trim(coalesce(_request_fingerprint, ''))) = 0 THEN RAISE EXCEPTION 'Idempotency key dan fingerprint pembayaran wajib diisi'; END IF;
  IF NOT public.finance_is_booking_operator(auth.uid()) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
  IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib dipilih oleh server'; END IF;
  IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2 THEN RAISE EXCEPTION 'Pembayaran gabungan harus berisi maksimal dua metode'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid) WHERE coalesce(p.method NOT IN ('Cash', 'QRIS', 'Transfer'), true) OR p.amount IS NULL OR p.amount <= 0 OR p.amount <> trunc(p.amount) OR p.idempotency_key IS NULL) THEN RAISE EXCEPTION 'Setiap pembayaran harus memiliki metode, nominal rupiah positif, dan idempotency key'; END IF;
  IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid)) <> jsonb_array_length(_payments) THEN RAISE EXCEPTION 'Metode pembayaran harus berbeda'; END IF;
  IF (SELECT count(*) FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid)) <> (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid)) THEN RAISE EXCEPTION 'Idempotency key setiap pembayaran harus unik'; END IF;
  -- Bind idempotency to the actual payload, not only the caller-provided fingerprint.
  computed_fingerprint := md5(jsonb_build_object(
    'limited_walkin_quote_id', _quote_id, 'consent', _consent,
    'caller_fingerprint', _request_fingerprint,
    'mode', _mode, 'room_id', _room_id, 'package_id', _package_id,
    'name', _name, 'phone', _phone, 'address', _address,
    'payments', _payments, 'day_mode', _day_mode,
    'scheduled_check_in', _scheduled_check_in,
    'session_id', _session_id, 'guest_count', _guest_count
  )::text);
  INSERT INTO public.finance_payment_batch_idempotency(request_idempotency_key, operation, request_fingerprint, created_by) VALUES (_request_idempotency_key, 'reservation', computed_fingerprint, auth.uid()) ON CONFLICT (request_idempotency_key) DO NOTHING;
  SELECT * INTO batch_row FROM public.finance_payment_batch_idempotency WHERE request_idempotency_key = _request_idempotency_key FOR UPDATE;
  IF batch_row.created_by <> auth.uid() OR batch_row.operation <> 'reservation' OR batch_row.request_fingerprint <> computed_fingerprint THEN RAISE EXCEPTION 'Fingerprint pembayaran gabungan berbeda dari retry sebelumnya'; END IF;
  IF batch_row.transaction_id IS NOT NULL THEN RETURN jsonb_build_object('transaction_id', batch_row.transaction_id, 'transaction_number', batch_row.transaction_number, 'payment_ids', batch_row.payment_ids); END IF;
  IF NOT EXISTS(SELECT 1 FROM b25_limited_walkin.config WHERE id AND enabled) THEN RAISE EXCEPTION 'Penyesuaian durasi belum aktif'; END IF;
  SELECT * INTO q FROM b25_limited_walkin.quotes WHERE id=_quote_id FOR UPDATE;
  IF NOT FOUND OR q.actor IS DISTINCT FROM auth.uid() OR q.session_id IS DISTINCT FROM _session_id OR q.room_id IS DISTINCT FROM _room_id OR q.package_id IS DISTINCT FROM _package_id OR q.guest_count IS DISTINCT FROM _guest_count OR q.consumed_transaction_id IS NOT NULL OR clock_timestamp()>=q.expires_at THEN RAISE EXCEPTION 'Penawaran durasi berubah atau kedaluwarsa; konfirmasi ulang'; END IF;
  IF _guest_count IS NULL OR _guest_count < 1 THEN RAISE EXCEPTION 'Jumlah tamu tidak valid'; END IF;
  extra_count := greatest(_guest_count - 2, 0); extra_charge := extra_count * 50000;
  SELECT coalesce(sum(p.amount), 0) INTO payment_total FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid);
  IF _mode IS NULL OR _mode NOT IN ('booking', 'check_in') THEN RAISE EXCEPTION 'Jenis transaksi tidak valid'; END IF;
  IF length(trim(coalesce(_name, ''))) NOT BETWEEN 1 AND 100 OR coalesce(_phone, '') !~ '^[0-9+]{8,16}$' OR length(coalesce(_address, '')) > 500 THEN RAISE EXCEPTION 'Data tamu tidak valid'; END IF;
  IF _mode = 'booking' AND _scheduled_check_in IS NULL THEN RAISE EXCEPTION 'Tanggal dan jam check-in wajib dipilih untuk booking'; END IF;
  IF _mode = 'booking' THEN
    SELECT t.scheduled_check_in, t.scheduled_check_out INTO planned_check_in, planned_check_out FROM public.calculate_scheduled_booking_times(_package_id, _scheduled_check_in) t;
    IF planned_check_in IS NULL OR planned_check_out IS NULL OR planned_check_out <= planned_check_in THEN RAISE EXCEPTION 'Jadwal booking tidak valid'; END IF;
    operational_date := (planned_check_in AT TIME ZONE 'Asia/Jakarta')::date;
  ELSE
    SELECT t.started_at, t.ends_at INTO actual_started_at, actual_ends_at FROM public.calculate_package_stay_times(_package_id, now()) t;
    IF actual_started_at IS NULL OR actual_ends_at IS NULL OR actual_ends_at <= actual_started_at THEN RAISE EXCEPTION 'Waktu check-in tidak valid'; END IF;
    operational_date := (actual_started_at AT TIME ZONE 'Asia/Jakarta')::date;
  END IF;
  authoritative_day_mode := public.get_operational_day_mode(operational_date);
  IF authoritative_day_mode IS NULL OR authoritative_day_mode NOT IN ('weekday', 'weekend') THEN RAISE EXCEPTION 'Jenis hari operasional tidak valid'; END IF;
  SELECT reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, CASE WHEN _mode = 'booking' THEN planned_check_in ELSE actual_started_at END, CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END) INTO selected_price FROM public.rooms r JOIN public.room_types rt ON rt.id = r.room_type_id JOIN public.packages p ON p.id = _package_id AND p.active JOIN public.package_room_type_prices pr ON pr.package_id = p.id AND pr.pricing_group = rt.pricing_group WHERE r.id = _room_id;
  IF NOT FOUND OR selected_price IS NULL THEN RAISE EXCEPTION 'Harga resmi untuk kombinasi kamar dan paket tidak tersedia'; END IF;
  total_price := selected_price + extra_charge;
  IF payment_total <= 0 OR payment_total > total_price THEN RAISE EXCEPTION 'Total pembayaran tidak boleh melebihi tagihan'; END IF;
  IF _mode = 'booking' THEN
    SELECT CASE s.minimum_dp_mode WHEN 'PERCENTAGE' THEN ceil(total_price * s.minimum_dp_value / 100) ELSE s.minimum_dp_value END INTO minimum_dp FROM public.finance_settings s WHERE s.id = true;
    IF payment_total < coalesce(minimum_dp, 0) THEN RAISE EXCEPTION 'Booking wajib memiliki DP minimum sesuai aturan Owner'; END IF;
  ELSIF payment_total <> total_price THEN RAISE EXCEPTION 'Check-in langsung harus dibayar lunas'; END IF;
  PERFORM 1 FROM public.rooms WHERE id = _room_id AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak aktif atau tidak tersedia'; END IF;
  -- Recompute after acquiring the room lock, before changing occupancy.
  -- Re-read and lock the authoritative pricing rows after the room lock.
  -- Never compare the quote with a stale pre-lock price. No price proration.
  SELECT reservation_offer_private.year_end_room_price((SELECT duration_minutes FROM public.packages WHERE id=pr.package_id), pr.pricing_group, CASE WHEN _mode = 'booking' THEN planned_check_in ELSE actual_started_at END, CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)
    INTO selected_price
    FROM public.rooms r JOIN public.room_types rt ON rt.id=r.room_type_id
    JOIN public.packages p ON p.id=_package_id AND p.active
    JOIN public.package_room_type_prices pr ON pr.package_id=p.id AND pr.pricing_group=rt.pricing_group
    WHERE r.id=_room_id
    FOR SHARE OF p,rt,pr;
  IF NOT FOUND OR selected_price IS NULL OR selected_price::text IN ('NaN','Infinity','-Infinity')
     OR selected_price<=0 OR selected_price+extra_charge IS DISTINCT FROM q.total_price
     OR selected_price+extra_charge IS DISTINCT FROM payment_total THEN
    RAISE EXCEPTION 'Jadwal atau harga berubah; konfirmasi ulang';
  END IF;
  total_price:=selected_price+extra_charge;
  SELECT t.started_at,t.ends_at INTO current_started,current_normal_end FROM public.calculate_package_stay_times(_package_id,clock_timestamp()) t;
  SELECT * INTO current_booking FROM b25_limited_walkin.next_booking(_room_id,current_started,current_normal_end);
  IF NOT FOUND OR current_booking.booking_id IS DISTINCT FROM q.booking_id OR current_booking.deadline IS DISTINCT FROM q.deadline OR current_started>=q.deadline OR clock_timestamp()>=q.expires_at OR total_price IS DISTINCT FROM q.total_price OR (current_started >= timestamptz '2026-12-31 00:00:00+07' AND current_started < timestamptz '2027-01-01 05:00:00+07') IS DISTINCT FROM (actual_started_at >= timestamptz '2026-12-31 00:00:00+07' AND actual_started_at < timestamptz '2027-01-01 05:00:00+07') OR public.get_operational_day_mode((current_started AT TIME ZONE 'Asia/Jakarta')::date) IS DISTINCT FROM authoritative_day_mode THEN RAISE EXCEPTION 'Jadwal atau harga berubah; konfirmasi ulang'; END IF;
  actual_started_at := current_started;
  actual_ends_at := q.deadline;
  IF _mode = 'booking' THEN
    IF EXISTS (SELECT 1 FROM public.transactions tr WHERE tr.room_id = _room_id AND tr.status = 'booking' AND tr.scheduled_check_in IS NOT NULL AND tr.scheduled_check_out IS NOT NULL AND tr.scheduled_check_in < planned_check_out AND tr.scheduled_check_out > planned_check_in) THEN RAISE EXCEPTION 'Jadwal kamar bentrok dengan booking lain'; END IF;
  ELSE
    UPDATE public.rooms SET status = 'occupied' WHERE id = _room_id AND status = 'ready' AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak tersedia untuk check-in'; END IF;
    IF EXISTS (SELECT 1 FROM public.transactions tr WHERE tr.room_id = _room_id AND tr.status = 'booking' AND tr.scheduled_check_in IS NOT NULL AND tr.scheduled_check_out IS NOT NULL AND tr.scheduled_check_in < actual_ends_at AND tr.scheduled_check_out > actual_started_at) THEN RAISE EXCEPTION 'Waktu check-in bentrok dengan booking terjadwal'; END IF;
  END IF;
  selected_guest := reservation_offer_private.resolve_guest(_name, _phone, _address);
  INSERT INTO public.transactions(guest_id, room_id, package_id, status, created_by, price_snapshot, guest_count, extra_guest_count, extra_guest_unit_price, extra_guest_charge, day_mode, scheduled_check_in, scheduled_check_out, started_at, ends_at)
  VALUES (selected_guest, _room_id, _package_id, _mode::public.transaction_status, auth.uid(), total_price, _guest_count, extra_count, 50000, extra_charge, authoritative_day_mode, CASE WHEN _mode = 'booking' THEN planned_check_in END, CASE WHEN _mode = 'booking' THEN planned_check_out END, CASE WHEN _mode = 'check_in' THEN actual_started_at END, CASE WHEN _mode = 'check_in' THEN actual_ends_at END)
  RETURNING id, transaction_number INTO selected_transaction, selected_number;
  FOR component IN SELECT p.method, p.amount, p.idempotency_key FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid) LOOP
    IF EXISTS (SELECT 1 FROM public.payments WHERE idempotency_key = component.idempotency_key) THEN RAISE EXCEPTION 'Idempotency key pembayaran sudah digunakan'; END IF;
    INSERT INTO public.payments(transaction_id, amount, method, kind, recorded_by, idempotency_key, cash_session_id) VALUES(selected_transaction, component.amount, component.method, CASE WHEN _mode = 'booking' THEN 'dp' ELSE 'payment' END, auth.uid(), component.idempotency_key, _session_id) RETURNING id INTO payment_id;
    created_payment_ids := array_append(created_payment_ids, payment_id);
  END LOOP;
  UPDATE b25_limited_walkin.quotes SET consumed_transaction_id=selected_transaction, consent_at=clock_timestamp(), request_key=_request_idempotency_key, committed_start=actual_started_at, actual_normal_end=current_normal_end WHERE id=_quote_id;
  UPDATE public.finance_payment_batch_idempotency SET transaction_id = selected_transaction, transaction_number = selected_number, payment_ids = to_jsonb(created_payment_ids) WHERE request_idempotency_key = _request_idempotency_key;
  RETURN jsonb_build_object('transaction_id', selected_transaction, 'transaction_number', selected_number, 'payment_ids', to_jsonb(created_payment_ids));
END;
$function$
$orig$),
('public.quote_stay_time_action(uuid,text,uuid)','4605e45f1d84ab437ba5b5d65c6c20fe','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',$orig$CREATE OR REPLACE FUNCTION public.quote_stay_time_action(_transaction_id uuid, _action text, _package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor uuid:=auth.uid();
  stay public.transactions%ROWTYPE;
  priced public.packages%ROWTYPE;
  group_name text;
  due numeric;
  next_end timestamptz;
  required_hours int;
  paid_hours int;
BEGIN
  IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
  SELECT * INTO stay FROM public.transactions WHERE id=_transaction_id;
  IF NOT FOUND OR stay.status<>'check_in' OR stay.ends_at IS NULL
    OR stay.checked_out_at IS NOT NULL
  THEN RAISE EXCEPTION 'Transaksi Check-in aktif tidak tersedia'; END IF;
  IF clock_timestamp() <= stay.ends_at + interval '15 minutes' THEN
    RAISE EXCEPTION 'Belum melewati batas toleransi 15 menit'; END IF;

  IF _action='overtime' THEN
    IF _package_id IS NOT NULL THEN RAISE EXCEPTION 'Overtime tidak memerlukan paket'; END IF;
    required_hours:=CEIL(EXTRACT(EPOCH FROM
      (clock_timestamp()-stay.ends_at-interval '15 minutes'))/3600.0)::int;
    SELECT COALESCE(sum(a.hours_billed),0) INTO paid_hours FROM public.stay_time_actions a
    WHERE a.transaction_id=_transaction_id AND a.kind='overtime'
      AND a.deadline_before=stay.ends_at;
    due:=GREATEST(required_hours-paid_hours,0)*50000;
    next_end:=stay.ends_at;
  ELSIF _action='extend' THEN
    IF _package_id IS NULL THEN RAISE EXCEPTION 'Paket Extend wajib dipilih'; END IF;
    SELECT * INTO priced FROM public.packages WHERE id=_package_id AND active
      AND time_mode IN ('duration','duration_midnight_cap') AND duration_minutes>0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket tidak aktif atau tidak mendukung Extend'; END IF;
    SELECT rt.pricing_group INTO group_name FROM public.room_types rt
      JOIN public.rooms r ON r.room_type_id=rt.id
      WHERE r.id=stay.room_id AND r.status='occupied' AND rt.active;
    SELECT CASE stay.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END
      INTO due FROM public.package_room_type_prices pr
      WHERE pr.package_id=priced.id AND pr.pricing_group=group_name;
    IF due IS NULL OR due<=0 THEN RAISE EXCEPTION 'Tarif resmi tidak tersedia'; END IF;
    next_end:=stay.ends_at+(priced.duration_minutes*interval '1 minute');
    IF priced.time_mode='duration_midnight_cap' AND next_end >
      ((date_trunc('day',stay.ends_at AT TIME ZONE 'Asia/Jakarta') + interval '1 day')
       AT TIME ZONE 'Asia/Jakarta')
    THEN RAISE EXCEPTION 'Paket Extend ini dibatasi sampai tengah malam WIB; pilih paket lain'; END IF;
    IF next_end<=clock_timestamp() THEN
      RAISE EXCEPTION 'Paket Extend terlalu singkat; pilih durasi lebih panjang'; END IF;
    IF EXISTS (SELECT 1 FROM public.transactions other
      WHERE other.room_id=stay.room_id AND other.id<>stay.id
        AND other.status='booking' AND other.scheduled_check_in<next_end
        AND other.scheduled_check_out>stay.ends_at) THEN
      RAISE EXCEPTION 'Extend bertabrakan dengan Booking berikutnya'; END IF;
  ELSE RAISE EXCEPTION 'Tindakan harus Overtime atau Extend';
  END IF;
  RETURN jsonb_build_object('action',_action,'charge',due,
    'current_deadline',stay.ends_at,'new_deadline',next_end,
    'hours_billed',CASE WHEN _action='overtime' THEN GREATEST(required_hours-paid_hours,0) ELSE 0 END);
END;
$function$
$orig$),
('reservation_offer_private.year_end_room_price(integer,text,timestamp with time zone,numeric)','bb9d0db4dc136b38c3864ecc0da6282a','{postgres=X/postgres}',$orig$CREATE OR REPLACE FUNCTION reservation_offer_private.year_end_room_price(duration_minutes integer, pricing_group text, started timestamp with time zone, regular_price numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
SELECT CASE WHEN started >= timestamptz '2026-12-31 00:00:00+07'
             AND started < timestamptz '2027-01-01 05:00:00+07'
 THEN COALESCE((SELECT CASE pricing_group WHEN 'standard' THEN v.standard WHEN 'superior' THEN v.superior WHEN 'deluxe' THEN v.deluxe END
   FROM (VALUES (120,100000,110000,120000),
     (240,120000,130000,140000),
     (360,140000,150000,160000),
     (720,340000,350000,360000),
     (1440,440000,450000,460000),
     (600,290000,300000,310000),
     (450,270000,280000,290000),
     (1380,380000,390000,400000)) AS v(minutes,standard,superior,deluxe)
   WHERE v.minutes=duration_minutes),regular_price) ELSE regular_price END
$function$
$orig$),
('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','9d0851e731a67e02d638df53d985c70f','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',$orig$CREATE OR REPLACE FUNCTION public.resolve_stay_time_action(_transaction_id uuid, _action text, _package_id uuid, _expected_charge numeric, _payments jsonb, _session_id uuid, _request_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  stay public.transactions%ROWTYPE;
  room_record public.rooms%ROWTYPE;
  package_record public.packages%ROWTYPE;
  existing public.stay_time_actions%ROWTYPE;
  selected_group text;
  paid_before numeric;
  charged_before numeric;
  refund_before numeric;
  hours_required int;
  hours_paid int;
  additional_hours int := 0;
  next_deadline timestamptz;
  due numeric;
  event_id uuid;
  payment_id uuid;
  paid_ids uuid[] := ARRAY[]::uuid[];
  component record;
  commission_mode text;
  commission_rate numeric;
  rounding_rule text;
  payment_total numeric;
BEGIN
  IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Hanya petugas Frontdesk berwenang yang dapat mencatat Overtime/Extend'; END IF;
  IF _transaction_id IS NULL OR _request_idempotency_key IS NULL
    OR _action NOT IN ('overtime','extend')
  THEN RAISE EXCEPTION 'Permintaan tindakan waktu tidak valid'; END IF;

  SELECT * INTO stay FROM public.transactions WHERE id=_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;

  -- Replay a committed action without any second charge, even after checkout.
  SELECT * INTO existing FROM public.stay_time_actions
  WHERE request_idempotency_key=_request_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF existing.transaction_id <> _transaction_id OR existing.kind <> _action
      OR existing.package_id IS DISTINCT FROM _package_id
      OR existing.charge_amount IS DISTINCT FROM _expected_charge
      OR existing.payment_request IS DISTINCT FROM _payments
      OR existing.cash_session_id IS DISTINCT FROM _session_id
      OR existing.processed_by <> actor
    THEN RAISE EXCEPTION 'Kunci permintaan sudah digunakan dengan isi berbeda'; END IF;
    RETURN jsonb_build_object('action_id',existing.id,'charge',existing.charge_amount,
      'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'replayed',true);
  END IF;

  IF stay.status <> 'check_in' OR stay.checked_out_at IS NOT NULL OR stay.ends_at IS NULL
    OR stay.day_mode NOT IN ('weekday','weekend')
  THEN RAISE EXCEPTION 'Hanya Check-in aktif dengan batas waktu dan tarif sah yang dapat diproses'; END IF;

  SELECT * INTO room_record FROM public.rooms WHERE id=stay.room_id FOR UPDATE;
  IF NOT FOUND OR room_record.status <> 'occupied' THEN
    RAISE EXCEPTION 'Status kamar berubah; periksa kembali'; END IF;

  IF clock_timestamp() <= stay.ends_at + interval '15 minutes' THEN
    RAISE EXCEPTION 'Belum melewati toleransi 15 menit'; END IF;

  -- Do not record a second fee before historical invoice is settled.
  SELECT COALESCE(sum(p.amount),0) INTO paid_before
  FROM public.payments p WHERE p.transaction_id=stay.id;
  SELECT COALESCE(sum(c.amount),0) INTO charged_before
  FROM public.finance_charge_events c WHERE c.transaction_id=stay.id
    AND c.kind IN ('extend','overtime');
  SELECT COALESCE(sum(r.amount),0) INTO refund_before
  FROM public.finance_refunds r WHERE r.transaction_id=stay.id;
  IF paid_before - refund_before <> COALESCE(stay.price_snapshot,0) + charged_before THEN
    RAISE EXCEPTION 'Tagihan sebelumnya belum lunas; periksa rincian pembayaran terlebih dahulu';
  END IF;

  IF _action='overtime' THEN
    IF _package_id IS NOT NULL THEN RAISE EXCEPTION 'Overtime tidak menggunakan paket tambahan'; END IF;
    hours_required := CEIL(EXTRACT(EPOCH FROM
       (clock_timestamp() - stay.ends_at - interval '15 minutes'))/3600.0)::integer;
    SELECT COALESCE(SUM(a.hours_billed),0) INTO hours_paid
    FROM public.stay_time_actions a WHERE a.transaction_id=stay.id
      AND a.kind='overtime' AND a.deadline_before=stay.ends_at;
    additional_hours := hours_required-hours_paid;
    IF additional_hours < 1 THEN
      RAISE EXCEPTION 'Overtime masih tercakup pembayaran sebelumnya; lanjutkan Check-out';
    END IF;
    due := additional_hours * 50000;
    next_deadline := stay.ends_at;
  ELSE
    IF _package_id IS NULL THEN RAISE EXCEPTION 'Paket Extend wajib dipilih'; END IF;
    SELECT * INTO package_record FROM public.packages
      WHERE id=_package_id AND active AND time_mode IN ('duration','duration_midnight_cap')
        AND duration_minutes > 0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket Extend tidak aktif atau bukan paket durasi'; END IF;
    SELECT rt.pricing_group INTO selected_group FROM public.room_types rt
      WHERE rt.id=room_record.room_type_id AND rt.active;
    IF selected_group NOT IN ('standard','superior','deluxe') THEN
      RAISE EXCEPTION 'Tarif tipe kamar tidak valid'; END IF;
    SELECT CASE WHEN stay.day_mode='weekday' THEN pr.weekday_price ELSE pr.weekend_price END
      INTO due FROM public.package_room_type_prices pr
      WHERE pr.package_id=_package_id AND pr.pricing_group=selected_group;
    IF due IS NULL OR due<=0 THEN RAISE EXCEPTION 'Harga Extend resmi tidak tersedia'; END IF;
    next_deadline := stay.ends_at + (package_record.duration_minutes * interval '1 minute');
    IF package_record.time_mode='duration_midnight_cap' AND next_deadline >
      ((date_trunc('day',stay.ends_at AT TIME ZONE 'Asia/Jakarta') + interval '1 day')
       AT TIME ZONE 'Asia/Jakarta')
    THEN RAISE EXCEPTION 'Paket Extend ini dibatasi sampai tengah malam WIB; pilih paket lain'; END IF;
    IF next_deadline <= clock_timestamp() THEN
      RAISE EXCEPTION 'Paket terlalu pendek untuk waktu terlewati; pilih paket yang lebih panjang'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.transactions other
      WHERE other.id<>stay.id AND other.room_id=stay.room_id
        AND other.status='booking'
        AND other.scheduled_check_in < next_deadline
        AND other.scheduled_check_out > stay.ends_at
    ) THEN RAISE EXCEPTION 'Extend bentrok dengan Booking berikutnya'; END IF;
  END IF;

  IF _expected_charge IS DISTINCT FROM due OR due<=0 THEN
    RAISE EXCEPTION 'Biaya resmi telah berubah; perbarui rincian sebelum membayar'; END IF;

  IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib tersedia'; END IF;
  PERFORM 1 FROM public.finance_cash_sessions s
    WHERE s.id=_session_id AND s.status='OPEN'
      AND (s.opened_by=actor OR public.finance_is_owner_or_supervisor(actor))
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas operator belum siap'; END IF;
  IF _payments IS NULL OR jsonb_typeof(_payments)<>'array'
    OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2
  THEN RAISE EXCEPTION 'Pilih satu atau dua metode pembayaran'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(_payments)
      AS p(method text,amount numeric,idempotency_key uuid)
    WHERE p.method IS NULL OR p.method NOT IN ('Cash','QRIS','Transfer')
      OR p.amount IS NULL OR p.amount<=0 OR p.amount<>trunc(p.amount)
      OR p.idempotency_key IS NULL
  ) THEN RAISE EXCEPTION 'Metode, nominal atau kunci pembayaran tidak sah'; END IF;
  IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid))<>jsonb_array_length(_payments)
    OR (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid))<>jsonb_array_length(_payments)
  THEN RAISE EXCEPTION 'Metode pembayaran dan kuncinya harus berbeda'; END IF;
  SELECT sum(p.amount) INTO payment_total FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid);
  IF payment_total IS DISTINCT FROM due THEN RAISE EXCEPTION 'Total pembayaran tidak cocok dengan biaya resmi'; END IF;

  commission_mode := COALESCE(stay.commission_mode_snapshot,'OFF');
  commission_rate := COALESCE(stay.commission_rate_snapshot,0);
  rounding_rule := COALESCE(stay.commission_rounding_snapshot,'FLOOR_RP1000');
  IF commission_mode='PER_ROOM' THEN commission_mode:='OFF'; END IF;
  IF commission_mode NOT IN ('OFF','PERCENTAGE') THEN commission_mode:='OFF'; END IF;
  INSERT INTO public.finance_charge_events(
    idempotency_key,transaction_id,kind,amount,processed_by,
    commission_mode,commission_rate,commission_per_room_amount,commission_rounding,commission_recipient
  ) VALUES(
    _request_idempotency_key,stay.id,_action,due,actor,
    commission_mode,commission_rate,0,rounding_rule,
    CASE WHEN commission_mode='PERCENTAGE' THEN actor ELSE NULL END
  ) RETURNING id INTO event_id;

  IF _action='extend' THEN
    UPDATE public.transactions SET ends_at=next_deadline
      WHERE id=stay.id AND status='check_in' AND ends_at=stay.ends_at;
    IF NOT FOUND THEN RAISE EXCEPTION 'Waktu transaksi berubah selama Extend'; END IF;
  END IF;
  FOR component IN SELECT p.method,p.amount,p.idempotency_key FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid)
  LOOP
    INSERT INTO public.payments(
      transaction_id,amount,method,kind,recorded_by,idempotency_key,cash_session_id,charge_event_id
    ) VALUES(
      stay.id,component.amount,component.method,'payment',actor,
      component.idempotency_key,_session_id,event_id
    ) RETURNING id INTO payment_id;
    paid_ids := array_append(paid_ids,payment_id);
  END LOOP;

  INSERT INTO public.stay_time_actions(
    request_idempotency_key,transaction_id,transaction_number,kind,
    deadline_before,deadline_after,hours_billed,package_id,charge_amount,
    charge_event_id,payment_ids,payment_request,cash_session_id,processed_by
  ) VALUES(
    _request_idempotency_key,stay.id,stay.transaction_number,_action,
    stay.ends_at,next_deadline,additional_hours,_package_id,due,
    event_id,to_jsonb(paid_ids),_payments,_session_id,actor
  );

  INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
    VALUES(actor,CASE WHEN _action='extend' THEN 'stay_extend' ELSE 'stay_overtime' END,
      'transaction',stay.id,
      'Tindakan '||_action||' untuk '||stay.transaction_number||
      ', biaya Rp'||due::text||', jatuh tempo sebelumnya '||stay.ends_at::text||
      ', jatuh tempo berikutnya '||next_deadline::text);

  RETURN jsonb_build_object('action_id',(
    SELECT a.id FROM public.stay_time_actions a
      WHERE a.request_idempotency_key=_request_idempotency_key),
    'charge',due,'new_deadline',next_deadline,'hours_billed',additional_hours,
    'payment_ids',to_jsonb(paid_ids),'replayed',false);
END;
$function$
$orig$),
('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)','9cdf795a88ee3f281f1b1aa8e08affcb','{postgres=X/postgres}',$orig$CREATE OR REPLACE FUNCTION stay_actions_private.extend_stay(_transaction_id uuid, _action text, _package_id uuid, _expected_charge numeric, _payments jsonb, _session_id uuid, _request_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  stay public.transactions%ROWTYPE;
  room_record public.rooms%ROWTYPE;
  package_record public.packages%ROWTYPE;
  existing public.stay_time_actions%ROWTYPE;
  selected_group text;
  paid_before numeric;
  charged_before numeric;
  refund_before numeric;
  hours_required int;
  hours_paid int;
  additional_hours int := 0;
  next_deadline timestamptz;
  due numeric;
  event_id uuid;
  payment_id uuid;
  paid_ids uuid[] := ARRAY[]::uuid[];
  component record;
  commission_mode text;
  commission_rate numeric;
  rounding_rule text;
  payment_total numeric;
BEGIN
  IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Hanya petugas Frontdesk berwenang yang dapat mencatat Overtime/Extend'; END IF;
  IF _transaction_id IS NULL OR _request_idempotency_key IS NULL
    OR _action IS DISTINCT FROM 'extend'
  THEN RAISE EXCEPTION 'Permintaan tindakan waktu tidak valid'; END IF;

  SELECT * INTO stay FROM public.transactions WHERE id=_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;

  -- Replay a committed action without any second charge, even after checkout.
  SELECT * INTO existing FROM public.stay_time_actions
  WHERE request_idempotency_key=_request_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF existing.transaction_id <> _transaction_id OR existing.kind <> _action
      OR existing.package_id IS DISTINCT FROM _package_id
      OR existing.charge_amount IS DISTINCT FROM _expected_charge
      OR existing.payment_request IS DISTINCT FROM _payments
      OR existing.cash_session_id IS DISTINCT FROM _session_id
      OR existing.processed_by <> actor
    THEN RAISE EXCEPTION 'Kunci permintaan sudah digunakan dengan isi berbeda'; END IF;
    RETURN jsonb_build_object('action_id',existing.id,'charge',existing.charge_amount,
      'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'replayed',true);
  END IF;

  IF stay.status <> 'check_in' OR stay.checked_out_at IS NOT NULL OR stay.ends_at IS NULL
    OR stay.day_mode NOT IN ('weekday','weekend') OR to_jsonb(stay)->>'demo_archived_at' IS NOT NULL
  THEN RAISE EXCEPTION 'Hanya Check-in aktif dengan batas waktu dan tarif sah yang dapat diproses'; END IF;

  SELECT * INTO room_record FROM public.rooms WHERE id=stay.room_id FOR UPDATE;
  IF NOT FOUND OR room_record.status <> 'occupied' THEN
    RAISE EXCEPTION 'Status kamar berubah; periksa kembali'; END IF;



  -- Do not record a second fee before historical invoice is settled.
  SELECT COALESCE(sum(p.amount),0) INTO paid_before
  FROM public.payments p WHERE p.transaction_id=stay.id;
  SELECT COALESCE(sum(c.amount),0) INTO charged_before
  FROM public.finance_charge_events c WHERE c.transaction_id=stay.id
    AND c.kind IN ('extend','overtime');
  SELECT COALESCE(sum(r.amount),0) INTO refund_before
  FROM public.finance_refunds r WHERE r.transaction_id=stay.id;
  IF paid_before - refund_before <> COALESCE(stay.price_snapshot,0) + charged_before THEN
    RAISE EXCEPTION 'Tagihan sebelumnya belum lunas; periksa rincian pembayaran terlebih dahulu';
  END IF;

  IF _action='overtime' THEN
    IF _package_id IS NOT NULL THEN RAISE EXCEPTION 'Overtime tidak menggunakan paket tambahan'; END IF;
    hours_required := CEIL(EXTRACT(EPOCH FROM
       (clock_timestamp() - stay.ends_at - interval '15 minutes'))/3600.0)::integer;
    SELECT COALESCE(SUM(a.hours_billed),0) INTO hours_paid
    FROM public.stay_time_actions a WHERE a.transaction_id=stay.id
      AND a.kind='overtime' AND a.deadline_before=stay.ends_at;
    additional_hours := hours_required-hours_paid;
    IF additional_hours < 1 THEN
      RAISE EXCEPTION 'Overtime masih tercakup pembayaran sebelumnya; lanjutkan Check-out';
    END IF;
    due := additional_hours * 50000;
    next_deadline := stay.ends_at;
  ELSE
    IF _package_id IS NULL THEN RAISE EXCEPTION 'Paket Extend wajib dipilih'; END IF;
    SELECT * INTO package_record FROM public.packages
      WHERE id=_package_id AND active AND time_mode IN ('duration','duration_midnight_cap')
        AND duration_minutes > 0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Paket Extend tidak aktif atau bukan paket durasi'; END IF;
    SELECT rt.pricing_group INTO selected_group FROM public.room_types rt
      WHERE rt.id=room_record.room_type_id AND rt.active;
    IF selected_group NOT IN ('standard','superior','deluxe') THEN
      RAISE EXCEPTION 'Tarif tipe kamar tidak valid'; END IF;
    SELECT reservation_offer_private.year_end_room_price(package_record.duration_minutes, pr.pricing_group, stay.ends_at, CASE WHEN stay.day_mode='weekday' THEN pr.weekday_price ELSE pr.weekend_price END)
      INTO due FROM public.package_room_type_prices pr
      WHERE pr.package_id=_package_id AND pr.pricing_group=selected_group;
    IF due IS NULL OR due<=0 THEN RAISE EXCEPTION 'Harga Extend resmi tidak tersedia'; END IF;
    next_deadline := stay.ends_at + (package_record.duration_minutes * interval '1 minute');
    IF package_record.time_mode='duration_midnight_cap' AND next_deadline >
      ((date_trunc('day',stay.ends_at AT TIME ZONE 'Asia/Jakarta') + interval '1 day')
       AT TIME ZONE 'Asia/Jakarta')
    THEN RAISE EXCEPTION 'Paket Extend ini dibatasi sampai tengah malam WIB; pilih paket lain'; END IF;
    IF next_deadline <= clock_timestamp() THEN
      RAISE EXCEPTION 'Paket terlalu pendek untuk waktu terlewati; pilih paket yang lebih panjang'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.transactions other
      WHERE other.id<>stay.id AND other.room_id=stay.room_id
        AND other.status='booking'
        AND other.scheduled_check_in < next_deadline
        AND other.scheduled_check_out > stay.ends_at
    ) THEN RAISE EXCEPTION 'Extend bentrok dengan Booking berikutnya'; END IF;
  END IF;

  IF _expected_charge IS DISTINCT FROM due OR due<=0 THEN
    RAISE EXCEPTION 'Biaya resmi telah berubah; perbarui rincian sebelum membayar'; END IF;

  IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib tersedia'; END IF;
  PERFORM 1 FROM public.finance_cash_sessions s
    WHERE s.id=_session_id AND s.status='OPEN'
      AND (s.opened_by=actor OR public.finance_is_owner_or_supervisor(actor))
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas operator belum siap'; END IF;
  IF _payments IS NULL OR jsonb_typeof(_payments)<>'array'
    OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2
  THEN RAISE EXCEPTION 'Pilih satu atau dua metode pembayaran'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(_payments)
      AS p(method text,amount numeric,idempotency_key uuid)
    WHERE p.method IS NULL OR p.method NOT IN ('Cash','QRIS','Transfer')
      OR p.amount IS NULL OR p.amount<=0 OR p.amount<>trunc(p.amount)
      OR p.idempotency_key IS NULL
  ) THEN RAISE EXCEPTION 'Metode, nominal atau kunci pembayaran tidak sah'; END IF;
  IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid))<>jsonb_array_length(_payments)
    OR (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid))<>jsonb_array_length(_payments)
  THEN RAISE EXCEPTION 'Metode pembayaran dan kuncinya harus berbeda'; END IF;
  SELECT sum(p.amount) INTO payment_total FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid);
  IF payment_total IS DISTINCT FROM due THEN RAISE EXCEPTION 'Total pembayaran tidak cocok dengan biaya resmi'; END IF;

  commission_mode := COALESCE(stay.commission_mode_snapshot,'OFF');
  commission_rate := COALESCE(stay.commission_rate_snapshot,0);
  rounding_rule := COALESCE(stay.commission_rounding_snapshot,'FLOOR_RP1000');
  IF commission_mode='PER_ROOM' THEN commission_mode:='OFF'; END IF;
  IF commission_mode NOT IN ('OFF','PERCENTAGE') THEN commission_mode:='OFF'; END IF;
  INSERT INTO public.finance_charge_events(
    idempotency_key,transaction_id,kind,amount,processed_by,
    commission_mode,commission_rate,commission_per_room_amount,commission_rounding,commission_recipient
  ) VALUES(
    _request_idempotency_key,stay.id,_action,due,actor,
    commission_mode,commission_rate,0,rounding_rule,
    CASE WHEN commission_mode='PERCENTAGE' THEN actor ELSE NULL END
  ) RETURNING id INTO event_id;

  IF _action='extend' THEN
    UPDATE public.transactions SET ends_at=next_deadline
      WHERE id=stay.id AND status='check_in' AND ends_at=stay.ends_at;
    IF NOT FOUND THEN RAISE EXCEPTION 'Waktu transaksi berubah selama Extend'; END IF;
  END IF;
  FOR component IN SELECT p.method,p.amount,p.idempotency_key FROM jsonb_to_recordset(_payments)
    AS p(method text,amount numeric,idempotency_key uuid)
  LOOP
    INSERT INTO public.payments(
      transaction_id,amount,method,kind,recorded_by,idempotency_key,cash_session_id,charge_event_id
    ) VALUES(
      stay.id,component.amount,component.method,'payment',actor,
      component.idempotency_key,_session_id,event_id
    ) RETURNING id INTO payment_id;
    paid_ids := array_append(paid_ids,payment_id);
  END LOOP;

  INSERT INTO public.stay_time_actions(
    request_idempotency_key,transaction_id,transaction_number,kind,
    deadline_before,deadline_after,hours_billed,package_id,charge_amount,
    charge_event_id,payment_ids,payment_request,cash_session_id,processed_by
  ) VALUES(
    _request_idempotency_key,stay.id,stay.transaction_number,_action,
    stay.ends_at,next_deadline,additional_hours,_package_id,due,
    event_id,to_jsonb(paid_ids),_payments,_session_id,actor
  );

  INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
    VALUES(actor,CASE WHEN _action='extend' THEN 'stay_extend' ELSE 'stay_overtime' END,
      'transaction',stay.id,
      'Tindakan '||_action||' untuk '||stay.transaction_number||
      ', biaya Rp'||due::text||', jatuh tempo sebelumnya '||stay.ends_at::text||
      ', jatuh tempo berikutnya '||next_deadline::text);

  RETURN jsonb_build_object('action_id',(
    SELECT a.id FROM public.stay_time_actions a
      WHERE a.request_idempotency_key=_request_idempotency_key),
    'charge',due,'new_deadline',next_deadline,'hours_billed',additional_hours,
    'payment_ids',to_jsonb(paid_ids),'replayed',false);
END;
$function$
$orig$)
  ) as p(signature,original_hash,acl,definition) loop
    target := to_regprocedure(item.signature);
    select to_jsonb(p)-'prosrc' into b from pg_proc p where oid=target;
    execute item.definition;
    select to_jsonb(p)-'prosrc' into a from pg_proc p where oid=target;
    if a is distinct from b or (select md5(prosrc) from pg_proc where oid=target) is distinct from item.original_hash
      or (select proacl::text from pg_proc where oid=target) is distinct from item.acl then
      raise exception 'Rollback 0052 gagal diverifikasi: %', item.signature;
    end if;
  end loop;
end $rollback$;
