-- Permintaan Tamu pada Reservasi (guest_request).
-- Additive only: one nullable column on reservation_offers plus two new RPCs.
-- Existing RPCs, triggers, pricing, DP, payments, closing and availability are untouched.
-- The request stays on the Reservasi row; after conversion it is reached through
-- reservation_offers.transaction_id, so no operational transaction row is ever rewritten.
do $guard$
begin
  if to_regclass('public.reservation_offers') is null
    or to_regprocedure('reservation_offer_private.create_offer(uuid,text,text,text,uuid,uuid,timestamptz)') is null
    or to_regprocedure('booking_quote_private.require_operator()') is null
  then raise exception 'Prasyarat Permintaan Tamu belum terpasang.'; end if;
  if exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reservation_offers' and column_name = 'guest_request')
  then raise exception 'Permintaan Tamu sudah terpasang.'; end if;
end
$guard$;

alter table public.reservation_offers
  add column guest_request text
  constraint reservation_offers_guest_request_check check (
    guest_request is null
    or (length(guest_request) between 1 and 500 and guest_request = btrim(guest_request, E' \n\t'))
  );
comment on column public.reservation_offers.guest_request is
  'Permintaan Tamu opsional untuk Reservasi ini; terpisah dari catatan internal (guest_notes) dan profil tamu (guests).';

create function reservation_offer_private.guest_request_text(_raw text)
returns text language plpgsql immutable set search_path to '' as $function$
declare
  cleaned text := nullif(btrim(replace(replace(coalesce(_raw, ''), E'\r\n', E'\n'), E'\r', E'\n'), E' \n\t'), '');
begin
  if cleaned is null then return null; end if;
  if length(cleaned) > 500 then
    raise exception 'Permintaan Tamu maksimal 500 karakter.' using errcode = '22023';
  end if;
  if cleaned ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
    raise exception 'Permintaan Tamu berisi karakter yang tidak didukung.' using errcode = '22023';
  end if;
  return cleaned;
end
$function$;

create function reservation_offer_private.create_offer_with_request(_id uuid, _name text, _phone text, _address text,
  _room uuid, _package uuid, _start timestamptz, _guest_request text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  wanted text;
  existed boolean;
  stored text;
  result jsonb;
begin
  perform booking_quote_private.require_operator();
  wanted := reservation_offer_private.guest_request_text(_guest_request);
  -- Same advisory key as create_offer (re-entrant), so the existence check and the
  -- official creation are one serialized step for this idempotency id.
  perform pg_advisory_xact_lock(hashtextextended('offer:' || _id::text, 0));
  existed := exists (select 1 from public.reservation_offers where id = _id);
  -- Official creation keeps every existing validation, fingerprint and owner check.
  result := reservation_offer_private.create_offer(_id, _name, _phone, _address, _room, _package, _start);
  if existed then
    select q.guest_request into stored from public.reservation_offers q where q.id = _id;
    if stored is distinct from wanted then
      raise exception 'Permintaan penawaran sudah dipakai untuk data lain.';
    end if;
  elsif wanted is not null then
    update public.reservation_offers set guest_request = wanted where id = _id;
  end if;
  return result || jsonb_build_object('guest_request', wanted);
end
$function$;

create function reservation_offer_private.read_guest_request(_reservation uuid, _transaction uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  result jsonb;
begin
  perform booking_quote_private.require_operator();
  if (_reservation is null) = (_transaction is null) then
    raise exception 'Pilih satu Reservasi atau satu transaksi.' using errcode = '22023';
  end if;
  select jsonb_build_object('reservation_id', q.id, 'transaction_id', q.transaction_id,
    'transaction_number', tr.transaction_number, 'status', q.status, 'guest_request', q.guest_request)
  into result
  from public.reservation_offers q left join public.transactions tr on tr.id = q.transaction_id
  where (_reservation is not null and q.id = _reservation)
     or (_transaction is not null and q.transaction_id = _transaction);
  return coalesce(result, jsonb_build_object('reservation_id', null, 'transaction_id', _transaction,
    'transaction_number', null, 'status', null, 'guest_request', null));
end
$function$;

create function public.create_reservation_offer_with_request(_id uuid, _name text, _phone text, _address text,
  _room uuid, _package uuid, _start timestamptz, _guest_request text default null)
returns jsonb language sql set search_path to '' as $function$
  select reservation_offer_private.create_offer_with_request(_id, _name, _phone, _address, _room, _package, _start, _guest_request)
$function$;

create function public.read_reservation_guest_request(_reservation_id uuid default null, _transaction_id uuid default null)
returns jsonb language sql stable set search_path to '' as $function$
  select reservation_offer_private.read_guest_request(_reservation_id, _transaction_id)
$function$;

revoke all on function reservation_offer_private.guest_request_text(text),
  reservation_offer_private.create_offer_with_request(uuid,text,text,text,uuid,uuid,timestamptz,text),
  reservation_offer_private.read_guest_request(uuid,uuid),
  public.create_reservation_offer_with_request(uuid,text,text,text,uuid,uuid,timestamptz,text),
  public.read_reservation_guest_request(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function
  reservation_offer_private.create_offer_with_request(uuid,text,text,text,uuid,uuid,timestamptz,text),
  reservation_offer_private.read_guest_request(uuid,uuid),
  public.create_reservation_offer_with_request(uuid,text,text,text,uuid,uuid,timestamptz,text),
  public.read_reservation_guest_request(uuid,uuid) to authenticated;
