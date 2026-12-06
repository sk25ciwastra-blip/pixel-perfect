-- DRAFT: Add guests after booking/check-in, without creating a second reservation.
-- No automatic LIVE activation. Owner rule: two included, +Rp50.000 per extra.
-- Coordinate finance_charge_events.kind with PR #341 before deploying either.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $gate$
BEGIN
 IF to_regprocedure('public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'add_extra_guests exists; reconcile before applying'; END IF;
 IF to_regclass('public.transaction_extra_guest_events') IS NOT NULL
 THEN RAISE EXCEPTION 'transaction_extra_guest_events exists; reconcile before applying'; END IF;
 IF to_regprocedure('public.finance_is_booking_operator(uuid)') IS NULL
   OR to_regprocedure('public.finance_is_owner_or_supervisor(uuid)') IS NULL
   OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
   OR to_regprocedure('public.finance_commission_at(timestamptz)') IS NULL
 THEN RAISE EXCEPTION 'Finance authentication/commission prerequisites missing'; END IF;
 IF NOT EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conrelid='public.finance_charge_events'::regclass
   AND conname='finance_charge_events_kind_check'
   AND pg_get_constraintdef(oid) LIKE '%extend%'
   AND pg_get_constraintdef(oid) LIKE '%overtime%'
 ) THEN RAISE EXCEPTION 'Finance charge kind schema drift'; END IF;
END $gate$;

-- Bring STAGING's older transaction schema into parity with the existing
-- operational model. Existing LIVE columns and values are left unchanged.
ALTER TABLE public.transactions
 ADD COLUMN IF NOT EXISTS guest_count integer NOT NULL DEFAULT 2,
 ADD COLUMN IF NOT EXISTS extra_guest_count integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS extra_guest_unit_price numeric(12,2) NOT NULL DEFAULT 50000,
 ADD COLUMN IF NOT EXISTS extra_guest_charge numeric(12,2) NOT NULL DEFAULT 0;
DO $cols$
BEGIN
 IF EXISTS (
   SELECT 1 FROM information_schema.columns
   WHERE table_schema='public' AND table_name='transactions'
     AND column_name IN ('guest_count','extra_guest_count','extra_guest_unit_price','extra_guest_charge')
   GROUP BY table_schema,table_name
   HAVING count(*) <> 4
 ) THEN RAISE EXCEPTION 'Transaction guest count columns incomplete'; END IF;
 IF (SELECT count(*) FROM information_schema.columns
    WHERE table_schema='public' AND table_name='transactions'
     AND column_name IN ('guest_count','extra_guest_count','extra_guest_unit_price','extra_guest_charge')) <> 4
 THEN RAISE EXCEPTION 'Transaction guest count columns absent'; END IF;
END $cols$;

-- Explicitly preserve both the room-transfer and extra-guest type in any
-- future deployment order. Do not break historical Extend or Overtime.
ALTER TABLE public.finance_charge_events
 DROP CONSTRAINT finance_charge_events_kind_check;
ALTER TABLE public.finance_charge_events
 ADD CONSTRAINT finance_charge_events_kind_check
 CHECK (kind IN ('extend','overtime','room_transfer','extra_guest'));

CREATE TABLE public.transaction_extra_guest_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 idempotency_key uuid NOT NULL UNIQUE,
 transaction_id uuid NOT NULL REFERENCES public.transactions(id),
 transaction_number text NOT NULL,
 previous_guest_count integer NOT NULL CHECK (previous_guest_count >= 1),
 added_count integer NOT NULL CHECK (added_count > 0),
 current_guest_count integer NOT NULL CHECK (current_guest_count <= 20),
 previous_paid_extra_count integer NOT NULL CHECK (previous_paid_extra_count >= 0),
 current_paid_extra_count integer NOT NULL CHECK (current_paid_extra_count >= previous_paid_extra_count),
 charge_amount numeric(12,2) NOT NULL CHECK (charge_amount >= 0),
 expected_amount numeric(12,2) NOT NULL,
 payment_request jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(payment_request)='array'),
 payment_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(payment_ids)='array'),
 charge_event_id uuid REFERENCES public.finance_charge_events(id),
 cash_session_id uuid REFERENCES public.finance_cash_sessions(id),
 processed_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT extra_guest_event_count_check CHECK (current_guest_count=previous_guest_count+added_count)
);
CREATE INDEX transaction_extra_guest_events_trx_idx
 ON public.transaction_extra_guest_events(transaction_id, created_at DESC);
ALTER TABLE public.transaction_extra_guest_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transaction_extra_guest_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.transaction_extra_guest_events TO authenticated;
CREATE POLICY extra_guest_event_operator_read ON public.transaction_extra_guest_events
 FOR SELECT TO authenticated USING (
   public.finance_is_booking_operator(auth.uid())
   AND NOT public.finance_training_is_restricted(auth.uid())
 );

CREATE FUNCTION public.add_extra_guests(
  _transaction_id uuid,
  _expected_guest_count integer,
  _add_count integer,
  _expected_amount numeric,
  _payments jsonb,
  _session_id uuid,
  _idempotency_key uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $extra_guest$
DECLARE
 actor uuid := auth.uid();
 tx public.transactions%ROWTYPE;
 earlier public.transaction_extra_guest_events%ROWTYPE;
 cash_session public.finance_cash_sessions%ROWTYPE;
 new_guest_count integer;
 old_paid_count integer;
 new_paid_count integer;
 additional_paid_count integer;
 due numeric(12,2);
 payments_total numeric(12,2);
 payment_owner uuid;
 component record;
 payment_id uuid;
 payment_ids uuid[] := ARRAY[]::uuid[];
 charge_event uuid;
 commission_mode text;
 commission_rate numeric;
 commission_per_room_amount numeric;
 commission_rounding text;
BEGIN
 IF actor IS NULL OR NOT public.finance_is_booking_operator(actor)
  OR public.finance_training_is_restricted(actor)
 THEN RAISE EXCEPTION 'Akses Tambah Tamu ditolak'; END IF;
 IF _transaction_id IS NULL OR _idempotency_key IS NULL
 THEN RAISE EXCEPTION 'ID transaksi dan permintaan wajib diisi'; END IF;

 -- Serializes two staff/rapid retries against the same transaction.
 SELECT * INTO tx FROM public.transactions t WHERE t.id=_transaction_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;

 SELECT * INTO earlier FROM public.transaction_extra_guest_events e
  WHERE e.idempotency_key=_idempotency_key FOR UPDATE;
 IF FOUND THEN
   IF earlier.transaction_id <> tx.id
    OR earlier.processed_by <> actor
    OR earlier.previous_guest_count IS DISTINCT FROM _expected_guest_count
    OR earlier.added_count IS DISTINCT FROM _add_count
    OR earlier.expected_amount IS DISTINCT FROM _expected_amount
    OR earlier.cash_session_id IS DISTINCT FROM _session_id
    OR earlier.payment_request IS DISTINCT FROM COALESCE(_payments,'[]'::jsonb)
   THEN RAISE EXCEPTION 'Kunci permintaan Tambah Tamu digunakan untuk rincian berbeda'; END IF;
   RETURN jsonb_build_object(
    'id',earlier.id,'transaction_number',earlier.transaction_number,
    'guest_count',earlier.current_guest_count,'added_count',earlier.added_count,
    'charge',earlier.charge_amount,'payment_ids',earlier.payment_ids,
    'replayed',true
   );
 END IF;

 IF tx.status NOT IN ('booking','check_in') OR tx.checked_out_at IS NOT NULL
   OR to_jsonb(tx)->>'demo_archived_at' IS NOT NULL THEN
   RAISE EXCEPTION 'Tambah Tamu hanya untuk Booking atau Check-in aktif'; END IF;
 IF tx.status='booking' AND
    (tx.scheduled_check_out IS NULL OR tx.scheduled_check_out <= clock_timestamp())
 THEN RAISE EXCEPTION 'Booking sudah kedaluwarsa'; END IF;
 IF tx.price_snapshot IS NULL OR tx.price_snapshot < 0 THEN
  RAISE EXCEPTION 'Total harga transaksi belum valid'; END IF;
 IF _expected_guest_count IS NULL OR tx.guest_count IS DISTINCT FROM _expected_guest_count
 THEN RAISE EXCEPTION 'Jumlah tamu telah berubah; perbarui detail transaksi'; END IF;
 -- Reject partial or corrupted legacy guest billing snapshots.
 IF tx.extra_guest_count IS DISTINCT FROM GREATEST(tx.guest_count-2,0)
   OR tx.extra_guest_charge IS DISTINCT FROM GREATEST(tx.guest_count-2,0)*50000
   OR tx.extra_guest_unit_price IS DISTINCT FROM 50000
 THEN RAISE EXCEPTION 'Data biaya tamu sebelumnya tidak konsisten. Perlu audit Owner'; END IF;
 IF tx.guest_count NOT BETWEEN 1 AND 20 OR _add_count IS NULL OR _add_count <= 0
  OR tx.guest_count+_add_count > 20
 THEN RAISE EXCEPTION 'Jumlah tamu tambahan tidak valid'; END IF;

 new_guest_count := tx.guest_count + _add_count;
 old_paid_count := GREATEST(tx.guest_count-2,0);
 new_paid_count := GREATEST(new_guest_count-2,0);
 additional_paid_count := new_paid_count-old_paid_count;
 due := additional_paid_count*50000;
 IF _expected_amount IS NULL OR _expected_amount IS DISTINCT FROM due
 THEN RAISE EXCEPTION 'Harga penambahan tamu sudah berubah; muat ulang rincian'; END IF;

 IF due > 0 THEN
   IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib dipilih'; END IF;
   SELECT * INTO cash_session FROM public.finance_cash_sessions s
    WHERE s.id=_session_id AND s.status='OPEN' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Sesi kas tidak aktif'; END IF;
   IF cash_session.opened_by <> actor
      AND NOT public.finance_is_owner_or_supervisor(actor)
   THEN RAISE EXCEPTION 'Tidak boleh mencatat uang ke sesi operator lain'; END IF;
   -- Preserve actual operator (recorded_by); session_id identifies the
   -- receptionist's cash drawer when Owner/Supervisor is assisting.
   payment_owner := actor;
   IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2
   THEN RAISE EXCEPTION 'Pilih satu atau dua metode pembayaran'; END IF;
   IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(_payments)
      AS p(method text,amount numeric,idempotency_key uuid)
    WHERE p.method IS NULL OR p.method NOT IN ('Cash','QRIS','Transfer')
      OR p.amount IS NULL OR p.amount<=0 OR p.amount<>trunc(p.amount)
      OR p.idempotency_key IS NULL
   ) THEN RAISE EXCEPTION 'Komponen pembayaran tidak valid'; END IF;
   IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments)
       AS p(method text,amount numeric,idempotency_key uuid)) <> jsonb_array_length(_payments)
      OR (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments)
       AS p(method text,amount numeric,idempotency_key uuid)) <> jsonb_array_length(_payments)
   THEN RAISE EXCEPTION 'Metode atau kunci pembayaran tidak boleh berulang'; END IF;
   SELECT SUM(p.amount) INTO payments_total FROM jsonb_to_recordset(_payments)
     AS p(method text,amount numeric,idempotency_key uuid);
   IF payments_total IS DISTINCT FROM due
   THEN RAISE EXCEPTION 'Pembayaran harus sama dengan biaya Tambah Tamu'; END IF;
 ELSE
   IF _session_id IS NOT NULL OR (_payments IS NOT NULL AND _payments <> '[]'::jsonb)
   THEN RAISE EXCEPTION 'Tambah Tamu gratis tidak boleh mencatat pembayaran'; END IF;
 END IF;

 UPDATE public.transactions SET
  guest_count=new_guest_count,
  extra_guest_count=new_paid_count,
  extra_guest_unit_price=50000,
  extra_guest_charge=COALESCE(tx.extra_guest_charge,0)+due,
  price_snapshot=tx.price_snapshot+due
 WHERE id=tx.id AND status=tx.status AND guest_count=tx.guest_count;
 IF NOT FOUND THEN RAISE EXCEPTION 'Data tamu berubah selama proses'; END IF;

 IF due > 0 THEN
   commission_mode := tx.commission_mode_snapshot;
   commission_rate := tx.commission_rate_snapshot;
   commission_rounding := tx.commission_rounding_snapshot;
   IF commission_mode IS NULL THEN
     SELECT c.mode,c.rate,c.per_room_amount,c.rounding_rule
       INTO commission_mode,commission_rate,commission_per_room_amount,commission_rounding
     FROM public.finance_commission_at(tx.created_at) c;
   END IF;
   IF commission_mode NOT IN ('PERCENTAGE','OFF','PER_ROOM') OR commission_mode IS NULL
   THEN commission_mode := 'OFF'; END IF;
   -- Never pay a second PER_ROOM commission for the same room stay.
   IF commission_mode = 'PER_ROOM' THEN commission_mode := 'OFF'; END IF;
   INSERT INTO public.finance_charge_events(
    idempotency_key,transaction_id,kind,amount,processed_by,
    commission_mode,commission_rate,commission_per_room_amount,
    commission_rounding,commission_recipient
   ) VALUES (
    _idempotency_key,tx.id,'extra_guest',due,actor,
    commission_mode,COALESCE(commission_rate,0),0,
    COALESCE(commission_rounding,'FLOOR_RP1000'),
    CASE WHEN commission_mode='PERCENTAGE' THEN payment_owner ELSE NULL END
   ) RETURNING id INTO charge_event;

   FOR component IN
    SELECT p.method,p.amount,p.idempotency_key FROM jsonb_to_recordset(_payments)
      AS p(method text,amount numeric,idempotency_key uuid)
   LOOP
     INSERT INTO public.payments(
       transaction_id,amount,method,kind,recorded_by,
       idempotency_key,cash_session_id,charge_event_id
     ) VALUES(
       tx.id,component.amount,component.method,'payment',payment_owner,
       component.idempotency_key,_session_id,charge_event
     ) RETURNING id INTO payment_id;
     payment_ids := array_append(payment_ids,payment_id);
   END LOOP;
 END IF;

 INSERT INTO public.transaction_extra_guest_events(
  idempotency_key,transaction_id,transaction_number,
  previous_guest_count,added_count,current_guest_count,
  previous_paid_extra_count,current_paid_extra_count,
  charge_amount,expected_amount,payment_request,payment_ids,
  charge_event_id,cash_session_id,processed_by
 ) VALUES (
  _idempotency_key,tx.id,tx.transaction_number,
  tx.guest_count,_add_count,new_guest_count,
  old_paid_count,new_paid_count,due,_expected_amount,
  COALESCE(_payments,'[]'::jsonb),to_jsonb(payment_ids),
  charge_event,_session_id,actor
 );

 INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
 VALUES(actor,'extra_guests_added','transaction',tx.id,
   'Tambah '||_add_count::text||' tamu pada '||tx.transaction_number
   ||' ('||tx.guest_count::text||' menjadi '||new_guest_count::text
   ||'). Biaya Rp'||due::text||'. Dicatat oleh operator.'
 );

 RETURN jsonb_build_object(
  'transaction_number',tx.transaction_number,'guest_count',new_guest_count,
  'added_count',_add_count,'charge',due,'payment_ids',to_jsonb(payment_ids),
  'replayed',false
 );
END
$extra_guest$;

REVOKE ALL ON FUNCTION public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.add_extra_guests(uuid,integer,integer,numeric,jsonb,uuid,uuid) TO authenticated;
COMMIT;
