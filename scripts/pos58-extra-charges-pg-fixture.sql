-- Disposable PG17 only, after synthetic guest/room migrations and checkout baseline.
-- Recreates just the POS58 immutable receipt storage shape needed by the real
-- STAGING issue_payment_receipt function, without accounts or payment mutations
-- on any Supabase project.
ALTER TABLE public.packages ADD COLUMN name text;
UPDATE public.packages SET name='Paket Uji' WHERE name IS NULL;
CREATE TABLE public.employees(user_id uuid PRIMARY KEY,name text NOT NULL);
INSERT INTO public.employees(user_id,name) VALUES
 ('11111111-1111-4111-8111-111111111111','OPERATOR UJI');
CREATE TABLE public.finance_refund_allocations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 refund_id uuid NOT NULL REFERENCES public.finance_refunds(id),
 payment_id uuid NOT NULL REFERENCES public.payments(id),
 refunded_amount numeric NOT NULL
);
CREATE TABLE public.receipt_template_versions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 template_kind text NOT NULL,status text NOT NULL,language text NOT NULL,
 paper_width_mm integer NOT NULL,blocks jsonb NOT NULL,
 header_config jsonb NOT NULL DEFAULT '{}'::jsonb,
 footer_config jsonb NOT NULL DEFAULT '{}'::jsonb
);
INSERT INTO public.receipt_template_versions(
 id,template_kind,status,language,paper_width_mm,blocks)
VALUES
 ('bc000000-0000-4000-8000-000000000001','WALK_IN','ACTIVE','en',58,
 '[{"key":"header"},{"key":"transaction_details"},{"key":"description"},{"key":"payment_history"},{"key":"current_payment"},{"key":"totals"},{"key":"footer"}]'::jsonb),
 ('bc000000-0000-4000-8000-000000000002','BOOKING','ACTIVE','en',58,
 '[{"key":"header"},{"key":"transaction_details"},{"key":"description"},{"key":"payment_history"},{"key":"current_payment"},{"key":"totals"},{"key":"footer"}]'::jsonb);
CREATE TABLE public.payment_receipts(
 id uuid PRIMARY KEY,payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id),
 transaction_id uuid NOT NULL REFERENCES public.transactions(id),
 payment_amount numeric NOT NULL,total_paid_at_issue numeric NOT NULL,
 outstanding_at_issue numeric NOT NULL,payment_status_at_issue text NOT NULL,
 receipt_kind text NOT NULL,receipt_snapshot jsonb NOT NULL,
 template_snapshot jsonb NOT NULL,template_version_id uuid REFERENCES public.receipt_template_versions(id),
 snapshot_hash text,served_by uuid NOT NULL,issued_at timestamptz DEFAULT now()
);
CREATE FUNCTION public.fixture_no_receipt_rewrite() RETURNS trigger LANGUAGE plpgsql AS $immut$
BEGIN
 IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Immutable receipt snapshot' USING errcode='55000'; END IF;
 RETURN NEW;
END $immut$;
CREATE TRIGGER fixture_immutable_receipt BEFORE UPDATE ON public.payment_receipts
FOR EACH ROW EXECUTE FUNCTION public.fixture_no_receipt_rewrite();
