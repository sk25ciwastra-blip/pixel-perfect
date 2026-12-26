-- REVIEW ONLY, owner approval required for LIVE. Requires migrations 0042/0044.
-- Provision private buckets fnb-guest-proofs (2 MiB images) and fnb-guest-assets (2 MiB images)
-- through Lovable's native storage tooling before activation. No changes to Homestay tables.
begin;
create table b25_fnb_private.guest_access (
 id uuid primary key default gen_random_uuid(),
 transaction_id uuid not null, room_id uuid not null,
 code_hash bytea not null, created_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null, revoked_at timestamptz
);
create unique index fnb_guest_one_access on b25_fnb_private.guest_access(transaction_id) where revoked_at is null;
create index fnb_guest_room_code on b25_fnb_private.guest_access(room_id,code_hash) where revoked_at is null;
create table b25_fnb_private.guest_settings (
 singleton boolean primary key default true check(singleton),
 accepting_orders boolean not null default false,
 eta_minutes integer check(eta_minutes between 1 and 240),
 qris_path text,
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp()
);
alter table b25_fnb_private.guest_access enable row level security;
alter table b25_fnb_private.guest_settings enable row level security;
revoke all on b25_fnb_private.guest_access,b25_fnb_private.guest_settings from public,anon,authenticated;
alter table b25_fnb_private.orders add column origin text not null default 'STAFF',
 add column guest_access_id uuid references b25_fnb_private.guest_access(id),
 add column requested_method text,
 add column proof_path text unique,
 add column guest_feedback text check(char_length(guest_feedback)<=500),
 add constraint fnb_order_origin_check check(
 (origin='STAFF' and guest_access_id is null and requested_method is null and proof_path is null and guest_feedback is null)
 or (origin='GUEST_QR' and guest_access_id is not null and requested_method in ('CASH','QRIS')
 and ((requested_method='QRIS' and proof_path is not null) or (requested_method='CASH' and proof_path is null))));
create index fnb_guest_order_lookup on b25_fnb_private.orders(guest_access_id,created_at);

create function b25_fnb_private.guest_code_hash(_room uuid,_code text) returns bytea language sql immutable set search_path='' as $$
 select sha256(convert_to(_room::text||':'||upper(btrim(_code)),'UTF8'))
$$;
create function b25_fnb_private.guest_access_id(_room uuid,_code text) returns uuid language sql stable security definer set search_path='' as $$
 select a.id from b25_fnb_private.guest_access a
 join public.transactions t on t.id=a.transaction_id and t.room_id=a.room_id
 join public.rooms r on r.id=a.room_id
 where a.room_id=_room and _code ~ '^[A-Fa-f0-9]{12}$' and a.code_hash=b25_fnb_private.guest_code_hash(_room,_code)
 and a.revoked_at is null and a.expires_at>now() and t.status='check_in' and t.started_at is not null
 and t.checked_out_at is null and t.demo_archived_at is null and r.active
 limit 1
$$;
create function b25_fnb_private.guest_staff_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 return jsonb_build_object(
 'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'room_number',room_number) order by room_number) from public.rooms where active),'[]'::jsonb),
 'stays',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'room_id',r.id,'room_number',r.room_number,'guest_name',g.full_name,'access_expires',a.expires_at) order by r.room_number)
 from public.transactions t join public.rooms r on r.id=t.room_id join public.guests g on g.id=t.guest_id
 left join b25_fnb_private.guest_access a on a.transaction_id=t.id and a.room_id=r.id and a.revoked_at is null and a.expires_at>now()
 where t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active),'[]'::jsonb),
 'settings',coalesce((select to_jsonb(s)-'updated_by' from b25_fnb_private.guest_settings s where singleton),jsonb_build_object('accepting_orders',false,'eta_minutes',null,'qris_path',null)),
 'guest_orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'method',o.requested_method,'proof_path',case when exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path) then o.proof_path else null end,'feedback',o.guest_feedback))
 from b25_fnb_private.orders o where o.origin='GUEST_QR' and (o.status not in ('COMPLETE','CANCELLED') or o.id in (select h.id from b25_fnb_private.orders h where h.status in ('COMPLETE','CANCELLED') order by h.created_at desc,h.id limit 100))),'[]'::jsonb));
end $$;
create function b25_fnb_private.guest_issue_access(_transaction uuid,_revoke boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare stay record; code text; expiry timestamptz;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 select t.id,t.room_id into stay from public.transactions t join public.rooms r on r.id=t.room_id
 where t.id=_transaction and t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active for update of t;
 if not found then raise exception 'Sesi menginap tidak aktif'; end if;
 update b25_fnb_private.guest_access set revoked_at=clock_timestamp() where transaction_id=_transaction and revoked_at is null;
 if _revoke is true then return jsonb_build_object('revoked',true); end if;
 code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 expiry:=clock_timestamp()+interval '24 hours';
 insert into b25_fnb_private.guest_access(transaction_id,room_id,code_hash,created_by,expires_at)
 values(stay.id,stay.room_id,b25_fnb_private.guest_code_hash(stay.room_id,code),auth.uid(),expiry);
 return jsonb_build_object('code',code,'expires_at',expiry,'room_id',stay.room_id);
end $$;
create function b25_fnb_private.guest_save_settings(_open boolean,_eta integer,_qris_path text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not b25_fnb_private.is_owner() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _open is null or (_eta is not null and _eta not between 1 and 240) then raise exception 'Pengaturan tidak valid'; end if;
 if exists(select 1 from b25_fnb_private.orders where origin='GUEST_QR' and status='WAITING_PAYMENT' and requested_method='QRIS') and _qris_path is distinct from (select qris_path from b25_fnb_private.guest_settings where singleton) then raise exception 'Selesaikan pesanan QRIS yang menunggu pembayaran sebelum mengganti QRIS'; end if;
 if _qris_path is not null and not exists(select 1 from storage.objects where bucket_id='fnb-guest-assets' and name=_qris_path) then raise exception 'QRIS F&B belum tersedia'; end if;
 insert into b25_fnb_private.guest_settings(singleton,accepting_orders,eta_minutes,qris_path,updated_by) values(true,_open,_eta,_qris_path,auth.uid())
 on conflict(singleton) do update set accepting_orders=excluded.accepting_orders,eta_minutes=excluded.eta_minutes,qris_path=excluded.qris_path,updated_by=auth.uid(),updated_at=clock_timestamp();
 return true;
end $$;
create function b25_fnb_private.guest_catalog(_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare number text;
begin
 select room_number into number from public.rooms where id=_room and active;
 if not found then raise exception 'QR kamar tidak tersedia'; end if;
 return jsonb_build_object('room_number',number,
 'accepting_orders',coalesce((select accepting_orders from b25_fnb_private.guest_settings where singleton),false),
 'eta_minutes',(select eta_minutes from b25_fnb_private.guest_settings where singleton),
 'qris_path',(select qris_path from b25_fnb_private.guest_settings where singleton),
 'menu',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'category',c.name,'description',m.description,'price',m.price,'revision',m.revision,'status',m.status,'photo_path',m.photo_path) order by c.name,m.name,m.id)
 from public.fnb_menu_items m join public.fnb_categories c on c.id=m.category_id where m.status in ('AVAILABLE','SOLD_OUT')),'[]'::jsonb));
end $$;
create function b25_fnb_private.guest_orders(_room uuid,_code text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare access_id uuid;
begin
 access_id:=b25_fnb_private.guest_access_id(_room,_code);
 if access_id is null then raise exception 'Kode akses tidak valid atau sesi menginap berakhir'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'request_id',o.request_id,'status',o.status,'total',o.total,'items',o.items,'note',o.note,'method',o.requested_method,'created_at',o.created_at,'proof_path',case when o.status='WAITING_PAYMENT' and not exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path) then o.proof_path else null end,'proof_received',exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path),'feedback',o.guest_feedback) order by o.created_at desc,o.id)
 from b25_fnb_private.orders o where o.guest_access_id=access_id),'[]'::jsonb);
end $$;
create function b25_fnb_private.guest_create(_room uuid,_code text,_request_id uuid,_items jsonb,_note text,_total bigint,_method text) returns uuid language plpgsql security definer set search_path='' as $$
declare access_id uuid; stay record; existing b25_fnb_private.orders%rowtype; payload jsonb; line record; menu public.fnb_menu_items%rowtype;
 snapshot jsonb:='[]'; computed bigint:=0; new_id uuid; proof text;
begin
 access_id:=b25_fnb_private.guest_access_id(_room,_code);
 if access_id is null then raise exception 'Kode akses tidak valid atau sesi menginap berakhir'; end if;
 select a.transaction_id,r.room_number,g.full_name into stay from b25_fnb_private.guest_access a
 join public.transactions t on t.id=a.transaction_id and t.room_id=a.room_id join public.rooms r on r.id=t.room_id join public.guests g on g.id=t.guest_id
 where a.id=access_id and a.revoked_at is null and a.expires_at>now() and t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active
 for share of t,r,a;
 if not found then raise exception 'Sesi menginap berakhir'; end if;
 if _request_id is null or _total is null or _total<=0 or _note is null or char_length(_note)>500 or _items is null or jsonb_typeof(_items)<>'array' or _method is null or _method not in ('CASH','QRIS') then raise exception 'Pesanan tidak valid'; end if;
 if jsonb_array_length(_items) not between 1 and 50 then raise exception 'Pilih 1–50 jenis menu'; end if;
 payload:=jsonb_build_object('items',_items,'note',_note,'total',_total,'method',_method);
 perform pg_advisory_xact_lock(hashtextextended(stay.transaction_id::text||':fnb-guest',0));
 select * into existing from b25_fnb_private.orders where created_by=access_id and request_id=_request_id;
 if found then
  if existing.request_payload is distinct from payload then raise exception 'ID pesanan sudah digunakan untuk isi berbeda'; end if;
  return existing.id;
 end if;
 if not exists(select 1 from b25_fnb_private.guest_settings where singleton and accepting_orders and (_method='CASH' or qris_path is not null)) then raise exception 'Pemesanan atau metode pembayaran belum tersedia'; end if;
 if (select count(*) from b25_fnb_private.orders where transaction_id=stay.transaction_id and origin='GUEST_QR' and status='WAITING_PAYMENT')>=3
 or (select count(*) from b25_fnb_private.orders where transaction_id=stay.transaction_id and origin='GUEST_QR' and created_at>now()-interval '1 hour')>=10 then raise exception 'Batas pesanan sementara tercapai. Hubungi petugas.'; end if;
 if (select count(distinct x.id) from jsonb_to_recordset(_items) x(id uuid))<>jsonb_array_length(_items) then raise exception 'Menu ganda atau tidak valid'; end if;
 for line in select * from jsonb_to_recordset(_items) x(id uuid,revision uuid,quantity integer,price integer) order by id loop
  if line.quantity is null or line.quantity not between 1 and 99 or line.revision is null or line.price is null then raise exception 'Jumlah/harga menu tidak valid'; end if;
  select * into menu from public.fnb_menu_items where id=line.id for share;
  if not found or menu.status<>'AVAILABLE' or menu.revision<>line.revision or menu.price<>line.price then raise exception 'Menu atau harga berubah. Muat ulang.'; end if;
  computed:=computed+menu.price::bigint*line.quantity;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('id',menu.id,'revision',menu.revision,'name',menu.name,'price',menu.price,'quantity',line.quantity));
 end loop;
 if computed<>_total then raise exception 'Total pesanan berubah. Muat ulang.'; end if;
 if _method='QRIS' then proof:=gen_random_uuid()::text||'/'||gen_random_uuid()::text; end if;
 insert into b25_fnb_private.orders(request_id,request_payload,transaction_id,room_id,room_number,guest_name,note,items,total,created_by,origin,guest_access_id,requested_method,proof_path)
 values(_request_id,payload,stay.transaction_id,_room,stay.room_number,stay.full_name,btrim(_note),snapshot,computed,access_id,'GUEST_QR',access_id,_method,proof) returning id into new_id;
 insert into b25_fnb_private.order_events(order_id,status,actor,actor_name) values(new_id,'WAITING_PAYMENT',access_id,'Tamu (QR)');
 return new_id;
end $$;
create function b25_fnb_private.guest_feedback(_room uuid,_code text,_order uuid,_feedback text) returns boolean language plpgsql security definer set search_path='' as $$
declare access_id uuid;
begin
 access_id:=b25_fnb_private.guest_access_id(_room,_code);
 if access_id is null or _feedback is null or char_length(btrim(_feedback)) not between 1 and 500 then raise exception 'Saran atau kode akses tidak valid'; end if;
 update b25_fnb_private.orders set guest_feedback=btrim(_feedback) where id=_order and guest_access_id=access_id and status='COMPLETE' and guest_feedback is null;
 if not found then raise exception 'Saran hanya dapat dikirim sekali untuk pesanan selesai'; end if;
 return true;
end $$;
-- Anonymous storage capability is an unguessable exact object name issued only for this pending QRIS order.
create function b25_fnb_private.guest_proof_allowed(_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from b25_fnb_private.orders o join b25_fnb_private.guest_access a on a.id=o.guest_access_id join public.transactions t on t.id=o.transaction_id and t.room_id=o.room_id join public.rooms r on r.id=t.room_id
 where o.proof_path=_path and o.status='WAITING_PAYMENT' and o.requested_method='QRIS' and a.revoked_at is null and a.expires_at>now()
 and t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active)
$$;
create function b25_fnb_private.guest_menu_photo_allowed(_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.fnb_menu_items where photo_path=_path and status in ('AVAILABLE','SOLD_OUT'))
$$;
create function b25_fnb_private.guest_qris_allowed(_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from b25_fnb_private.guest_settings where singleton and qris_path=_path)
$$;
create function b25_fnb_private.guest_payment_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.origin='GUEST_QR' and old.status='WAITING_PAYMENT' and new.status='RECEIVED' then
  if new.payment_method is distinct from old.requested_method then raise exception 'Metode pembayaran berbeda dari pilihan tamu'; end if;
  if old.requested_method='QRIS' and not exists(select 1 from storage.objects where bucket_id='fnb-guest-proofs' and name=old.proof_path) then raise exception 'Bukti pembayaran QRIS belum tersedia'; end if;
 end if;
 return new;
end $$;
create trigger fnb_guest_payment_guard before update on b25_fnb_private.orders for each row execute function b25_fnb_private.guest_payment_guard();

-- Private buckets provision separately via native storage API with image-only 2MiB limits.
create policy fnb_guest_catalog_photo on storage.objects for select to anon,authenticated using (bucket_id='fnb-menu-photos' and b25_fnb_private.guest_menu_photo_allowed(name));
create policy fnb_guest_qris_read on storage.objects for select to anon,authenticated using (bucket_id='fnb-guest-assets' and b25_fnb_private.guest_qris_allowed(name));
create policy fnb_guest_qris_owner_read on storage.objects for select to authenticated using(bucket_id='fnb-guest-assets' and (select b25_fnb_private.is_owner()));
create policy fnb_guest_qris_upload on storage.objects for insert to authenticated with check(bucket_id='fnb-guest-assets' and (select b25_fnb_private.is_owner()) and name ~ '^[0-9a-f-]{36}\.(png|jpg|webp)$');
create policy fnb_guest_proof_upload on storage.objects for insert to anon,authenticated with check(bucket_id='fnb-guest-proofs' and b25_fnb_private.guest_proof_allowed(name));
create policy fnb_guest_proof_staff_read on storage.objects for select to authenticated using(bucket_id='fnb-guest-proofs' and (select b25_fnb_private.can_stock()));

create function public.fnb_guest_staff_context() returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.guest_staff_context()$$;
create function public.fnb_guest_issue_access(_transaction uuid,_revoke boolean) returns jsonb language sql security invoker set search_path='' as $$select b25_fnb_private.guest_issue_access(_transaction,_revoke)$$;
create function public.fnb_guest_save_settings(_open boolean,_eta integer,_qris_path text) returns boolean language sql security invoker set search_path='' as $$select b25_fnb_private.guest_save_settings(_open,_eta,_qris_path)$$;
create function public.fnb_guest_catalog(_room uuid) returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.guest_catalog(_room)$$;
create function public.fnb_guest_orders(_room uuid,_code text) returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.guest_orders(_room,_code)$$;
create function public.fnb_guest_create(_room uuid,_code text,_request_id uuid,_items jsonb,_note text,_total bigint,_method text) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.guest_create(_room,_code,_request_id,_items,_note,_total,_method)$$;
create function public.fnb_guest_feedback(_room uuid,_code text,_order uuid,_feedback text) returns boolean language sql security invoker set search_path='' as $$select b25_fnb_private.guest_feedback(_room,_code,_order,_feedback)$$;
-- Explicit privileges, never blanket grant.
revoke all on function b25_fnb_private.guest_code_hash(uuid,text),b25_fnb_private.guest_access_id(uuid,text),b25_fnb_private.guest_payment_guard(),b25_fnb_private.guest_staff_context(),b25_fnb_private.guest_issue_access(uuid,boolean),b25_fnb_private.guest_save_settings(boolean,integer,text),b25_fnb_private.guest_catalog(uuid),b25_fnb_private.guest_orders(uuid,text),b25_fnb_private.guest_create(uuid,text,uuid,jsonb,text,bigint,text),b25_fnb_private.guest_feedback(uuid,text,uuid,text),b25_fnb_private.guest_proof_allowed(text),b25_fnb_private.guest_menu_photo_allowed(text),b25_fnb_private.guest_qris_allowed(text),public.fnb_guest_staff_context(),public.fnb_guest_issue_access(uuid,boolean),public.fnb_guest_save_settings(boolean,integer,text),public.fnb_guest_catalog(uuid),public.fnb_guest_orders(uuid,text),public.fnb_guest_create(uuid,text,uuid,jsonb,text,bigint,text),public.fnb_guest_feedback(uuid,text,uuid,text) from public,anon,authenticated;
grant usage on schema b25_fnb_private to anon;
grant execute on function b25_fnb_private.guest_staff_context(),b25_fnb_private.guest_issue_access(uuid,boolean),b25_fnb_private.guest_save_settings(boolean,integer,text),public.fnb_guest_staff_context(),public.fnb_guest_issue_access(uuid,boolean),public.fnb_guest_save_settings(boolean,integer,text) to authenticated;
grant execute on function b25_fnb_private.guest_catalog(uuid),b25_fnb_private.guest_orders(uuid,text),b25_fnb_private.guest_create(uuid,text,uuid,jsonb,text,bigint,text),b25_fnb_private.guest_feedback(uuid,text,uuid,text),b25_fnb_private.guest_proof_allowed(text),b25_fnb_private.guest_menu_photo_allowed(text),b25_fnb_private.guest_qris_allowed(text),public.fnb_guest_catalog(uuid),public.fnb_guest_orders(uuid,text),public.fnb_guest_create(uuid,text,uuid,jsonb,text,bigint,text),public.fnb_guest_feedback(uuid,text,uuid,text) to anon,authenticated;
commit;
