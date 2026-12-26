-- REVIEW ONLY: no application before Owner approval and CI/UAT.
-- F&B COD and immutable two-stage tickets, after native 0046. No Homestay finance writes.
set local lock_timeout = '5s';
lock table b25_fnb_private.orders in share row exclusive mode;
alter table b25_fnb_private.orders add column service_number text unique;
update b25_fnb_private.orders o set service_number=s.transaction_number from b25_fnb_private.sales s where s.order_id=o.id;
do $$
declare c record; n integer:=0;
begin
 for c in select conname from pg_constraint where conrelid='b25_fnb_private.orders'::regclass and contype='c'
  and pg_get_constraintdef(oid) like '%paid_at%' and pg_get_constraintdef(oid) like '%paid_by%' and pg_get_constraintdef(oid) like '%WAITING_PAYMENT%'
 loop execute format('alter table b25_fnb_private.orders drop constraint %I',c.conname); n:=n+1; end loop;
 if n<>1 then raise exception 'Unexpected F&B payment invariant count: %',n; end if;
end $$;
alter table b25_fnb_private.orders add constraint fnb_service_payment_invariant check (
 (status in ('WAITING_PAYMENT','CANCELLED') and payment_method is null and paid_at is null and paid_by is null and service_number is null)
 or (status in ('RECEIVED','PREPARING','READY','COMPLETE') and service_number is not null and payment_method is not null and paid_at is not null and paid_by is not null)
 or (status in ('RECEIVED','PREPARING','READY') and service_number is not null and payment_method is not distinct from 'CASH' and origin='GUEST_QR' and requested_method is not distinct from 'CASH' and paid_at is null and paid_by is null)
);
create or replace function b25_fnb_private.capture_sale() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.paid_at is null and new.paid_at is not null then
  insert into b25_fnb_private.sales(order_id,transaction_number,room_number,items,note,total,payment_method,paid_at,paid_by,paid_by_name)
  values(new.id,new.service_number,new.room_number,new.items,new.note,new.total,new.payment_method,new.paid_at,new.paid_by,b25_fnb_private.order_actor_name());
 end if;
 return new;
end $$;
create or replace function b25_fnb_private.order_advance(_id uuid,_revision uuid,_next text,_method text,_amount bigint) returns uuid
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
   if _method is null or _method not in ('CASH','QRIS') or (_amount is distinct from o.total and not (_amount is null and _method='CASH' and o.origin='GUEST_QR' and o.requested_method='CASH')) then raise exception 'Konfirmasi metode dan nominal pembayaran F&B yang tepat'; end if;
   perform 1 from public.transactions t join public.rooms r on r.id=t.room_id where t.id=o.transaction_id and t.room_id=o.room_id and t.status='check_in'
    and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active for share of t,r;
   if not found then raise exception 'Kamar atau status menginap berubah. Batalkan pesanan belum dibayar.'; end if;
   for line in select * from jsonb_to_recordset(o.items) x(id uuid,revision uuid,price integer) order by id loop
     select * into menu from public.fnb_menu_items where id=line.id for share;
     if not found or menu.status<>'AVAILABLE' or menu.price<>line.price or menu.revision<>line.revision then raise exception 'Menu berubah. Periksa sebelum menerima pembayaran.'; end if;
   end loop;
 elsif _next='COMPLETE' and o.paid_at is null then
   if o.payment_method is distinct from 'CASH' or _method is distinct from 'CASH' or _amount is distinct from o.total then raise exception 'Konfirmasi uang CASH diterima sebelum menyelesaikan pesanan'; end if;
 elsif _method is not null or _amount is not null then raise exception 'Pembayaran hanya dapat dicatat sekali'; end if;
 update b25_fnb_private.orders set status=_next,revision=gen_random_uuid(),
 service_number=case when _next='RECEIVED' then b25_fnb_private.next_sale_number() else service_number end,
 payment_method=case when _next='RECEIVED' then _method else payment_method end,
 paid_at=case when (_next='RECEIVED' or (_next='COMPLETE' and o.paid_at is null)) and _amount is not null then clock_timestamp() else paid_at end,
 paid_by=case when (_next='RECEIVED' or (_next='COMPLETE' and o.paid_at is null)) and _amount is not null then auth.uid() else paid_by end
 where id=_id returning revision into result;
 insert into b25_fnb_private.order_events(order_id,status,actor,actor_name) values(_id,_next,auth.uid(),b25_fnb_private.order_actor_name());
 return result;
end $$;


create table b25_fnb_private.service_tickets(
 id uuid primary key default gen_random_uuid(), order_id uuid not null references b25_fnb_private.orders(id),
 kind text not null check(kind in ('KITCHEN','DELIVERY')), snapshot jsonb not null, unique(order_id,kind)
);
create table b25_fnb_private.service_print_requests(
 request_id uuid primary key, ticket_id uuid not null references b25_fnb_private.service_tickets(id),
 print_no integer not null check(print_no between 1 and 9999), actor uuid not null, terminal_id text not null,
 requested_at timestamptz not null default clock_timestamp(),unique(ticket_id,print_no)
);
alter table b25_fnb_private.service_tickets enable row level security;
alter table b25_fnb_private.service_print_requests enable row level security;
revoke all on b25_fnb_private.service_tickets,b25_fnb_private.service_print_requests from public,anon,authenticated;
create function b25_fnb_private.capture_service_ticket() returns trigger language plpgsql security definer set search_path='' as $$
declare k text; room text;
begin
 if old.status='WAITING_PAYMENT' and new.status='RECEIVED' then k:='KITCHEN';
 elsif old.status='PREPARING' and new.status='READY' then k:='DELIVERY';
 else return new; end if;
 select r.room_number into room from public.transactions t join public.rooms r on r.id=t.room_id
 where t.id=new.transaction_id and t.status='check_in' and t.checked_out_at is null and t.demo_archived_at is null and r.active for share of t,r;
 if room is null then raise exception 'Tamu tidak lagi check-in, koordinasikan pengantaran'; end if;
 insert into b25_fnb_private.service_tickets(order_id,kind,snapshot) values(new.id,k,jsonb_build_object(
 'transaction_number',new.service_number,'room',room,'guest_name',new.guest_name,'issued_at',clock_timestamp(),
 'served_by',b25_fnb_private.order_actor_name(),'method',new.payment_method,'paid',new.paid_at is not null,'note',new.note,'items',new.items,'total',new.total));
 return new;
end $$;
create trigger fnb_capture_service_ticket after update of status on b25_fnb_private.orders for each row execute function b25_fnb_private.capture_service_ticket();
create function b25_fnb_private.service_tickets_for_order(_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'kind',t.kind,'transaction_number',t.snapshot->>'transaction_number','prepared',exists(select 1 from b25_fnb_private.service_print_requests p where p.ticket_id=t.id)) order by t.kind)
 from b25_fnb_private.service_tickets t where t.order_id=_order),'[]'::jsonb);
end $$;
create function b25_fnb_private.service_ticket_data(_order uuid,_kind text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t b25_fnb_private.service_tickets%rowtype;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 select * into t from b25_fnb_private.service_tickets where order_id=_order and kind=_kind;
 if not found then raise exception 'Tiket belum tersedia'; end if;
 return t.snapshot||jsonb_build_object('ticket_id',t.id,'order_id',t.order_id,'kind',t.kind);
end $$;
create function b25_fnb_private.prepare_service_ticket(_order uuid,_kind text,_request uuid,_terminal text,_copy boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare t b25_fnb_private.service_tickets%rowtype; p b25_fnb_private.service_print_requests%rowtype; n integer;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _request is null or _terminal is null or _terminal !~ '^[A-Za-z0-9+/]{43}=$' or _copy is null then raise exception 'Permintaan cetak tidak valid'; end if;
 select * into t from b25_fnb_private.service_tickets where order_id=_order and kind=_kind for update;
 if not found then raise exception 'Tiket belum tersedia'; end if;
 if (not _copy and _request<>t.id) or (_copy and _request=t.id) then raise exception 'ID cetak tidak cocok'; end if;
 select * into p from b25_fnb_private.service_print_requests where request_id=_request;
 if found then
  if (p.ticket_id,p.actor,p.terminal_id) is distinct from (t.id,auth.uid(),_terminal) then raise exception 'Permintaan milik terminal/petugas lain. Periksa antrean fisik.'; end if;
 else
  select coalesce(max(print_no),0)+1 into n from b25_fnb_private.service_print_requests where ticket_id=t.id;
  if (not _copy and n<>1) or (_copy and n=1) then raise exception 'Urutan cetak tidak valid'; end if;
  insert into b25_fnb_private.service_print_requests(request_id,ticket_id,print_no,actor,terminal_id) values(_request,t.id,n,auth.uid(),_terminal) returning * into p;
 end if;
 return t.snapshot||jsonb_build_object('ticket_id',t.id,'order_id',t.order_id,'kind',t.kind,'print_request_id',p.request_id,'print_no',p.print_no,'actor_id',p.actor,'terminal_id',p.terminal_id);
end $$;
create function public.fnb_service_tickets(_order uuid) returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.service_tickets_for_order(_order)$$;
create function public.fnb_service_ticket_data(_order uuid,_kind text) returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.service_ticket_data(_order,_kind)$$;
create function public.fnb_prepare_service_ticket(_order uuid,_kind text,_request uuid,_terminal text,_copy boolean) returns jsonb language sql security invoker set search_path='' as $$select b25_fnb_private.prepare_service_ticket(_order,_kind,_request,_terminal,_copy)$$;
revoke all on function b25_fnb_private.capture_service_ticket(),b25_fnb_private.service_tickets_for_order(uuid),b25_fnb_private.service_ticket_data(uuid,text),b25_fnb_private.prepare_service_ticket(uuid,text,uuid,text,boolean),public.fnb_service_tickets(uuid),public.fnb_service_ticket_data(uuid,text),public.fnb_prepare_service_ticket(uuid,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function b25_fnb_private.service_tickets_for_order(uuid),b25_fnb_private.service_ticket_data(uuid,text),b25_fnb_private.prepare_service_ticket(uuid,text,uuid,text,boolean),public.fnb_service_tickets(uuid),public.fnb_service_ticket_data(uuid,text),public.fnb_prepare_service_ticket(uuid,text,uuid,text,boolean) to authenticated;
create or replace function b25_fnb_private.guest_catalog(_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare number text;
begin
 select room_number into number from public.rooms where id=_room and active;
 if not found then raise exception 'QR kamar tidak tersedia'; end if;
 return jsonb_build_object('room_number',number,'cash_on_delivery',true,
 'accepting_orders',coalesce((select accepting_orders from b25_fnb_private.guest_settings where singleton),false),
 'eta_minutes',(select eta_minutes from b25_fnb_private.guest_settings where singleton),
 'qris_path',(select qris_path from b25_fnb_private.guest_settings where singleton),
 'menu',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'category',c.name,'description',m.description,'price',m.price,'revision',m.revision,'status',m.status,'photo_path',m.photo_path) order by c.name,m.name,m.id)
 from public.fnb_menu_items m join public.fnb_categories c on c.id=m.category_id where m.status in ('AVAILABLE','SOLD_OUT')),'[]'::jsonb));
end $$;
create or replace function b25_fnb_private.guest_orders(_room uuid,_code text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare access_id uuid;
begin
 access_id:=b25_fnb_private.guest_access_id(_room,_code);
 if access_id is null then raise exception 'Kode akses tidak valid atau sesi menginap berakhir'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'request_id',o.request_id,'status',o.status,'transaction_number',o.service_number,'paid',o.paid_at is not null,'total',o.total,'items',o.items,'note',o.note,'method',o.requested_method,'created_at',o.created_at,'proof_path',case when o.status='WAITING_PAYMENT' and not exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path) then o.proof_path else null end,'proof_received',exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path),'feedback',o.guest_feedback) order by o.created_at desc,o.id)
 from b25_fnb_private.orders o where o.guest_access_id=access_id),'[]'::jsonb);
end $$;

