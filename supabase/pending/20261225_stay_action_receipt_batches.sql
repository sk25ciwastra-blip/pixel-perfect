-- PENDING OWNER APPROVAL — NOT APPLIED.
-- Read-only helper for one combined receipt per Tindakan Menginap confirmation.
-- stay_actions_private.batches (migration 0034) is the only record that proves
-- which payments belong to one confirmation; it is not readable by the app.
-- This function exposes, for one transaction, only the stored result of each
-- confirmation (fees, deadlines, payment IDs). It writes nothing, changes no
-- pricing, commission, cash session, access or PIN rule, and never returns the
-- request reason or confirmation text.
CREATE OR REPLACE FUNCTION public.read_stay_action_receipt_batches(_transaction_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
 actor uuid:=auth.uid();
 answer jsonb;
BEGIN
 IF actor IS NULL OR NOT COALESCE(public.can_frontdesk(actor),false) THEN
   RAISE EXCEPTION 'Akses ditolak';
 END IF;
 IF _transaction_id IS NULL THEN RAISE EXCEPTION 'Transaksi tidak valid'; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
   'request_id',b.request_id,'transaction_id',b.transaction_id,
   'payment_ids',COALESCE(b.result->'payment_ids','[]'::jsonb),
   'room_id',b.result->'room_id','target_room_id',b.result->'target_room_id',
   'package_id',b.result->'package_id','add_count',b.result->'add_count',
   'guest_count',b.result->'guest_count',
   'old_deadline',b.result->'old_deadline','new_deadline',b.result->'new_deadline',
   'move_fee',b.result->'move_fee','extend_fee',b.result->'extend_fee',
   'guest_fee',b.result->'guest_fee','total',b.result->'total'
 ) ORDER BY b.created_at,b.request_id),'[]'::jsonb) INTO answer
 FROM stay_actions_private.batches b WHERE b.transaction_id=_transaction_id;
 RETURN answer;
END $fn$;
REVOKE ALL ON FUNCTION public.read_stay_action_receipt_batches(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_stay_action_receipt_batches(uuid) TO authenticated;
