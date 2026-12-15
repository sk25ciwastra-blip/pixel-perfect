-- REVIEW ONLY — NOT APPROVED FOR LIVE EXECUTION.
-- B25 Owner SQL package: existing tracked migrations 0023 then 0024.
-- Source: main 970ea2c82b9bd8020f353edfc696f5dfd7a4c593. Backup/restore, supported SQL Editor transaction
-- and journal-write capability, current preflight, and explicit Owner release required.
-- No transaction, payment, receipt, refund, employee or closing rows are modified.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE;
DO $b25_preflight$
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'B25 STOP: reviewed postgres execution identity required';
  END IF;
  IF (SELECT max(created_at) FROM drizzle.__drizzle_migrations) IS DISTINCT FROM 1796707694176::bigint
     OR (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1796707694176 AND hash='9667b9c32d0d922b3e7112632e55af68a4d1d01bafd9acf14c46a341e64e4c64') <> 1
     OR (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1796707694176) <> 1 THEN
    RAISE EXCEPTION 'B25 STOP: migration ledger not at verified 0022 baseline';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure('public.read_payment_confirmation_refunds(uuid)')
      AND pg_catalog.md5(p.prosrc)='b0e6ffc041411809fca36224607af5d2'
  ) THEN RAISE EXCEPTION 'B25 STOP: original RPC baseline missing or changed'; END IF;
END;
$b25_preflight$;

-- Tracked additive replacement of the existing read-only Payment Confirmation RPC.
-- LIVE baseline body MD5 verified on 2026-12-14. No finance data, table grants or policies changed.
DO $guard$
DECLARE old_oid oid := pg_catalog.to_regprocedure('public.read_payment_confirmation_refunds(uuid)');
BEGIN
  IF old_oid IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=old_oid
      AND pg_catalog.md5(p.prosrc)='b0e6ffc041411809fca36224607af5d2'
      AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
      AND p.prosecdef AND p.provolatile='s'
      AND 'search_path=""'=ANY(p.proconfig)
      AND pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Payment confirmation RPC differs from reviewed baseline; stop migration';
  END IF;
END;
$guard$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.read_payment_confirmation_refunds(_transaction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  transaction_data jsonb;
  payment_rows jsonb;
  payment_canonical text;
  refund_rows jsonb;
  charge_rows jsonb;
  charge_links jsonb;
  payload jsonb;
BEGIN
  IF actor IS NULL OR _transaction_id IS NULL THEN
    RAISE EXCEPTION 'Payment Confirmation access denied' USING ERRCODE = '42501';
  END IF;
  -- Training is orthogonal to the base position: even a valid assisted context is DENY.
  IF public.finance_training_is_restricted(actor)
     OR NOT (public.has_role(actor, 'owner'::public.app_role)
       OR public.has_employee_position(actor, ARRAY['supervisor','receptionist']::public.employee_position[])) THEN
    RAISE EXCEPTION 'Payment Confirmation access denied' USING ERRCODE = '42501';
  END IF;

  -- Explicitly mirror existing transactions_read + transactions_supervisor_read.
  -- SECURITY DEFINER does NOT implicitly enforce caller RLS. No creator/shift restriction.
  SELECT pg_catalog.to_jsonb(t) INTO transaction_data
  FROM public.transactions t
  WHERE t.id = _transaction_id AND (
    public.has_role(actor, 'owner'::public.app_role)
    OR public.is_receptionist(actor)
    OR public.has_employee_position(actor, ARRAY['supervisor']::public.employee_position[])
  );
  IF transaction_data IS NULL THEN
    RAISE EXCEPTION 'Payment Confirmation access denied' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', p.id, 'transaction_id', p.transaction_id, 'amount', p.amount,
    'created_at', p.created_at, 'kind', p.kind, 'method', p.method)
    ORDER BY p.created_at, p.id), '[]'::jsonb),
    '[' || COALESCE(pg_catalog.string_agg(pg_catalog.array_to_json(ARRAY[
      p.id::text, p.transaction_id::text, ((p.amount * 100)::bigint)::text,
      pg_catalog.to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      p.kind::text, p.method::text])::text, ',' ORDER BY p.created_at, p.id), '') || ']'
  INTO payment_rows, payment_canonical FROM public.payments p WHERE p.transaction_id = _transaction_id;
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', r.id, 'transaction_id', r.transaction_id, 'amount', r.amount,
    'created_at', r.created_at, 'refund_method', r.refund_method)
    ORDER BY r.created_at, r.id), '[]'::jsonb)
  INTO refund_rows FROM public.finance_refunds r WHERE r.transaction_id = _transaction_id;

  -- Only charge details for the already-authorized transaction; no actor IDs,
  -- commission data, arbitrary cash session data or unrestricted finance table grant.
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', c.id, 'transaction_id', c.transaction_id, 'kind', c.kind, 'amount', c.amount,
    'created_at', c.created_at) ORDER BY c.id), '[]'::jsonb)
    INTO charge_rows FROM public.finance_charge_events c WHERE c.transaction_id = _transaction_id;
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', p.id, 'charge_event_id', p.charge_event_id) ORDER BY p.id), '[]'::jsonb)
    INTO charge_links FROM public.payments p WHERE p.transaction_id = _transaction_id
      AND p.charge_event_id IS NOT NULL;

  -- JSON envelope is one result: PostgREST row limits cannot silently page away refunds.
  -- Oversized results fail instead of returning an incomplete ledger.
  IF pg_catalog.jsonb_array_length(refund_rows) > 10000
     OR pg_catalog.jsonb_array_length(payment_rows) > 10000
     OR pg_catalog.jsonb_array_length(charge_rows) > 10000
     OR pg_catalog.jsonb_array_length(charge_links) > 10000 THEN
    RAISE EXCEPTION 'Payment Confirmation ledger exceeds supported size' USING ERRCODE = '54000';
  END IF;
  payload := pg_catalog.jsonb_build_object(
    'schema_version', 1, 'transaction_id', _transaction_id, 'actor_id', actor,
    'complete', true, 'refund_count', pg_catalog.jsonb_array_length(refund_rows),
    'refunds', refund_rows,
    'payment_count', pg_catalog.jsonb_array_length(payment_rows),
    'charge_context', pg_catalog.jsonb_build_object('complete',true,'events',charge_rows,'links',charge_links),
    'payment_digest', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(payment_canonical, 'UTF8')), 'hex'),
    -- Equality token only, not an authorization credential or an atomic export promise.
    'ledger_revision', pg_catalog.md5(pg_catalog.jsonb_build_object(
      'transaction', transaction_data, 'payments', payment_rows, 'refunds', refund_rows,
      'charge_events',charge_rows,'charge_links',charge_links)::text)
  );
  IF pg_catalog.octet_length(payload::text) > 8388608 THEN
    RAISE EXCEPTION 'Payment Confirmation ledger exceeds supported size' USING ERRCODE = '54000';
  END IF;
  RETURN payload;
END;
$function$;
--> statement-breakpoint

-- Same trusted owner as existing finance RPCs; privileged reads are confined above.
-- No table privileges, RLS policies, writes or service-role client credentials added.
ALTER FUNCTION public.read_payment_confirmation_refunds(uuid) OWNER TO postgres;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.read_payment_confirmation_refunds(uuid) FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.read_payment_confirmation_refunds(uuid) TO authenticated;
--> statement-breakpoint
COMMENT ON FUNCTION public.read_payment_confirmation_refunds(uuid) IS
  'Read-only refund and charge projection for one operationally authorized transaction; restricted Training denied.';


INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('dfc0386e2d01f930847d4544b3fecaa2bb0088b6a709893cb61c7b85e67d5124',1797243600000);

-- Tracked additive replacement of the existing read-only Payment Confirmation RPC.
-- LIVE baseline body MD5 verified on 2026-12-14. No finance data, table grants or policies changed.
DO $guard$
DECLARE old_oid oid := pg_catalog.to_regprocedure('public.read_payment_confirmation_refunds(uuid)');
BEGIN
  IF old_oid IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=old_oid
      AND pg_catalog.md5(p.prosrc)='beace62877546b10b0dce453b6da32fa'
      AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
      AND p.prosecdef AND p.provolatile='s'
      AND 'search_path=""'=ANY(p.proconfig)
      AND pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Payment confirmation RPC differs from reviewed baseline; stop migration';
  END IF;
END;
$guard$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.read_payment_confirmation_refunds(_transaction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  transaction_data jsonb;
  payment_rows jsonb;
  payment_canonical text;
  refund_rows jsonb;
  charge_rows jsonb;
  charge_links jsonb;
  staff_rows jsonb;
  payload jsonb;
BEGIN
  IF actor IS NULL OR _transaction_id IS NULL THEN
    RAISE EXCEPTION 'Payment Confirmation access denied' USING ERRCODE = '42501';
  END IF;
  -- Training is orthogonal to the base position: even a valid assisted context is DENY.
  IF public.finance_training_is_restricted(actor)
     OR NOT (public.has_role(actor, 'owner'::public.app_role)
       OR public.has_employee_position(actor, ARRAY['supervisor','receptionist']::public.employee_position[])) THEN
    RAISE EXCEPTION 'Payment Confirmation access denied' USING ERRCODE = '42501';
  END IF;

  -- Explicitly mirror existing transactions_read + transactions_supervisor_read.
  -- SECURITY DEFINER does NOT implicitly enforce caller RLS. No creator/shift restriction.
  SELECT pg_catalog.to_jsonb(t) INTO transaction_data
  FROM public.transactions t
  WHERE t.id = _transaction_id AND (
    public.has_role(actor, 'owner'::public.app_role)
    OR public.is_receptionist(actor)
    OR public.has_employee_position(actor, ARRAY['supervisor']::public.employee_position[])
  );
  IF transaction_data IS NULL THEN
    RAISE EXCEPTION 'Payment Confirmation access denied' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', p.id, 'transaction_id', p.transaction_id, 'amount', p.amount,
    'created_at', p.created_at, 'kind', p.kind, 'method', p.method)
    ORDER BY p.created_at, p.id), '[]'::jsonb),
    '[' || COALESCE(pg_catalog.string_agg(pg_catalog.array_to_json(ARRAY[
      p.id::text, p.transaction_id::text, ((p.amount * 100)::bigint)::text,
      pg_catalog.to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      p.kind::text, p.method::text])::text, ',' ORDER BY p.created_at, p.id), '') || ']'
  INTO payment_rows, payment_canonical FROM public.payments p WHERE p.transaction_id = _transaction_id;
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', r.id, 'transaction_id', r.transaction_id, 'amount', r.amount,
    'created_at', r.created_at, 'refund_method', r.refund_method)
    ORDER BY r.created_at, r.id), '[]'::jsonb)
  INTO refund_rows FROM public.finance_refunds r WHERE r.transaction_id = _transaction_id;

  -- Only charge details for the already-authorized transaction; no actor IDs,
  -- commission data, arbitrary cash session data or unrestricted finance table grant.
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', c.id, 'transaction_id', c.transaction_id, 'kind', c.kind, 'amount', c.amount,
    'created_at', c.created_at) ORDER BY c.id), '[]'::jsonb)
    INTO charge_rows FROM public.finance_charge_events c WHERE c.transaction_id = _transaction_id;
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', p.id, 'charge_event_id', p.charge_event_id) ORDER BY p.id), '[]'::jsonb)
    INTO charge_links FROM public.payments p WHERE p.transaction_id = _transaction_id
      AND p.charge_event_id IS NOT NULL;

  -- Only names tied to actual payment recorders of the authorized transaction.
  -- Prefer immutable receipt name when its recorder matches; never expose employee IDs.
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', p.id, 'name', COALESCE(
      (SELECT NULLIF(pg_catalog.btrim(r.receipt_snapshot->'served_by'->>'name'),'')
       FROM public.payment_receipts r WHERE r.payment_id=p.id AND r.transaction_id=p.transaction_id
         AND r.served_by=p.recorded_by
         AND r.receipt_snapshot->'served_by'->>'user_id'=p.recorded_by::text
         AND NULLIF(pg_catalog.btrim(r.receipt_snapshot->'served_by'->>'name'),'') IS NOT NULL
       ORDER BY r.issued_at,r.id LIMIT 1),
      (SELECT CASE WHEN count(*)=1 THEN min(NULLIF(pg_catalog.btrim(e.name),'')) END
       FROM public.employees e WHERE e.user_id=p.recorded_by),
      CASE WHEN public.has_role(p.recorded_by,'owner'::public.app_role) THEN 'Owner' ELSE NULL END
    )) ORDER BY p.id),'[]'::jsonb)
  INTO staff_rows FROM public.payments p WHERE p.transaction_id=_transaction_id;

  -- JSON envelope is one result: PostgREST row limits cannot silently page away refunds.
  -- Oversized results fail instead of returning an incomplete ledger.
  IF pg_catalog.jsonb_array_length(refund_rows) > 10000
     OR pg_catalog.jsonb_array_length(payment_rows) > 10000
     OR pg_catalog.jsonb_array_length(charge_rows) > 10000
     OR pg_catalog.jsonb_array_length(charge_links) > 10000 THEN
    RAISE EXCEPTION 'Payment Confirmation ledger exceeds supported size' USING ERRCODE = '54000';
  END IF;
  payload := pg_catalog.jsonb_build_object(
    'schema_version', 1, 'transaction_id', _transaction_id, 'actor_id', actor,
    'complete', true, 'refund_count', pg_catalog.jsonb_array_length(refund_rows),
    'refunds', refund_rows,
    'payment_count', pg_catalog.jsonb_array_length(payment_rows),
    'payment_staff',staff_rows,
    'charge_context', pg_catalog.jsonb_build_object('complete',true,'events',charge_rows,'links',charge_links),
    'payment_digest', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(payment_canonical, 'UTF8')), 'hex'),
    -- Equality token only, not an authorization credential or an atomic export promise.
    'ledger_revision', pg_catalog.md5(pg_catalog.jsonb_build_object(
      'transaction', transaction_data, 'payments', payment_rows, 'refunds', refund_rows,
      'charge_events',charge_rows,'charge_links',charge_links,'payment_staff',staff_rows)::text)
  );
  IF pg_catalog.octet_length(payload::text) > 8388608 THEN
    RAISE EXCEPTION 'Payment Confirmation ledger exceeds supported size' USING ERRCODE = '54000';
  END IF;
  RETURN payload;
END;
$function$;
--> statement-breakpoint

-- Same trusted owner as existing finance RPCs; privileged reads are confined above.
-- No table privileges, RLS policies, writes or service-role client credentials added.
ALTER FUNCTION public.read_payment_confirmation_refunds(uuid) OWNER TO postgres;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.read_payment_confirmation_refunds(uuid) FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.read_payment_confirmation_refunds(uuid) TO authenticated;
--> statement-breakpoint
COMMENT ON FUNCTION public.read_payment_confirmation_refunds(uuid) IS
  'Read-only refund, charge and payment staff projection for one operationally authorized transaction; restricted Training denied.';


INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('df6efeddf92b115ff47ac8e3a5fbc95b8873bd8694c54ee24da97ed170fcdc93',1797251400000);

DO $b25_verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid=pg_catalog.to_regprocedure('public.read_payment_confirmation_refunds(uuid)')
      AND pg_catalog.md5(p.prosrc)='23ab59e05e6222a1df0057d90a25e6da'
      AND pg_catalog.pg_get_userbyid(p.proowner)='postgres'
      AND p.prosecdef AND p.provolatile='s'
      AND 'search_path=""'=ANY(p.proconfig)
      AND pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')
  ) THEN RAISE EXCEPTION 'B25 STOP: final function/ACL mismatch'; END IF;
  IF (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1797243600000 AND hash='dfc0386e2d01f930847d4544b3fecaa2bb0088b6a709893cb61c7b85e67d5124') <> 1
     OR (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1797251400000 AND hash='df6efeddf92b115ff47ac8e3a5fbc95b8873bd8694c54ee24da97ed170fcdc93') <> 1
     OR (SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at>1796707694176) <> 2 THEN
    RAISE EXCEPTION 'B25 STOP: migration journal mismatch';
  END IF;
END;
$b25_verify$;
COMMIT;
-- Read-only post-commit check for Londo; Owner need not interpret output.
SELECT 'B25_RECEIPT_0023_0024_APPLIED' AS result;
