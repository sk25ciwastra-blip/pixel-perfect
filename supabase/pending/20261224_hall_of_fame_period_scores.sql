-- PENDING ONLY. Do not apply to Lovable Cloud without separate Owner approval, restore gate
-- and an approved verified-source collector. No backfill or scheduler is enabled here.
-- Historical scores are append-only snapshots; no cascade to operational tables.
begin;
create table public.hall_of_fame_period_scores (
  id uuid primary key default gen_random_uuid(),
  category text not null check(category in (
    'revenue-individual','revenue-team','weekly-individual','weekly-team','monthly-individual','monthly-team',
    'new-guests','transactions','cleaned','linen','extend','booking'
  )),
  participant_key text not null check(length(participant_key)>0),
  employee_identity uuid,
  employee_code text,
  employee_name text not null,
  position_label text not null,
  -- Historical roster, captured from verified attendance/shift facts; not today's staff list.
  team_members jsonb not null default '[]'::jsonb check(jsonb_typeof(team_members)='array'),
  period_start date not null,
  period_end date not null,
  score bigint not null check(score>0),
  source_fingerprint text not null check(length(source_fingerprint)>0),
  recorded_at timestamptz not null default now(),
  unique(category,participant_key,period_start,period_end),
  check(period_end>=period_start),
  check(case when category in ('revenue-team','weekly-team','monthly-team') then jsonb_array_length(team_members)>0 else jsonb_array_length(team_members)=0 end),
  check((category in ('revenue-team','weekly-team','monthly-team') and participant_key='team' and employee_identity is null and employee_code is null)
     or (category not in ('revenue-team','weekly-team','monthly-team') and employee_identity is not null and employee_code is not null and length(employee_code)>0 and participant_key=employee_identity::text)),
  check(case
    when category in ('weekly-individual','weekly-team') then extract(isodow from period_start)=1 and period_end=period_start+6
    when category in ('monthly-individual','monthly-team','new-guests') then extract(day from period_start)=1 and period_end=(period_start+interval '1 month - 1 day')::date
    else period_end=period_start end)
);
alter table public.hall_of_fame_period_scores enable row level security;
revoke all on public.hall_of_fame_period_scores from public, anon, authenticated, service_role;
-- The approved collector must run under a trusted server context only. No client writes.
grant select, insert on public.hall_of_fame_period_scores to service_role;
create function public.reject_hall_of_fame_score_mutation() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  raise exception 'Historical Hall of Fame snapshots are append-only';
end $$;
revoke all on function public.reject_hall_of_fame_score_mutation() from public, anon, authenticated;
create trigger hall_of_fame_immutable before update or delete on public.hall_of_fame_period_scores
for each row execute function public.reject_hall_of_fame_score_mutation();
create trigger hall_of_fame_no_truncate before truncate on public.hall_of_fame_period_scores
for each statement execute function public.reject_hall_of_fame_score_mutation();
-- No read RPC until live RLS/photo bucket policy, actual data attribution and source collector
-- have been tested. Reviewed reader must expose only podium identity/score/period, never proof
-- fingerprints or private profile fields. No direct profile access widening.
commit;
