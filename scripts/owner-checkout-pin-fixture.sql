-- Synthetic rows only. Captured function definitions; no LIVE data.
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
CREATE TYPE public.app_role AS ENUM ('owner','employee');
CREATE TYPE public.transaction_status AS ENUM ('booking','check_in','check_out','cancelled');
CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT $1='00000000-0000-0000-0000-000000000001' AND $2='owner'$$;
CREATE FUNCTION public.finance_training_is_restricted(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
CREATE FUNCTION public.finance_training_context_valid(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
CREATE FUNCTION public.can_frontdesk(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT $1 IN ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002')$$;
CREATE TABLE public.transactions(id uuid PRIMARY KEY,transaction_number text,room_id uuid,status public.transaction_status,price_snapshot numeric,ends_at timestamptz,checked_out_at timestamptz);
CREATE TABLE public.rooms(id uuid PRIMARY KEY,status text);
CREATE TABLE public.finance_charge_events(transaction_id uuid,kind text,amount numeric);
CREATE TABLE public.payments(transaction_id uuid,amount numeric);
CREATE TABLE public.finance_refunds(transaction_id uuid,amount numeric);
CREATE TABLE public.stay_time_actions(transaction_id uuid,kind text,hours_billed integer,deadline_before timestamptz);
CREATE TABLE public.stay_checkout_release_guard(only_row boolean,enabled boolean);
CREATE TABLE public.activity_logs(user_id uuid,action text,entity_type text,entity_id uuid,description text);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO public.rooms VALUES ('00000000-0000-0000-0000-000000000011','occupied'),('00000000-0000-0000-0000-000000000012','occupied');
INSERT INTO public.transactions(id,transaction_number,room_id,status,price_snapshot,ends_at) VALUES ('00000000-0000-0000-0000-000000000021','SYNTH-1','00000000-0000-0000-0000-000000000011','check_in',100000,now()-interval '30 min'),('00000000-0000-0000-0000-000000000022','SYNTH-2','00000000-0000-0000-0000-000000000012','check_in',100000,now()-interval '30 min');
INSERT INTO public.payments VALUES ('00000000-0000-0000-0000-000000000021',100000),('00000000-0000-0000-0000-000000000022',90000);
INSERT INTO public.stay_checkout_release_guard VALUES(true,true);
CREATE OR REPLACE FUNCTION public.check_out_transaction(_transaction_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  selected_transaction record;
  base_amount numeric; charge_amount numeric;
  gross_paid numeric; refunded_amount numeric;
  net_paid numeric; settlement_due numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_frontdesk(auth.uid()),FALSE) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  SELECT id,transaction_number,room_id,status,price_snapshot
    INTO selected_transaction FROM public.transactions
    WHERE id=_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;
  IF selected_transaction.status <> 'check_in' THEN
    RAISE EXCEPTION 'Hanya transaksi CHECK-IN yang dapat di-check-out';
  END IF;
  IF selected_transaction.price_snapshot IS NULL
     OR selected_transaction.price_snapshot < 0 THEN
    RAISE EXCEPTION 'Tagihan transaksi tidak valid untuk Check-out';
  END IF;

  PERFORM public.guard_checkout_grace_resolution(selected_transaction.id);
  base_amount:=selected_transaction.price_snapshot;
  SELECT COALESCE(SUM(c.amount),0) INTO charge_amount
    FROM public.finance_charge_events c WHERE c.transaction_id=selected_transaction.id
      AND c.kind IN ('extend', 'overtime');
  SELECT COALESCE(SUM(p.amount),0) INTO gross_paid
    FROM public.payments p WHERE p.transaction_id=selected_transaction.id;
  SELECT COALESCE(SUM(r.amount),0) INTO refunded_amount
    FROM public.finance_refunds r WHERE r.transaction_id=selected_transaction.id;
  net_paid:=gross_paid-refunded_amount;
  settlement_due:=base_amount+charge_amount;
  IF net_paid<settlement_due THEN
    RAISE EXCEPTION 'Check-out ditolak: sisa settlement masih %',settlement_due-net_paid;
  END IF;
  IF net_paid>settlement_due THEN
    RAISE EXCEPTION 'Check-out ditolak: settlement bersih % melebihi kewajiban %',net_paid,settlement_due;
  END IF;

  UPDATE public.rooms SET status='dirty'
    WHERE id=selected_transaction.room_id AND status='occupied';
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar transaksi tidak berstatus TERISI'; END IF;
  UPDATE public.transactions SET status='check_out',checked_out_at=now()
    WHERE id=selected_transaction.id AND status='check_in';
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi sudah diproses oleh operator lain'; END IF;
  INSERT INTO public.activity_logs (user_id,action,entity_type,entity_id,description)
  VALUES (auth.uid(),'check_out','transaction',selected_transaction.id,
          'Check-out transaksi '||selected_transaction.transaction_number);
  RETURN selected_transaction.transaction_number;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.guard_checkout_grace_resolution(_transaction_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  deadline timestamptz;
  stay_status public.transaction_status;
  necessary_hours integer;
  settled_hours integer;
BEGIN
  -- Backend can be installed while staff still use the previous published UI.
  -- Turn ON only after confirming the matching frontend is available.
  IF NOT EXISTS (
    SELECT 1 FROM public.stay_checkout_release_guard
      WHERE only_row=true AND enabled
  ) THEN RETURN; END IF;
  SELECT t.ends_at, t.status INTO deadline,stay_status
  FROM public.transactions t WHERE t.id=_transaction_id;
  IF stay_status <> 'check_in' THEN
    RAISE EXCEPTION 'Hanya Check-in aktif dapat diselesaikan';
  END IF;
  IF deadline IS NULL THEN
    RAISE EXCEPTION 'Batas Check-out tidak tersedia; petugas wajib memeriksa waktu';
  END IF;
  IF clock_timestamp() <= deadline + interval '15 minutes' THEN RETURN; END IF;
  necessary_hours := CEIL(EXTRACT(EPOCH FROM (clock_timestamp() - deadline - interval '15 minutes')) / 3600.0)::integer;
  SELECT COALESCE(SUM(a.hours_billed),0) INTO settled_hours
  FROM public.stay_time_actions a
  WHERE a.transaction_id=_transaction_id AND a.kind='overtime'
    AND a.deadline_before=deadline;
  IF settled_hours < necessary_hours THEN
    RAISE EXCEPTION 'Check-out ditolak: toleransi 15 menit habis. Pilih dan lunasi Overtime atau Extend terlebih dahulu';
  END IF;
END;
$function$
;

REVOKE ALL ON FUNCTION public.check_out_transaction(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.check_out_transaction(uuid) TO authenticated;
