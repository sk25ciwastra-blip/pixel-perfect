-- REVIEW ONLY. Apply to Lovable Cloud only after Owner approval and isolated tests.
-- No transaction, payment, cash, inventory, booking or printer changes.
begin;
create schema b25_fnb_private;
revoke all on schema b25_fnb_private from public, anon, authenticated;
grant usage on schema b25_fnb_private to authenticated;

create function b25_fnb_private.can_read() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    public.has_role(auth.uid(), 'owner'::public.app_role)
    or public.has_employee_position(auth.uid(), array['receptionist','supervisor','housekeeping']::public.employee_position[])
  )
$$;
create function b25_fnb_private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select auth.uid() is not null and public.has_role(auth.uid(), 'owner'::public.app_role) $$;
create function b25_fnb_private.can_stock() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    b25_fnb_private.is_owner() or (
      not public.finance_training_is_restricted(auth.uid())
      and public.has_employee_position(auth.uid(), array['receptionist','supervisor']::public.employee_position[])
    )
  )
$$;
revoke all on all functions in schema b25_fnb_private from public, anon, authenticated;
grant execute on function b25_fnb_private.can_read(), b25_fnb_private.is_owner(), b25_fnb_private.can_stock() to authenticated;

create table public.fnb_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid()
);
create unique index fnb_categories_name_unique on public.fnb_categories(lower(name));
create table public.fnb_menu_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.fnb_categories(id) on delete restrict,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  price integer not null check (price between 1 and 100000000),
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE','SOLD_OUT','INACTIVE')),
  photo_path text check (photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid()
);
create unique index fnb_menu_category_name_unique on public.fnb_menu_items(category_id, lower(name));
create index fnb_menu_photo_index on public.fnb_menu_items(photo_path) where photo_path is not null;
alter table public.fnb_categories enable row level security;
alter table public.fnb_menu_items enable row level security;
revoke all on public.fnb_categories, public.fnb_menu_items from public, anon, authenticated;
grant select on public.fnb_categories, public.fnb_menu_items to authenticated;
grant insert(name), update(name) on public.fnb_categories to authenticated;
grant insert(category_id,name,description,price,status,photo_path), update(category_id,name,description,price,status,photo_path) on public.fnb_menu_items to authenticated;
create policy fnb_category_read on public.fnb_categories for select to authenticated using ((select b25_fnb_private.can_read()));
create policy fnb_category_insert on public.fnb_categories for insert to authenticated with check ((select b25_fnb_private.is_owner()));
create policy fnb_category_update on public.fnb_categories for update to authenticated using ((select b25_fnb_private.is_owner())) with check ((select b25_fnb_private.is_owner()));
create policy fnb_menu_read on public.fnb_menu_items for select to authenticated using ((select b25_fnb_private.can_read()) and (status <> 'INACTIVE' or (select b25_fnb_private.is_owner())));
create policy fnb_menu_insert on public.fnb_menu_items for insert to authenticated with check ((select b25_fnb_private.is_owner()));
create policy fnb_menu_update on public.fnb_menu_items for update to authenticated
  using ((select b25_fnb_private.is_owner()) or ((select b25_fnb_private.can_stock()) and status <> 'INACTIVE'))
  with check ((select b25_fnb_private.is_owner()) or ((select b25_fnb_private.can_stock()) and status <> 'INACTIVE'));

create function b25_fnb_private.stamp_catalog() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sesi tidak valid' using errcode='42501'; end if;
  if TG_TABLE_NAME = 'fnb_menu_items' and TG_OP = 'UPDATE' then
    if not b25_fnb_private.is_owner() and
      (not b25_fnb_private.can_stock() or OLD.status = 'INACTIVE' or NEW.status = 'INACTIVE'
      or (to_jsonb(NEW) - 'status') is distinct from (to_jsonb(OLD) - 'status')) then
      raise exception 'Hanya ketersediaan menu aktif yang dapat diubah' using errcode='42501';
    end if;
  end if;
  NEW.revision := gen_random_uuid();
  NEW.updated_at := clock_timestamp();
  NEW.updated_by := auth.uid();
  return NEW;
end;
$$;
revoke all on function b25_fnb_private.stamp_catalog() from public, anon, authenticated;
create trigger fnb_category_stamp before insert or update on public.fnb_categories for each row execute function b25_fnb_private.stamp_catalog();
create trigger fnb_menu_stamp before insert or update on public.fnb_menu_items for each row execute function b25_fnb_private.stamp_catalog();

-- Explicit RPC grants; all use caller RLS, not service credentials.
create function public.fnb_catalog_list() returns jsonb
language sql stable security invoker set search_path = ''
as $$
 select case when b25_fnb_private.can_read() then jsonb_build_object(
   'categories', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'revision',revision) order by lower(name),id) from public.fnb_categories),'[]'::jsonb),
   'items', coalesce((select jsonb_agg(jsonb_build_object('id',id,'category_id',category_id,'name',name,'description',description,'price',price,'status',status,'photo_path',photo_path,'revision',revision) order by lower(name),id) from public.fnb_menu_items),'[]'::jsonb),
   'can_manage', b25_fnb_private.is_owner(),
   'can_stock', b25_fnb_private.can_stock()
 ) else null end
$$;
create function public.fnb_save_category(_id uuid, _revision uuid, _name text) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare result uuid;
begin
 if not b25_fnb_private.is_owner() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _id is null then
   insert into public.fnb_categories(name) values(btrim(_name)) returning id into result;
 else
   update public.fnb_categories set name=btrim(_name) where id=_id and revision=_revision returning id into result;
 end if;
 if result is null then raise exception 'Kategori berubah. Muat ulang.'; end if;
 return result;
end
$$;
create function public.fnb_save_item(_id uuid, _revision uuid, _category_id uuid, _name text, _description text, _price integer, _status text, _photo_path text) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare result uuid;
begin
 if not b25_fnb_private.is_owner() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 if _photo_path is not null and not exists(select 1 from storage.objects where bucket_id='fnb-menu-photos' and name=_photo_path) then
   raise exception 'Foto belum tersedia';
 end if;
 if _id is null then
   insert into public.fnb_menu_items(category_id,name,description,price,status,photo_path)
   values(_category_id,btrim(_name),btrim(_description),_price,_status,_photo_path) returning id into result;
 else
   update public.fnb_menu_items set category_id=_category_id,name=btrim(_name),description=btrim(_description),price=_price,status=_status,photo_path=_photo_path
   where id=_id and revision=_revision returning id into result;
 end if;
 if result is null then raise exception 'Menu berubah. Muat ulang.'; end if;
 return result;
end
$$;
create function public.fnb_set_availability(_id uuid, _revision uuid, _status text) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare result uuid;
begin
 if not b25_fnb_private.can_stock() or _status not in ('AVAILABLE','SOLD_OUT') then raise exception 'Akses ditolak' using errcode='42501'; end if;
 update public.fnb_menu_items set status=_status where id=_id and revision=_revision and status<>'INACTIVE' returning id into result;
 if result is null then raise exception 'Menu berubah atau tidak aktif. Muat ulang.'; end if;
 return result;
end
$$;
revoke all on function public.fnb_catalog_list(), public.fnb_save_category(uuid,uuid,text), public.fnb_save_item(uuid,uuid,uuid,text,text,integer,text,text), public.fnb_set_availability(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.fnb_catalog_list(), public.fnb_save_category(uuid,uuid,text), public.fnb_save_item(uuid,uuid,uuid,text,text,integer,text,text), public.fnb_set_availability(uuid,uuid,text) to authenticated;

-- Private image bucket; only Owner uploads; users only read visible menu photos.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('fnb-menu-photos','fnb-menu-photos',false,2097152,array['image/jpeg','image/png','image/webp']);
create policy fnb_photo_read on storage.objects for select to authenticated
 using (bucket_id='fnb-menu-photos' and ((select b25_fnb_private.is_owner()) or exists(
   select 1 from public.fnb_menu_items m where m.photo_path=storage.objects.name and m.status<>'INACTIVE'
 )));
create policy fnb_photo_insert on storage.objects for insert to authenticated
 with check (bucket_id='fnb-menu-photos' and (select b25_fnb_private.is_owner())
   and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$');
commit;
