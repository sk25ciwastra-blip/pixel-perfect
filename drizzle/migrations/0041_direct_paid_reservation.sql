-- REVIEW ONLY. Apply separately after backup/restore and Owner approval.
-- No replacement of payment writers, session/commission rules or old offer rows.
do $guard$
begin
  if to_regprocedure('reservation_offer_private.guest_request_text(text)') is null
     or to_regprocedure('booking_quote_private.schedule(uuid,uuid,timestamptz)') is null
     or to_regprocedure('public.create_reservation_combined(text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer)') is null
     or (to_regprocedure('public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid,integer)') is null
         and to_regprocedure('public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid)') is null)
  then raise exception 'Prasyarat Reservasi langsung belum tersedia.'; end if;
end
$guard$;

-- New paid reservations have no offer. Keep their request separate from guest
-- profiles and transactions, and preserve the original 0040 reader contract.
create table reservation_offer_private.direct_booking_requests (
  id uuid primary key,
  actor uuid not null,
  fingerprint bytea not null,
  transaction_id uuid not null unique references public.transactions(id),
  guest_request text,
  created_at timestamptz not null default clock_timestamp()
);
alter table reservation_offer_private.direct_booking_requests enable row level security;
revoke all on reservation_offer_private.direct_booking_requests from public, anon, authenticated, service_role;

create function reservation_offer_private.direct_ready()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform booking_quote_private.require_operator();
  return not public.finance_training_is_restricted(auth.uid())
    and coalesce(public.finance_is_booking_operator(auth.uid()), false);
end
$$;

create function public.direct_paid_reservation_ready()
returns boolean language sql stable security invoker set search_path = '' as $$
  select reservation_offer_private.direct_ready()
$$;

create function reservation_offer_private.create_direct_paid(
  _id uuid, _room uuid, _package uuid, _name text, _phone text, _address text,
  _start timestamptz, _end timestamptz, _day text, _total numeric, _guest_count integer,
  _payments jsonb, _session uuid, _guest_request text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  wanted text;
  fingerprint bytea;
  prior reservation_offer_private.direct_booking_requests%rowtype;
  official_key uuid := gen_random_uuid();
  canonical text := reservation_offer_private.canonical_wa(_phone);
  paid numeric;
  dp numeric;
  schedule record;
  number text;
  txn public.transactions%rowtype;
  parts jsonb;
  component record;
begin
  if reservation_offer_private.direct_ready() is distinct from true then
    raise exception 'Akses Reservasi langsung ditolak.' using errcode = '42501';
  end if;
  wanted := reservation_offer_private.guest_request_text(_guest_request);
  if length(wanted) > 100 then raise exception 'Permintaan Tamu maksimal 100 karakter.'; end if;
  if _id is null or _session is null or _room is null or _package is null
    or _start is null or _end is null or not isfinite(_start) or not isfinite(_end)
    or _end <= _start or _day is null or _day not in ('weekday','weekend')
    or _guest_count is null or _guest_count not between 2 and 20
    or _total is null or _total <= 0 or _total >= 100000000000
    or canonical is null or canonical !~ '^62[1-9][0-9]{7,12}$'
    or not coalesce(length(trim(_name)) between 1 and 100 and length(trim(_address)) between 1 and 500,false)
    or jsonb_typeof(_payments) is distinct from 'array'
  then raise exception 'Data Reservasi atau sesi kas tidak valid.'; end if;
  if jsonb_array_length(_payments) not between 1 and 2 then
    raise exception 'Pilih satu atau dua metode pembayaran.';
  end if;
  if exists(select 1 from jsonb_to_recordset(_payments) p(method text,amount numeric)
    where p.method is null or p.method not in ('Cash','QRIS','Transfer') or p.amount is null
      or p.amount <= 0 or p.amount <> trunc(p.amount) or p.amount > _total)
    or (select count(distinct p.method) from jsonb_to_recordset(_payments) p(method text,amount numeric)) <> jsonb_array_length(_payments)
  then raise exception 'Metode atau nominal pembayaran tidak valid.'; end if;
  select sum(p.amount) into paid from jsonb_to_recordset(_payments) p(method text,amount numeric);
  if paid > _total then raise exception 'Pembayaran melebihi tagihan.'; end if;
  fingerprint := sha256(convert_to(jsonb_build_array(_room,_package,trim(_name),canonical,trim(_address),
    extract(epoch from _start),extract(epoch from _end),_day,_total,_guest_count,_payments,_session,wanted)::text,'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('direct-booking:' || _id::text,0));
  select * into prior from reservation_offer_private.direct_booking_requests where id = _id;
  if found then
    if prior.actor is distinct from auth.uid() or prior.fingerprint is distinct from fingerprint then
      raise exception 'Permintaan Reservasi sudah dipakai untuk data lain.';
    end if;
    select * into strict txn from public.transactions where id = prior.transaction_id;
    return jsonb_build_object('transaction_id',txn.id,'transaction_number',txn.transaction_number);
  end if;
  if _start <= statement_timestamp() then raise exception 'Jadwal check-in harus di masa depan.'; end if;
  perform 1 from public.rooms where id = _room and active for update;
  if not found then raise exception 'Kamar tidak aktif.'; end if;
  select * into schedule from booking_quote_private.schedule(_room,_package,_start);
  if schedule.has_conflict or schedule.scheduled_check_in is distinct from _start or schedule.scheduled_check_out is distinct from _end then
    raise exception 'Jadwal kamar bentrok atau berubah.';
  end if;
  perform 1 from public.finance_settings where id = true for share;
  select case minimum_dp_mode when 'PERCENTAGE' then ceil(_total*minimum_dp_value/100)
    when 'AMOUNT' then minimum_dp_value end into dp from public.finance_settings where id = true;
  if dp is null or paid < dp then raise exception 'Pembayaran kurang dari minimum DP resmi.'; end if;
  if jsonb_array_length(_payments) = 1 then
    select * into component from jsonb_to_recordset(_payments) p(method text,amount numeric);
    if to_regprocedure('public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid,integer)') is not null then
      number := public.create_reservation('booking',_room,_package,trim(_name),canonical,trim(_address),
        component.amount,component.method,_day,_start,official_key,_session,_guest_count);
    elsif _guest_count = 2 then
      number := public.create_reservation('booking',_room,_package,trim(_name),canonical,trim(_address),
        component.amount,component.method,_day,_start,official_key,_session);
    else raise exception 'Backend biaya tamu tambahan belum tersedia.'; end if;
  else
    select jsonb_agg(jsonb_build_object('method',p.method,'amount',p.amount,'idempotency_key',gen_random_uuid()))
      into parts from jsonb_to_recordset(_payments) p(method text,amount numeric);
    number := public.create_reservation_combined('booking',_room,_package,trim(_name),canonical,trim(_address),
      parts,_day,_start,official_key,encode(fingerprint,'hex'),_session,_guest_count)->>'transaction_number';
  end if;
  -- Roll back the entire official write if the server terms changed or the
  -- returned transaction does not match. No client-side payment or note write.
  select * into strict txn from public.transactions where transaction_number = number;
  if txn.created_by is distinct from auth.uid() or txn.status <> 'booking'
    or txn.room_id is distinct from _room or txn.package_id is distinct from _package
    or txn.price_snapshot is distinct from _total or txn.day_mode is distinct from _day
    or txn.scheduled_check_in is distinct from _start or txn.scheduled_check_out is distinct from _end
  then raise exception 'Tarif atau jadwal resmi berubah. Periksa kembali.'; end if;
  insert into reservation_offer_private.direct_booking_requests(id,actor,fingerprint,transaction_id,guest_request)
    values(_id,auth.uid(),fingerprint,txn.id,wanted);
  return jsonb_build_object('transaction_id',txn.id,'transaction_number',txn.transaction_number);
end
$$;

create function public.create_direct_paid_reservation(
  _id uuid, _room uuid, _package uuid, _name text, _phone text, _address text,
  _start timestamptz, _end timestamptz, _day text, _total numeric, _guest_count integer,
  _payments jsonb, _session uuid, _guest_request text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select reservation_offer_private.create_direct_paid(_id,_room,_package,_name,_phone,_address,
    _start,_end,_day,_total,_guest_count,_payments,_session,_guest_request)
$$;

create or replace function reservation_offer_private.read_guest_request(_reservation uuid, _transaction uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform booking_quote_private.require_operator();
  if (_reservation is null) = (_transaction is null) then
    raise exception 'Pilih satu Reservasi atau satu transaksi.' using errcode = '22023';
  end if;
  select jsonb_build_object('reservation_id',q.id,'transaction_id',q.transaction_id,
    'transaction_number',tr.transaction_number,'status',q.status,'guest_request',q.guest_request)
    into result from public.reservation_offers q left join public.transactions tr on tr.id=q.transaction_id
    where (_reservation is not null and q.id=_reservation) or (_transaction is not null and q.transaction_id=_transaction);
  if result is null then
    select jsonb_build_object('reservation_id',null,'transaction_id',q.transaction_id,
      'transaction_number',tr.transaction_number,'status','CONVERTED','guest_request',q.guest_request)
      into result from reservation_offer_private.direct_booking_requests q join public.transactions tr on tr.id=q.transaction_id
      where _transaction is not null and q.transaction_id=_transaction;
  end if;
  return coalesce(result,jsonb_build_object('reservation_id',null,'transaction_id',_transaction,
    'transaction_number',null,'status',null,'guest_request',null));
end
$$;

revoke all on function reservation_offer_private.direct_ready(), public.direct_paid_reservation_ready(),
  reservation_offer_private.create_direct_paid(uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text,numeric,integer,jsonb,uuid,text),
  public.create_direct_paid_reservation(uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text,numeric,integer,jsonb,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function reservation_offer_private.direct_ready(), public.direct_paid_reservation_ready(),
  reservation_offer_private.create_direct_paid(uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text,numeric,integer,jsonb,uuid,text),
  public.create_direct_paid_reservation(uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,text,numeric,integer,jsonb,uuid,text)
  to authenticated;
