-- Owner-authorized 7% commission reconciliation for real payments 30 Nov–1 Dec 2026.
-- Additive append-only adjustments: NEVER alter completed transaction snapshots,
-- historical payment commission fields, original receipts, or FINAL cash sessions.
-- NO backfill INSERT in this migration. Execute a separate pinned, preflighted
-- reconciliation only after row count/sum/rounding matches the Owner-approved audit.
create table if not exists public.finance_commission_retro_adjustments (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  transaction_id uuid not null references public.transactions(id) on delete restrict,
  cash_session_id uuid not null references public.finance_cash_sessions(id) on delete restrict,
  recipient_user_id uuid not null,
  original_commission numeric(12,2) not null check (original_commission >= 0),
  corrected_commission numeric(12,2) not null check (corrected_commission >= 0),
  commission_delta numeric(12,2) not null check (commission_delta >= 0),
  rate numeric(8,4) not null check (rate > 0 and rate <= 100),
  rounding_rule text not null check (rounding_rule = 'FLOOR_RP1000'),
  approval_note text not null,
  recorded_at timestamptz not null default now(),
  check (corrected_commission - original_commission = commission_delta)
);
create index if not exists finance_commission_retro_session_idx
  on public.finance_commission_retro_adjustments(cash_session_id);
-- Audit rows cannot be silently revised after approval. Corrections require
-- a new independently reviewed ledger entry, never rewriting original evidence.
create or replace function public.finance_retro_commission_immutable()
returns trigger language plpgsql security definer set search_path = public as $immutable$
begin
  raise exception 'Koreksi komisi historis tidak dapat diubah atau dihapus';
end;
$immutable$;
drop trigger if exists finance_retro_commission_immutable_guard on public.finance_commission_retro_adjustments;
create trigger finance_retro_commission_immutable_guard
before update or delete on public.finance_commission_retro_adjustments
for each row execute function public.finance_retro_commission_immutable();
alter table public.finance_commission_retro_adjustments enable row level security;
revoke all on table public.finance_commission_retro_adjustments from anon, authenticated;

create or replace function public.read_finance_retro_commission(_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _allowed boolean;
  _total numeric;
  _by_payment jsonb;
  _events integer;
begin
  select (s.opened_by = auth.uid() OR public.finance_is_owner_or_supervisor(auth.uid())
          OR public.has_role(auth.uid(), 'owner'::public.app_role))
  into _allowed from public.finance_cash_sessions s where s.id = _session_id;
  if auth.uid() is null or coalesce(_allowed,false) = false then
    raise exception 'Tidak berwenang membaca koreksi komisi sesi ini';
  end if;
  -- A later refund of an original payment changes the fair commission basis.
  -- Fail closed rather than showing an overstated adjusted commission.
  if exists (
    select 1 from public.finance_commission_retro_adjustments a
    join public.finance_refund_allocations r on r.payment_id = a.payment_id
    where a.cash_session_id = _session_id
  ) then
    raise exception 'Koreksi komisi retrospektif perlu ditinjau ulang karena ada refund';
  end if;
  select coalesce(sum(a.commission_delta),0), count(*)::integer,
    coalesce(jsonb_object_agg(a.payment_id::text, a.commission_delta),'{}'::jsonb)
  into _total,_events,_by_payment
  from public.finance_commission_retro_adjustments a where a.cash_session_id = _session_id;
  return jsonb_build_object('total_delta',_total, 'events',_events, 'by_payment',_by_payment);
end;
$$;
revoke all on function public.read_finance_retro_commission(uuid) from public;
grant execute on function public.read_finance_retro_commission(uuid) to authenticated;
