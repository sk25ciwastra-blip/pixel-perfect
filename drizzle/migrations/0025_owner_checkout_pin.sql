-- Tracked candidate: Owner checkout exception; native runner transaction required.
-- Existing staff checkout, grace enforcement and finance settlement remain unchanged.
DO $guard$
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.check_out_transaction(uuid)')) IS DISTINCT FROM 'b4571b07755cce469d9e2697fd43b067'
  OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.guard_checkout_grace_resolution(uuid)')) IS DISTINCT FROM '64f367606cf2df1398e43bd064cabc73'
  OR to_regprocedure('extensions.crypt(text,text)') IS NULL
  OR to_regprocedure('extensions.gen_salt(text,integer)') IS NULL
  THEN RAISE EXCEPTION 'Owner PIN baseline mismatch'; END IF;
END $guard$;
--> statement-breakpoint
CREATE SCHEMA b25_owner_checkout_private;
--> statement-breakpoint
REVOKE ALL ON SCHEMA b25_owner_checkout_private FROM PUBLIC,anon,authenticated,service_role;
--> statement-breakpoint
CREATE TABLE b25_owner_checkout_private.pins (
  owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 5),
  locked_until timestamptz,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
ALTER TABLE b25_owner_checkout_private.pins ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA b25_owner_checkout_private FROM PUBLIC,anon,authenticated,service_role;
--> statement-breakpoint
CREATE FUNCTION b25_owner_checkout_private.require_owner() RETURNS uuid
LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR public.has_role(actor,'owner'::public.app_role) IS DISTINCT FROM true
     OR public.finance_training_is_restricted(actor) IS DISTINCT FROM false
     OR public.finance_training_context_valid(actor) IS DISTINCT FROM false
     OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL
  THEN RAISE EXCEPTION 'Akses khusus Owner' USING ERRCODE='42501'; END IF;
  RETURN actor;
END $fn$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION b25_owner_checkout_private.require_owner() FROM PUBLIC,anon,authenticated,service_role;

-- The row is locked for both change and checkout. Failed guesses return a
-- result instead of raising, so the counter is committed by the RPC.
--> statement-breakpoint
CREATE FUNCTION b25_owner_checkout_private.verify_pin(_actor uuid,_pin text) RETURNS text
LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE rec b25_owner_checkout_private.pins; failures_now integer;
BEGIN
  SELECT * INTO rec FROM b25_owner_checkout_private.pins WHERE owner_id=_actor FOR UPDATE;
  IF NOT FOUND THEN RETURN 'PIN_NOT_SET'; END IF;
  IF rec.locked_until > clock_timestamp() THEN RETURN 'PIN_LOCKED'; END IF;
  IF _pin IS NULL OR _pin !~ '^[0-9]{6}$' OR extensions.crypt(_pin,rec.pin_hash) IS DISTINCT FROM rec.pin_hash THEN
    failures_now:=CASE WHEN rec.locked_until IS NOT NULL THEN 1 ELSE rec.failures+1 END;
    UPDATE b25_owner_checkout_private.pins SET failures=failures_now,
      locked_until=CASE WHEN failures_now>=5 THEN clock_timestamp()+interval '15 minutes' ELSE NULL END
      WHERE owner_id=_actor;
    RETURN CASE WHEN failures_now>=5 THEN 'PIN_LOCKED' ELSE 'PIN_INVALID' END;
  END IF;
  UPDATE b25_owner_checkout_private.pins SET failures=0,locked_until=NULL WHERE owner_id=_actor;
  RETURN 'OK';
END $fn$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION b25_owner_checkout_private.verify_pin(uuid,text) FROM PUBLIC,anon,authenticated,service_role;

--> statement-breakpoint
CREATE FUNCTION public.owner_checkout_pin_status() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid := b25_owner_checkout_private.require_owner();
BEGIN
  RETURN jsonb_build_object('configured',EXISTS(SELECT 1 FROM b25_owner_checkout_private.pins WHERE owner_id=actor));
END $fn$;
--> statement-breakpoint
CREATE FUNCTION public.owner_checkout_pin_set(_current_pin text,_new_pin text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=b25_owner_checkout_private.require_owner(); verdict text;
BEGIN
  IF _new_pin IS NULL OR _new_pin !~ '^[0-9]{6}$' OR _new_pin IN ('123456','654321','012345','987654')
      OR _new_pin=repeat(left(_new_pin,1),6) THEN
    RETURN jsonb_build_object('ok',false,'code','PIN_WEAK');
  END IF;
  IF NOT EXISTS(SELECT 1 FROM b25_owner_checkout_private.pins WHERE owner_id=actor) THEN
    INSERT INTO b25_owner_checkout_private.pins(owner_id,pin_hash)
    VALUES(actor,extensions.crypt(_new_pin,extensions.gen_salt('bf',10))) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','PIN_ALREADY_SET'); END IF;
  ELSE
    verdict:=b25_owner_checkout_private.verify_pin(actor,_current_pin);
    IF verdict<>'OK' THEN RETURN jsonb_build_object('ok',false,'code',verdict); END IF;
    UPDATE b25_owner_checkout_private.pins SET pin_hash=extensions.crypt(_new_pin,extensions.gen_salt('bf',10)),
      changed_at=clock_timestamp() WHERE owner_id=actor;
  END IF;
  RETURN jsonb_build_object('ok',true);
END $fn$;

--> statement-breakpoint
CREATE FUNCTION public.owner_checkout_without_overtime(_transaction_id uuid,_pin text,_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
  actor uuid:=b25_owner_checkout_private.require_owner();
  verdict text;
  selected_transaction record;
  base_amount numeric; charge_amount numeric;
  gross_paid numeric; refunded_amount numeric; net_paid numeric; settlement_due numeric;
  necessary_hours integer; settled_hours integer; checkout_at timestamptz;
BEGIN
  IF _reason IS NULL OR length(btrim(_reason)) NOT BETWEEN 5 AND 200 THEN
    RETURN jsonb_build_object('ok',false,'code','REASON_REQUIRED');
  END IF;
  verdict:=b25_owner_checkout_private.verify_pin(actor,_pin);
  IF verdict<>'OK' THEN RETURN jsonb_build_object('ok',false,'code',verdict); END IF;
  IF NOT COALESCE(public.can_frontdesk(actor),false) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
  SELECT id,transaction_number,room_id,status,price_snapshot,ends_at
    INTO selected_transaction FROM public.transactions WHERE id=_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;
  IF selected_transaction.status <> 'check_in' THEN RAISE EXCEPTION 'Hanya transaksi CHECK-IN yang dapat di-check-out'; END IF;
  IF selected_transaction.ends_at IS NULL THEN RAISE EXCEPTION 'Batas Check-out tidak tersedia'; END IF;
  checkout_at:=clock_timestamp();
  IF checkout_at <= selected_transaction.ends_at + interval '15 minutes' THEN
    RAISE EXCEPTION 'Gunakan Check-out biasa selama masa toleransi';
  END IF;
  necessary_hours:=CEIL(EXTRACT(EPOCH FROM (checkout_at-selected_transaction.ends_at-interval '15 minutes'))/3600.0)::integer;
  SELECT COALESCE(SUM(a.hours_billed),0) INTO settled_hours FROM public.stay_time_actions a
    WHERE a.transaction_id=selected_transaction.id AND a.kind='overtime' AND a.deadline_before=selected_transaction.ends_at;
  IF settled_hours>=necessary_hours THEN RAISE EXCEPTION 'Overtime sudah ditangani; gunakan Check-out biasa'; END IF;
  IF selected_transaction.price_snapshot IS NULL OR selected_transaction.price_snapshot<0 THEN RAISE EXCEPTION 'Tagihan transaksi tidak valid untuk Check-out'; END IF;
  base_amount:=selected_transaction.price_snapshot;
  SELECT COALESCE(SUM(c.amount),0) INTO charge_amount FROM public.finance_charge_events c
    WHERE c.transaction_id=selected_transaction.id AND c.kind IN ('extend','overtime');
  SELECT COALESCE(SUM(p.amount),0) INTO gross_paid FROM public.payments p WHERE p.transaction_id=selected_transaction.id;
  SELECT COALESCE(SUM(r.amount),0) INTO refunded_amount FROM public.finance_refunds r WHERE r.transaction_id=selected_transaction.id;
  net_paid:=gross_paid-refunded_amount; settlement_due:=base_amount+charge_amount;
  IF net_paid<settlement_due THEN RAISE EXCEPTION 'Check-out ditolak: sisa settlement masih %',settlement_due-net_paid; END IF;
  IF net_paid>settlement_due THEN RAISE EXCEPTION 'Check-out ditolak: settlement bersih % melebihi kewajiban %',net_paid,settlement_due; END IF;
  UPDATE public.rooms SET status='dirty' WHERE id=selected_transaction.room_id AND status='occupied';
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar transaksi tidak berstatus TERISI'; END IF;
  UPDATE public.transactions SET status='check_out',checked_out_at=checkout_at WHERE id=selected_transaction.id AND status='check_in';
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi sudah diproses oleh operator lain'; END IF;
  INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
  VALUES(actor,'check_out','transaction',selected_transaction.id,'Check-out transaksi '||selected_transaction.transaction_number),
        (actor,'owner_overtime_waiver','transaction',selected_transaction.id,
         'Hak Akses Owner: overtime tidak ditagihkan ('||(necessary_hours-settled_hours)::text||' jam), alasan: '||btrim(_reason));
  RETURN jsonb_build_object('ok',true,'checked_out_at',checkout_at);
END $fn$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.owner_checkout_pin_status(),public.owner_checkout_pin_set(text,text),public.owner_checkout_without_overtime(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.owner_checkout_pin_status(),public.owner_checkout_pin_set(text,text),public.owner_checkout_without_overtime(uuid,text,text) TO authenticated;
