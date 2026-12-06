-- Exact original LIVE checkout function for emergency source recovery.
-- Captured read-only on 2026-12-06, md5 bd8555f5a5760e0bcea36b42136134ab.
-- DO NOT run unless disabling rollout and reviewing any new time-charge rows.
-- This file is NOT included in automatic migrations.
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
