-- ROLLBACK 0054 (jam) + 0055 (tarif) Paket 4/6 Jam New Year Edition, PR #575.
-- JANGAN dijalankan tanpa persetujuan khusus Owner. Hanya lewat migrasi resmi baru, satu transaksi.
-- Belum pernah dijalankan. Hanya membalik teks yang diubah; hash asli memastikan hasilnya persis seperti sebelum 0054.
-- Menolak bila aturan baru sudah dipakai: gunakan migrasi maju. Jangan pernah memulihkan seluruh database.
-- SHA256 0054: 3880903a043a6e3df558b6c1e7d87422af3cb74c58bf6df1e595cd06d8a8db31
-- SHA256 0055: 4120c122f01490e1d818c68f47bc3472ecff85a93506d8f826aa7b13f4a871e6
-- Batas: aplikasi terbit harus dikembalikan bersamaan agar harga dan jam di layar tetap sama.
set local lock_timeout = '5s';
lock table public.transactions, public.reservation_offers, public.stay_time_actions in share row exclusive mode;
do $rollback$
declare item record; f regprocedure; src text; def text; meta jsonb; since timestamptz;
  s0 constant timestamptz := '2026-12-31 00:00+07'; s2 constant timestamptz := '2027-01-02 00:00+07';
begin
  select to_timestamp(created_at/1000.0) into since from drizzle.__drizzle_migrations where hash='3880903a043a6e3df558b6c1e7d87422af3cb74c58bf6df1e595cd06d8a8db31';
  if since is null then raise exception 'Rollback ditolak: 0054 tidak tercatat'; end if;
  if exists(select 1 from public.transactions t where greatest(t.created_at,t.updated_at)>=since
       and coalesce(t.scheduled_check_in,t.started_at)>=s0 and coalesce(t.scheduled_check_in,t.started_at)<s2)
  or exists(select 1 from public.reservation_offers r where r.created_at>=since and r.check_in_at>=s0 and r.check_in_at<s2)
  or exists(select 1 from public.stay_time_actions x where x.created_at>=since and x.deadline_before>=s0 and x.deadline_before<s2) then
    raise exception 'Rollback ditolak: aturan baru mungkin sudah dipakai; gunakan migrasi maju';
  end if;
  for item in select * from (values
('public.calculate_package_stay_times(uuid,timestamp with time zone)','43bef201db37eb02949a18edfb88e560',
$n$  IF _started_at >= timestamptz '2026-12-31 00:00+07' AND _started_at < timestamptz '2027-01-02 00:00+07' AND (
 (pkg.duration_minutes=240 AND date_trunc('minute',local_started)::time NOT BETWEEN time '04:00' AND time '21:00') OR
 (pkg.duration_minutes=360 AND date_trunc('minute',local_started)::time NOT BETWEEN time '05:00' AND time '19:00')) THEN
 RAISE EXCEPTION 'Check-in di luar jam paket New Year Edition';
 END IF;
  IF pkg.time_mode = 'duration' OR$n$,
$o$  IF pkg.time_mode = 'duration' OR$o$),
('public.check_in_booking(uuid)','de9b6174f423c5cb9d4e0d7a1bcd9b7e',
$n$     AND (server_now >= timestamptz '2027-01-02 00:00+07' OR (
 server_now >= selected_transaction.scheduled_check_in AND
 ((selected_package.duration_minutes=240 AND date_trunc('minute',server_now AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '04:00' AND time '21:00') OR
 (selected_package.duration_minutes=360 AND date_trunc('minute',server_now AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '05:00' AND time '19:00'))))$n$,
$o$     AND server_now >= timestamptz '2027-01-02 00:00:00+07'$o$),
('public.quote_stay_time_action(uuid,text,uuid)','cef31d1883f9de6832eee232b5220a8d',
$n$IF stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07' AND ((priced.duration_minutes=240 AND date_trunc('minute',stay.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '04:00' AND time '21:00') OR (priced.duration_minutes=360 AND date_trunc('minute',stay.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '05:00' AND time '19:00')) THEN RAISE EXCEPTION 'Extend di luar jam paket New Year Edition'; END IF;
 IF priced.time_mode='duration_midnight_cap' AND NOT ($n$,
$o$IF priced.time_mode='duration_midnight_cap' AND NOT ($o$),
('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)','88c1039ba7ad205c3da44f5d69c0c6c2',
$n$IF stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07' AND ((package_record.duration_minutes=240 AND date_trunc('minute',stay.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '04:00' AND time '21:00') OR (package_record.duration_minutes=360 AND date_trunc('minute',stay.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '05:00' AND time '19:00')) THEN RAISE EXCEPTION 'Extend di luar jam paket New Year Edition'; END IF;
 IF package_record.time_mode='duration_midnight_cap' AND NOT ($n$,
$o$IF package_record.time_mode='duration_midnight_cap' AND NOT ($o$),
('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)','1d0326ce8f84cf971fdbcd40b32827e4',
$n$IF stay.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at < timestamptz '2027-01-02 00:00:00+07' AND ((package_record.duration_minutes=240 AND date_trunc('minute',stay.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '04:00' AND time '21:00') OR (package_record.duration_minutes=360 AND date_trunc('minute',stay.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '05:00' AND time '19:00')) THEN RAISE EXCEPTION 'Extend di luar jam paket New Year Edition'; END IF;
 IF package_record.time_mode='duration_midnight_cap' AND NOT ($n$,
$o$IF package_record.time_mode='duration_midnight_cap' AND NOT ($o$),
('stay_actions_private.quote(uuid,uuid,uuid,integer)','5048a3c372a1262921a3a1b72ebd94c7',
$n$IF t.ends_at >= timestamptz '2026-12-31 00:00:00+07' AND t.ends_at < timestamptz '2027-01-02 00:00:00+07' AND ((p.duration_minutes=240 AND date_trunc('minute',t.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '04:00' AND time '21:00') OR (p.duration_minutes=360 AND date_trunc('minute',t.ends_at AT TIME ZONE 'Asia/Jakarta')::time NOT BETWEEN time '05:00' AND time '19:00')) THEN RAISE EXCEPTION 'Extend di luar jam paket New Year Edition'; END IF;
 IF p.time_mode='duration_midnight_cap' AND NOT ($n$,
$o$IF p.time_mode='duration_midnight_cap' AND NOT ($o$),
('reservation_offer_private.year_end_room_price(integer,text,timestamp with time zone,numeric)','37cf3ae40e6bc820bb4ce9d0de76e760',
$n$(240,140000,150000,160000),
     (360,180000,190000,200000)$n$,
$o$(240,120000,130000,140000),
     (360,140000,150000,160000)$o$)
  ) as v(signature,original_hash,new_text,old_text) loop
    f:=to_regprocedure(item.signature);
    select prosrc,pg_get_functiondef(oid),to_jsonb(pg_proc)-'prosrc' into src,def,meta from pg_proc where oid=f;
    if md5(replace(src,item.new_text,item.old_text)) is distinct from item.original_hash then
      raise exception 'Rollback ditolak, fungsi sudah berubah: %', item.signature; end if;
    execute replace(def,item.new_text,item.old_text);
    if (select to_jsonb(pg_proc)-'prosrc' from pg_proc where oid=f) is distinct from meta then
      raise exception 'Metadata berubah: %', item.signature; end if;
  end loop;
end $rollback$;
