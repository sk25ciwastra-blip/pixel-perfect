-- Disposable fixture extension. Exact captured issuer; no LIVE rows.
ALTER TABLE public.transactions ADD COLUMN guest_id uuid, ADD COLUMN room_id uuid, ADD COLUMN package_id uuid,
 ADD COLUMN status text, ADD COLUMN price_snapshot numeric, ADD COLUMN scheduled_check_in timestamptz,
 ADD COLUMN scheduled_check_out timestamptz, ADD COLUMN started_at timestamptz, ADD COLUMN ends_at timestamptz,
 ADD COLUMN checked_out_at timestamptz, ADD COLUMN base_price_snapshot numeric, ADD COLUMN guest_count integer,
 ADD COLUMN extra_guest_count integer, ADD COLUMN extra_guest_charge numeric;
ALTER TABLE public.payments ADD COLUMN amount numeric, ADD COLUMN method text, ADD COLUMN kind text,
 ADD COLUMN created_at timestamptz, ADD COLUMN recorded_by uuid, ADD COLUMN cash_session_id uuid, ADD COLUMN charge_event_id uuid;
ALTER TABLE public.receipt_template_versions ADD COLUMN version integer, ADD COLUMN preset text;
CREATE TABLE public.guests(id uuid PRIMARY KEY,full_name text,phone text);
CREATE TABLE public.rooms(id uuid PRIMARY KEY,room_number text,room_type_id uuid);
CREATE TABLE public.room_types(id uuid PRIMARY KEY,name text);
CREATE TABLE public.packages(id uuid PRIMARY KEY,name text);
CREATE TABLE public.employees(user_id uuid,name text);
CREATE TABLE public.finance_charge_events(id uuid PRIMARY KEY,transaction_id uuid,kind text,amount numeric,created_at timestamptz);
CREATE TABLE public.finance_refunds(id uuid PRIMARY KEY,transaction_id uuid,amount numeric);
CREATE OR REPLACE FUNCTION public.issue_payment_receipt(_payment_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  payment_row record; existing_id uuid; template_row public.receipt_template_versions;
  total_paid numeric(12,2); charge_total numeric(12,2); refund_total numeric(12,2); effective_total numeric(12,2); outstanding numeric(12,2); receipt_kind_value text; v_template_kind text; charge_history jsonb;
  history jsonb; snapshot jsonb; template_snapshot jsonb; v_training_invalid boolean;
  additive_charge_total numeric(12,2); room_transfer_total numeric(12,2); extra_guest_event_total numeric(12,2); extend_total numeric(12,2); overtime_total numeric(12,2);
BEGIN
  IF NOT public.can_frontdesk(auth.uid()) THEN RAISE EXCEPTION 'Akses receipt ditolak'; END IF;
  SELECT id INTO existing_id FROM public.payment_receipts WHERE payment_id=_payment_id;
  IF existing_id IS NOT NULL THEN RETURN existing_id; END IF;
  SELECT pay.id, pay.transaction_id, pay.amount, pay.method, pay.kind, pay.created_at, pay.recorded_by, pay.cash_session_id,
         t.transaction_number, t.status, t.price_snapshot, t.scheduled_check_in, t.scheduled_check_out,
         t.started_at, t.ends_at, t.checked_out_at, t.base_price_snapshot, t.guest_count, t.extra_guest_count, t.extra_guest_charge,
         g.full_name AS guest_name, g.phone AS guest_phone, r.room_number, rt.name AS room_type,
         pkg.name AS package_name, e.name AS served_by_name
  INTO payment_row
  FROM public.payments pay
  JOIN public.transactions t ON t.id=pay.transaction_id
  JOIN public.guests g ON g.id=t.guest_id
  LEFT JOIN public.rooms r ON r.id=t.room_id
  LEFT JOIN public.room_types rt ON rt.id=r.room_type_id
  LEFT JOIN public.packages pkg ON pkg.id=t.package_id
  LEFT JOIN public.employees e ON e.user_id=pay.recorded_by
  WHERE pay.id=_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment tidak ditemukan'; END IF;
  IF to_regprocedure('public.finance_training_is_restricted(uuid)') IS NOT NULL THEN
    EXECUTE 'SELECT public.finance_training_is_restricted($1) AND NOT public.finance_training_session_is_valid($1,$2)' INTO v_training_invalid USING auth.uid(), payment_row.cash_session_id;
    IF v_training_invalid THEN RAISE EXCEPTION 'Training receipt wajib memakai sesi kas penanggung jawab'; END IF;
  END IF;
  SELECT COALESCE(SUM(amount),0) INTO total_paid FROM public.payments WHERE transaction_id=payment_row.transaction_id;
  SELECT COALESCE(SUM(amount),0) INTO charge_total FROM public.finance_charge_events WHERE transaction_id=payment_row.transaction_id;
  SELECT COALESCE(SUM(amount),0) INTO refund_total FROM public.finance_refunds WHERE transaction_id=payment_row.transaction_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('kind',c.kind,'amount',c.amount,'created_at',c.created_at) ORDER BY c.created_at,c.id),'[]'::jsonb) INTO charge_history FROM public.finance_charge_events c WHERE c.transaction_id=payment_row.transaction_id;
  SELECT COALESCE(SUM(c.amount) FILTER (WHERE c.kind = 'room_transfer'),0),
         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = 'extra_guest'),0),
         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = 'extend'),0),
         COALESCE(SUM(c.amount) FILTER (WHERE c.kind = 'overtime'),0)
    INTO room_transfer_total,extra_guest_event_total,extend_total,overtime_total
  FROM public.finance_charge_events c WHERE c.transaction_id=payment_row.transaction_id;
  additive_charge_total := extend_total + overtime_total;
  IF room_transfer_total + extra_guest_event_total > COALESCE(payment_row.price_snapshot,0)
     OR extra_guest_event_total > COALESCE(payment_row.extra_guest_charge,0)
     OR EXISTS (SELECT 1 FROM public.finance_charge_events c
       WHERE c.transaction_id=payment_row.transaction_id
         AND c.kind IN ('room_transfer','extra_guest')
         AND COALESCE((SELECT SUM(p.amount) FROM public.payments p
           WHERE p.transaction_id=payment_row.transaction_id AND p.charge_event_id=c.id),0) <> c.amount)
  THEN RAISE EXCEPTION 'Ledger biaya tambahan tidak sesuai dengan pembayaran'; END IF;
  effective_total := COALESCE(payment_row.price_snapshot,0) + additive_charge_total;
  outstanding := GREATEST(effective_total - total_paid + refund_total,0);
  receipt_kind_value := CASE WHEN payment_row.kind='dp' THEN 'DEPOSIT' WHEN outstanding=0 THEN 'FINAL_PAYMENT' ELSE 'PARTIAL_PAYMENT' END;
  v_template_kind := CASE WHEN payment_row.scheduled_check_in IS NOT NULL THEN 'BOOKING' ELSE 'WALK_IN' END;
  SELECT v.* INTO template_row FROM public.receipt_template_versions v WHERE v.template_kind=v_template_kind AND v.status='ACTIVE' ORDER BY v.version DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Template receipt aktif belum tersedia'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'payment_id', ph.id, 'amount', ph.amount, 'method', ph.method, 'kind', ph.kind,
    'created_at', ph.created_at, 'recorded_by', ph.recorded_by,
     'charge_kind', (SELECT c.kind FROM public.finance_charge_events c JOIN public.payments p2 ON p2.charge_event_id=c.id WHERE p2.id=ph.id)
    ) ORDER BY ph.created_at, ph.id),'[]'::jsonb)
  INTO history
  FROM public.payments ph
  WHERE ph.transaction_id=payment_row.transaction_id
    AND (ph.created_at, ph.id) < (payment_row.created_at, payment_row.id);
  template_snapshot := jsonb_build_object('template_kind',template_row.template_kind,'version',template_row.version,'preset',template_row.preset,'language',template_row.language,'paper_width_mm',template_row.paper_width_mm,'blocks',template_row.blocks,'header',template_row.header_config,'footer',template_row.footer_config);
  snapshot := jsonb_build_object(
    'header', jsonb_build_object('name','Baturaden 25 Homestay','address','Jl. Baturaden Raya No. 25, Ciwastra','city','Bandung City','whatsapp','0811669505'),
    'cash_session_id',payment_row.cash_session_id,'registration_number',payment_row.transaction_number,'payment_reference',payment_row.id,'served_by',jsonb_build_object('user_id',payment_row.recorded_by,'name',payment_row.served_by_name),
    'transaction_type',v_template_kind,'scheduled_check_in',payment_row.scheduled_check_in,'scheduled_check_out',payment_row.scheduled_check_out,
    'actual_check_in',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.started_at ELSE NULL END,
    'actual_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.checked_out_at ELSE NULL END,
    'guest',jsonb_build_object('name',payment_row.guest_name,'phone',payment_row.guest_phone),'room',jsonb_build_object('number',payment_row.room_number,'type',payment_row.room_type),
    'package',payment_row.package_name,'guest_count',payment_row.guest_count,'extra_guest_count',payment_row.extra_guest_count,'extra_guest_charge',payment_row.extra_guest_charge,
    'base_price',payment_row.base_price_snapshot,'official_charge_total',charge_total,'official_charges',charge_history,'room_transfer_charge',room_transfer_total,'extend_charge',extend_total,'overtime_charge',overtime_total,'refund_total',refund_total,'total_bill',effective_total,'payment_history',history,
    'current_payment',jsonb_build_object('amount',payment_row.amount,'method',payment_row.method,'kind',receipt_kind_value,'charge_kind',(SELECT c.kind FROM public.finance_charge_events c JOIN public.payments p2 ON p2.charge_event_id=c.id WHERE p2.id=payment_row.id),'created_at',payment_row.created_at),
    'total_paid',total_paid,'outstanding_balance',outstanding,'payment_status',CASE WHEN outstanding=0 THEN 'PAID IN FULL' ELSE 'BALANCE DUE' END
  );
  INSERT INTO public.payment_receipts(payment_id,transaction_id,receipt_kind,template_version_id,template_snapshot,receipt_snapshot,payment_amount,total_paid_at_issue,outstanding_at_issue,payment_status_at_issue,served_by,snapshot_hash)
  VALUES (_payment_id,payment_row.transaction_id,receipt_kind_value,template_row.id,template_snapshot,snapshot,payment_row.amount,total_paid,outstanding,CASE WHEN outstanding=0 THEN 'PAID IN FULL' ELSE 'BALANCE DUE' END,payment_row.recorded_by,md5(snapshot::text))
  ON CONFLICT (payment_id) DO NOTHING
  RETURNING id INTO existing_id;
  IF existing_id IS NULL THEN SELECT id INTO existing_id FROM public.payment_receipts WHERE payment_id=_payment_id; END IF;
  RETURN existing_id;
END;
$function$;
