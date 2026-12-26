-- REVIEW ONLY; activate only after specific Owner approval in one transaction.
-- F&B ledger is additive and private; no Homestay finance writes.
create sequence b25_fnb_private.sale_number_seq;
create function b25_fnb_private.next_sale_number() returns text language plpgsql security definer set search_path='' as $$
declare n text:=nextval('b25_fnb_private.sale_number_seq')::text;
begin return 'BTRDFNB-'||lpad(n,greatest(6,length(n)),'0'); end $$;
create table b25_fnb_private.sales(
 id uuid primary key default gen_random_uuid(),
 kitchen_receipt_id uuid not null unique default gen_random_uuid(),
 order_id uuid not null unique references b25_fnb_private.orders(id) on delete restrict,
 transaction_number text not null unique default b25_fnb_private.next_sale_number(),
 room_number text not null, items jsonb not null, note text not null,
 total bigint not null check(total>0), payment_method text not null check(payment_method in ('CASH','QRIS')),
 paid_at timestamptz not null, paid_by uuid not null, paid_by_name text not null
);
create index fnb_sales_paid_at on b25_fnb_private.sales(paid_at);
create function b25_fnb_private.capture_sale() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='WAITING_PAYMENT' and new.status='RECEIVED' then
  insert into b25_fnb_private.sales(order_id,room_number,items,note,total,payment_method,paid_at,paid_by,paid_by_name)
   values(new.id,new.room_number,new.items,new.note,new.total,new.payment_method,new.paid_at,new.paid_by,b25_fnb_private.order_actor_name());
 end if;
 return new;
end $$;
lock table b25_fnb_private.orders in share row exclusive mode;
insert into b25_fnb_private.sales(order_id,room_number,items,note,total,payment_method,paid_at,paid_by,paid_by_name)
 select o.id,o.room_number,o.items,o.note,o.total,o.payment_method,o.paid_at,o.paid_by,
 coalesce((select e.actor_name from b25_fnb_private.order_events e where e.order_id=o.id and e.status='RECEIVED' order by e.id limit 1),'Petugas tidak tercatat')
 from b25_fnb_private.orders o where o.paid_at is not null order by o.paid_at,o.id;
create trigger fnb_capture_sale after update of status on b25_fnb_private.orders for each row execute function b25_fnb_private.capture_sale();

create table b25_fnb_private.bank_accounts(
 id uuid primary key default gen_random_uuid(), label text not null check(length(label) between 1 and 100),
 account_number text not null check(length(account_number) between 1 and 60),
 active boolean not null default true, created_by uuid not null, created_at timestamptz not null default clock_timestamp(), unique(label,account_number)
);
create table b25_fnb_private.expenses(
 id uuid primary key default gen_random_uuid(), request_id uuid not null, description text not null check(length(description) between 1 and 250),
 amount bigint not null check(amount between 1 and 1000000000), method text not null check(method in ('CASH','TRANSFER')),
 bank_id uuid references b25_fnb_private.bank_accounts(id), bank_label text,
 posted_at timestamptz not null default clock_timestamp(), actor uuid not null, actor_name text not null,
 unique(actor,request_id), check((method='CASH' and bank_id is null and bank_label is null) or (method='TRANSFER' and bank_id is not null and bank_label is not null))
);
create table b25_fnb_private.expense_reversals(
 expense_id uuid primary key references b25_fnb_private.expenses(id), reason text not null check(length(reason) between 1 and 250),
 posted_at timestamptz not null default clock_timestamp(), actor uuid not null, actor_name text not null
);
create index fnb_expenses_posted on b25_fnb_private.expenses(posted_at);
create index fnb_reversals_posted on b25_fnb_private.expense_reversals(posted_at);
create table b25_fnb_private.print_requests(
 request_id uuid primary key, sale_id uuid not null references b25_fnb_private.sales(id), kind text not null check(kind in ('PAYMENT','KITCHEN')),
 print_no integer not null check(print_no between 1 and 9999), actor uuid not null, terminal_id text not null,
 requested_at timestamptz not null default clock_timestamp(), unique(sale_id,kind,print_no)
);
alter table b25_fnb_private.sales enable row level security;
alter table b25_fnb_private.bank_accounts enable row level security;
alter table b25_fnb_private.expenses enable row level security;
alter table b25_fnb_private.expense_reversals enable row level security;
alter table b25_fnb_private.print_requests enable row level security;
revoke all on b25_fnb_private.sales,b25_fnb_private.bank_accounts,b25_fnb_private.expenses,b25_fnb_private.expense_reversals,b25_fnb_private.print_requests,b25_fnb_private.sale_number_seq from public,anon,authenticated;
create function b25_fnb_private.finance_day(_date date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare lo timestamptz; hi timestamptz;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _date is null then raise exception 'Tanggal wajib'; end if;
 lo:=_date::timestamp at time zone 'Asia/Jakarta'; hi:=(_date+1)::timestamp at time zone 'Asia/Jakarta';
 return jsonb_build_object('date',_date,
 'sales',coalesce((select jsonb_agg(jsonb_build_object('order_id',s.order_id,'number',s.transaction_number,'room',s.room_number,'total',s.total,'method',s.payment_method,'paid_at',s.paid_at,'actor_name',s.paid_by_name) order by s.paid_at,s.id) from b25_fnb_private.sales s where s.paid_at>=lo and s.paid_at<hi),'[]'::jsonb),
 'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'description',e.description,'amount',e.amount,'method',e.method,'bank_label',e.bank_label,'posted_at',e.posted_at,'actor_name',e.actor_name,'reversed',r.expense_id is not null) order by e.posted_at,e.id) from b25_fnb_private.expenses e left join b25_fnb_private.expense_reversals r on r.expense_id=e.id where e.posted_at>=lo and e.posted_at<hi),'[]'::jsonb),
 'reversals',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'description',e.description,'amount',e.amount,'method',e.method,'reason',r.reason,'posted_at',r.posted_at,'actor_name',r.actor_name) order by r.posted_at,e.id) from b25_fnb_private.expense_reversals r join b25_fnb_private.expenses e on e.id=r.expense_id where r.posted_at>=lo and r.posted_at<hi),'[]'::jsonb),
 'banks',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'label',b.label,'active',b.active,'number',case when b25_fnb_private.is_owner() then b.account_number else '••••'||right(b.account_number,4) end) order by b.label,b.id) from b25_fnb_private.bank_accounts b where b.active or b25_fnb_private.is_owner()),'[]'::jsonb));
end $$;
create function b25_fnb_private.expense_add(_request uuid,_description text,_amount bigint,_method text,_bank uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare e b25_fnb_private.expenses%rowtype; b b25_fnb_private.bank_accounts%rowtype; result uuid;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _request is null or _description is null or length(btrim(_description)) not between 1 and 250 or _amount is null or _amount not between 1 and 1000000000 or _method is null or _method not in ('CASH','TRANSFER') or (_method='CASH' and _bank is not null) or (_method='TRANSFER' and _bank is null) then raise exception 'Pengeluaran tidak valid'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':'||_request::text,0));
 select * into e from b25_fnb_private.expenses where actor=auth.uid() and request_id=_request;
 if found then
  if (e.description,e.amount,e.method,e.bank_id) is distinct from (btrim(_description),_amount,_method,_bank) then raise exception 'ID pengeluaran sudah digunakan'; end if;
  return e.id;
 end if;
 if _method='TRANSFER' then select * into b from b25_fnb_private.bank_accounts where id=_bank and active for share; if not found then raise exception 'Rekening F&B tidak aktif'; end if; end if;
 insert into b25_fnb_private.expenses(request_id,description,amount,method,bank_id,bank_label,actor,actor_name)
 values(_request,btrim(_description),_amount,_method,_bank,case when _bank is not null then b.label||' ••••'||right(b.account_number,4) end,auth.uid(),b25_fnb_private.order_actor_name()) returning id into result;
 return result;
end $$;
create function b25_fnb_private.expense_reverse(_id uuid,_reason text) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not b25_fnb_private.is_owner() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _reason is null or length(btrim(_reason)) not between 1 and 250 then raise exception 'Alasan wajib'; end if;
 perform 1 from b25_fnb_private.expenses where id=_id for update;
 if not found then raise exception 'Pengeluaran tidak ditemukan'; end if;
 insert into b25_fnb_private.expense_reversals(expense_id,reason,actor,actor_name) values(_id,btrim(_reason),auth.uid(),b25_fnb_private.order_actor_name()) on conflict(expense_id) do nothing;
 if not exists(select 1 from b25_fnb_private.expense_reversals where expense_id=_id and reason=btrim(_reason)) then raise exception 'Pengeluaran telah dikoreksi'; end if;
 return _id;
end $$;
create function b25_fnb_private.bank_add(_label text,_number text) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not b25_fnb_private.is_owner() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _label is null or length(btrim(_label)) not between 1 and 100 or _number is null or length(btrim(_number)) not between 1 and 60 then raise exception 'Rekening tidak valid'; end if;
 insert into b25_fnb_private.bank_accounts(label,account_number,created_by) values(btrim(_label),btrim(_number),auth.uid()) on conflict(label,account_number) do nothing returning id into result;
 if result is null then select id into result from b25_fnb_private.bank_accounts where label=btrim(_label) and account_number=btrim(_number); end if;
 return result;
end $$;
create function b25_fnb_private.bank_active(_id uuid,_active boolean) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not b25_fnb_private.is_owner() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 update b25_fnb_private.bank_accounts set active=_active where id=_id;
 if not found then raise exception 'Rekening tidak ditemukan'; end if; return _id;
end $$;
create function b25_fnb_private.receipt_data(_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not b25_fnb_private.can_stock() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 select to_jsonb(s)||jsonb_build_object('payment_print_count',(select count(*) from b25_fnb_private.print_requests p where p.sale_id=s.id and p.kind='PAYMENT'),'kitchen_print_count',(select count(*) from b25_fnb_private.print_requests p where p.sale_id=s.id and p.kind='KITCHEN')) into result from b25_fnb_private.sales s where s.order_id=_order;
 if result is null then raise exception 'Pembayaran F&B belum tercatat'; end if; return result;
end $$;
create function b25_fnb_private.prepare_receipt(_order uuid,_kind text,_request uuid,_terminal text) returns jsonb language plpgsql security definer set search_path='' as $$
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
end $$;
create function public.fnb_finance_day(_date date) returns jsonb language sql security invoker set search_path='' as $$select b25_fnb_private.finance_day(_date)$$;
revoke all on function public.fnb_finance_day(date),b25_fnb_private.finance_day(date) from public,anon,authenticated;
grant execute on function public.fnb_finance_day(date),b25_fnb_private.finance_day(date) to authenticated;
create function public.fnb_expense_add(_request uuid,_description text,_amount bigint,_method text,_bank uuid) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.expense_add(_request,_description,_amount,_method,_bank)$$;
revoke all on function public.fnb_expense_add(uuid,text,bigint,text,uuid),b25_fnb_private.expense_add(uuid,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.fnb_expense_add(uuid,text,bigint,text,uuid),b25_fnb_private.expense_add(uuid,text,bigint,text,uuid) to authenticated;
create function public.fnb_expense_reverse(_id uuid,_reason text) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.expense_reverse(_id,_reason)$$;
revoke all on function public.fnb_expense_reverse(uuid,text),b25_fnb_private.expense_reverse(uuid,text) from public,anon,authenticated;
grant execute on function public.fnb_expense_reverse(uuid,text),b25_fnb_private.expense_reverse(uuid,text) to authenticated;
create function public.fnb_bank_add(_label text,_number text) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.bank_add(_label,_number)$$;
revoke all on function public.fnb_bank_add(text,text),b25_fnb_private.bank_add(text,text) from public,anon,authenticated;
grant execute on function public.fnb_bank_add(text,text),b25_fnb_private.bank_add(text,text) to authenticated;
create function public.fnb_bank_active(_id uuid,_active boolean) returns uuid language sql security invoker set search_path='' as $$select b25_fnb_private.bank_active(_id,_active)$$;
revoke all on function public.fnb_bank_active(uuid,boolean),b25_fnb_private.bank_active(uuid,boolean) from public,anon,authenticated;
grant execute on function public.fnb_bank_active(uuid,boolean),b25_fnb_private.bank_active(uuid,boolean) to authenticated;
create function public.fnb_receipt_data(_order uuid) returns jsonb language sql security invoker set search_path='' as $$select b25_fnb_private.receipt_data(_order)$$;
revoke all on function public.fnb_receipt_data(uuid),b25_fnb_private.receipt_data(uuid) from public,anon,authenticated;
grant execute on function public.fnb_receipt_data(uuid),b25_fnb_private.receipt_data(uuid) to authenticated;
create function public.fnb_prepare_receipt(_order uuid,_kind text,_request uuid,_terminal text) returns jsonb language sql security invoker set search_path='' as $$select b25_fnb_private.prepare_receipt(_order,_kind,_request,_terminal)$$;
revoke all on function public.fnb_prepare_receipt(uuid,text,uuid,text),b25_fnb_private.prepare_receipt(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.fnb_prepare_receipt(uuid,text,uuid,text),b25_fnb_private.prepare_receipt(uuid,text,uuid,text) to authenticated;
revoke all on function b25_fnb_private.next_sale_number(),b25_fnb_private.capture_sale() from public,anon,authenticated;
