-- Baturaden 25 Homestay | 0021: verified historical Booking completion.
-- An Owner may reconcile a fully paid, genuinely completed stay that was
-- never recorded as Check-in/Check-out by staff. Do NOT synthesize timestamps
-- or create payments; all actual times and evidence come from the Owner.
-- Existing rooms/Housekeeping/finance closing snapshots MUST remain unchanged.
DO $prerequisites$
BEGIN
  IF to_regclass('public.owner_booking_completion_audit') IS NOT NULL
    OR to_regprocedure('public.reconcile_finished_booking_owner(uuid,text,timestamptz,timestamptz,text,text,uuid)') IS NOT NULL
  THEN RAISE EXCEPTION 'Historical Booking completion exists; reconcile migration history first'; END IF;
  IF to_regclass('public.transactions') IS NULL
    OR to_regclass('public.rooms') IS NULL
    OR to_regclass('public.payments') IS NULL
    OR to_regclass('public.finance_refunds') IS NULL
    OR to_regclass('public.finance_charge_events') IS NULL
    OR to_regclass('public.activity_logs') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
  THEN RAISE EXCEPTION 'Historical completion dependencies unavailable; abort without changes'; END IF;
END;
$prerequisites$;

CREATE TABLE public.owner_booking_completion_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key uuid NOT NULL UNIQUE,
  transaction_id uuid NOT NULL UNIQUE REFERENCES public.transactions(id),
  transaction_number text NOT NULL,
  room_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  actual_check_in timestamptz NOT NULL,
  actual_check_out timestamptz NOT NULL,
  reason text NOT NULL CHECK(char_length(reason) BETWEEN 20 AND 500),
  evidence_reference text NOT NULL CHECK(char_length(evidence_reference) BETWEEN 20 AND 500),
  request_payload jsonb NOT NULL,
  before_snapshot jsonb NOT NULL,
  after_snapshot jsonb NOT NULL,
  base_due numeric(12,2) NOT NULL,
  charge_due numeric(12,2) NOT NULL,
  gross_paid numeric(12,2) NOT NULL,
  refunded numeric(12,2) NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK(actual_check_out > actual_check_in)
);
CREATE INDEX owner_booking_completion_audit_time_idx
ON public.owner_booking_completion_audit(recorded_at DESC);
ALTER TABLE public.owner_booking_completion_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_booking_completion_audit FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.owner_booking_completion_audit IS
  'Immutable, Owner-only, verified historical Booking completion; financial/room/Housekeeping rows unchanged.';

CREATE FUNCTION public.prevent_owner_booking_completion_audit_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $immutable$
BEGIN
  RAISE EXCEPTION 'Audit penyelesaian Booking historis tidak dapat diubah atau dihapus';
END;
$immutable$;
CREATE TRIGGER owner_booking_completion_audit_immutable
BEFORE UPDATE OR DELETE ON public.owner_booking_completion_audit
FOR EACH ROW EXECUTE FUNCTION public.prevent_owner_booking_completion_audit_change();

CREATE FUNCTION public.reconcile_finished_booking_owner(
  _transaction_id uuid,
  _confirmation text,
  _actual_check_in timestamptz,
  _actual_check_out timestamptz,
  _reason text,
  _evidence text,
  _request_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $reconcile$
DECLARE
  actor uuid := auth.uid();
  rec public.transactions%ROWTYPE;
  after_rec public.transactions%ROWTYPE;
  prior public.owner_booking_completion_audit%ROWTYPE;
  normalized_reason text := trim(coalesce(_reason,''));
  normalized_evidence text := trim(coalesce(_evidence,''));
  payload jsonb;
  sum_paid numeric(12,2);
  sum_refunded numeric(12,2);
  sum_charges numeric(12,2);
  expected_due numeric(12,2);
  before_data jsonb;
  after_data jsonb;
BEGIN
  IF actor IS NULL OR NOT public.has_role(actor,'owner')
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Hanya Owner operasional berwenang merekonsiliasi Booking historis'; END IF;
  IF _transaction_id IS NULL OR _request_key IS NULL
    OR _actual_check_in IS NULL OR _actual_check_out IS NULL
    OR _actual_check_out <= _actual_check_in
    OR _actual_check_in > now() OR _actual_check_out > now()
    OR char_length(normalized_reason) NOT BETWEEN 20 AND 500
    OR char_length(normalized_evidence) NOT BETWEEN 20 AND 500
  THEN RAISE EXCEPTION 'Waktu aktual, alasan (20-500), bukti (20-500) dan ID wajib valid'; END IF;

  payload := jsonb_build_object(
    'transaction_id',_transaction_id,'confirmation',_confirmation,
    'actual_check_in',_actual_check_in,'actual_check_out',_actual_check_out,
    'reason',normalized_reason,'evidence_reference',normalized_evidence
  );
  SELECT * INTO prior FROM public.owner_booking_completion_audit a
  WHERE a.request_key=_request_key FOR UPDATE;
  IF FOUND THEN
    IF prior.actor_id<>actor OR prior.request_payload<>payload
    THEN RAISE EXCEPTION 'Kunci permintaan telah digunakan untuk koreksi berbeda'; END IF;
    RETURN jsonb_build_object('transaction_number',prior.transaction_number,
      'status','check_out','replayed',true,'audit_id',prior.id);
  END IF;

  -- Serialize all updates to this Booking. A second operator cannot change
  -- the status between verification and correction.
  SELECT * INTO rec FROM public.transactions t
  WHERE t.id=_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi tidak ditemukan'; END IF;
  IF rec.transaction_number IS DISTINCT FROM trim(coalesce(_confirmation,''))
  THEN RAISE EXCEPTION 'Ketik ulang nomor transaksi untuk mengonfirmasi'; END IF;
  IF rec.status <> 'booking'
  THEN RAISE EXCEPTION 'Hanya Booking yang belum diproses dapat direkonsiliasi'; END IF;
  IF rec.started_at IS NOT NULL OR rec.checked_out_at IS NOT NULL
  THEN RAISE EXCEPTION 'Transaksi telah memiliki jejak Check-in/Check-out; perlu audit manual'; END IF;
  IF rec.scheduled_check_in IS NULL OR rec.scheduled_check_out IS NULL
    OR rec.scheduled_check_out <= rec.scheduled_check_in
    OR rec.scheduled_check_out > now()
    OR _actual_check_in < rec.created_at
    OR _actual_check_in >= rec.scheduled_check_out
  THEN RAISE EXCEPTION 'Jadwal historis tidak valid atau belum lewat'; END IF;

  -- No unauthorized overtime waiver. Owner must resolve any real overtime
  -- separately, with official charge history, not this bookkeeping correction.
  IF _actual_check_out > rec.scheduled_check_out + interval '15 minutes'
  THEN RAISE EXCEPTION 'Check-out melampaui toleransi 15 menit; verifikasi biaya Overtime melalui audit resmi'; END IF;
  IF rec.price_snapshot IS NULL OR rec.price_snapshot < 0
  THEN RAISE EXCEPTION 'Harga Booking resmi tidak valid'; END IF;

  -- Room lock serializes against concurrent check-in / room movements.
  -- NEVER update the current physical room state for a past stay.
  PERFORM 1 FROM public.rooms r WHERE r.id=rec.room_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar Booking tidak ditemukan'; END IF;

  -- Refuse conflicting stays/Bookings. We do not manufacture a stay interval
  -- that overlaps another room commitment, even if the prior booking expired.
  IF EXISTS (
    SELECT 1 FROM public.transactions other
    WHERE other.room_id=rec.room_id AND other.id<>rec.id
      AND (
        (other.status='booking' AND
          (other.scheduled_check_in IS NULL OR other.scheduled_check_out IS NULL OR
           (other.scheduled_check_in < _actual_check_out AND
            other.scheduled_check_out > _actual_check_in)))
        OR
        (other.status IN ('check_in','check_out') AND
          (other.started_at IS NULL OR
           (other.started_at < _actual_check_out AND
            coalesce(other.checked_out_at,other.ends_at,'infinity'::timestamptz) > _actual_check_in)))
      )
  ) THEN RAISE EXCEPTION 'Waktu menginap bentrok dengan Booking atau tamu lain; audit diperlukan'; END IF;

  SELECT coalesce(sum(p.amount),0) INTO sum_paid
  FROM public.payments p WHERE p.transaction_id=rec.id;
  SELECT coalesce(sum(r.amount),0) INTO sum_refunded
  FROM public.finance_refunds r WHERE r.transaction_id=rec.id;
  SELECT coalesce(sum(e.amount),0) INTO sum_charges
  FROM public.finance_charge_events e WHERE e.transaction_id=rec.id;
  expected_due := rec.price_snapshot+sum_charges;
  IF sum_refunded > sum_paid OR sum_paid-sum_refunded <> expected_due
  THEN
    RAISE EXCEPTION 'Pembayaran bersih harus tepat sama dengan tagihan dan biaya: wajib % / dibayar bersih %',
      expected_due, sum_paid-sum_refunded;
  END IF;

  before_data:=to_jsonb(rec);
  UPDATE public.transactions
  SET status='check_out',
    started_at=_actual_check_in,
    ends_at=rec.scheduled_check_out,
    checked_out_at=_actual_check_out
  WHERE id=rec.id AND status='booking'
  RETURNING * INTO after_rec;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi berubah saat rekonsiliasi'; END IF;
  after_data:=to_jsonb(after_rec);

  INSERT INTO public.owner_booking_completion_audit(
    request_key,transaction_id,transaction_number,room_id,actor_id,
    actual_check_in,actual_check_out,reason,evidence_reference,
    request_payload,before_snapshot,after_snapshot,
    base_due,charge_due,gross_paid,refunded
  ) VALUES (
    _request_key,rec.id,rec.transaction_number,rec.room_id,actor,
    _actual_check_in,_actual_check_out,normalized_reason,normalized_evidence,
    payload,before_data,after_data,
    rec.price_snapshot,sum_charges,sum_paid,sum_refunded
  );
  INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
  VALUES(actor,'owner_booking_completed_historically','transaction',rec.id,
    'Owner menyelesaikan Booking historis '||rec.transaction_number||
    ' setelah verifikasi bukti. Rincian lengkap di audit immutable.');
  RETURN jsonb_build_object('transaction_number',rec.transaction_number,
    'status','check_out','replayed',false);
END;
$reconcile$;

CREATE FUNCTION public.read_owner_booking_completion_audit(_transaction_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $read$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
  IF actor IS NULL OR NOT public.has_role(actor,'owner')
    OR public.finance_training_is_restricted(actor)
  THEN RAISE EXCEPTION 'Hanya Owner dapat membaca audit koreksi Booking historis'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'transaction_number',a.transaction_number,'actor_id',a.actor_id,
    'recorded_at',a.recorded_at,'actual_check_in',a.actual_check_in,
    'actual_check_out',a.actual_check_out,'reason',a.reason,
    'evidence_reference',a.evidence_reference,
    'before_snapshot',a.before_snapshot,'after_snapshot',a.after_snapshot
  ) ORDER BY a.recorded_at DESC),'[]'::jsonb)
  INTO result FROM public.owner_booking_completion_audit a
  WHERE a.transaction_id=_transaction_id;
  RETURN result;
END;
$read$;

REVOKE ALL ON FUNCTION public.reconcile_finished_booking_owner(
  uuid,text,timestamptz,timestamptz,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reconcile_finished_booking_owner(
  uuid,text,timestamptz,timestamptz,text,text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.read_owner_booking_completion_audit(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_owner_booking_completion_audit(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.prevent_owner_booking_completion_audit_change()
  FROM PUBLIC,anon,authenticated;

COMMENT ON FUNCTION public.reconcile_finished_booking_owner(
 uuid,text,timestamptz,timestamptz,text,text,uuid) IS
  'Owner-only, one-time audited historical Booking->check_out; preserves original payments, cash sessions, room status, Housekeeping and closing snapshots.';
