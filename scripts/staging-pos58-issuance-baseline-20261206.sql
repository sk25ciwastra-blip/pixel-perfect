-- Exact read-only STAGING issue_payment_receipt definition as of 2026-12-06.
-- Synthetic disposable PostgreSQL test ONLY. Existing LIVE receipts never edited.
CREATE OR REPLACE FUNCTION public.issue_payment_receipt(_payment_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  actor uuid := auth.uid();
  existing uuid;
  receipt_id uuid := gen_random_uuid();
  tx public.transactions%rowtype;
  payment public.payments%rowtype;
  template public.receipt_template_versions%rowtype;
  tx_kind text;
  room_data jsonb;
  package_name text;
  operator_name text;
  extra numeric;
  gross numeric;
  refunds numeric;
  allocated numeric;
  net numeric;
  outstanding numeric;
  status_at_issue text;
  history jsonb;
  snapshot jsonb;
  frozen_template jsonb;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor),false) then
    raise exception 'Akses struk ditolak.' using errcode = '42501';
  end if;
  select r.id into existing from public.payment_receipts r where r.payment_id = _payment_id;
  if found then return existing; end if;

  -- Finance writers serialize operational changes on the transaction. The
  -- unique payment ID also protects issuance against independent writers.
  select t.* into tx from public.transactions t join public.payments p on p.transaction_id=t.id
    where p.id=_payment_id for update of t;
  if not found then raise exception 'Pembayaran sah tidak ditemukan.' using errcode='22023'; end if;
  select r.id into existing from public.payment_receipts r where r.payment_id=_payment_id;
  if found then return existing; end if;
  select p.* into payment from public.payments p where p.id=_payment_id and p.transaction_id=tx.id;
  if not found or tx.status::text not in ('booking','check_in','check_out')
    or payment.cash_session_id is null or payment.amount is null or payment.amount <= 0
    or payment.amount <> trunc(payment.amount) or payment.method not in ('Cash','QRIS','Transfer')
    or payment.kind not in ('dp','payment') or payment.recorded_by is null
    or tx.price_snapshot is null or tx.price_snapshot <= 0 or tx.price_snapshot <> trunc(tx.price_snapshot)
    or nullif(btrim(tx.transaction_number),'') is null
    or (tx.scheduled_check_in is null and tx.started_at is null)
    or exists (select 1 from public.finance_charge_events e where e.transaction_id=tx.id)
  then raise exception 'Ledger pembayaran belum memenuhi kontrak snapshot POS58.' using errcode='22023'; end if;

  tx_kind := case when tx.scheduled_check_in is null then 'WALK_IN' else 'BOOKING' end;
  select v.* into template from public.receipt_template_versions v
    where v.template_kind=tx_kind and v.status='ACTIVE' and v.language='en' and v.paper_width_mm=58;
  if not found then raise exception 'Template resmi 58 mm belum tersedia.' using errcode='22023'; end if;
  if exists (
    select required.key from unnest(array['header','transaction_details','description','current_payment','totals','footer']) required(key)
    where not exists (select 1 from jsonb_array_elements(template.blocks) b where b->>'key'=required.key)
  ) or exists (
    select 1 from jsonb_array_elements(template.blocks) b
    group by b->>'key' having count(*)>1 or coalesce(b->>'key','') not in
      ('header','transaction_details','description','payment_history','current_payment','totals','footer')
  ) then raise exception 'Susunan blok template struk tidak valid.' using errcode='22023'; end if;
  frozen_template := jsonb_build_object('language',template.language,'paper_width_mm',template.paper_width_mm,
    'blocks',template.blocks,'header',template.header_config,'footer',template.footer_config);

  select jsonb_build_object('number',r.room_number,'type',rt.name), pk.name
  into room_data, package_name
  from public.rooms r join public.room_types rt on rt.id=r.room_type_id
    join public.packages pk on pk.id=tx.package_id where r.id=tx.room_id;
  if not found then raise exception 'Kamar atau paket struk belum tersedia.' using errcode='22023'; end if;
  select e.name into operator_name from public.employees e where e.user_id=payment.recorded_by;
  extra := coalesce((to_jsonb(tx)->>'extra_guest_charge')::numeric,0);
  if extra < 0 or extra <> trunc(extra) or extra > tx.price_snapshot then
    raise exception 'Snapshot biaya tamu tambahan tidak valid.' using errcode='22023';
  end if;

  -- Fetch the ledger totals and history from the same statement snapshot.
  with ledger as (
    select p.* from public.payments p where p.transaction_id=tx.id
  ), returned as (
    select r.* from public.finance_refunds r where r.transaction_id=tx.id
  )
  select (select sum(amount) from ledger),
    (select coalesce(sum(amount),0) from returned),
    (select coalesce(sum(a.refunded_amount),0) from returned r
       join public.finance_refund_allocations a on a.refund_id=r.id join ledger p on p.id=a.payment_id),
    (select coalesce(jsonb_agg(jsonb_build_object('amount',p.amount,'method',p.method,'kind',
      case when p.kind='dp' then 'DEPOSIT' else 'payment' end,'created_at',p.created_at)
      order by p.created_at,p.id),'[]') from ledger p where p.id<>_payment_id)
  into gross,refunds,allocated,history;
  if gross is null or gross < payment.amount or gross > tx.price_snapshot
    or refunds < 0 or refunds > gross or refunds <> allocated or refunds <> trunc(refunds) then
    raise exception 'Total atau alokasi refund tidak cocok.' using errcode='22023';
  end if;
  net := gross - refunds;
  outstanding := tx.price_snapshot - net;
  status_at_issue := case when refunds > 0 and net=0 then 'REFUNDED'
    when outstanding > 0 then 'BALANCE DUE' else 'PAID IN FULL' end;
  snapshot := jsonb_build_object('transaction_number',tx.transaction_number,
    'registration_number',tx.transaction_number,'payment_reference',receipt_id::text,
    'transaction_type',tx_kind,'room',room_data,'package',package_name,
    'scheduled_check_in',tx.scheduled_check_in,'scheduled_check_out',tx.scheduled_check_out,
    'actual_check_in',tx.started_at,'actual_check_out',tx.checked_out_at,'estimated_check_out',tx.ends_at,
    'served_by',jsonb_build_object('user_id',payment.recorded_by,'name',operator_name),
    'current_payment',jsonb_build_object('payment_id',payment.id,'amount',payment.amount,'method',payment.method,
      'kind',case when payment.kind='dp' then 'DEPOSIT' when outstanding>0 then 'PARTIAL_PAYMENT' else 'FINAL_PAYMENT' end,
      'created_at',payment.created_at),
    'payment_history',history,'total_bill',tx.price_snapshot,'total_paid',net,
    'gross_paid',gross,'refund_total',refunds,'outstanding_balance',outstanding,'payment_status',status_at_issue,
    'extra_guest_charge',extra,'extra_guest_count',coalesce((to_jsonb(tx)->>'extra_guest_count')::int,0));
  insert into public.payment_receipts(id,payment_id,transaction_id,payment_amount,total_paid_at_issue,
    outstanding_at_issue,payment_status_at_issue,receipt_kind,receipt_snapshot,template_snapshot,
    template_version_id,snapshot_hash,served_by)
  values (receipt_id,payment.id,tx.id,payment.amount,net,outstanding,status_at_issue,template.template_kind,
    snapshot,frozen_template,template.id,encode(sha256(convert_to(
      jsonb_build_array(snapshot,frozen_template)::text,'UTF8')),'hex'),payment.recorded_by)
  on conflict (payment_id) do nothing;
  select r.id into strict existing from public.payment_receipts r where r.payment_id=payment.id;
  return existing;
end;
$function$;

-- Match actual STAGING: public receipt issuance has no anon/authenticated EXECUTE.
REVOKE EXECUTE ON FUNCTION public.issue_payment_receipt(uuid) FROM PUBLIC, anon, authenticated;
