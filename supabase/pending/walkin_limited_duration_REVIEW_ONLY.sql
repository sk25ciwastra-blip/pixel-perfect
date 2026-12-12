-- REVIEW ONLY: no automatic migration; activation remains false.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $guard$ begin
  if md5(pg_get_functiondef('public.create_reservation_combined(text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer)'::regprocedure)) <> '479b331aa696f35f025ef0ab2ccb9ed0'
  or md5(pg_get_functiondef('public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid,integer)'::regprocedure)) <> 'd9a3a860e7e3671263f684827e95d023'
  or md5(pg_get_functiondef('public.calculate_package_stay_times(uuid,timestamptz)'::regprocedure)) <> '5efe0ad2040594109bd01077983768c2'
  then raise exception 'LIVE reservation or package calculator contract drift'; end if;
end $guard$;
-- Fail closed if payment/commission protections are not the tested LIVE contract.
do $finance_guard$ begin
 if md5(pg_get_functiondef(to_regprocedure('public.finance_prepare_payment()'))) is distinct from '85ac60f724bdc70aeade63c2cff59094'
 or md5(pg_get_functiondef(to_regprocedure('public.finance_booking_payment_guard()'))) is distinct from '41dda505e2ac5ab69ee01ca0aa2a9c9b'
 or md5(pg_get_functiondef(to_regprocedure('public.guard_payment_transaction_state()'))) is distinct from '26a29ce63a506beb9864512cab599832'
 then raise exception 'LIVE finance function contract drift'; end if;
 if not exists(select 1 from pg_trigger t where t.tgrelid='public.payments'::regclass
   and t.tgname='finance_prepare_payment_trigger' and t.tgfoid=to_regprocedure('public.finance_prepare_payment()')
   and t.tgtype=7 and t.tgenabled='O' and not t.tgisinternal and not t.tgdeferrable and not t.tginitdeferred
   and t.tgqual is null and t.tgnargs=0 and t.tgattr::text='')
 or not exists(select 1 from pg_trigger t where t.tgrelid='public.payments'::regclass
   and t.tgname='payments_transaction_state_guard_trigger' and t.tgfoid=to_regprocedure('public.guard_payment_transaction_state()')
   and t.tgtype=31 and t.tgenabled='O' and not t.tgisinternal and not t.tgdeferrable and not t.tginitdeferred
   and t.tgqual is null and t.tgnargs=0 and t.tgattr::text='')
 or not exists(select 1 from pg_trigger t where t.tgrelid='public.transactions'::regclass
   and t.tgname='finance_booking_payment_guard_trigger' and t.tgfoid=to_regprocedure('public.finance_booking_payment_guard()')
   and t.tgtype=21 and t.tgenabled='O' and not t.tgisinternal and t.tgdeferrable and t.tginitdeferred
   and t.tgqual is null and t.tgnargs=0 and t.tgconstraint<>0
   and array(select a.attname::text from pg_attribute a where a.attrelid=t.tgrelid
     and a.attnum=any(t.tgattr::smallint[]) order by a.attname)=array['price_snapshot','status'])
 then raise exception 'LIVE finance trigger contract drift'; end if;
end $finance_guard$;
create schema b25_limited_walkin;
revoke all on schema b25_limited_walkin from public,anon,authenticated;
create table b25_limited_walkin.config(id boolean primary key check(id),enabled boolean not null default false);
insert into b25_limited_walkin.config values(true,false);
create table b25_limited_walkin.quotes(
 id uuid primary key default gen_random_uuid(),actor uuid not null,session_id uuid not null,
 room_id uuid not null,package_id uuid not null,guest_count integer not null check(guest_count>0),
 booking_id uuid not null,quoted_start timestamptz not null,normal_end timestamptz not null,deadline timestamptz not null,
 total_price numeric(12,2) not null check(total_price>0),created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,consumed_transaction_id uuid unique references public.transactions(id),
 consent_at timestamptz,request_key uuid unique,committed_start timestamptz,actual_normal_end timestamptz,
 check(quoted_start<deadline and deadline<normal_end),
 check((consumed_transaction_id is null and consent_at is null and request_key is null and committed_start is null and actual_normal_end is null)
 or (consumed_transaction_id is not null and consent_at is not null and request_key is not null and committed_start<deadline and actual_normal_end>deadline))
);
alter table b25_limited_walkin.config enable row level security;
alter table b25_limited_walkin.quotes enable row level security;
revoke all on all tables in schema b25_limited_walkin from public,anon,authenticated;
create function b25_limited_walkin.next_booking(_room uuid,_start timestamptz,_normal_end timestamptz)
returns table(booking_id uuid,deadline timestamptz) language plpgsql set search_path='' as $fn$
begin
 if _start is null or _normal_end is null or _normal_end<=_start then raise exception 'Waktu tidak valid'; end if;
 if exists(select 1 from public.transactions t where t.room_id=_room and t.status='check_in') then raise exception 'Kamar memiliki hunian aktif'; end if;
 if exists(select 1 from public.transactions t where t.room_id=_room and t.status='booking' and (t.scheduled_check_in is null or t.scheduled_check_out is null or t.scheduled_check_out<=t.scheduled_check_in or t.scheduled_check_in<=_start)) then raise exception 'Booking belum ditangani atau jadwal tidak valid'; end if;
 return query select t.id,t.scheduled_check_in from public.transactions t where t.room_id=_room and t.status='booking' and t.scheduled_check_in>_start and t.scheduled_check_in<_normal_end order by t.scheduled_check_in,t.id limit 1;
end $fn$;
revoke all on function b25_limited_walkin.next_booking(uuid,timestamptz,timestamptz) from public,anon,authenticated;
create function public.limited_walkin_ready() returns boolean language sql stable security definer set search_path='' as $fn$
 select auth.uid() is not null and not public.finance_training_is_restricted(auth.uid()) and public.finance_is_booking_operator(auth.uid()) and exists(select 1 from b25_limited_walkin.config where id and enabled);
$fn$;
create function public.quote_limited_walkin(_room_id uuid,_package_id uuid,_session_id uuid,_guest_count integer)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare q b25_limited_walkin.quotes; b record; s timestamptz; e timestamptz; price numeric(12,2); season text;
begin
 if public.limited_walkin_ready() is distinct from true then raise exception 'Penyesuaian durasi belum aktif'; end if;
 if _guest_count is null or _guest_count<1 or _guest_count>20 then raise exception 'Jumlah tamu tidak valid'; end if;
 if not exists(select 1 from public.finance_cash_sessions c where c.id=_session_id and c.status='OPEN' and (c.opened_by=auth.uid() or public.finance_is_owner_or_supervisor(auth.uid()))) then raise exception 'Sesi kas tidak tersedia'; end if;
 perform 1 from public.rooms r where r.id=_room_id and r.active and r.status='ready' for update;
 if not found then raise exception 'Kamar tidak tersedia'; end if;
 select t.started_at,t.ends_at into s,e from public.calculate_package_stay_times(_package_id,clock_timestamp()) t;
 select * into b from b25_limited_walkin.next_booking(_room_id,s,e);
 if not found then raise exception 'Jadwal berubah; pilih ulang paket'; end if;
 season:=public.get_operational_day_mode((s at time zone 'Asia/Jakarta')::date);
 if season is null or season not in ('weekday','weekend') then raise exception 'Season tidak valid'; end if;
 select case when season='weekday' then pr.weekday_price else pr.weekend_price end into price
 from public.rooms r join public.room_types rt on rt.id=r.room_type_id join public.packages p on p.id=_package_id and p.active
 join public.package_room_type_prices pr on pr.package_id=p.id and pr.pricing_group=rt.pricing_group where r.id=_room_id;
 if not found or price is null or price<=0 then raise exception 'Harga paket tidak tersedia'; end if;
 insert into b25_limited_walkin.quotes(actor,session_id,room_id,package_id,guest_count,booking_id,quoted_start,normal_end,deadline,total_price,expires_at)
 values(auth.uid(),_session_id,_room_id,_package_id,_guest_count,b.booking_id,s,e,b.deadline,price+greatest(_guest_count-2,0)*50000,least(clock_timestamp()+interval '3 minutes',b.deadline)) returning * into q;
 return jsonb_build_object('quote_id',q.id,'room_id',q.room_id,'package_id',q.package_id,'booking_id',q.booking_id,'started_at',q.quoted_start,'normal_end',q.normal_end,'deadline',q.deadline,'total_price',q.total_price,'expires_at',q.expires_at);
end $fn$;
CREATE FUNCTION public.commit_limited_walkin(_quote_id uuid, _consent boolean, _mode text, _room_id uuid, _package_id uuid, _name text, _phone text, _address text, _payments jsonb, _day_mode text, _scheduled_check_in timestamptz, _request_idempotency_key uuid, _request_fingerprint text, _session_id uuid, _guest_count integer)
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
  SELECT CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END INTO selected_price FROM public.rooms r JOIN public.room_types rt ON rt.id = r.room_type_id JOIN public.packages p ON p.id = _package_id AND p.active JOIN public.package_room_type_prices pr ON pr.package_id = p.id AND pr.pricing_group = rt.pricing_group WHERE r.id = _room_id;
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
  SELECT t.started_at,t.ends_at INTO current_started,current_normal_end FROM public.calculate_package_stay_times(_package_id,clock_timestamp()) t;
  SELECT * INTO current_booking FROM b25_limited_walkin.next_booking(_room_id,current_started,current_normal_end);
  IF NOT FOUND OR current_booking.booking_id IS DISTINCT FROM q.booking_id OR current_booking.deadline IS DISTINCT FROM q.deadline OR current_started>=q.deadline OR clock_timestamp()>=q.expires_at OR total_price IS DISTINCT FROM q.total_price OR public.get_operational_day_mode((current_started AT TIME ZONE 'Asia/Jakarta')::date) IS DISTINCT FROM authoritative_day_mode THEN RAISE EXCEPTION 'Jadwal atau harga berubah; konfirmasi ulang'; END IF;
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
$function$;
revoke all on function public.limited_walkin_ready() from public,anon,authenticated;
revoke all on function public.quote_limited_walkin(uuid,uuid,uuid,integer) from public,anon,authenticated;
revoke all on function public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.limited_walkin_ready() to authenticated;
grant execute on function public.quote_limited_walkin(uuid,uuid,uuid,integer) to authenticated;
grant execute on function public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer) to authenticated;


-- Reconcile a lost reply without storing guest/payment payloads in browser.
-- Lock the same quote row as commit. Before expiry absence is not proof of
-- rollback. After expiry a waiting commit cannot pass the server time check.
create function public.reconcile_limited_walkin(_quote_id uuid,_request_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare q b25_limited_walkin.quotes; n text;
begin
 if auth.uid() is null or not coalesce(public.finance_is_booking_operator(auth.uid()),false)
    or coalesce(public.finance_training_is_restricted(auth.uid()),true)
    or _quote_id is null or _request_key is null then raise exception 'Akses ditolak'; end if;
 select * into q from b25_limited_walkin.quotes where id=_quote_id and actor=auth.uid() for update;
 if not found then raise exception 'Penawaran tidak ditemukan'; end if;
 if q.consumed_transaction_id is not null then
   if q.request_key is distinct from _request_key then raise exception 'Permintaan tidak cocok'; end if;
   select transaction_number into n from public.transactions where id=q.consumed_transaction_id;
   if n is null then raise exception 'Transaksi perlu diperiksa Owner'; end if;
   return jsonb_build_object('status','COMMITTED','transaction_number',n);
 end if;
 if clock_timestamp()>=q.expires_at then return jsonb_build_object('status','EXPIRED_NOT_COMMITTED'); end if;
 return jsonb_build_object('status','PENDING');
end $fn$;
revoke all on function public.reconcile_limited_walkin(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reconcile_limited_walkin(uuid,uuid) to authenticated;

-- Narrow guard: protect active shortened stays, including when the feature
-- is disabled after a successful transaction. Do not impose a buffer.
-- Existing ordinary schedules retain their prior validation.
create function b25_limited_walkin.guard_schedule() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare own_limited boolean; new_start timestamptz; new_end timestamptz;
begin
 if new.status not in ('booking','check_in') then return new; end if;
 if tg_op='UPDATE' then
   if new.room_id is not distinct from old.room_id and new.status is not distinct from old.status
      and new.started_at is not distinct from old.started_at and new.ends_at is not distinct from old.ends_at
      and new.scheduled_check_in is not distinct from old.scheduled_check_in and new.scheduled_check_out is not distinct from old.scheduled_check_out then return new; end if;
 end if;
 if not exists(select 1 from b25_limited_walkin.config where id and enabled)
    and not exists(select 1 from b25_limited_walkin.quotes where consumed_transaction_id is not null) then return new; end if;
 -- Serialize with existing creation, reschedule and transfer room locks.
 perform 1 from public.rooms r where r.id=new.room_id for update;
 own_limited := exists(select 1 from b25_limited_walkin.quotes q where q.consumed_transaction_id=new.id);
 if new.status='booking' then
   new_start:=new.scheduled_check_in; new_end:=new.scheduled_check_out;
 else
   new_start:=new.started_at; new_end:=new.ends_at;
 end if;
 if exists(
   select 1 from public.transactions t
   join b25_limited_walkin.quotes q on q.consumed_transaction_id=t.id
   where t.room_id=new.room_id and t.id is distinct from new.id and t.status='check_in'
   and (new.status='check_in' or new_start is null or new_end is null or new_end<=new_start
      or t.started_at is null or t.ends_at is null or t.ends_at<=t.started_at
      or (new_start<t.ends_at and t.started_at<new_end))
 ) then raise exception 'Jadwal bentrok dengan hunian berdurasi disesuaikan'; end if;
 if own_limited and new.status='check_in' then
   if new_start is null or new_end is null or new_end<=new_start then raise exception 'Jadwal hunian tidak valid'; end if;
   if exists(select 1 from public.transactions t where t.room_id=new.room_id and t.id is distinct from new.id and
     (t.status='check_in' or (t.status='booking' and
       (t.scheduled_check_in is null or t.scheduled_check_out is null or t.scheduled_check_out<=t.scheduled_check_in
        or (t.scheduled_check_in<new_end and new_start<t.scheduled_check_out)))))
   then raise exception 'Perubahan hunian bentrok dengan Booking atau hunian aktif'; end if;
 end if;
 return new;
end $fn$;
revoke all on function b25_limited_walkin.guard_schedule() from public,anon,authenticated;
create trigger b25_limited_walkin_schedule_guard before insert or update of room_id,status,started_at,ends_at,scheduled_check_in,scheduled_check_out
on public.transactions for each row execute function b25_limited_walkin.guard_schedule();

-- No config activation in this review. All other mutation routes need runtime
-- concurrency / extension / transfer review before enablement.
commit;
