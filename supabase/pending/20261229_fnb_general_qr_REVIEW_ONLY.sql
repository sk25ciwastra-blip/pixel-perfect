-- REVIEW ONLY; requires 0048 and separate Owner LIVE approval.
-- Public QR orders use anonymous, isolated device capabilities. No fictitious stay.
set local lock_timeout = '5s';
alter table b25_fnb_private.guest_access alter column transaction_id drop not null, alter column room_id drop not null;
alter table b25_fnb_private.guest_access drop constraint guest_access_access_kind_check;
alter table b25_fnb_private.guest_access add constraint guest_access_access_kind_check check (
 (access_kind in ('STAFF_CODE','QR_DEVICE') and transaction_id is not null and room_id is not null)
 or (access_kind='GENERAL_DEVICE' and transaction_id is null and room_id is null));
alter table b25_fnb_private.orders alter column transaction_id drop not null, alter column room_id drop not null;
alter table b25_fnb_private.orders add constraint fnb_order_scope_check check (
 (transaction_id is not null and room_id is not null and room_number<>'UMUM')
 or (transaction_id is null and room_id is null and room_number='UMUM' and origin='GUEST_QR' and guest_access_id is not null));
create unique index fnb_general_device_hash on b25_fnb_private.guest_access(code_hash) where access_kind='GENERAL_DEVICE';
create index fnb_general_device_created on b25_fnb_private.guest_access(created_at) where access_kind='GENERAL_DEVICE';
create index fnb_general_order_created on b25_fnb_private.orders(created_at) where transaction_id is null;
create function b25_fnb_private.general_access_id(_code text) returns uuid language sql stable security definer set search_path='' as $$
 select id from b25_fnb_private.guest_access where access_kind='GENERAL_DEVICE' and _code ~ '^[A-Fa-f0-9]{64}$'
 and code_hash=sha256(convert_to('GENERAL:'||upper(_code),'UTF8')) and revoked_at is null and expires_at>now()
$$;
create function b25_fnb_private.general_open(_token text) returns boolean language plpgsql security definer set search_path='' as $$
declare hashed bytea; existing uuid; device_id uuid:=gen_random_uuid();
begin
 if _token is null or _token !~ '^[A-Fa-f0-9]{64}$' then raise exception 'Sesi QR tidak valid'; end if;
 hashed:=sha256(convert_to('GENERAL:'||upper(_token),'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended('fnb-general-open',0));
 select id into existing from b25_fnb_private.guest_access where access_kind='GENERAL_DEVICE' and code_hash=hashed;
 if found then
  if b25_fnb_private.general_access_id(_token)=existing then return true; end if;
  raise exception 'Sesi QR berakhir. Muat ulang katalog.';
 end if;
 if not exists(select 1 from b25_fnb_private.guest_settings where singleton and accepting_orders) then raise exception 'Pemesanan sedang ditutup'; end if;
 if (select count(*) from b25_fnb_private.guest_access where access_kind='GENERAL_DEVICE' and created_at>now()-interval '1 hour')>=60 then raise exception 'Batas sesi QR sementara tercapai. Hubungi receptionist.'; end if;
 insert into b25_fnb_private.guest_access(id,transaction_id,room_id,code_hash,created_by,expires_at,access_kind) values(device_id,null,null,hashed,device_id,clock_timestamp()+interval '24 hours','GENERAL_DEVICE');
 return true;
end $$;
CREATE FUNCTION b25_fnb_private.general_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 return jsonb_build_object('room_number','UMUM','cash_on_delivery',false,'room_qr_enabled',true,
 'accepting_orders',coalesce((select accepting_orders from b25_fnb_private.guest_settings where singleton),false),
 'eta_minutes',(select eta_minutes from b25_fnb_private.guest_settings where singleton),
 'qris_path',(select qris_path from b25_fnb_private.guest_settings where singleton),
 'menu',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'category',c.name,'description',m.description,'price',m.price,'revision',m.revision,'status',m.status,'photo_path',m.photo_path) order by c.name,m.name,m.id)
 from public.fnb_menu_items m join public.fnb_categories c on c.id=m.category_id where m.status in ('AVAILABLE','SOLD_OUT')),'[]'::jsonb));
end $function$;
CREATE FUNCTION b25_fnb_private.general_orders(_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare access_id uuid;
begin
 access_id:=b25_fnb_private.general_access_id(_code);
 if access_id is null then raise exception 'Sesi QR berakhir'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'request_id',o.request_id,'status',o.status,'transaction_number',o.service_number,'paid',o.paid_at is not null,'total',o.total,'items',o.items,'note',o.note,'method',o.requested_method,'created_at',o.created_at,'proof_path',case when o.status='WAITING_PAYMENT' and not exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path) then o.proof_path else null end,'proof_received',exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path),'feedback',o.guest_feedback) order by o.created_at desc,o.id)
 from b25_fnb_private.orders o where o.guest_access_id=access_id),'[]'::jsonb);
end $function$;
CREATE FUNCTION b25_fnb_private.general_feedback(_code text, _order uuid, _feedback text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare access_id uuid;
begin
 access_id:=b25_fnb_private.general_access_id(_code);
 if access_id is null or _feedback is null or char_length(btrim(_feedback)) not between 1 and 500 then raise exception 'Saran atau kode akses tidak valid'; end if;
 update b25_fnb_private.orders set guest_feedback=btrim(_feedback) where id=_order and guest_access_id=access_id and status='COMPLETE' and guest_feedback is null;
 if not found then raise exception 'Saran hanya dapat dikirim sekali untuk pesanan selesai'; end if;
 return true;
end $function$;
CREATE FUNCTION b25_fnb_private.general_create(_code text, _guest_name text, _request_id uuid, _items jsonb, _note text, _total bigint, _method text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare access_id uuid; existing b25_fnb_private.orders%rowtype; payload jsonb; line record; menu public.fnb_menu_items%rowtype;
 snapshot jsonb:='[]'; computed bigint:=0; new_id uuid; proof text;
begin
 access_id:=b25_fnb_private.general_access_id(_code);
 if access_id is null then raise exception 'Sesi QR berakhir'; end if;
 if _guest_name is null or char_length(btrim(_guest_name)) not between 1 and 80 or _guest_name ~ '[[:cntrl:]<>]' then raise exception 'Nama pemesan tidak valid'; end if;
 if _request_id is null or _total is null or _total<=0 or _note is null or char_length(_note)>500 or _items is null or jsonb_typeof(_items)<>'array' or _method is null or _method not in ('CASH','QRIS') then raise exception 'Pesanan tidak valid'; end if;
 if jsonb_array_length(_items) not between 1 and 50 then raise exception 'Pilih 1–50 jenis menu'; end if;
 payload:=jsonb_build_object('items',_items,'note',_note,'total',_total,'method',_method,'guest_name',btrim(_guest_name));
 perform pg_advisory_xact_lock(hashtextextended('fnb-general-order',0));
 select * into existing from b25_fnb_private.orders where created_by=access_id and request_id=_request_id;
 if found then
  if existing.request_payload is distinct from payload then raise exception 'ID pesanan sudah digunakan untuk isi berbeda'; end if;
  return existing.id;
 end if;
 if not exists(select 1 from b25_fnb_private.guest_settings where singleton and accepting_orders and (_method='CASH' or qris_path is not null)) then raise exception 'Pemesanan atau metode pembayaran belum tersedia'; end if;
 if (select count(*) from b25_fnb_private.orders where guest_access_id=access_id and origin='GUEST_QR' and status='WAITING_PAYMENT')>=3
 or (select count(*) from b25_fnb_private.orders where guest_access_id=access_id and origin='GUEST_QR' and created_at>now()-interval '1 hour')>=10 or (select count(*) from b25_fnb_private.orders where transaction_id is null and created_at>now()-interval '1 hour')>=30 then raise exception 'Batas pesanan sementara tercapai. Hubungi petugas.'; end if;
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
 values(_request_id,payload,null,null,'UMUM',btrim(_guest_name),btrim(_note),snapshot,computed,access_id,'GUEST_QR',access_id,_method,proof) returning id into new_id;
 insert into b25_fnb_private.order_events(order_id,status,actor,actor_name) values(new_id,'WAITING_PAYMENT',access_id,'Umum (QR)');
 return new_id;
end $function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.guest_staff_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 return jsonb_build_object('room_qr_enabled',true,'general_qr_enabled',true,
 'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',id,'room_number',room_number) order by room_number) from public.rooms where active),'[]'::jsonb),
 'stays',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'room_id',r.id,'room_number',r.room_number,'guest_name',g.full_name,'access_expires',a.expires_at) order by r.room_number)
 from public.transactions t join public.rooms r on r.id=t.room_id join public.guests g on g.id=t.guest_id
 left join b25_fnb_private.guest_access a on a.transaction_id=t.id and a.room_id=r.id and a.access_kind='STAFF_CODE' and a.revoked_at is null and a.expires_at>now()
 where t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active),'[]'::jsonb),
 'settings',coalesce((select to_jsonb(s)-'updated_by' from b25_fnb_private.guest_settings s where singleton),jsonb_build_object('accepting_orders',false,'eta_minutes',null,'qris_path',null)),
 'guest_orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'method',o.requested_method,'proof_path',case when exists(select 1 from storage.objects x where x.bucket_id='fnb-guest-proofs' and x.name=o.proof_path) then o.proof_path else null end,'feedback',o.guest_feedback))
 from b25_fnb_private.orders o where o.origin='GUEST_QR' and (o.status not in ('COMPLETE','CANCELLED') or o.id in (select h.id from b25_fnb_private.orders h where h.status in ('COMPLETE','CANCELLED') order by h.created_at desc,h.id limit 100))),'[]'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.order_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 'current_room',case when o.transaction_id is null and o.room_number='UMUM' then 'UMUM' when t.status='check_in' and t.checked_out_at is null and t.demo_archived_at is null and r.active then r.room_number else null end,
 'events',coalesce((select jsonb_agg(jsonb_build_object('status',e.status,'actor_name',e.actor_name,'occurred_at',e.occurred_at) order by e.id) from b25_fnb_private.order_events e where e.order_id=o.id),'[]'::jsonb))
 order by o.created_at desc,o.id) from b25_fnb_private.orders o
 left join public.transactions t on t.id=o.transaction_id left join public.rooms r on r.id=t.room_id
 where o.status not in ('COMPLETE','CANCELLED') or o.id in (select h.id from b25_fnb_private.orders h where h.status in ('COMPLETE','CANCELLED') order by h.created_at desc,h.id limit 100)),'[]'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.order_advance(_id uuid, _revision uuid, _next text, _method text, _amount bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   if o.transaction_id is null and o.room_id is null and o.room_number='UMUM' and o.origin='GUEST_QR' and exists(select 1 from b25_fnb_private.guest_access a where a.id=o.guest_access_id and a.access_kind='GENERAL_DEVICE') then
    if _amount is distinct from o.total then raise exception 'Konfirmasi pembayaran UMUM sebelum diterima dapur'; end if;
   else
   perform 1 from public.transactions t join public.rooms r on r.id=t.room_id where t.id=o.transaction_id and t.room_id=o.room_id and t.status='check_in'
    and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active for share of t,r;
   if not found then raise exception 'Kamar atau status menginap berubah. Batalkan pesanan belum dibayar.'; end if;
   end if;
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
end $function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.capture_service_ticket()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k text; room text;
begin
 if old.status='WAITING_PAYMENT' and new.status='RECEIVED' then k:='KITCHEN';
 elsif old.status='PREPARING' and new.status='READY' then k:='DELIVERY';
 else return new; end if;
 if new.transaction_id is null and new.room_id is null and new.room_number='UMUM' and new.origin='GUEST_QR' and exists(select 1 from b25_fnb_private.guest_access a where a.id=new.guest_access_id and a.access_kind='GENERAL_DEVICE') then room:='UMUM';
 else
 select r.room_number into room from public.transactions t join public.rooms r on r.id=t.room_id
 where t.id=new.transaction_id and t.status='check_in' and t.checked_out_at is null and t.demo_archived_at is null and r.active for share of t,r;
 if room is null then raise exception 'Tamu tidak lagi check-in, koordinasikan pengantaran'; end if;
 end if;
 insert into b25_fnb_private.service_tickets(order_id,kind,snapshot) values(new.id,k,jsonb_build_object(
 'transaction_number',new.service_number,'room',room,'guest_name',new.guest_name,'issued_at',clock_timestamp(),
 'served_by',b25_fnb_private.order_actor_name(),'method',new.payment_method,'paid',new.paid_at is not null,'note',new.note,'items',new.items,'total',new.total));
 return new;
end $function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.guest_proof_allowed(_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from b25_fnb_private.orders o join b25_fnb_private.guest_access a on a.id=o.guest_access_id join public.transactions t on t.id=o.transaction_id and t.room_id=o.room_id join public.rooms r on r.id=t.room_id
 where o.proof_path=_path and o.status='WAITING_PAYMENT' and o.requested_method='QRIS' and a.revoked_at is null and a.expires_at>now()
 and t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active) or exists(select 1 from b25_fnb_private.orders o join b25_fnb_private.guest_access a on a.id=o.guest_access_id where o.proof_path=_path and o.status='WAITING_PAYMENT' and o.requested_method='QRIS' and o.transaction_id is null and o.room_id is null and o.room_number='UMUM' and a.access_kind='GENERAL_DEVICE' and a.revoked_at is null and a.expires_at>now())
$function$;
create function public.fnb_general_catalog() returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.general_catalog()$$;
revoke all on function b25_fnb_private.general_catalog(),public.fnb_general_catalog() from public,anon,authenticated;
grant execute on function b25_fnb_private.general_catalog(),public.fnb_general_catalog() to anon,authenticated;
create function public.fnb_general_open(_token text) returns boolean language sql security invoker set search_path='' as $$select b25_fnb_private.general_open(_token)$$;
revoke all on function b25_fnb_private.general_open(text),public.fnb_general_open(text) from public,anon,authenticated;
grant execute on function b25_fnb_private.general_open(text),public.fnb_general_open(text) to anon,authenticated;
create function public.fnb_general_orders(_code text) returns jsonb language sql stable security invoker set search_path='' as $$select b25_fnb_private.general_orders(_code)$$;
revoke all on function b25_fnb_private.general_orders(text),public.fnb_general_orders(text) from public,anon,authenticated;
grant execute on function b25_fnb_private.general_orders(text),public.fnb_general_orders(text) to anon,authenticated;
create function public.fnb_general_create(_code text,_guest_name text,_request_id uuid,_items jsonb,_note text,_total bigint,_method text) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.general_create(_code,_guest_name,_request_id,_items,_note,_total,_method)$$;
revoke all on function b25_fnb_private.general_create(text,text,uuid,jsonb,text,bigint,text),public.fnb_general_create(text,text,uuid,jsonb,text,bigint,text) from public,anon,authenticated;
grant execute on function b25_fnb_private.general_create(text,text,uuid,jsonb,text,bigint,text),public.fnb_general_create(text,text,uuid,jsonb,text,bigint,text) to anon,authenticated;
create function public.fnb_general_feedback(_code text,_order uuid,_feedback text) returns boolean language sql security invoker set search_path='' as $$select b25_fnb_private.general_feedback(_code,_order,_feedback)$$;
revoke all on function b25_fnb_private.general_feedback(text,uuid,text),public.fnb_general_feedback(text,uuid,text) from public,anon,authenticated;
grant execute on function b25_fnb_private.general_feedback(text,uuid,text),public.fnb_general_feedback(text,uuid,text) to anon,authenticated;
revoke all on function b25_fnb_private.general_access_id(text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION b25_fnb_private.receipt_data(_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 select to_jsonb(s)||case when s.room_number='UMUM' then jsonb_build_object('room_number','UMUM · '||(select guest_name from b25_fnb_private.orders where id=s.order_id)) else '{}'::jsonb end||jsonb_build_object('payment_print_count',(select count(*) from b25_fnb_private.print_requests p where p.sale_id=s.id and p.kind='PAYMENT'),'kitchen_print_count',(select count(*) from b25_fnb_private.print_requests p where p.sale_id=s.id and p.kind='KITCHEN')) into result from b25_fnb_private.sales s where s.order_id=_order;
 if result is null then raise exception 'Pembayaran F&B belum tercatat'; end if; return result;
end $function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.prepare_receipt(_order uuid, _kind text, _request uuid, _terminal text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s b25_fnb_private.sales%rowtype; p b25_fnb_private.print_requests%rowtype; n integer;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _kind is null or _kind not in ('PAYMENT','KITCHEN') or _request is null or _terminal is null or _terminal !~ '^[A-Za-z0-9+/]{43}=$' then raise exception 'Permintaan cetak tidak valid'; end if;
 select * into s from b25_fnb_private.sales where order_id=_order for update;
 if not found then raise exception 'Pembayaran F&B belum tercatat'; end if;
 select * into p from b25_fnb_private.print_requests where request_id=_request;
 if found then
  if (p.sale_id,p.kind,p.actor,p.terminal_id) is distinct from (s.id,_kind,auth.uid(),_terminal) then raise exception 'ID cetak sudah digunakan'; end if;
 else
  select coalesce(max(print_no),0)+1 into n from b25_fnb_private.print_requests where sale_id=s.id and kind=_kind;
  insert into b25_fnb_private.print_requests(request_id,sale_id,kind,print_no,actor,terminal_id) values(_request,s.id,_kind,n,auth.uid(),_terminal) returning * into p;
 end if;
 return to_jsonb(s)||case when s.room_number='UMUM' then jsonb_build_object('room_number','UMUM · '||(select guest_name from b25_fnb_private.orders where id=s.order_id)) else '{}'::jsonb end||jsonb_build_object('print_no',p.print_no,'print_request_id',p.request_id,'actor_id',p.actor,'terminal_id',p.terminal_id,'kind',p.kind);
end $function$;
