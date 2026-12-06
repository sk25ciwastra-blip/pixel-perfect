-- STAGING baseline checkout function retrieved read-only 6 Dec 2026.
-- It is not a live deployment/migration; used only for disposable PG regression.
CREATE TABLE public.finance_refunds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 transaction_id uuid NOT NULL REFERENCES public.transactions(id),
 amount numeric NOT NULL CHECK(amount>0)
);
CREATE FUNCTION public.can_frontdesk(uuid) RETURNS boolean LANGUAGE sql STABLE
AS $$ SELECT public.finance_is_booking_operator($1) AND NOT public.finance_training_is_restricted($1) $$;

CREATE OR REPLACE FUNCTION public.check_out_transaction(_transaction_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  selected_transaction record;
  base_amount numeric(12,2);
  charge_amount numeric(12,2);
  gross_paid numeric(12,2);
  refunded_amount numeric(12,2);
  net_paid numeric(12,2);
  settlement_due numeric(12,2);
BEGIN
  IF NOT public.can_frontdesk(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT
    id,
    transaction_number,
    room_id,
    status,
    price_snapshot
  INTO selected_transaction
  FROM public.transactions
  WHERE id = _transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi tidak ditemukan';
  END IF;

  IF selected_transaction.status <> 'check_in' THEN
    RAISE EXCEPTION 'Hanya transaksi CHECK-IN yang dapat di-check-out';
  END IF;

  IF selected_transaction.price_snapshot IS NULL
     OR selected_transaction.price_snapshot < 0 THEN
    RAISE EXCEPTION 'Tagihan transaksi tidak valid untuk Check-out';
  END IF;

  base_amount := selected_transaction.price_snapshot;

  SELECT COALESCE(SUM(c.amount), 0)
  INTO charge_amount
  FROM public.finance_charge_events c
  WHERE c.transaction_id = selected_transaction.id;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO gross_paid
  FROM public.payments p
  WHERE p.transaction_id = selected_transaction.id;

  SELECT COALESCE(SUM(r.amount), 0)
  INTO refunded_amount
  FROM public.finance_refunds r
  WHERE r.transaction_id = selected_transaction.id;

  net_paid := gross_paid - refunded_amount;
  settlement_due := base_amount + charge_amount;

  IF net_paid < settlement_due THEN
    RAISE EXCEPTION
      'Check-out ditolak: sisa settlement masih %',
      settlement_due - net_paid;
  END IF;

  IF net_paid > settlement_due THEN
    RAISE EXCEPTION
      'Check-out ditolak: settlement bersih % melebihi kewajiban %',
      net_paid,
      settlement_due;
  END IF;

  UPDATE public.rooms
  SET status = 'dirty'
  WHERE id = selected_transaction.room_id
    AND status = 'occupied';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kamar transaksi tidak berstatus TERISI';
  END IF;

  UPDATE public.transactions
  SET
    status = 'check_out',
    checked_out_at = now()
  WHERE id = selected_transaction.id;

  INSERT INTO public.activity_logs (
    user_id,
    action,
    entity_type,
    entity_id,
    description
  )
  VALUES (
    auth.uid(),
    'check_out',
    'transaction',
    selected_transaction.id,
    'Check-out transaksi ' || selected_transaction.transaction_number
  );

  RETURN selected_transaction.transaction_number;
END;
$function$

