-- Baturaden 25 Homestay | Owner-reviewed expense corrections.
-- Real operational transactions only: OPEN cash sessions and no deposit history.
-- Hard deletion is reversible from append-only audit BEFORE snapshot, never
-- allowed against a FINAL/CLOSED session or an issued deposit.
DO $pre$
BEGIN
 IF to_regclass('public.finance_expense_changes') IS NOT NULL
   OR to_regprocedure('public.manage_finance_expense(uuid,text,jsonb,jsonb,text,uuid)') IS NOT NULL
 THEN RAISE EXCEPTION 'Expense correction objects already installed; reconcile migration'; END IF;
 IF to_regclass('public.finance_expenses') IS NULL
   OR to_regclass('public.finance_cash_sessions') IS NULL
   OR to_regclass('public.finance_deposits') IS NULL
   OR to_regprocedure('public.finance_training_is_restricted(uuid)') IS NULL
 THEN RAISE EXCEPTION 'Finance expense correction prerequisites missing'; END IF;
END $pre$;

CREATE TABLE public.finance_expense_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_key uuid NOT NULL UNIQUE,
  expense_id uuid NOT NULL,
  expense_number text NOT NULL,
  session_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('EDIT','DELETE')),
  before_snapshot jsonb NOT NULL,
  after_snapshot jsonb,
  request_payload jsonb NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 500),
  actor_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((operation='DELETE' AND after_snapshot IS NULL)
    OR (operation='EDIT' AND after_snapshot IS NOT NULL))
);
CREATE INDEX finance_expense_changes_lookup ON public.finance_expense_changes
  (expense_id, recorded_at DESC);
CREATE INDEX finance_expense_changes_recent ON public.finance_expense_changes
  (recorded_at DESC);
ALTER TABLE public.finance_expense_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_expense_changes FROM PUBLIC,anon,authenticated;
COMMENT ON TABLE public.finance_expense_changes IS
 'Append-only audit of Owner/Supervisor/authorized Receptionist financial expense edits/deletes. Original snapshot persists even when expense is removed.';

CREATE FUNCTION public.finance_expense_audit_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $immutable$
BEGIN
 RAISE EXCEPTION 'Riwayat koreksi keuangan tidak dapat diubah atau dihapus';
END;
$immutable$;
CREATE TRIGGER finance_expense_audit_immutable
BEFORE UPDATE OR DELETE ON public.finance_expense_changes
FOR EACH ROW EXECUTE FUNCTION public.finance_expense_audit_immutable();

-- The old record_finance_expense RPC uses the expense table as its
-- idempotency store. Preserve a deletion tombstone so a delayed retry of the
-- ORIGINAL create request cannot silently recreate a deleted expense.
CREATE FUNCTION public.finance_expense_deleted_key_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $tombstone$
BEGIN
 IF EXISTS (
   SELECT 1 FROM public.finance_expense_changes a
   WHERE a.operation='DELETE'
     AND a.before_snapshot->>'idempotency_key'=NEW.idempotency_key::text
 ) THEN
   RAISE EXCEPTION 'Permintaan pengeluaran pernah dihapus; tidak boleh dibuat ulang dengan kunci yang sama';
 END IF;
 RETURN NEW;
END;
$tombstone$;
CREATE TRIGGER finance_expense_deleted_key_guard
BEFORE INSERT ON public.finance_expenses
FOR EACH ROW EXECUTE FUNCTION public.finance_expense_deleted_key_guard();

CREATE FUNCTION public.manage_finance_expense(
 _expense_id uuid,
 _action text,
 _expected jsonb,
 _changes jsonb,
 _reason text,
 _request_key uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $manage$
DECLARE
 actor uuid := auth.uid();
 rec public.finance_expenses%ROWTYPE;
 cash public.finance_cash_sessions%ROWTYPE;
 old_snapshot jsonb;
 new_snapshot jsonb;
 payload jsonb;
 saved public.finance_expense_changes%ROWTYPE;
 changed public.finance_expenses%ROWTYPE;
 new_amount numeric;
 new_method text;
 new_category text;
 new_note text;
 reason_clean text := trim(COALESCE(_reason,''));
 owner_or_supervisor boolean;
BEGIN
 IF actor IS NULL OR public.finance_training_is_restricted(actor) THEN
   RAISE EXCEPTION 'Hanya petugas operasional resmi yang dapat mengoreksi pengeluaran'; END IF;
 IF _expense_id IS NULL OR _request_key IS NULL OR _action NOT IN ('EDIT','DELETE')
   OR _expected IS NULL OR jsonb_typeof(_expected)<>'object'
   OR char_length(reason_clean) NOT BETWEEN 5 AND 500 THEN
   RAISE EXCEPTION 'Permintaan atau alasan perubahan pengeluaran tidak valid'; END IF;
 IF _action='EDIT' AND (_changes IS NULL OR jsonb_typeof(_changes)<>'object') THEN
   RAISE EXCEPTION 'Data pengeluaran baru wajib diisi'; END IF;
 IF _action='DELETE' AND _changes IS NOT NULL AND _changes <> '{}'::jsonb THEN
   RAISE EXCEPTION 'Permintaan hapus tidak boleh sekaligus mengubah nominal'; END IF;
 payload:=jsonb_build_object('expense_id',_expense_id,'action',_action,
   'expected',_expected,'changes',COALESCE(_changes,'{}'::jsonb),'reason',reason_clean);
 SELECT * INTO saved FROM public.finance_expense_changes
 WHERE request_key=_request_key FOR UPDATE;
 IF FOUND THEN
   IF saved.request_payload<>payload OR saved.actor_id<>actor THEN
     RAISE EXCEPTION 'Kunci koreksi pengeluaran telah digunakan dengan permintaan berbeda'; END IF;
   RETURN jsonb_build_object('event_id',saved.id,'expense_number',saved.expense_number,
     'action',saved.operation,'replayed',true);
 END IF;

 SELECT * INTO rec FROM public.finance_expenses WHERE id=_expense_id FOR UPDATE;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'Pengeluaran tidak ditemukan atau sudah dihapus. Muat ulang riwayat.'; END IF;
 SELECT * INTO cash FROM public.finance_cash_sessions WHERE id=rec.session_id FOR UPDATE;
 IF NOT FOUND OR cash.status <> 'OPEN' OR cash.closing_snapshot IS NOT NULL
   OR cash.closed_at IS NOT NULL THEN
   RAISE EXCEPTION 'Sesi kas sudah ditutup/difinalkan; pengeluaran historis tidak bisa diubah'; END IF;
 IF EXISTS (SELECT 1 FROM public.finance_deposits d WHERE d.session_id=rec.session_id) THEN
   RAISE EXCEPTION 'Sesi kas sudah memiliki riwayat pengajuan setoran; koreksi pengeluaran diblokir'; END IF;

 owner_or_supervisor:=public.has_role(actor,'owner')
   OR public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position]);
 IF NOT owner_or_supervisor AND NOT (
     public.is_receptionist(actor)
     AND rec.recorded_by=actor
     AND cash.opened_by=actor
   ) THEN
   RAISE EXCEPTION 'Tidak berwenang mengubah pengeluaran petugas/sesi kas lain'; END IF;
 IF _expected<>jsonb_build_object('amount',rec.amount,'method',rec.method,
   'category',rec.category,'note',rec.note) THEN
   RAISE EXCEPTION 'Data pengeluaran sudah berubah. Muat ulang sebelum mengoreksi.'; END IF;
 old_snapshot:=to_jsonb(rec);

 IF _action='EDIT' THEN
   IF NOT (_changes ?& ARRAY['amount','method','category','note'])
     OR (SELECT count(*) FROM jsonb_object_keys(_changes))<>4
   THEN RAISE EXCEPTION 'Hanya nominal, metode, jenis, dan keterangan yang boleh diperbarui'; END IF;
   IF jsonb_typeof(_changes->'amount')<>'number'
     OR jsonb_typeof(_changes->'method')<>'string'
     OR jsonb_typeof(_changes->'category')<>'string'
     OR jsonb_typeof(_changes->'note')<>'string'
   THEN RAISE EXCEPTION 'Tipe data pengeluaran tidak sesuai'; END IF;
   new_amount:=(_changes->>'amount')::numeric;
   new_method:=_changes->>'method';
   new_category:=trim(_changes->>'category');
   new_note:=trim(_changes->>'note');
   IF new_amount<=0 OR new_amount<>trunc(new_amount) OR new_amount>1000000000
     OR new_method NOT IN ('CASH','QRIS','Transfer')
     OR char_length(new_category) NOT BETWEEN 1 AND 100
     OR char_length(new_note) NOT BETWEEN 1 AND 500
   THEN RAISE EXCEPTION 'Nominal, jenis, metode atau keterangan pengeluaran tidak valid'; END IF;
   UPDATE public.finance_expenses SET amount=new_amount,method=new_method,
     category=new_category,note=new_note WHERE id=rec.id RETURNING * INTO changed;
   new_snapshot:=to_jsonb(changed);
   IF new_snapshot=old_snapshot THEN RAISE EXCEPTION 'Tidak ada perubahan pengeluaran untuk disimpan'; END IF;
 ELSE
   DELETE FROM public.finance_expenses WHERE id=rec.id;
   new_snapshot:=NULL;
 END IF;
 INSERT INTO public.finance_expense_changes(
   request_key,expense_id,expense_number,session_id,operation,
   before_snapshot,after_snapshot,request_payload,reason,actor_id
 ) VALUES(
   _request_key,rec.id,COALESCE(rec.expense_number,'Tanpa nomor'),
   rec.session_id,_action,old_snapshot,new_snapshot,payload,reason_clean,actor
 ) RETURNING * INTO saved;
 INSERT INTO public.activity_logs(user_id,action,entity_type,entity_id,description)
 VALUES(actor,CASE WHEN _action='EDIT' THEN 'finance_expense_edit' ELSE 'finance_expense_delete' END,
   'finance_expense',rec.id,COALESCE(rec.expense_number,'Tanpa nomor') ||
   ' | alasan koreksi: '||reason_clean);
 RETURN jsonb_build_object('event_id',saved.id,'expense_number',saved.expense_number,
   'action',saved.operation,'replayed',false);
END;
$manage$;

CREATE FUNCTION public.read_finance_expense_changes(_expense_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $read$
DECLARE actor uuid:=auth.uid(); result jsonb;
BEGIN
 IF actor IS NULL OR public.finance_training_is_restricted(actor) THEN
   RAISE EXCEPTION 'Tidak berwenang membaca audit pengeluaran'; END IF;
 IF NOT (public.has_role(actor,'owner')
   OR public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position])
   OR public.is_receptionist(actor)) THEN
   RAISE EXCEPTION 'Tidak berwenang membaca audit pengeluaran'; END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.recorded_at DESC),'[]'::jsonb)
 INTO result FROM (
   SELECT a.id,a.expense_id,a.expense_number,a.operation,a.reason,a.actor_id,
     a.recorded_at,a.before_snapshot,a.after_snapshot
   FROM public.finance_expense_changes a
   WHERE (_expense_id IS NULL OR a.expense_id=_expense_id)
     AND (public.has_role(actor,'owner')
       OR public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position])
       OR a.actor_id=actor)
   ORDER BY a.recorded_at DESC LIMIT 100
 ) v;
 RETURN result;
END;
$read$;

REVOKE ALL ON FUNCTION public.manage_finance_expense(uuid,text,jsonb,jsonb,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_finance_expense(uuid,text,jsonb,jsonb,text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.read_finance_expense_changes(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_finance_expense_changes(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.finance_expense_audit_immutable() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finance_expense_deleted_key_guard() FROM PUBLIC,anon,authenticated;
