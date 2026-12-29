-- ROLLBACK PRA-0051 (QR Umum F&B). JANGAN dijalankan tanpa persetujuan khusus Owner.
-- Berisi definisi LIVE persis sebelum 0051 (29 Des 2026). Menolak bila ada sesi/pesanan/penjualan UMUM.
-- Jalankan hanya lewat migrasi resmi baru (satu transaksi); bukan pemulihan backup.
-- Pengecualian Owner khusus 0051: backup 28 Des 2026 20:03:13 UTC, tanpa uji restore,
-- lebih lama dari 0049/0050 dan data setelahnya. Tidak berlaku untuk migrasi lain.
-- Hak akses asli:
--   capture_service_ticket(): {postgres=X/postgres}
--   guest_proof_allowed(text): {postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}
--   guest_staff_context(): {postgres=X/postgres,authenticated=X/postgres}
--   order_advance(uuid,uuid,text,text,bigint): {postgres=X/postgres,authenticated=X/postgres}
--   order_context(): {postgres=X/postgres,authenticated=X/postgres}
--   prepare_receipt(uuid,text,uuid,text): {postgres=X/postgres,authenticated=X/postgres}
--   receipt_data(uuid): {postgres=X/postgres,authenticated=X/postgres}
-- Constraint/kolom/indeks lain pada guest_access dan orders tidak diubah oleh 0051.
set local lock_timeout = '5s';
lock table b25_fnb_private.guest_access, b25_fnb_private.orders in access exclusive mode;
do $guard$
begin
 if exists(select 1 from b25_fnb_private.guest_access where access_kind='GENERAL_DEVICE' or transaction_id is null or room_id is null)
 or exists(select 1 from b25_fnb_private.orders where room_number='UMUM' or transaction_id is null or room_id is null)
 or exists(select 1 from b25_fnb_private.sales where room_number='UMUM') then
  raise exception 'Rollback 0051 ditolak: sudah ada sesi, pesanan, atau penjualan UMUM';
 end if;
end $guard$;
drop function public.fnb_general_catalog();
drop function b25_fnb_private.general_catalog();
drop function public.fnb_general_open(text);
drop function b25_fnb_private.general_open(text);
drop function public.fnb_general_orders(text);
drop function b25_fnb_private.general_orders(text);
drop function public.fnb_general_create(text,text,uuid,jsonb,text,bigint,text);
drop function b25_fnb_private.general_create(text,text,uuid,jsonb,text,bigint,text);
drop function public.fnb_general_feedback(text,uuid,text);
drop function b25_fnb_private.general_feedback(text,uuid,text);
drop function b25_fnb_private.general_access_id(text);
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
 select r.room_number into room from public.transactions t join public.rooms r on r.id=t.room_id
 where t.id=new.transaction_id and t.status='check_in' and t.checked_out_at is null and t.demo_archived_at is null and r.active for share of t,r;
 if room is null then raise exception 'Tamu tidak lagi check-in, koordinasikan pengantaran'; end if;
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
 and t.status='check_in' and t.started_at is not null and t.checked_out_at is null and t.demo_archived_at is null and r.active)
$function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.guest_staff_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 'current_room',case when t.status='check_in' and t.checked_out_at is null and t.demo_archived_at is null and r.active then r.room_number else null end,
 'events',coalesce((select jsonb_agg(jsonb_build_object('status',e.status,'actor_name',e.actor_name,'occurred_at',e.occurred_at) order by e.id) from b25_fnb_private.order_events e where e.order_id=o.id),'[]'::jsonb))
 order by o.created_at desc,o.id) from b25_fnb_private.orders o
 left join public.transactions t on t.id=o.transaction_id left join public.rooms r on r.id=t.room_id
 where o.status not in ('COMPLETE','CANCELLED') or o.id in (select h.id from b25_fnb_private.orders h where h.status in ('COMPLETE','CANCELLED') order by h.created_at desc,h.id limit 100)),'[]'::jsonb));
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
 return to_jsonb(s)||jsonb_build_object('print_no',p.print_no,'print_request_id',p.request_id,'actor_id',p.actor,'terminal_id',p.terminal_id,'kind',p.kind);
end $function$;
CREATE OR REPLACE FUNCTION b25_fnb_private.receipt_data(_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 select to_jsonb(s)||jsonb_build_object('payment_print_count',(select count(*) from b25_fnb_private.print_requests p where p.sale_id=s.id and p.kind='PAYMENT'),'kitchen_print_count',(select count(*) from b25_fnb_private.print_requests p where p.sale_id=s.id and p.kind='KITCHEN')) into result from b25_fnb_private.sales s where s.order_id=_order;
 if result is null then raise exception 'Pembayaran F&B belum tercatat'; end if; return result;
end $function$;
revoke all on function b25_fnb_private.capture_service_ticket() from public,anon,authenticated;
revoke all on function b25_fnb_private.guest_proof_allowed(text) from public,anon,authenticated;
grant execute on function b25_fnb_private.guest_proof_allowed(text) to anon,authenticated;
revoke all on function b25_fnb_private.guest_staff_context() from public,anon,authenticated;
grant execute on function b25_fnb_private.guest_staff_context() to authenticated;
revoke all on function b25_fnb_private.order_advance(uuid,uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function b25_fnb_private.order_advance(uuid,uuid,text,text,bigint) to authenticated;
revoke all on function b25_fnb_private.order_context() from public,anon,authenticated;
grant execute on function b25_fnb_private.order_context() to authenticated;
revoke all on function b25_fnb_private.prepare_receipt(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function b25_fnb_private.prepare_receipt(uuid,text,uuid,text) to authenticated;
revoke all on function b25_fnb_private.receipt_data(uuid) from public,anon,authenticated;
grant execute on function b25_fnb_private.receipt_data(uuid) to authenticated;
drop index b25_fnb_private.fnb_general_device_hash;
drop index b25_fnb_private.fnb_general_device_created;
drop index b25_fnb_private.fnb_general_order_created;
alter table b25_fnb_private.orders drop constraint fnb_order_scope_check;
alter table b25_fnb_private.orders alter column transaction_id set not null, alter column room_id set not null;
alter table b25_fnb_private.guest_access drop constraint guest_access_access_kind_check;
alter table b25_fnb_private.guest_access add constraint guest_access_access_kind_check CHECK ((access_kind = ANY (ARRAY['STAFF_CODE'::text, 'QR_DEVICE'::text])));
alter table b25_fnb_private.guest_access alter column transaction_id set not null, alter column room_id set not null;
