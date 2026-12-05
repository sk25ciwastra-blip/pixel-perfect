-- Isolated staging foundation. Installs no templates or customer data.
-- Pre-issued snapshots are provisioned only by a reviewed fixture/issuer.
begin;

create table public.receipt_template_versions (
  id uuid primary key default gen_random_uuid(),
  template_kind text not null,
  status text not null check (status in ('DRAFT','ACTIVE','RETIRED')),
  language text not null check (language = 'en'),
  paper_width_mm integer not null check (paper_width_mm = 58),
  blocks jsonb not null check (jsonb_typeof(blocks) = 'array'),
  header_config jsonb not null default '{}',
  footer_config jsonb not null default '{}'
);
create unique index receipt_template_one_active on public.receipt_template_versions(template_kind) where status = 'ACTIVE';

alter table public.payments add constraint pos58_payment_transaction_identity unique (id, transaction_id);
create table public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique,
  transaction_id uuid not null references public.transactions(id),
  foreign key (payment_id, transaction_id) references public.payments(id, transaction_id),
  payment_amount numeric not null check (payment_amount >= 0),
  total_paid_at_issue numeric not null check (total_paid_at_issue >= 0),
  outstanding_at_issue numeric not null check (outstanding_at_issue >= 0),
  payment_status_at_issue text not null,
  receipt_kind text not null,
  receipt_snapshot jsonb not null check (jsonb_typeof(receipt_snapshot) = 'object'),
  template_snapshot jsonb not null check (jsonb_typeof(template_snapshot) = 'object'),
  template_version_id uuid references public.receipt_template_versions(id),
  schema_version integer not null default 1,
  snapshot_hash text,
  served_by uuid not null,
  issued_at timestamptz not null default now()
);
create table public.receipt_print_requests (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.payment_receipts(id),
  requested_by uuid not null,
  idempotency_key uuid not null unique,
  print_no integer not null check (print_no between 1 and 9999),
  copy_label text not null default '',
  status text not null default 'REQUESTED' check (status in (
    'REQUESTED','PRINT_DIALOG_OPENED','PRINT_FAILED','SUBMISSION_UNCERTAIN','SPOOL_SUBMITTED','PHYSICAL_CONFIRMED'
  )),
  printer_target text,
  requested_at timestamptz not null default now(),
  physical_confirmed_at timestamptz,
  error_code text,
  error_message text,
  check ((status = 'PHYSICAL_CONFIRMED') = (physical_confirmed_at is not null)),
  unique (receipt_id, print_no)
);

alter table public.receipt_template_versions enable row level security;
alter table public.payment_receipts enable row level security;
alter table public.receipt_print_requests enable row level security;
revoke all on public.receipt_template_versions, public.payment_receipts, public.receipt_print_requests
  from public, anon, authenticated;

-- This foundation never fabricates a receipt from mutable transaction data.
-- A reviewed snapshot issuer is a separate gate.
create function public.issue_payment_receipt(_payment_id uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare receipt uuid;
begin
  if auth.uid() is null or not coalesce(public.can_frontdesk(auth.uid()), false) then
    raise exception 'Akses struk ditolak.' using errcode = '42501';
  end if;
  select id into receipt from public.payment_receipts where payment_id = _payment_id;
  if receipt is null then raise exception 'Snapshot struk resmi belum tersedia.' using errcode = '22023'; end if;
  return receipt;
end;
$$;

create function public.request_receipt_print(_receipt_id uuid, _idempotency_key uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor uuid := auth.uid();
  receipt public.payment_receipts%rowtype;
  request public.receipt_print_requests%rowtype;
  ordinal integer;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses struk ditolak.' using errcode = '42501';
  end if;
  select * into strict receipt from public.payment_receipts where id = _receipt_id for update;
  select * into request from public.receipt_print_requests where idempotency_key = _idempotency_key;
  if found then
    if request.receipt_id is distinct from _receipt_id or request.requested_by is distinct from actor then
      raise exception 'Kunci permintaan cetak tidak cocok.' using errcode = '22023';
    end if;
  else
    select coalesce(max(print_no), 0) + 1 into ordinal from public.receipt_print_requests where receipt_id = _receipt_id;
    insert into public.receipt_print_requests(receipt_id, requested_by, idempotency_key, print_no, copy_label)
    values (_receipt_id, actor, _idempotency_key, ordinal,
      case when ordinal > 1 then 'SALINAN ' || (ordinal - 1)::text else '' end)
    returning * into request;
  end if;
  return jsonb_build_object('print_request_id', request.id, 'print_no', request.print_no,
    'status', request.status, 'copy_label', request.copy_label,
    'receipt_snapshot', receipt.receipt_snapshot, 'template_snapshot', receipt.template_snapshot);
end;
$$;

-- Internal adapter used by the subsequent hardening migration.
create function public.record_receipt_print_result(uuid,text,text,text,boolean) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update public.receipt_print_requests set status = $2, error_code = $3, error_message = $4
  where id = $1 and not $5 and $2 in ('PRINT_DIALOG_OPENED','PRINT_FAILED')
$$;

revoke execute on function public.issue_payment_receipt(uuid) from public, anon, authenticated;
revoke execute on function public.request_receipt_print(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.record_receipt_print_result(uuid,text,text,text,boolean) from public, anon, authenticated;
commit;
