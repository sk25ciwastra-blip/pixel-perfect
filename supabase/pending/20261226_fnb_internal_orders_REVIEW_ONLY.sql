-- REVIEW ONLY: Stage 3 internal F&B. Requires activated 0042_fnb_catalog.
-- Never apply without specific Owner approval. No Homestay payment/cash/closing writes.
begin;
create table b25_fnb_private.orders (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  request_payload jsonb not null,
  transaction_id uuid not null,
  room_id uuid not null,
  room_number text not null,
  guest_name text not null,
  note text not null check (char_length(note)<=500),
  items jsonb not null check (jsonb_typeof(items)='array'),
  total bigint not null check (total>0),
  status text not null default 'WAITING_PAYMENT' check (status in ('WAITING_PAYMENT','RECEIVED','PREPARING','READY','COMPLETE','CANCELLED')),
  payment_method text check (payment_method in ('CASH','QRIS')),
  paid_at timestamptz,
  paid_by uuid,
  created_by uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  revision uuid not null default gen_random_uuid(),
  unique(created_by,request_id),
  check ((status in ('WAITING_PAYMENT','CANCELLED') and payment_method is null and paid_at is null and paid_by is null)
    or (status in ('RECEIVED','PREPARING','READY','COMPLETE') and payment_method is not null and paid_at is not null and paid_by is not null))
);
create table b25_fnb_private.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references b25_fnb_private.orders(id) on delete restrict,
  status text not null,
  actor uuid not null,
  actor_name text not null,
  occurred_at timestamptz not null default clock_timestamp()
);
create index fnb_orders_queue on b25_fnb_private.orders(status,created_at);
create index fnb_order_events_order on b25_fnb_private.order_events(order_id,id);
alter table b25_fnb_private.orders enable row level security;
alter table b25_fnb_private.order_events enable row level security;
revoke all on b25_fnb_private.orders,b25_fnb_private.order_events from public,anon,authenticated;

create function b25_fnb_private.order_actor_name() returns text language sql stable security definer set search_path='' as $$
 select case when b25_fnb_private.is_owner() then 'Owner' else coalesce((select e.name from public.employees e where e.user_id=auth.uid() and e.active limit 1),'Petugas') end
$$;
create function b25_fnb_private.order_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 return jsonb_build_object(
 'stays',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'room_id',r.id,'room_number',r.room_number,'guest_name',g.full_name,'transaction_number',t.transaction_number) order by r.room_number)
 from public.transactions t join public.rooms r on r.id=t.room_id join public.guests g on g.id=t.guest_id
 where t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active),'[]'::jsonb),
 'menu',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'category',c.name,'price',m.price,'revision',m.revision) order by c.name,m.name,m.id)
 from public.fnb_menu_items m join public.fnb_categories c on c.id=m.category_id where m.status='AVAILABLE'),'[]'::jsonb),
 'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'own_request_id',case when o.created_by=auth.uid() then o.request_id else null end,'revision',o.revision,'room_number',o.room_number,'guest_name',o.guest_name,
 'note',o.note,'items',o.items,'total',o.total,'status',o.status,'payment_method',o.payment_method,'paid_at',o.paid_at,'created_at',o.created_at,
 'current_room',case when t.status='check_in' and t.checked_out_at is null and t.demo_archived_at is null and r.active then r.room_number else null end,
 'events',coalesce((select jsonb_agg(jsonb_build_object('status',e.status,'actor_name',e.actor_name,'occurred_at',e.occurred_at) order by e.id) from b25_fnb_private.order_events e where e.order_id=o.id),'[]'::jsonb))
 order by o.created_at desc,o.id) from b25_fnb_private.orders o
 left join public.transactions t on t.id=o.transaction_id left join public.rooms r on r.id=t.room_id
 where o.status not in ('COMPLETE','CANCELLED') or o.id in (select h.id from b25_fnb_private.orders h where h.status in ('COMPLETE','CANCELLED') order by h.created_at desc,h.id limit 100)),'[]'::jsonb));
end $$;

create function b25_fnb_private.order_create(_request_id uuid,_transaction_id uuid,_room_id uuid,_items jsonb,_note text,_total bigint) returns uuid
language plpgsql security definer set search_path='' as $$
declare existing b25_fnb_private.orders%rowtype; payload jsonb; stay record; line record; menu public.fnb_menu_items%rowtype;
 snapshot jsonb:='[]'; computed bigint:=0; new_id uuid;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _request_id is null or _transaction_id is null or _room_id is null or _total is null or _total<=0
 or _note is null or char_length(_note)>500 or _items is null or jsonb_typeof(_items)<>'array' then raise exception 'Pesanan tidak valid'; end if;
 if jsonb_array_length(_items) not between 1 and 50 then raise exception 'Pilih 1–50 jenis menu'; end if;
 payload:=jsonb_build_object('transaction',_transaction_id,'room',_room_id,'items',_items,'note',_note,'total',_total);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':'||_request_id::text,0));
 select * into existing from b25_fnb_private.orders where created_by=auth.uid() and request_id=_request_id;
 if found then
   if existing.request_payload is distinct from payload then raise exception 'ID pesanan sudah digunakan untuk isi berbeda'; end if;
   return existing.id;
 end if;
 select t.id,r.room_number,g.full_name into stay from public.transactions t join public.rooms r on r.id=t.room_id join public.guests g on g.id=t.guest_id
 where t.id=_transaction_id and t.room_id=_room_id and t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active
 for share of t,r;
 if not found then raise exception 'Kamar atau status menginap berubah. Muat ulang.'; end if;
 if (select count(distinct x.id) from jsonb_to_recordset(_items) x(id uuid))<>jsonb_array_length(_items) then raise exception 'Menu ganda atau tidak valid'; end if;
 for line in select * from jsonb_to_recordset(_items) x(id uuid,revision uuid,quantity integer,price integer) order by id loop
   if line.quantity is null or line.quantity not between 1 and 99 or line.revision is null or line.price is null then raise exception 'Jumlah/harga menu tidak valid'; end if;
   select * into menu from public.fnb_menu_items where id=line.id for share;
   if not found or menu.status<>'AVAILABLE' or menu.revision<>line.revision or menu.price<>line.price then raise exception 'Menu atau harga berubah. Muat ulang.'; end if;
   computed:=computed+menu.price::bigint*line.quantity;
   snapshot:=snapshot||jsonb_build_array(jsonb_build_object('id',menu.id,'revision',menu.revision,'name',menu.name,'price',menu.price,'quantity',line.quantity));
 end loop;
 if computed<>_total then raise exception 'Total pesanan berubah. Muat ulang.'; end if;
 insert into b25_fnb_private.orders(request_id,request_payload,transaction_id,room_id,room_number,guest_name,note,items,total,created_by)
 values(_request_id,payload,_transaction_id,_room_id,stay.room_number,stay.full_name,btrim(_note),snapshot,computed,auth.uid()) returning id into new_id;
 insert into b25_fnb_private.order_events(order_id,status,actor,actor_name) values(new_id,'WAITING_PAYMENT',auth.uid(),b25_fnb_private.order_actor_name());
 return new_id;
end $$;

create function b25_fnb_private.order_advance(_id uuid,_revision uuid,_next text,_method text,_amount bigint) returns uuid
language plpgsql security definer set search_path='' as $$
declare o b25_fnb_private.orders%rowtype; line record; menu public.fnb_menu_items%rowtype; result uuid;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 select * into o from b25_fnb_private.orders where id=_id for update;
 if not found then raise exception 'Pesanan tidak ditemukan'; end if;
 if _revision is null or _next is null then raise exception 'Tindakan tidak valid'; end if;
 if o.revision<>_revision then raise exception 'Pesanan sudah berubah. Muat ulang.'; end if;
 if not ((o.status='WAITING_PAYMENT' and _next in ('RECEIVED','CANCELLED')) or (o.status='RECEIVED' and _next='PREPARING')
 or (o.status='PREPARING' and _next='READY') or (o.status='READY' and _next='COMPLETE')) then raise exception 'Urutan status tidak valid'; end if;
 if _next='RECEIVED' then
   if _method is null or _method not in ('CASH','QRIS') or _amount is distinct from o.total then raise exception 'Konfirmasi metode dan nominal pembayaran F&B yang tepat'; end if;
   perform 1 from public.transactions t join public.rooms r on r.id=t.room_id where t.id=o.transaction_id and t.room_id=o.room_id and t.status='check_in'
    and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active for share of t,r;
   if not found then raise exception 'Kamar atau status menginap berubah. Batalkan pesanan belum dibayar.'; end if;
   for line in select * from jsonb_to_recordset(o.items) x(id uuid,revision uuid,price integer) order by id loop
     select * into menu from public.fnb_menu_items where id=line.id for share;
     if not found or menu.status<>'AVAILABLE' or menu.price<>line.price or menu.revision<>line.revision then raise exception 'Menu berubah. Periksa sebelum menerima pembayaran.'; end if;
   end loop;
 elsif _method is not null or _amount is not null then raise exception 'Pembayaran hanya dapat dicatat sekali'; end if;
 update b25_fnb_private.orders set status=_next,revision=gen_random_uuid(),
 payment_method=case when _next='RECEIVED' then _method else payment_method end,
 paid_at=case when _next='RECEIVED' then clock_timestamp() else paid_at end,
 paid_by=case when _next='RECEIVED' then auth.uid() else paid_by end
 where id=_id returning revision into result;
 insert into b25_fnb_private.order_events(order_id,status,actor,actor_name) values(_id,_next,auth.uid(),b25_fnb_private.order_actor_name());
 return result;
end $$;

-- Public invoker wrappers; private definer functions independently check the authenticated actor.
create function public.fnb_order_context() returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.order_context()$$;
create function public.fnb_order_create(_request_id uuid,_transaction_id uuid,_room_id uuid,_items jsonb,_note text,_total bigint) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.order_create(_request_id,_transaction_id,_room_id,_items,_note,_total)$$;
create function public.fnb_order_advance(_id uuid,_revision uuid,_next text,_method text,_amount bigint) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.order_advance(_id,_revision,_next,_method,_amount)$$;
revoke all on function b25_fnb_private.order_actor_name(),b25_fnb_private.order_context(),b25_fnb_private.order_create(uuid,uuid,uuid,jsonb,text,bigint),b25_fnb_private.order_advance(uuid,uuid,text,text,bigint),public.fnb_order_context(),public.fnb_order_create(uuid,uuid,uuid,jsonb,text,bigint),public.fnb_order_advance(uuid,uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function b25_fnb_private.order_context(),b25_fnb_private.order_create(uuid,uuid,uuid,jsonb,text,bigint),b25_fnb_private.order_advance(uuid,uuid,text,text,bigint),public.fnb_order_context(),public.fnb_order_create(uuid,uuid,uuid,jsonb,text,bigint),public.fnb_order_advance(uuid,uuid,text,text,bigint) to authenticated;
commit;
