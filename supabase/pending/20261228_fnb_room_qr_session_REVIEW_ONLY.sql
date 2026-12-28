-- REVIEW ONLY. Requires 0047 service-ticket migration; separate Owner LIVE approval.
-- Permanent QR identifies a room, not physical presence. Each browser gets an independent
-- 256-bit secret, stored as a hash; never return existing orders to a new device.
-- No changes to financial/order writer, storage proof rules, pricing, or printer.
begin;
alter table b25_fnb_private.guest_access
 add column access_kind text not null default 'STAFF_CODE' check(access_kind in ('STAFF_CODE','QR_DEVICE'));
drop index b25_fnb_private.fnb_guest_one_access;
create unique index fnb_guest_one_access on b25_fnb_private.guest_access(transaction_id) where revoked_at is null and access_kind='STAFF_CODE';
create unique index fnb_guest_device_token on b25_fnb_private.guest_access(room_id,code_hash) where access_kind='QR_DEVICE';
create index fnb_guest_device_stay on b25_fnb_private.guest_access(transaction_id,created_at) where access_kind='QR_DEVICE';
create or replace function b25_fnb_private.guest_access_id(_room uuid,_code text) returns uuid language sql stable security definer set search_path='' as $$
 select a.id from b25_fnb_private.guest_access a
 join public.transactions t on t.id=a.transaction_id and t.room_id=a.room_id
 join public.rooms r on r.id=a.room_id
 where a.room_id=_room and ((a.access_kind='STAFF_CODE' and _code ~ '^[A-Fa-f0-9]{12} and a.code_hash=b25_fnb_private.guest_code_hash(_room,_code)
 and a.revoked_at is null and a.expires_at>now() and t.status='check_in' and t.started_at is not null
 and t.checked_out_at is null and t.demo_archived_at is null and r.active
 limit 1
$$;
) or (a.access_kind='QR_DEVICE' and _code ~ '^[A-Fa-f0-9]{64} and a.code_hash=b25_fnb_private.guest_code_hash(_room,_code)
 and a.revoked_at is null and a.expires_at>now() and t.status='check_in' and t.started_at is not null
 and t.checked_out_at is null and t.demo_archived_at is null and r.active
 limit 1
$$;
)) and a.code_hash=b25_fnb_private.guest_code_hash(_room,_code)
 and a.revoked_at is null and a.expires_at>now() and t.status='check_in' and t.started_at is not null
 and t.checked_out_at is null and t.demo_archived_at is null and r.active
 limit 1
$$;

create or replace function b25_fnb_private.guest_staff_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 return jsonb_build_object('room_qr_enabled',true,
 'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'room_number',room_number) order by room_number) from public.rooms where active),'[]'::jsonb),
 'stays',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'room_id',r.id,'room_number',r.room_number,'guest_name',g.full_name,'access_expires',a.expires_at) order by r.room_number)
 from public.transactions t join public.rooms r on r.id=t.room_id join public.guests g on g.id=t.guest_id
 left join b25_fnb_private.guest_access a on a.transaction_id=t.id and a.room_id=r.id and a.access_kind='STAFF_CODE' and a.revoked_at is null and a.expires_at>now()
 where t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active),'[]'::jsonb),
 'settings',coalesce((select to_jsonb(s)-'updated_by' from b25_fnb_private.guest_settings s where singleton),jsonb_build_object('accepting_orders',false,'eta_minutes',null,'qris_path',null)),
 'guest_orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'method',o.requested_method,'proof_path',case when exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path) then o.proof_path else null end,'feedback',o.guest_feedback))
 from b25_fnb_private.orders o where o.origin='GUEST_QR' and (o.status not in ('COMPLETE','CANCELLED') or o.id in (select h.id from b25_fnb_private.orders h where h.status in ('COMPLETE','CANCELLED') order by h.created_at desc,h.id limit 100))),'[]'::jsonb));
end $$;

create or replace function b25_fnb_private.guest_catalog(_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare number text;
begin
 select room_number into number from public.rooms where id=_room and active;
 if not found then raise exception 'QR kamar tidak tersedia'; end if;
 return jsonb_build_object('room_number',number,'cash_on_delivery',true,'room_qr_enabled',true,
 'accepting_orders',coalesce((select accepting_orders from b25_fnb_private.guest_settings where singleton),false),
 'eta_minutes',(select eta_minutes from b25_fnb_private.guest_settings where singleton),
 'qris_path',(select qris_path from b25_fnb_private.guest_settings where singleton),
 'menu',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'category',c.name,'description',m.description,'price',m.price,'revision',m.revision,'status',m.status,'photo_path',m.photo_path) order by c.name,m.name,m.id)
 from public.fnb_menu_items m join public.fnb_categories c on c.id=m.category_id where m.status in ('AVAILABLE','SOLD_OUT')),'[]'::jsonb));
end $$;

create function b25_fnb_private.guest_open_room(_room uuid,_token text) returns boolean language plpgsql security definer set search_path='' as $$
declare stay_id uuid; existing uuid; hashed bytea; device_id uuid:=gen_random_uuid();
begin
 if _room is null or _token is null or _token !~ '^[A-Fa-f0-9]{64}$' then raise exception 'Sesi QR tidak valid'; end if;
 hashed:=b25_fnb_private.guest_code_hash(_room,_token);
 -- Refuse to rebind a previously issued capability to a later stay.
 select a.id into existing from b25_fnb_private.guest_access a where a.room_id=_room and a.code_hash=hashed and a.access_kind='QR_DEVICE';
 if found then
  if b25_fnb_private.guest_access_id(_room,_token)=existing then return true; end if;
  raise exception 'Sesi QR berakhir. Muat ulang katalog.';
 end if;
 if not exists(select 1 from b25_fnb_private.guest_settings where singleton and accepting_orders) then raise exception 'Pemesanan sedang ditutup'; end if;
 -- Lock the room's active stay; ambiguous or unavailable rooms fail closed.
 select t.id into stay_id from public.transactions t join public.rooms r on r.id=t.room_id
 where t.room_id=_room and t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active
 and (select count(*) from public.transactions x where x.room_id=_room and x.status='check_in' and x.started_at is not null and x.checked_out_at is null and x.demo_archived_at is null)=1
 for update of t;
 if not found then raise exception 'Pemesanan kamar tidak tersedia. Hubungi receptionist.'; end if;
 -- Race-safe retry with the same browser token after taking the stay lock.
 select a.id into existing from b25_fnb_private.guest_access a where a.room_id=_room and a.code_hash=hashed and a.access_kind='QR_DEVICE';
 if found then
  if b25_fnb_private.guest_access_id(_room,_token)=existing then return true; end if;
  raise exception 'Sesi QR berakhir. Muat ulang katalog.';
 end if;
 if (select count(*) from b25_fnb_private.guest_access a where a.transaction_id=stay_id and a.access_kind='QR_DEVICE' and a.created_at>now()-interval '1 hour')>=20 then
  raise exception 'Batas sesi QR sementara tercapai. Hubungi receptionist.';
 end if;
 insert into b25_fnb_private.guest_access(id,transaction_id,room_id,code_hash,created_by,expires_at,access_kind)
 values(device_id,stay_id,_room,hashed,device_id,clock_timestamp()+interval '24 hours','QR_DEVICE');
 return true;
end $$;
create function public.fnb_guest_open_room(_room uuid,_token text) returns boolean language sql security invoker set search_path='' as $$select b25_fnb_private.guest_open_room(_room,_token)$$;
revoke all on function b25_fnb_private.guest_open_room(uuid,text),public.fnb_guest_open_room(uuid,text) from public,anon,authenticated;
grant execute on function b25_fnb_private.guest_open_room(uuid,text),public.fnb_guest_open_room(uuid,text) to anon,authenticated;
commit;
