-- Dashboard target shared across Owner, Receptionist, Housekeeping, Supervisor
-- and other active employee roles. Does not modify historical transactions,
-- commission/payment snapshots, cash sessions, or financial procedures.
create table if not exists public.dashboard_turnover_targets (
  singleton boolean primary key default true check (singleton),
  standard numeric(16,0) not null check (standard > 0),
  bonus numeric(16,0) not null check (bonus > standard),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id)
);
alter table public.dashboard_turnover_targets enable row level security;
revoke all on table public.dashboard_turnover_targets from anon, authenticated;

create or replace function public.read_dashboard_turnover()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _start timestamptz := date_trunc('month', now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta';
  _standard numeric;
  _bonus numeric;
  _realisasi numeric;
begin
  if auth.uid() is null or not (
    public.has_role(auth.uid(), 'owner'::public.app_role) or
    exists (select 1 from public.employees e where e.user_id = auth.uid() and e.active is true)
  ) then
    raise exception 'Akses Target Omzet hanya untuk karyawan aktif';
  end if;
  select t.standard, t.bonus into _standard, _bonus
  from public.dashboard_turnover_targets t where t.singleton = true;
  select coalesce(sum(p.amount), 0) into _realisasi
  from public.payments p where p.created_at >= _start and p.created_at < (_start + interval '1 month');
  return jsonb_build_object(
    'standard', coalesce(_standard, 0),
    'bonus', coalesce(_bonus, 0),
    'configured', _standard is not null,
    'realisasi', coalesce(_realisasi, 0),
    'periode', to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM')
  );
end;
$$;
revoke all on function public.read_dashboard_turnover() from public;
grant execute on function public.read_dashboard_turnover() to authenticated;

create or replace function public.save_dashboard_turnover(_standard numeric, _bonus numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'owner'::public.app_role) then
    raise exception 'Hanya Owner yang boleh mengubah target omzet';
  end if;
  if _standard is null or _bonus is null or
     _standard <= 0 or _bonus <= _standard or
     _standard <> trunc(_standard) or _bonus <> trunc(_bonus) then
    raise exception 'Standard dan Target Bonus wajib rupiah bulat positif, Bonus lebih besar dari Standard';
  end if;
  insert into public.dashboard_turnover_targets(singleton,standard,bonus,updated_by)
    values (true,_standard,_bonus,auth.uid())
  on conflict (singleton) do update set standard=excluded.standard,
    bonus=excluded.bonus,updated_at=now(),updated_by=excluded.updated_by;
  return jsonb_build_object('standard',_standard,'bonus',_bonus);
end;
$$;
revoke all on function public.save_dashboard_turnover(numeric,numeric) from public;
grant execute on function public.save_dashboard_turnover(numeric,numeric) to authenticated;
