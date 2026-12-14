-- B25 MANUAL SQL EDITOR CANDIDATE / REVIEW ONLY / NOT AUTHORIZED FOR LIVE RUN.
-- One PostgreSQL statement; all seven migrations and their exact journal entries succeed or roll back together.
-- This custom SQL runner is NOT a Lovable-confirmed native deployment method.
-- Never run alongside a native migration runner. Do not merge/publish until release approval.
DO $b25_atomic_activation$
DECLARE source_sql text; part text;
BEGIN
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'B25 requires trusted postgres migration role'; END IF;
  PERFORM set_config('lock_timeout','5s',true);
  LOCK TABLE drizzle.__drizzle_migrations IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (
    WITH expected(created_at,hash) AS (VALUES
    (1790567917357::bigint,'54479684359fc2c082e4303047d23c57a7d579700e9e72797871c1a6acdb0e07'::text),
    (1790567949052::bigint,'7558a91335e452adb0f0e563cda527b60c14b10c1ec4c04df1df6866395bccf2'::text),
    (1790568063938::bigint,'21fdb20d95838df6dc543df0cae28c96c99d2ae1f858878a37a9149d2892e889'::text),
    (1790568140953::bigint,'20ea512337b56f86b2b41faceeb4903c459b37ffdb7dcfb17564a6780b792d50'::text),
    (1790568174308::bigint,'57f488dbe36a1c4949c721ee7beb23668c2b4a9f92b8c232d771ac8bf4cffd5d'::text),
    (1790899725065::bigint,'801c51c75bcccdca6546451004324161d90c7f55947e37ed8261cbb931ddc540'::text),
    (1792769178207::bigint,'52f30ee3129c780ae3925c32a8adc99de7ff0ab73c4661fd9f0d772ae51646f3'::text),
    (1792791432980::bigint,'5cd28b2c4d0a1b3ecd674cbaa82b8957934c14cdb86ab6f8022bf37aed773a43'::text),
    (1792791812094::bigint,'249336cc9abf43c63427c68c7529536e7fa2e1c2713914895f508f52b576eb26'::text),
    (1794767080280::bigint,'07ae5f56766dba5632c30b3dabb51b6aa8a5fc163e46a6beed18e78d03e39080'::text),
    (1794768425689::bigint,'44fd43ae8a49374ffb8800b980a2a0323cdcdcc7b1d7d73a07ecd57561baea19'::text),
    (1794770420387::bigint,'09b3f61b455cabd4e88793a4d4924d87e304be7f69c31e5daaa294cded3eb38c'::text),
    (1796219676566::bigint,'0832f5160b17169f96e6d96580a9dd512a9fa4db6b29cb05e2298fb735e9c38e'::text),
    (1796233393863::bigint,'e149b649836debcf8a3ac42b2904a83920cb89173175fb8b5c3849f8fa7fa94f'::text),
    (1796233728475::bigint,'0afeb9e9d7384de30c93e24f5d254f2be99fc65a9fc75d7f893f2cfb309512d0'::text),
    (1796234064055::bigint,'3a37071416e0eda36f0981742e709f9e08343fd6ac81a19a926b131f553d498a'::text),
    (1796235900000::bigint,'5a9eca867b17b31bc5209126a73e30f487bbbf4d5a5d1c2acbf8fbd1d29946c9'::text),
    (1796246100000::bigint,'2e9369eeaf7931083d9f251315b1168d12d1ade07927d78349591a7f16e01888'::text),
    (1796558400000::bigint,'9fa868831d7b3af5023849bc3762209f7b1348834567e97ac81f8eae4e352187'::text),
    (1796562000000::bigint,'57d3d040bbdfa0c9577231935816f9e590b77b18208e6f517f6c9870190e1e84'::text),
    (1796565600000::bigint,'4d1daef5fdc65e042711b65bac162bf8ce8ebc26bb573ae11f1874eea7bc4ee7'::text),
    (1796688000000::bigint,'639a0d0e35cae81e05400d0ca9e1b84d6234166fcad12cd42270647520bb9cac'::text),
    (1796707694176::bigint,'9667b9c32d0d922b3e7112632e55af68a4d1d01bafd9acf14c46a341e64e4c64'::text)
    ),
    actual AS (SELECT created_at,hash FROM drizzle.__drizzle_migrations),
    diff AS ((SELECT * FROM expected EXCEPT ALL SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected))
    SELECT 1 FROM diff
  ) THEN RAISE EXCEPTION 'B25 journal mismatch: STOP'; END IF;

  -- 0023_payment_confirmation_charge_context
  source_sql := replace($b25_src_23$-- Tracked additive replacement of the existing read-only Payment Confirmation RPC.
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

$b25_src_23$,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(source_sql,'UTF8')),'hex') <> 'dfc0386e2d01f930847d4544b3fecaa2bb0088b6a709893cb61c7b85e67d5124' THEN RAISE EXCEPTION 'B25 SQL bytes mismatch 0023_payment_confirmation_charge_context'; END IF;
  FOREACH part IN ARRAY string_to_array(source_sql,'--> statement-breakpoint') LOOP
    IF length(btrim(part))>0 THEN EXECUTE part; END IF;
  END LOOP;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('dfc0386e2d01f930847d4544b3fecaa2bb0088b6a709893cb61c7b85e67d5124',1797243600000);

  -- 0024_payment_confirmation_staff_names
  source_sql := replace($b25_src_24$-- Tracked additive replacement of the existing read-only Payment Confirmation RPC.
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

$b25_src_24$,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(source_sql,'UTF8')),'hex') <> 'df6efeddf92b115ff47ac8e3a5fbc95b8873bd8694c54ee24da97ed170fcdc93' THEN RAISE EXCEPTION 'B25 SQL bytes mismatch 0024_payment_confirmation_staff_names'; END IF;
  FOREACH part IN ARRAY string_to_array(source_sql,'--> statement-breakpoint') LOOP
    IF length(btrim(part))>0 THEN EXECUTE part; END IF;
  END LOOP;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('df6efeddf92b115ff47ac8e3a5fbc95b8873bd8694c54ee24da97ed170fcdc93',1797251400000);

  -- 0025_housekeeping_source_transfer
  source_sql := replace($b25_src_25$-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 02_HK_pindah_kamar_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- Release candidate: use verified room-transfer event as separate housekeeping identity.
-- No automatic changes to existing rooms, stays, finance, or history.
DO $guard$
BEGIN
  IF md5(pg_get_functiondef('public.advance_room_cleaning(uuid,text)'::regprocedure)) <> 'a9f7daace3f791ac7b47826c6e045055'
  OR md5(pg_get_functiondef('public.override_room_ready(uuid,text)'::regprocedure)) <> '95f2f0809a93fcad803fde433ecf8e4a'
  OR md5(pg_get_functiondef('public.resolve_housekeeping_transaction(uuid)'::regprocedure)) <> '018e8595fcff2bd5283e23408d77b82e'
  THEN RAISE EXCEPTION 'Housekeeping baseline changed; stop release and review';
  END IF;
END;
$guard$;

ALTER TABLE public.housekeeping_jobs
  ADD COLUMN source_transfer_event_id uuid REFERENCES public.room_transfer_events(id),
  ADD CONSTRAINT housekeeping_jobs_transfer_event_unique UNIQUE (source_transfer_event_id),
  ADD CONSTRAINT housekeeping_jobs_transfer_excludes_checkout CHECK
    (source_transfer_event_id IS NULL OR transaction_id IS NULL);

CREATE FUNCTION public.resolve_housekeeping_source_transfer(_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO pg_catalog, public
AS $function$
DECLARE
  candidate_id uuid;
  candidate_count integer;
  checkout_id uuid;
BEGIN
  -- Caller already holds the dirty room's row lock and has checked role.
  -- Require the transfer and the dirty-state write to share the exact
  -- server transaction timestamp, plus authoritative transfer audit evidence.
  SELECT count(*)::integer, (array_agg(e.id))[1]
  INTO candidate_count, candidate_id
  FROM public.room_transfer_events e
  JOIN public.rooms r ON r.id=e.source_room_id
  WHERE r.id=_room_id AND r.active AND r.status='dirty'
    AND e.transfer_status='check_in'
    AND e.created_at=r.updated_at
    AND EXISTS (SELECT 1 FROM public.activity_logs l
      WHERE l.action='stay_room_transfer' AND l.entity_id=e.transaction_id
        AND l.created_at=e.created_at)
    AND NOT EXISTS (SELECT 1 FROM public.housekeeping_history h
      WHERE h.room_id=_room_id AND h.created_at>=e.created_at)
    AND NOT EXISTS (SELECT 1 FROM public.housekeeping_jobs j
      WHERE j.source_transfer_event_id=e.id)
    AND NOT EXISTS (SELECT 1 FROM public.transactions t
      WHERE t.room_id=_room_id AND t.status='check_in');
  IF candidate_count=0 THEN RETURN NULL; END IF;
  IF candidate_count<>1 THEN RAISE EXCEPTION 'Bukti pindah kamar ambigu'; END IF;
  -- Refuse mixed/ambiguous checkout evidence rather than guessing.
  BEGIN
    checkout_id := public.resolve_housekeeping_transaction(_room_id);
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Transaksi checkout untuk pekerjaan Housekeeping tidak dapat dipastikan' THEN RAISE; END IF;
    checkout_id := NULL;
  END;
  IF checkout_id IS NOT NULL THEN
    RAISE EXCEPTION 'Bukti checkout dan pindah kamar bertentangan; perlu verifikasi';
  END IF;
  RETURN candidate_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.resolve_housekeeping_source_transfer(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_housekeeping_source_transfer(uuid) TO postgres;

CREATE OR REPLACE FUNCTION public.advance_room_cleaning(_room_id uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_status public.room_status;
  employee_name text;
  related_transaction uuid;
  job_code text;
  new_job_id uuid;
  source_transfer_id uuid;
  source_transfer_note text;
BEGIN
  IF NOT public.can_housekeeping(auth.uid()) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT status
  INTO current_status
  FROM public.rooms
  WHERE id = _room_id
    AND active
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kamar tidak ditemukan atau tidak aktif';
  END IF;

  IF current_status <> 'dirty' THEN
    IF current_status = 'cleaning' THEN
      RAISE EXCEPTION 'Checklist akhir wajib diselesaikan sebelum kamar SIAP';
    END IF;

    RAISE EXCEPTION 'Status kamar tidak dapat diubah';
  END IF;

  SELECT COALESCE(
    (
      SELECT e.name
      FROM public.employees e
      WHERE e.user_id = auth.uid()
        AND e.active
      LIMIT 1
    ),
    CASE
      WHEN public.has_role(auth.uid(), 'owner') THEN 'Owner'
      ELSE 'Petugas Housekeeping'
    END
  )
  INTO employee_name;

  source_transfer_id := public.resolve_housekeeping_source_transfer(_room_id);
    IF source_transfer_id IS NULL THEN
      related_transaction := public.resolve_housekeeping_transaction(_room_id);
    ELSE
      related_transaction := NULL;
      SELECT 'Pindah kamar · ' || e.transaction_number || ' · event ' || e.id::text
        INTO source_transfer_note FROM public.room_transfer_events e WHERE e.id=source_transfer_id;
    END IF;
  job_code := public.next_housekeeping_number();

  INSERT INTO public.housekeeping_jobs (
    job_number,
    room_id,
    transaction_id,
    created_by,
    created_by_name,
    source_transfer_event_id
  )
  VALUES (
    job_code,
    _room_id,
    related_transaction,
    auth.uid(),
    employee_name,
    source_transfer_id
  )
  RETURNING id INTO new_job_id;

  UPDATE public.rooms
  SET status = 'cleaning'
  WHERE id = _room_id;

  INSERT INTO public.housekeeping_history (
    room_id,
    transaction_id,
    job_id,
    job_number,
    action,
    from_status,
    to_status,
    note,
    performed_by,
    performed_by_name
  )
  VALUES (
    _room_id,
    related_transaction,
    new_job_id,
    job_code,
    'start_cleaning',
    'dirty',
    'cleaning',
    concat_ws(' · ', source_transfer_note, NULLIF(trim(coalesce(_note, '')), '')),
    auth.uid(),
    employee_name
  );
END;
$function$

;

CREATE OR REPLACE FUNCTION public.override_room_ready(_room_id uuid, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_status public.room_status;
  employee_name text;
  related_transaction uuid;
  job_code text;
  new_job_id uuid;
  source_transfer_id uuid;
  source_transfer_note text;
BEGIN
  IF NOT (
    public.has_role(auth.uid(), 'owner')
    OR public.has_employee_position(
      auth.uid(),
      array['supervisor'::public.employee_position]
    )
  ) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;

  SELECT status
  INTO current_status
  FROM public.rooms
  WHERE id = _room_id
    AND active
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kamar tidak ditemukan atau tidak aktif';
  END IF;

  IF current_status NOT IN ('dirty', 'cleaning') THEN
    RAISE EXCEPTION 'Override READY hanya untuk kamar yang perlu atau sedang dibersihkan';
  END IF;

  SELECT COALESCE(
    (
      SELECT e.name
      FROM public.employees e
      WHERE e.user_id = auth.uid()
        AND e.active
      LIMIT 1
    ),
    CASE
      WHEN public.has_role(auth.uid(), 'owner') THEN 'Owner'
      ELSE 'Supervisor'
    END
  )
  INTO employee_name;

  IF current_status = 'cleaning' THEN
    SELECT h.job_id, h.job_number, h.transaction_id
    INTO new_job_id, job_code, related_transaction
    FROM public.housekeeping_history h
    WHERE h.room_id = _room_id
      AND h.action = 'start_cleaning'
    ORDER BY h.created_at DESC
    LIMIT 1;
  END IF;

  IF current_status = 'dirty' THEN
    source_transfer_id := public.resolve_housekeeping_source_transfer(_room_id);
    IF source_transfer_id IS NULL THEN
      related_transaction := public.resolve_housekeeping_transaction(_room_id);
    ELSE
      related_transaction := NULL;
      SELECT 'Pindah kamar · ' || e.transaction_number || ' · event ' || e.id::text
        INTO source_transfer_note FROM public.room_transfer_events e WHERE e.id=source_transfer_id;
    END IF;
    job_code := public.next_housekeeping_number();

    INSERT INTO public.housekeeping_jobs (
      job_number,
      room_id,
      transaction_id,
      created_by,
      created_by_name,
    source_transfer_event_id
    )
    VALUES (
      job_code,
      _room_id,
      related_transaction,
      auth.uid(),
      employee_name,
    source_transfer_id
    )
    RETURNING id INTO new_job_id;
  END IF;

  PERFORM set_config('app.room_ready_override', 'true', true);

  UPDATE public.rooms
  SET status = 'ready'
  WHERE id = _room_id;

  INSERT INTO public.housekeeping_history (
    room_id,
    transaction_id,
    job_id,
    job_number,
    action,
    from_status,
    to_status,
    note,
    performed_by,
    performed_by_name
  )
  VALUES (
    _room_id,
    related_transaction,
    new_job_id,
    job_code,
    'override_ready',
    current_status,
    'ready',
    concat_ws(' · ', source_transfer_note, COALESCE(NULLIF(trim(_note), ''), 'Override READY')),
    auth.uid(),
    employee_name
  );
END;
$function$

;

$b25_src_25$,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(source_sql,'UTF8')),'hex') <> '5dec833acb086fb84c89b86a4a9ece9057070d62883ffdcb25494d3cfd1805b1' THEN RAISE EXCEPTION 'B25 SQL bytes mismatch 0025_housekeeping_source_transfer'; END IF;
  FOREACH part IN ARRAY string_to_array(source_sql,'--> statement-breakpoint') LOOP
    IF length(btrim(part))>0 THEN EXECUTE part; END IF;
  END LOOP;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('5dec833acb086fb84c89b86a4a9ece9057070d62883ffdcb25494d3cfd1805b1',1797255000000);

  -- 0026_housekeeping_linen_72h
  source_sql := replace($b25_src_26$-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 03_HK_sprei_72_jam_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- P26 Baturaden 25: 72-hour linen inspections before the seven housekeeping checks.
-- STAGING REVIEW ONLY. NOT APPLIED TO LIVE by a GitHub merge.
-- Replaces the previous 20261210 mandatory-checkout linen proposal. DO NOT apply both.
-- Coordinated rollout: gate is OFF initially, preserving old UI until 72h frontend
-- is verified; then turn enforcement ON to block skipping the linen check.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $preflight$
BEGIN
  IF to_regclass('public.housekeeping_history') IS NULL
    OR to_regclass('public.housekeeping_checklists') IS NULL
    OR to_regclass('public.housekeeping_maintenance') IS NULL
    OR to_regprocedure('public.complete_housekeeping_checklist(uuid,uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text)') IS NULL
    OR to_regprocedure('public.record_housekeeping_maintenance(uuid,text,uuid,text,uuid,text)') IS NULL
    OR to_regprocedure('public.can_housekeeping(uuid)') IS NULL THEN
    RAISE EXCEPTION 'P26 preflight: prerequisite tables or RPCs missing';
  END IF;
  IF md5(pg_get_functiondef('public.complete_housekeeping_checklist(uuid,uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text)'::regprocedure)) <> '0472f445c458d2496962f11374eefc80'
    OR md5(pg_get_functiondef('public.record_housekeeping_maintenance(uuid,text,uuid,text,uuid,text)'::regprocedure)) <> '2175f333b7d46960827ac18ec9ecccd3'
    OR md5(pg_get_functiondef('public.can_housekeeping(uuid)'::regprocedure)) <> '5afe3ee13081581008abb83ef10d04cc' THEN
    RAISE EXCEPTION 'P26: LIVE housekeeping contract drift';
  END IF;
  IF to_regclass('public.hk_checkout_linen_obligations') IS NOT NULL THEN
    RAISE EXCEPTION 'P26: old mandatory-per-checkout proposal is installed, reconcile before activating 72h policy';
  END IF;
END $preflight$;

CREATE TABLE IF NOT EXISTS public.hk_linen_inspections (
  id uuid PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES public.rooms(id),
  cleaning_history_id uuid NOT NULL REFERENCES public.housekeeping_history(id),
  choice text NOT NULL CHECK (choice IN ('still_clean','changed')),
  result text NOT NULL CHECK (result IN ('passed','needs_action')),
  maintenance_id uuid REFERENCES public.housekeeping_maintenance(id),
  previous_change_at timestamptz,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  performed_by uuid NOT NULL REFERENCES auth.users(id),
  performed_by_name text NOT NULL,
  inspected_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((choice = 'changed') = (maintenance_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hk_linen_inspections_room_inspected_idx
  ON public.hk_linen_inspections (room_id, inspected_at DESC);
CREATE INDEX IF NOT EXISTS hk_linen_inspections_cleaning_idx
  ON public.hk_linen_inspections (cleaning_history_id, inspected_at DESC);
ALTER TABLE public.hk_linen_inspections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hk_linen_inspections_read ON public.hk_linen_inspections;
CREATE POLICY hk_linen_inspections_read ON public.hk_linen_inspections
  FOR SELECT TO authenticated USING (public.can_housekeeping(auth.uid()));
REVOKE ALL ON TABLE public.hk_linen_inspections FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.hk_linen_inspections TO authenticated;

-- Narrow read-only RPC: no guest, transaction, or payment information.
CREATE OR REPLACE FUNCTION public.hk_linen_status(_room_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE latest record; inspected record;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.rooms WHERE id=_room_id AND active) THEN
    RAISE EXCEPTION 'Kamar tidak ditemukan atau tidak aktif';
  END IF;
  SELECT performed_at, performed_by_name INTO latest
    FROM public.housekeeping_maintenance
    WHERE room_id=_room_id AND work_type='linen'
    ORDER BY performed_at DESC,id DESC LIMIT 1;
  SELECT choice,result,inspected_at,performed_by_name INTO inspected
    FROM public.hk_linen_inspections WHERE room_id=_room_id
    ORDER BY inspected_at DESC,id DESC LIMIT 1;
  RETURN jsonb_build_object(
    'server_now',now(),
    'last_changed_at',latest.performed_at,
    'last_changed_by',latest.performed_by_name,
    'deadline', CASE WHEN latest.performed_at IS NOT NULL
      THEN latest.performed_at + INTERVAL '72 hours' ELSE NULL END,
    'last_choice',inspected.choice,
    'last_result',inspected.result,
    'last_inspected_at',inspected.inspected_at,
    'last_inspected_by',inspected.performed_by_name
  );
END $fn$;
REVOKE ALL ON FUNCTION public.hk_linen_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hk_linen_status(uuid) TO authenticated;

-- Cutover gate: existing LIVE clients may still use the old checklist RPC.
-- Activate only AFTER the 72h frontend is published and verified.
CREATE TABLE IF NOT EXISTS public.hk_linen_policy_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enforce_ready boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.hk_linen_policy_config(singleton,enforce_ready)
  VALUES(true,false) ON CONFLICT(singleton) DO NOTHING;
ALTER TABLE public.hk_linen_policy_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hk_linen_policy_config FROM PUBLIC,anon,authenticated;

-- Server READY guard: any cleaning->READY transition, including old RPC and
-- supervisor override, requires a PASSED checklist with a valid linen decision
-- from this same cleaning cycle. Earlier historical rooms are unchanged.
CREATE OR REPLACE FUNCTION public.hk_guard_ready_linen_72h()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE cycle_id uuid; valid_check boolean; latest_change timestamptz; checked_at timestamptz := clock_timestamp();
BEGIN
  IF OLD.status::text <> 'cleaning' OR NEW.status::text <> 'ready' THEN
    RETURN NEW;
  END IF;
  -- Disabled during coordinated deployment, so old PWA sessions are not
  -- abruptly blocked before the latest frontend has been published.
  IF NOT COALESCE((SELECT enforce_ready FROM public.hk_linen_policy_config
                   WHERE singleton=true),false) THEN
    RETURN NEW;
  END IF;
  -- Preserve the existing explicitly audited Owner/Supervisor emergency override.
  -- Never interpret this exception as a Housekeeping linen inspection.
  IF current_setting('app.room_ready_override',true)='true'
    AND (public.has_role(auth.uid(),'owner') OR
      public.has_employee_position(auth.uid(),
        array['supervisor'::public.employee_position])) THEN
    RETURN NEW;
  END IF;
  SELECT h.id INTO cycle_id FROM public.housekeeping_history h
    WHERE h.room_id=NEW.id AND h.action='start_cleaning'
    ORDER BY h.created_at DESC,h.id DESC LIMIT 1;
  SELECT m.performed_at INTO latest_change FROM public.housekeeping_maintenance m
    WHERE m.room_id=NEW.id AND m.work_type='linen'
    ORDER BY m.performed_at DESC,m.id DESC LIMIT 1;
  SELECT EXISTS(
    SELECT 1 FROM public.hk_linen_inspections inspection
    JOIN public.housekeeping_checklists checklist ON checklist.id=inspection.id
    WHERE inspection.room_id=NEW.id
      AND inspection.cleaning_history_id=cycle_id
      AND inspection.result='passed'
      AND checklist.result='passed'
      AND checklist.housekeeping_history_id=cycle_id
      AND (
        (inspection.choice='changed' AND inspection.maintenance_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM public.housekeeping_maintenance m
            WHERE m.id=inspection.maintenance_id AND m.room_id=NEW.id AND m.work_type='linen'
              AND m.performed_at <= checked_at AND m.performed_at > checked_at-INTERVAL '72 hours'))
        OR
        (inspection.choice='still_clean' AND latest_change <= checked_at
          AND latest_change > checked_at-INTERVAL '72 hours')
      )
  ) INTO valid_check;
  IF NOT COALESCE(valid_check,false) THEN
    RAISE EXCEPTION 'Pemeriksaan sprei 72 jam dan 7 checklist wajib lulus sebelum kamar SIAP';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.hk_guard_ready_linen_72h() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS hk_guard_ready_linen_72h ON public.rooms;
CREATE TRIGGER hk_guard_ready_linen_72h
  BEFORE UPDATE OF status ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.hk_guard_ready_linen_72h();

-- One atomic command for linen + seven checks, including a persisted audit of
-- failed checklist attempts that deliberately DOES NOT change the room to READY.
-- The historical complete_housekeeping_checklist RPC is reused for PASSED checks,
-- so existing 7-item validation and finish_cleaning history remain authoritative.
CREATE OR REPLACE FUNCTION public.complete_housekeeping_checklist_with_linen(
  _room_id uuid,
  _checklist_id uuid,
  _linen_choice text,
  _towel_ok boolean,
  _mineral_water_ok boolean,
  _tissue_ok boolean,
  _ashtray_ok boolean,
  _tv_remote_ok boolean,
  _fan_ok boolean,
  _exhaust_fan_ok boolean,
  _issue_note text DEFAULT ''
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public
AS $fn$
DECLARE
  room_record record;
  current_cycle record;
  already record;
  last_change timestamptz;
  performer_name text;
  maintenance_record_id uuid;
  all_passed boolean;
  answers jsonb;
  request_answers jsonb;
  official_id uuid;
  checked_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  IF _linen_choice NOT IN ('still_clean','changed') OR _linen_choice IS NULL THEN
    RAISE EXCEPTION 'Pilih Masih Bersih atau Ganti Sprei terlebih dahulu';
  END IF;
  IF _towel_ok IS NULL OR _mineral_water_ok IS NULL OR _tissue_ok IS NULL
    OR _ashtray_ok IS NULL OR _tv_remote_ok IS NULL
    OR _fan_ok IS NULL OR _exhaust_fan_ok IS NULL THEN
    RAISE EXCEPTION 'Semua tujuh checklist wajib dijawab';
  END IF;
  BEGIN
    answers := CASE WHEN trim(COALESCE(_issue_note,''))='' THEN '{}'::jsonb
      ELSE _issue_note::jsonb END;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Format alasan checklist tidak valid';
  END;
  IF jsonb_typeof(answers) <> 'object' THEN
    RAISE EXCEPTION 'Alasan checklist harus berbentuk objek';
  END IF;
  -- If any item is X, require a reason for that particular item.
  IF (NOT _towel_ok AND trim(COALESCE(answers->>'towel',''))='')
    OR (NOT _mineral_water_ok AND trim(COALESCE(answers->>'mineral_water',''))='')
    OR (NOT _tissue_ok AND trim(COALESCE(answers->>'tissue',''))='')
    OR (NOT _ashtray_ok AND trim(COALESCE(answers->>'ashtray',''))='')
    OR (NOT _tv_remote_ok AND trim(COALESCE(answers->>'tv_remote',''))='')
    OR (NOT _fan_ok AND trim(COALESCE(answers->>'fan',''))='')
    OR (NOT _exhaust_fan_ok AND trim(COALESCE(answers->>'exhaust_fan',''))='') THEN
    RAISE EXCEPTION 'Setiap item checklist bertanda X wajib memiliki alasan';
  END IF;

  SELECT id,room_number,status INTO room_record FROM public.rooms
    WHERE id=_room_id AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak sedang dibersihkan'; END IF;
  request_answers := jsonb_build_object(
      'towel',_towel_ok,'mineral_water',_mineral_water_ok,'tissue',_tissue_ok,
      'ashtray',_ashtray_ok,'tv_remote',_tv_remote_ok,'fan',_fan_ok,
      'exhaust_fan',_exhaust_fan_ok,'reasons',answers);
  -- Recheck after locking room: an identical request may have finished it.
  SELECT i.* INTO already FROM public.hk_linen_inspections i WHERE i.id=_checklist_id;
  IF FOUND THEN
    IF already.room_id IS DISTINCT FROM _room_id
       OR already.choice IS DISTINCT FROM _linen_choice
       OR already.performed_by IS DISTINCT FROM auth.uid()
       OR already.answers IS DISTINCT FROM request_answers THEN
      RAISE EXCEPTION 'ID pemeriksaan sudah digunakan untuk tindakan berbeda';
    END IF;
    RETURN already.id;
  END IF;
  IF room_record.status::text <> 'cleaning' THEN RAISE EXCEPTION 'Kamar tidak sedang dibersihkan'; END IF;
  IF _checklist_id IS NULL OR EXISTS(SELECT 1 FROM public.housekeeping_checklists WHERE id=_checklist_id)
    OR EXISTS(SELECT 1 FROM public.housekeeping_maintenance WHERE id=_checklist_id) THEN
    RAISE EXCEPTION 'ID pemeriksaan tidak valid atau sudah digunakan';
  END IF;
  SELECT id,transaction_id INTO current_cycle FROM public.housekeeping_history
    WHERE room_id=_room_id AND action='start_cleaning'
    ORDER BY created_at DESC,id DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Riwayat mulai pembersihan tidak ditemukan';
  END IF;
  -- Serialize actions on the room row; age check uses database time, never a client clock.
  SELECT performed_at INTO last_change FROM public.housekeeping_maintenance
    WHERE room_id=_room_id AND work_type='linen'
    ORDER BY performed_at DESC,id DESC LIMIT 1;
  checked_at := clock_timestamp();
  IF _linen_choice='still_clean'
    AND (last_change IS NULL OR last_change > checked_at OR last_change <= checked_at-INTERVAL '72 hours') THEN
    RAISE EXCEPTION 'Sprei telah mencapai 72 jam atau riwayat belum ada. Wajib Ganti Sprei.';
  END IF;
  SELECT COALESCE(
    (SELECT name FROM public.employees WHERE user_id=auth.uid() AND active LIMIT 1),
    CASE WHEN public.has_role(auth.uid(),'owner') THEN 'Owner' ELSE 'Petugas Housekeeping' END
  ) INTO performer_name;
  all_passed := _towel_ok AND _mineral_water_ok AND _tissue_ok AND _ashtray_ok
    AND _tv_remote_ok AND _fan_ok AND _exhaust_fan_ok;

  IF _linen_choice='changed' THEN
    -- Reuse the audited official perawatan table; idempotence key is the checklist UUID.
    maintenance_record_id := public.record_housekeeping_maintenance(
      _checklist_id,'linen',_room_id,room_record.room_number,NULL,
      'Ganti Sprei melalui Checklist Kamar'
    );
  END IF;

  INSERT INTO public.hk_linen_inspections(
    id,room_id,cleaning_history_id,choice,result,maintenance_id,
    previous_change_at,answers,performed_by,performed_by_name
  ) VALUES (
    _checklist_id,_room_id,current_cycle.id,_linen_choice,
    CASE WHEN all_passed THEN 'passed' ELSE 'needs_action' END,
    maintenance_record_id,last_change,
    request_answers,auth.uid(),performer_name
  );

  IF all_passed THEN
    -- Existing checklist RPC adds the passed official checklist and moves room
    -- to READY; the above server trigger checks linen + 7-item authorization.
    official_id := public.complete_housekeeping_checklist(
      _room_id,_checklist_id,
      _towel_ok,_mineral_water_ok,_tissue_ok,_ashtray_ok,
      _tv_remote_ok,_fan_ok,_exhaust_fan_ok,_issue_note
    );
  END IF;
  IF all_passed AND (official_id IS DISTINCT FROM _checklist_id OR NOT EXISTS(
      SELECT 1 FROM public.housekeeping_checklists c JOIN public.rooms r ON r.id=c.room_id
      WHERE c.id=_checklist_id AND c.housekeeping_history_id=current_cycle.id
        AND c.result='passed' AND r.id=_room_id AND r.status::text='ready'
    )) THEN RAISE EXCEPTION 'Checklist resmi belum menyelesaikan siklus ini'; END IF;
  -- An X result is audited in hk_linen_inspections, and room remains cleaning;
  -- a later corrected attempt with a NEW UUID may pass the same cleaning cycle.
  RETURN _checklist_id;
END $fn$;
REVOKE ALL ON FUNCTION public.complete_housekeeping_checklist_with_linen(
  uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_housekeeping_checklist_with_linen(
  uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text
) TO authenticated;


-- Confirm the exact idempotency key after network uncertainty; never guess
-- from a local success modal or retry with a fresh UUID.
CREATE OR REPLACE FUNCTION public.hk_linen_inspection_status(_inspection_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public
AS $fn$
DECLARE row_record record;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  SELECT room_id,choice,result,inspected_at,performed_by_name INTO row_record
    FROM public.hk_linen_inspections WHERE id=_inspection_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'room_id',row_record.room_id,
    'choice',row_record.choice,
    'result',row_record.result,
    'inspected_at',row_record.inspected_at,
    'performed_by_name',row_record.performed_by_name
  );
END $fn$;
REVOKE ALL ON FUNCTION public.hk_linen_inspection_status(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hk_linen_inspection_status(uuid) TO authenticated;

-- HK-only occupancy times; no guest identity, phone or payment data.
-- Staging may lack demo_archived_at; production has it.
CREATE OR REPLACE FUNCTION public.hk_maintenance_transaction_events()
RETURNS TABLE(room_id uuid, status text, started_at timestamptz, checked_out_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.can_housekeeping(auth.uid()),false) THEN
    RAISE EXCEPTION 'Akses ditolak';
  END IF;
  IF EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='transactions'
      AND column_name='demo_archived_at') THEN
    RETURN QUERY EXECUTE
      'SELECT t.room_id,t.status::text,t.started_at,t.checked_out_at
       FROM public.transactions t
       WHERE t.status::text = ''check_in'' AND t.started_at IS NOT NULL
         AND t.demo_archived_at IS NULL';
  ELSE
    RETURN QUERY
      SELECT t.room_id,t.status::text,t.started_at,t.checked_out_at
      FROM public.transactions t WHERE t.status::text='check_in'
        AND t.started_at IS NOT NULL;
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.hk_maintenance_transaction_events()
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hk_maintenance_transaction_events() TO authenticated;


-- Rollback (requires supervised review to preserve audit data):
-- DROP TRIGGER IF EXISTS hk_guard_ready_linen_72h ON public.rooms;
-- REVOKE EXECUTE ON FUNCTION public.complete_housekeeping_checklist_with_linen(
--   uuid,uuid,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text) FROM authenticated;
-- Keep inspection audit rows; do not delete occupied/live financial data.
$b25_src_26$,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(source_sql,'UTF8')),'hex') <> '24b26381c91b289ba237e183d862e8e4d7b3b37d5d0f395801c81adf67dc7b16' THEN RAISE EXCEPTION 'B25 SQL bytes mismatch 0026_housekeeping_linen_72h'; END IF;
  FOREACH part IN ARRAY string_to_array(source_sql,'--> statement-breakpoint') LOOP
    IF length(btrim(part))>0 THEN EXECUTE part; END IF;
  END LOOP;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('24b26381c91b289ba237e183d862e8e4d7b3b37d5d0f395801c81adf67dc7b16',1797255060000);

  -- 0027_closing_mandatory_setor
  source_sql := replace($b25_src_27$-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 04_Closing_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- REVIEW ONLY. Do not run on LIVE. Original finance archive stays unchanged.
-- Candidate after 0023-0026 only; no active journal entry yet.
-- Preserve actual current closing preview and its commission computation.
DO $guard$
BEGIN
  IF md5(pg_get_functiondef('public.close_finance_cash_session_allocated(uuid,text,text,numeric,numeric,uuid)'::regprocedure)) IS DISTINCT FROM '5996b34b12943ec6d752fe1afddad378'
    OR md5(pg_get_functiondef('public.decide_finance_deposit(uuid,text,text)'::regprocedure)) IS DISTINCT FROM '722fee61df40e8cc78df2e4bbde71264'
    OR md5(pg_get_functiondef('public.finance_auto_closing_preview(uuid)'::regprocedure)) IS DISTINCT FROM 'fbf99390c062d0d44dec10fb74e19c5c'
    OR md5(pg_get_functiondef('public.is_receptionist(uuid)'::regprocedure)) IS DISTINCT FROM 'df0f60ac09108af98c9786f359cd8231'
    OR to_regclass('public.finance_carry_remittance_offsets') IS NOT NULL
    OR to_regprocedure('public.request_finance_carried_deposit(uuid,text,uuid)') IS NOT NULL
  THEN RAISE EXCEPTION 'B25 Closing baseline changed: STOP and review'; END IF;
END;
$guard$;
-- B25 | 2026-12-09 | Wajib Setor penuh + rekonsiliasi aman Closing lama seluruhnya dibawa.
-- Existing FINAL snapshots and financial records remain immutable. No financial data seeded.
-- The reconciler transfers liability only after physical receipt confirmed by Owner.
CREATE OR REPLACE FUNCTION public.close_finance_cash_session_allocated(
  _session_id uuid,
  _expected_fingerprint text,
  _setor_method text,
  _setor_amount numeric,
  _dibawa_amount numeric,
  _idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $b25$
DECLARE
  actor uuid := auth.uid();
  s public.finance_cash_sessions;
  j jsonb;
  final_snapshot jsonb;
  required_amount numeric;
  deposit_id uuid := NULL;
  received_method text;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan' USING ERRCODE = '42501';
  END IF;
  IF public.finance_training_is_restricted(actor)
    OR public.finance_training_context_valid(actor)
    OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL
  THEN
    RAISE EXCEPTION 'Training dilarang Final Closing' USING ERRCODE = '42501';
  END IF;

  IF _idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Kunci permintaan Closing wajib ada' USING ERRCODE = '22023';
  END IF;
  -- Serialize Closing and idempotency against concurrent submissions.
  SELECT * INTO s
  FROM public.finance_cash_sessions
  WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi kas tidak ditemukan' USING ERRCODE = '22023';
  END IF;
  -- Authenticate and authorize before returning even a successful replay.
  IF NOT COALESCE(public.has_role(actor,'owner'::public.app_role),false)
     AND NOT COALESCE(public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position]),false)
     AND NOT (s.opened_by IS NOT DISTINCT FROM actor AND COALESCE(public.is_receptionist(actor),false))
  THEN RAISE EXCEPTION 'Tidak berwenang menutup sesi kas ini' USING ERRCODE='42501'; END IF;
  -- Exact repeat of a previously successful attempt is safe: no second deposit.
  IF s.status = 'FINAL'
     AND s.closing_snapshot->>'allocation_mode' = 'SETOR_DIBAWA'
     AND s.closing_snapshot->>'allocation_idempotency_key' = _idempotency_key::text
     AND (s.closing_snapshot->>'setoran_terencana')::numeric IS NOT DISTINCT FROM _setor_amount
     AND (s.closing_snapshot->>'dibawa')::numeric IS NOT DISTINCT FROM _dibawa_amount
     AND (
       (coalesce((s.closing_snapshot->>'setor_cash')::numeric,0)>0 AND _setor_method='CASH') OR
       (coalesce((s.closing_snapshot->>'setor_transfer')::numeric,0)>0 AND _setor_method='TRANSFER') OR
       (_setor_amount=0)
     )
  THEN
    RETURN s.closing_snapshot;
  END IF;
  IF s.status IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'Sesi kas bukan OPEN; periksa riwayat Closing' USING ERRCODE = '22023';
  END IF;
  IF public.finance_training_is_restricted(s.opened_by) THEN
    RAISE EXCEPTION 'Sesi Training tidak dapat difinalkan' USING ERRCODE = '42501';
  END IF;

  -- Same transaction locks used by existing automatic close for refund
  -- allocation and transaction consistency. Prevent a stale gross snapshot.
  PERFORM t.id
  FROM public.transactions t
  WHERE EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.cash_session_id = s.id AND p.transaction_id = t.id
  )
  ORDER BY t.id FOR UPDATE;
  j := public.finance_auto_closing_preview(s.id);
  IF _expected_fingerprint IS NULL OR _expected_fingerprint IS DISTINCT FROM j->>'fingerprint' THEN
    RAISE EXCEPTION 'Angka Closing berubah. Buka kembali rincian terbaru.' USING ERRCODE = '40001';
  END IF;
  IF jsonb_typeof(j->'wajib_setor_cash') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'Wajib Setor sistem tidak lengkap' USING ERRCODE = '22023';
  END IF;
  required_amount := (j->>'wajib_setor_cash')::numeric;

  -- Keep input total conserved. The employee may distribute a fixed number,
  -- but MUST NOT change the amount that finance calculated from the ledger.
  IF _setor_amount IS NULL OR _dibawa_amount IS NULL
    OR _setor_amount::text IN ('NaN','Infinity','-Infinity')
    OR _dibawa_amount::text IN ('NaN','Infinity','-Infinity')
    OR _setor_amount < 0 OR _dibawa_amount < 0
    OR _setor_amount <> trunc(_setor_amount)
    OR _dibawa_amount <> trunc(_dibawa_amount)
    OR _setor_amount + _dibawa_amount <> required_amount
  THEN
    RAISE EXCEPTION 'Pembagian Setor dan Dibawa harus sama persis dengan Wajib Setor Cash' USING ERRCODE = '22023';
  END IF;
  -- Owner decision 2026-12-09: no new Closing may silently carry cash.
  -- Historical FINAL Closing snapshots are never changed here.
  IF _setor_amount IS DISTINCT FROM required_amount OR _dibawa_amount <> 0 THEN
    RAISE EXCEPTION 'Seluruh Wajib Setor Cash harus diajukan sebagai Setor Cash atau Setor Transfer' USING ERRCODE='22023';
  END IF;
  IF _setor_amount > 0 THEN
    IF _setor_method NOT IN ('CASH','TRANSFER') OR _setor_method IS NULL THEN
      RAISE EXCEPTION 'Pilih cara Setor Cash atau Transfer' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.finance_deposits d
      WHERE d.idempotency_key = _idempotency_key
         OR (d.session_id = s.id AND d.status IN ('MENUNGGU_KONFIRMASI_OWNER','DITERIMA'))
    ) THEN
      RAISE EXCEPTION 'Pengajuan Setoran sudah dibuat; periksa Riwayat Setoran' USING ERRCODE = '23505';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.finance_deposits d WHERE d.session_id=s.id
      AND d.status IN ('DITERIMA','MENUNGGU_KONFIRMASI_OWNER')
  ) THEN
    RAISE EXCEPTION 'Masih ada pengajuan Setoran aktif pada sesi ini' USING ERRCODE='22023';
  END IF;

  -- Allocation rows preserve physical responsibility, not new income.
  IF _setor_amount > 0 THEN
    INSERT INTO public.finance_session_allocations (
      session_id, allocation_type, method, amount, created_by
    ) VALUES (s.id,'SETOR',_setor_method,_setor_amount,actor);
  END IF;
  IF _dibawa_amount > 0 THEN
    INSERT INTO public.finance_session_allocations (
      session_id, allocation_type, method, amount, created_by
    ) VALUES (s.id,'DIBAWA','CASH',_dibawa_amount,actor);
  END IF;

  -- An Owner approval is still needed; pending is NOT cash received.
  -- One request per Closing: exactly one method, never a batch of four.
  IF _setor_amount > 0 THEN
    received_method := CASE WHEN _setor_method='CASH' THEN 'CASH' ELSE 'Transfer' END;
    INSERT INTO public.finance_deposits (
      idempotency_key, session_id, method, amount, submitted_by
    ) VALUES (_idempotency_key,s.id,received_method,_setor_amount,actor)
    RETURNING id INTO deposit_id;
  END IF;

  final_snapshot := j || jsonb_build_object(
    'settlement_mode','SYSTEM_CALCULATED',
    'allocation_mode','SETOR_DIBAWA',
    'allocation_version',2,
    'allocation_idempotency_key',_idempotency_key,
    'session_status','FINAL',
    'physical_cash_count',NULL,
    'cash_difference',NULL,
    'setor_cash',CASE WHEN _setor_method='CASH' THEN _setor_amount ELSE 0 END,
    'setor_transfer',CASE WHEN _setor_method='TRANSFER' THEN _setor_amount ELSE 0 END,
    'setoran_terencana',_setor_amount,
    'dibawa',_dibawa_amount,
    'opening_cash_carried',s.opening_cash,
    'opening_source_session_id',s.opening_source_session_id,
    'deposit_request_id',deposit_id,
    'receipt_status',CASE WHEN deposit_id IS NOT NULL
      THEN 'MENUNGGU_KONFIRMASI_OWNER' ELSE 'TIDAK_ADA_SETORAN' END,
    'closed_by',actor,'closed_at',transaction_timestamp()
  );
  UPDATE public.finance_cash_sessions
  SET status='FINAL', closed_by=actor, closed_at=transaction_timestamp(),
      closing_snapshot=final_snapshot
  WHERE id=s.id AND status='OPEN';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sesi berubah saat Closing' USING ERRCODE='40001';
  END IF;
  -- Opening a new session later already follows DIBAWA from last FINAL;
  -- never create a payment or increment the next day's revenue here.
  RETURN final_snapshot;
END;
$b25$;

REVOKE ALL ON FUNCTION public.close_finance_cash_session_allocated(
  uuid,text,text,numeric,numeric,uuid
) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.close_finance_cash_session_allocated(
  uuid,text,text,numeric,numeric,uuid
) TO authenticated;



CREATE TABLE IF NOT EXISTS public.finance_carry_remittance_offsets (
  source_session_id uuid PRIMARY KEY REFERENCES public.finance_cash_sessions(id),
  receiving_session_id uuid NOT NULL REFERENCES public.finance_cash_sessions(id),
  deposit_id uuid NOT NULL UNIQUE REFERENCES public.finance_deposits(id),
  amount numeric NOT NULL CHECK (amount > 0 AND amount = trunc(amount)),
  opening_cash_before numeric NOT NULL,
  opening_cash_after numeric NOT NULL,
  confirmed_by uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT positive_cash_offset CHECK (opening_cash_before - amount = opening_cash_after AND opening_cash_after >= 0)
);
ALTER TABLE public.finance_carry_remittance_offsets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.finance_carry_remittance_offsets FROM PUBLIC, anon, authenticated;

-- Request physical cash from an older FINAL, full-carry Closing. Request is
-- never receipt; it merely alerts Owner using existing pending-deposit UI.
CREATE OR REPLACE FUNCTION public.request_finance_carried_deposit(
  _session_id uuid, _method text, _idempotency_key uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $b25$
DECLARE
  actor uuid := auth.uid();
  old_session public.finance_cash_sessions;
  next_session public.finance_cash_sessions;
  old_deposit public.finance_deposits;
  owed numeric;
  method_label text;
  request_id uuid;
BEGIN
  IF actor IS NULL OR public.finance_training_is_restricted(actor)
    OR public.finance_training_context_valid(actor)
    OR NULLIF(current_setting('app.finance_training_session_id',true),'') IS NOT NULL
  THEN RAISE EXCEPTION 'Tidak berwenang mengajukan Setoran Wajib' USING ERRCODE='42501'; END IF;
  IF _idempotency_key IS NULL OR _method NOT IN ('CASH','TRANSFER') OR _method IS NULL THEN
    RAISE EXCEPTION 'Metode dan kunci permintaan wajib valid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO old_session FROM public.finance_cash_sessions WHERE id=_session_id FOR UPDATE;
  IF NOT FOUND OR old_session.status <> 'FINAL' THEN
    RAISE EXCEPTION 'Closing FINAL tidak tersedia' USING ERRCODE='22023'; END IF;
  IF NOT COALESCE(public.has_employee_position(actor,ARRAY['supervisor'::public.employee_position]),false)
    AND NOT (old_session.opened_by IS NOT DISTINCT FROM actor AND COALESCE(public.is_receptionist(actor),false))
  THEN RAISE EXCEPTION 'Bukan petugas berwenang pada sesi ini' USING ERRCODE='42501'; END IF;
  owed := (old_session.closing_snapshot->>'wajib_setor_cash')::numeric;
  IF old_session.closing_snapshot->>'settlement_mode' IS DISTINCT FROM 'SYSTEM_CALCULATED'
    OR old_session.closing_snapshot->>'allocation_mode' IS DISTINCT FROM 'SETOR_DIBAWA'
    OR owed IS NULL OR owed <= 0 OR owed<>trunc(owed)
    OR (old_session.closing_snapshot->>'dibawa')::numeric IS DISTINCT FROM owed
    OR (old_session.closing_snapshot->>'setoran_terencana')::numeric IS DISTINCT FROM 0
  THEN RAISE EXCEPTION 'Sesi bukan Closing lama dengan seluruh cash dibawa' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.finance_carry_remittance_offsets WHERE source_session_id=_session_id)
  THEN RAISE EXCEPTION 'Setoran cash lama sudah direkonsiliasi' USING ERRCODE='23505'; END IF;
  SELECT * INTO next_session FROM public.finance_cash_sessions
    WHERE opening_source_session_id=_session_id AND status='OPEN'
    ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR next_session.opening_cash IS DISTINCT FROM owed
    OR (SELECT count(*) FROM public.finance_cash_sessions WHERE opening_source_session_id=_session_id)<>1 THEN
    RAISE EXCEPTION 'Saldo dibawa sudah berada pada sesi berikutnya yang tidak OPEN atau tidak mencukupi; perlu rekonsiliasi khusus Owner' USING ERRCODE='22023'; END IF;
  SELECT * INTO old_deposit FROM public.finance_deposits WHERE idempotency_key=_idempotency_key;
  IF FOUND THEN
    IF old_deposit.session_id=_session_id AND old_deposit.amount=owed
      AND upper(old_deposit.method)=_method AND old_deposit.status='MENUNGGU_KONFIRMASI_OWNER'
    THEN RETURN old_deposit.id; END IF;
    RAISE EXCEPTION 'Permintaan lama memiliki parameter atau status berbeda' USING ERRCODE='23505';
  END IF;
  IF EXISTS (SELECT 1 FROM public.finance_deposits
    WHERE session_id=_session_id AND status IN ('MENUNGGU_KONFIRMASI_OWNER','DITERIMA'))
  THEN RAISE EXCEPTION 'Setoran sesi ini sudah menunggu Owner atau telah diterima' USING ERRCODE='23505'; END IF;
  method_label := CASE WHEN _method='CASH' THEN 'CASH' ELSE 'Transfer' END;
  INSERT INTO public.finance_deposits(idempotency_key,session_id,method,amount,submitted_by)
    VALUES(_idempotency_key,_session_id,method_label,owed,actor)
    RETURNING id INTO request_id;
  RETURN request_id;
END; $b25$;
REVOKE ALL ON FUNCTION public.request_finance_carried_deposit(uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_finance_carried_deposit(uuid,text,uuid) TO authenticated;

-- Owner approval is an atomic receipt AND transfer-out of the same money from
-- the still-OPEN successor session. This avoids double-counting carried cash.
CREATE OR REPLACE FUNCTION public.decide_finance_deposit(
  _deposit_id uuid, _status text, _reason text DEFAULT ''
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $b25$
DECLARE
  actor uuid := auth.uid();
  deposit_row public.finance_deposits;
  old_session public.finance_cash_sessions;
  next_session public.finance_cash_sessions;
  allocated_amount numeric;
  accepted_amount numeric;
  old_owed numeric;
  legacy_carry boolean;
BEGIN
  IF actor IS NULL OR NOT COALESCE(public.has_role(actor,'owner'::public.app_role),false) THEN
    RAISE EXCEPTION 'Hanya Owner yang dapat mengonfirmasi setoran' USING ERRCODE='42501'; END IF;
  IF _status NOT IN ('DITERIMA','DITOLAK','BELUM_DITERIMA') OR _status IS NULL THEN
    RAISE EXCEPTION 'Status setoran tidak valid' USING ERRCODE='22023'; END IF;
  SELECT * INTO deposit_row FROM public.finance_deposits WHERE id=_deposit_id FOR UPDATE;
  IF NOT FOUND OR deposit_row.status<>'MENUNGGU_KONFIRMASI_OWNER' THEN
    RAISE EXCEPTION 'Setoran sudah diputuskan atau tidak ditemukan' USING ERRCODE='22023'; END IF;
  SELECT * INTO old_session FROM public.finance_cash_sessions WHERE id=deposit_row.session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sesi setoran tidak ditemukan' USING ERRCODE='22023'; END IF;
  IF _status='DITERIMA' THEN
    IF old_session.status<>'FINAL' THEN RAISE EXCEPTION 'Setoran hanya dapat diterima setelah Closing FINAL' USING ERRCODE='22023'; END IF;
    old_owed := (old_session.closing_snapshot->>'wajib_setor_cash')::numeric;
    legacy_carry := old_session.closing_snapshot->>'settlement_mode'='SYSTEM_CALCULATED'
      AND old_session.closing_snapshot->>'allocation_mode'='SETOR_DIBAWA'
      AND old_owed IS NOT NULL AND old_owed>0
      AND (old_session.closing_snapshot->>'dibawa')::numeric=old_owed
      AND (old_session.closing_snapshot->>'setoran_terencana')::numeric=0;
    IF legacy_carry THEN
      IF deposit_row.amount IS DISTINCT FROM old_owed
        OR upper(deposit_row.method) NOT IN ('CASH','TRANSFER') THEN
        RAISE EXCEPTION 'Permintaan berbeda dari seluruh Wajib Setor lama' USING ERRCODE='22023'; END IF;
      IF EXISTS (SELECT 1 FROM public.finance_carry_remittance_offsets WHERE source_session_id=old_session.id)
        OR EXISTS (SELECT 1 FROM public.finance_deposits WHERE session_id=old_session.id
        AND id<>deposit_row.id AND status='DITERIMA') THEN
        RAISE EXCEPTION 'Setoran lama sudah diterima. Jangan hitung dua kali.' USING ERRCODE='23505'; END IF;
      SELECT * INTO next_session FROM public.finance_cash_sessions
        WHERE opening_source_session_id=old_session.id AND status='OPEN'
        ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
      IF NOT FOUND OR next_session.opening_cash IS DISTINCT FROM deposit_row.amount
        OR (SELECT count(*) FROM public.finance_cash_sessions WHERE opening_source_session_id=old_session.id)<>1 THEN
        RAISE EXCEPTION 'Saldo dibawa sudah berpindah ke sesi lain; penerimaan belum aman. Perlu audit Owner.' USING ERRCODE='22023'; END IF;
      UPDATE public.finance_cash_sessions SET opening_cash=opening_cash-deposit_row.amount
        WHERE id=next_session.id AND status='OPEN' AND opening_cash>=deposit_row.amount;
      IF NOT FOUND THEN RAISE EXCEPTION 'Saldo sesi penerus berubah, ulangi pemeriksaan.' USING ERRCODE='40001'; END IF;
      INSERT INTO public.finance_carry_remittance_offsets
        (source_session_id,receiving_session_id,deposit_id,amount,opening_cash_before,opening_cash_after,confirmed_by)
        VALUES(old_session.id,next_session.id,deposit_row.id,deposit_row.amount,
               next_session.opening_cash,next_session.opening_cash-deposit_row.amount,actor);
    ELSE
      SELECT coalesce(sum(a.amount),0) INTO allocated_amount FROM public.finance_session_allocations a
        WHERE a.session_id=deposit_row.session_id AND a.allocation_type='SETOR'
        AND upper(a.method)=upper(deposit_row.method);
      SELECT coalesce(sum(d.amount),0) INTO accepted_amount FROM public.finance_deposits d
        WHERE d.session_id=deposit_row.session_id AND upper(d.method)=upper(deposit_row.method)
        AND d.status='DITERIMA' AND d.id<>deposit_row.id;
      IF allocated_amount<=0 OR accepted_amount+deposit_row.amount>allocated_amount THEN
        RAISE EXCEPTION 'Nominal setoran tidak sesuai alokasi SETOR pada Closing' USING ERRCODE='22023'; END IF;
    END IF;
  END IF;
  UPDATE public.finance_deposits SET status=_status, confirmed_by=actor,
    confirmed_at=now(),decision_reason=trim(coalesce(_reason,'')) WHERE id=_deposit_id;
END; $b25$;
REVOKE ALL ON FUNCTION public.decide_finance_deposit(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.decide_finance_deposit(uuid,text,text) TO authenticated;
$b25_src_27$,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(source_sql,'UTF8')),'hex') <> 'dd7e6b7a4a9cd71c01bc2821814bcf45e3c2d17061b16faabca373bd8171d97b' THEN RAISE EXCEPTION 'B25 SQL bytes mismatch 0027_closing_mandatory_setor'; END IF;
  FOREACH part IN ARRAY string_to_array(source_sql,'--> statement-breakpoint') LOOP
    IF length(btrim(part))>0 THEN EXECUTE part; END IF;
  END LOOP;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('dd7e6b7a4a9cd71c01bc2821814bcf45e3c2d17061b16faabca373bd8171d97b',1797255120000);

  -- 0028_limited_walkin
  source_sql := replace($b25_src_28$-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 05_Walkin_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- REVIEW ONLY: no automatic migration; activation remains false.
set local lock_timeout='5s';
set local statement_timeout='60s';
do $guard$ begin
  if md5(pg_get_functiondef('public.create_reservation_combined(text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer)'::regprocedure)) <> '479b331aa696f35f025ef0ab2ccb9ed0'
  or md5(pg_get_functiondef('public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid,integer)'::regprocedure)) <> 'd9a3a860e7e3671263f684827e95d023'
  or md5(pg_get_functiondef('public.calculate_package_stay_times(uuid,timestamptz)'::regprocedure)) <> '5efe0ad2040594109bd01077983768c2'
  then raise exception 'LIVE reservation or package calculator contract drift'; end if;
end $guard$;
create schema b25_limited_walkin;
revoke all on schema b25_limited_walkin from public,anon,authenticated;
create table b25_limited_walkin.config(id boolean primary key check(id),enabled boolean not null default false);
insert into b25_limited_walkin.config values(true,false);
create table b25_limited_walkin.quotes(
 id uuid primary key default gen_random_uuid(),actor uuid not null,session_id uuid not null,
 room_id uuid not null,package_id uuid not null,guest_count integer not null check(guest_count>0),
 booking_id uuid not null,quoted_start timestamptz not null,normal_end timestamptz not null,deadline timestamptz not null,
 total_price numeric(12,2) not null check(total_price>0),created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,consumed_transaction_id uuid unique references public.transactions(id),
 consent_at timestamptz,request_key uuid unique,committed_start timestamptz,actual_normal_end timestamptz,
 check(quoted_start<deadline and deadline<normal_end),
 check((consumed_transaction_id is null and consent_at is null and request_key is null and committed_start is null and actual_normal_end is null)
 or (consumed_transaction_id is not null and consent_at is not null and request_key is not null and committed_start<deadline and actual_normal_end>deadline))
);
alter table b25_limited_walkin.config enable row level security;
alter table b25_limited_walkin.quotes enable row level security;
revoke all on all tables in schema b25_limited_walkin from public,anon,authenticated;
create function b25_limited_walkin.next_booking(_room uuid,_start timestamptz,_normal_end timestamptz)
returns table(booking_id uuid,deadline timestamptz) language plpgsql set search_path='' as $fn$
begin
 if _start is null or _normal_end is null or _normal_end<=_start then raise exception 'Waktu tidak valid'; end if;
 if exists(select 1 from public.transactions t where t.room_id=_room and t.status='check_in') then raise exception 'Kamar memiliki hunian aktif'; end if;
 if exists(select 1 from public.transactions t where t.room_id=_room and t.status='booking' and (t.scheduled_check_in is null or t.scheduled_check_out is null or t.scheduled_check_out<=t.scheduled_check_in or t.scheduled_check_in<=_start)) then raise exception 'Booking belum ditangani atau jadwal tidak valid'; end if;
 return query select t.id,t.scheduled_check_in from public.transactions t where t.room_id=_room and t.status='booking' and t.scheduled_check_in>_start and t.scheduled_check_in<_normal_end order by t.scheduled_check_in,t.id limit 1;
end $fn$;
revoke all on function b25_limited_walkin.next_booking(uuid,timestamptz,timestamptz) from public,anon,authenticated;
create function public.limited_walkin_ready() returns boolean language sql stable security definer set search_path='' as $fn$
 select auth.uid() is not null and not public.finance_training_is_restricted(auth.uid()) and public.finance_is_booking_operator(auth.uid()) and exists(select 1 from b25_limited_walkin.config where id and enabled);
$fn$;
create function public.quote_limited_walkin(_room_id uuid,_package_id uuid,_session_id uuid,_guest_count integer)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare q b25_limited_walkin.quotes; b record; s timestamptz; e timestamptz; price numeric(12,2); season text;
begin
 if public.limited_walkin_ready() is distinct from true then raise exception 'Penyesuaian durasi belum aktif'; end if;
 if _guest_count is null or _guest_count<1 or _guest_count>20 then raise exception 'Jumlah tamu tidak valid'; end if;
 if not exists(select 1 from public.finance_cash_sessions c where c.id=_session_id and c.status='OPEN' and (c.opened_by=auth.uid() or public.finance_is_owner_or_supervisor(auth.uid()))) then raise exception 'Sesi kas tidak tersedia'; end if;
 perform 1 from public.rooms r where r.id=_room_id and r.active and r.status='ready' for update;
 if not found then raise exception 'Kamar tidak tersedia'; end if;
 select t.started_at,t.ends_at into s,e from public.calculate_package_stay_times(_package_id,clock_timestamp()) t;
 select * into b from b25_limited_walkin.next_booking(_room_id,s,e);
 if not found then raise exception 'Jadwal berubah; pilih ulang paket'; end if;
 season:=public.get_operational_day_mode((s at time zone 'Asia/Jakarta')::date);
 if season is null or season not in ('weekday','weekend') then raise exception 'Season tidak valid'; end if;
 select case when season='weekday' then pr.weekday_price else pr.weekend_price end into price
 from public.rooms r join public.room_types rt on rt.id=r.room_type_id join public.packages p on p.id=_package_id and p.active
 join public.package_room_type_prices pr on pr.package_id=p.id and pr.pricing_group=rt.pricing_group where r.id=_room_id;
 if not found or price is null or price<=0 then raise exception 'Harga paket tidak tersedia'; end if;
 insert into b25_limited_walkin.quotes(actor,session_id,room_id,package_id,guest_count,booking_id,quoted_start,normal_end,deadline,total_price,expires_at)
 values(auth.uid(),_session_id,_room_id,_package_id,_guest_count,b.booking_id,s,e,b.deadline,price+greatest(_guest_count-2,0)*50000,least(clock_timestamp()+interval '3 minutes',b.deadline)) returning * into q;
 return jsonb_build_object('quote_id',q.id,'room_id',q.room_id,'package_id',q.package_id,'booking_id',q.booking_id,'started_at',q.quoted_start,'normal_end',q.normal_end,'deadline',q.deadline,'total_price',q.total_price,'expires_at',q.expires_at);
end $fn$;
CREATE FUNCTION public.commit_limited_walkin(_quote_id uuid, _consent boolean, _mode text, _room_id uuid, _package_id uuid, _name text, _phone text, _address text, _payments jsonb, _day_mode text, _scheduled_check_in timestamptz, _request_idempotency_key uuid, _request_fingerprint text, _session_id uuid, _guest_count integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  selected_price numeric(12,2); total_price numeric(12,2); extra_count integer; extra_charge numeric(12,2); payment_total numeric(12,2);
  selected_guest uuid; selected_transaction uuid; selected_number text; actual_started_at timestamptz; actual_ends_at timestamptz; planned_check_in timestamptz; planned_check_out timestamptz;
  computed_fingerprint text; q b25_limited_walkin.quotes; current_booking record; current_started timestamptz; current_normal_end timestamptz;
  authoritative_day_mode text; operational_date date; minimum_dp numeric(12,2); batch_row public.finance_payment_batch_idempotency; component record; payment_id uuid; created_payment_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF auth.uid() IS NULL OR coalesce(public.finance_training_is_restricted(auth.uid()),true) OR NOT coalesce(public.finance_is_booking_operator(auth.uid()),false) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
  IF _consent IS DISTINCT FROM true OR _quote_id IS NULL OR _mode IS DISTINCT FROM 'check_in' OR _scheduled_check_in IS NOT NULL THEN RAISE EXCEPTION 'Persetujuan durasi wajib diisi'; END IF;
  IF _request_idempotency_key IS NULL OR length(trim(coalesce(_request_fingerprint, ''))) = 0 THEN RAISE EXCEPTION 'Idempotency key dan fingerprint pembayaran wajib diisi'; END IF;
  IF NOT public.finance_is_booking_operator(auth.uid()) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
  IF _session_id IS NULL THEN RAISE EXCEPTION 'Sesi kas aktif wajib dipilih oleh server'; END IF;
  IF jsonb_typeof(_payments) IS DISTINCT FROM 'array' OR jsonb_array_length(_payments) NOT BETWEEN 1 AND 2 THEN RAISE EXCEPTION 'Pembayaran gabungan harus berisi maksimal dua metode'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid) WHERE coalesce(p.method NOT IN ('Cash', 'QRIS', 'Transfer'), true) OR p.amount IS NULL OR p.amount <= 0 OR p.amount <> trunc(p.amount) OR p.idempotency_key IS NULL) THEN RAISE EXCEPTION 'Setiap pembayaran harus memiliki metode, nominal rupiah positif, dan idempotency key'; END IF;
  IF (SELECT count(DISTINCT p.method) FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid)) <> jsonb_array_length(_payments) THEN RAISE EXCEPTION 'Metode pembayaran harus berbeda'; END IF;
  IF (SELECT count(*) FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid)) <> (SELECT count(DISTINCT p.idempotency_key) FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid)) THEN RAISE EXCEPTION 'Idempotency key setiap pembayaran harus unik'; END IF;
  -- Bind idempotency to the actual payload, not only the caller-provided fingerprint.
  computed_fingerprint := md5(jsonb_build_object(
    'limited_walkin_quote_id', _quote_id, 'consent', _consent,
    'caller_fingerprint', _request_fingerprint,
    'mode', _mode, 'room_id', _room_id, 'package_id', _package_id,
    'name', _name, 'phone', _phone, 'address', _address,
    'payments', _payments, 'day_mode', _day_mode,
    'scheduled_check_in', _scheduled_check_in,
    'session_id', _session_id, 'guest_count', _guest_count
  )::text);
  INSERT INTO public.finance_payment_batch_idempotency(request_idempotency_key, operation, request_fingerprint, created_by) VALUES (_request_idempotency_key, 'reservation', computed_fingerprint, auth.uid()) ON CONFLICT (request_idempotency_key) DO NOTHING;
  SELECT * INTO batch_row FROM public.finance_payment_batch_idempotency WHERE request_idempotency_key = _request_idempotency_key FOR UPDATE;
  IF batch_row.created_by <> auth.uid() OR batch_row.operation <> 'reservation' OR batch_row.request_fingerprint <> computed_fingerprint THEN RAISE EXCEPTION 'Fingerprint pembayaran gabungan berbeda dari retry sebelumnya'; END IF;
  IF batch_row.transaction_id IS NOT NULL THEN RETURN jsonb_build_object('transaction_id', batch_row.transaction_id, 'transaction_number', batch_row.transaction_number, 'payment_ids', batch_row.payment_ids); END IF;
  IF NOT EXISTS(SELECT 1 FROM b25_limited_walkin.config WHERE id AND enabled) THEN RAISE EXCEPTION 'Penyesuaian durasi belum aktif'; END IF;
  SELECT * INTO q FROM b25_limited_walkin.quotes WHERE id=_quote_id FOR UPDATE;
  IF NOT FOUND OR q.actor IS DISTINCT FROM auth.uid() OR q.session_id IS DISTINCT FROM _session_id OR q.room_id IS DISTINCT FROM _room_id OR q.package_id IS DISTINCT FROM _package_id OR q.guest_count IS DISTINCT FROM _guest_count OR q.consumed_transaction_id IS NOT NULL OR clock_timestamp()>=q.expires_at THEN RAISE EXCEPTION 'Penawaran durasi berubah atau kedaluwarsa; konfirmasi ulang'; END IF;
  IF _guest_count IS NULL OR _guest_count < 1 THEN RAISE EXCEPTION 'Jumlah tamu tidak valid'; END IF;
  extra_count := greatest(_guest_count - 2, 0); extra_charge := extra_count * 50000;
  SELECT coalesce(sum(p.amount), 0) INTO payment_total FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid);
  IF _mode IS NULL OR _mode NOT IN ('booking', 'check_in') THEN RAISE EXCEPTION 'Jenis transaksi tidak valid'; END IF;
  IF length(trim(coalesce(_name, ''))) NOT BETWEEN 1 AND 100 OR coalesce(_phone, '') !~ '^[0-9+]{8,16}$' OR length(coalesce(_address, '')) > 500 THEN RAISE EXCEPTION 'Data tamu tidak valid'; END IF;
  IF _mode = 'booking' AND _scheduled_check_in IS NULL THEN RAISE EXCEPTION 'Tanggal dan jam check-in wajib dipilih untuk booking'; END IF;
  IF _mode = 'booking' THEN
    SELECT t.scheduled_check_in, t.scheduled_check_out INTO planned_check_in, planned_check_out FROM public.calculate_scheduled_booking_times(_package_id, _scheduled_check_in) t;
    IF planned_check_in IS NULL OR planned_check_out IS NULL OR planned_check_out <= planned_check_in THEN RAISE EXCEPTION 'Jadwal booking tidak valid'; END IF;
    operational_date := (planned_check_in AT TIME ZONE 'Asia/Jakarta')::date;
  ELSE
    SELECT t.started_at, t.ends_at INTO actual_started_at, actual_ends_at FROM public.calculate_package_stay_times(_package_id, now()) t;
    IF actual_started_at IS NULL OR actual_ends_at IS NULL OR actual_ends_at <= actual_started_at THEN RAISE EXCEPTION 'Waktu check-in tidak valid'; END IF;
    operational_date := (actual_started_at AT TIME ZONE 'Asia/Jakarta')::date;
  END IF;
  authoritative_day_mode := public.get_operational_day_mode(operational_date);
  IF authoritative_day_mode IS NULL OR authoritative_day_mode NOT IN ('weekday', 'weekend') THEN RAISE EXCEPTION 'Jenis hari operasional tidak valid'; END IF;
  SELECT CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END INTO selected_price FROM public.rooms r JOIN public.room_types rt ON rt.id = r.room_type_id JOIN public.packages p ON p.id = _package_id AND p.active JOIN public.package_room_type_prices pr ON pr.package_id = p.id AND pr.pricing_group = rt.pricing_group WHERE r.id = _room_id;
  IF NOT FOUND OR selected_price IS NULL THEN RAISE EXCEPTION 'Harga resmi untuk kombinasi kamar dan paket tidak tersedia'; END IF;
  total_price := selected_price + extra_charge;
  IF payment_total <= 0 OR payment_total > total_price THEN RAISE EXCEPTION 'Total pembayaran tidak boleh melebihi tagihan'; END IF;
  IF _mode = 'booking' THEN
    SELECT CASE s.minimum_dp_mode WHEN 'PERCENTAGE' THEN ceil(total_price * s.minimum_dp_value / 100) ELSE s.minimum_dp_value END INTO minimum_dp FROM public.finance_settings s WHERE s.id = true;
    IF payment_total < coalesce(minimum_dp, 0) THEN RAISE EXCEPTION 'Booking wajib memiliki DP minimum sesuai aturan Owner'; END IF;
  ELSIF payment_total <> total_price THEN RAISE EXCEPTION 'Check-in langsung harus dibayar lunas'; END IF;
  PERFORM 1 FROM public.rooms WHERE id = _room_id AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak aktif atau tidak tersedia'; END IF;
  -- Recompute after acquiring the room lock, before changing occupancy.
  -- Re-read and lock the authoritative pricing rows after the room lock.
  -- Never compare the quote with a stale pre-lock price. No price proration.
  SELECT CASE WHEN authoritative_day_mode = 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END
    INTO selected_price
    FROM public.rooms r JOIN public.room_types rt ON rt.id=r.room_type_id
    JOIN public.packages p ON p.id=_package_id AND p.active
    JOIN public.package_room_type_prices pr ON pr.package_id=p.id AND pr.pricing_group=rt.pricing_group
    WHERE r.id=_room_id
    FOR SHARE OF p,rt,pr;
  IF NOT FOUND OR selected_price IS NULL OR selected_price::text IN ('NaN','Infinity','-Infinity')
     OR selected_price<=0 OR selected_price+extra_charge IS DISTINCT FROM q.total_price
     OR selected_price+extra_charge IS DISTINCT FROM payment_total THEN
    RAISE EXCEPTION 'Jadwal atau harga berubah; konfirmasi ulang';
  END IF;
  total_price:=selected_price+extra_charge;
  SELECT t.started_at,t.ends_at INTO current_started,current_normal_end FROM public.calculate_package_stay_times(_package_id,clock_timestamp()) t;
  SELECT * INTO current_booking FROM b25_limited_walkin.next_booking(_room_id,current_started,current_normal_end);
  IF NOT FOUND OR current_booking.booking_id IS DISTINCT FROM q.booking_id OR current_booking.deadline IS DISTINCT FROM q.deadline OR current_started>=q.deadline OR clock_timestamp()>=q.expires_at OR total_price IS DISTINCT FROM q.total_price OR public.get_operational_day_mode((current_started AT TIME ZONE 'Asia/Jakarta')::date) IS DISTINCT FROM authoritative_day_mode THEN RAISE EXCEPTION 'Jadwal atau harga berubah; konfirmasi ulang'; END IF;
  actual_started_at := current_started;
  actual_ends_at := q.deadline;
  IF _mode = 'booking' THEN
    IF EXISTS (SELECT 1 FROM public.transactions tr WHERE tr.room_id = _room_id AND tr.status = 'booking' AND tr.scheduled_check_in IS NOT NULL AND tr.scheduled_check_out IS NOT NULL AND tr.scheduled_check_in < planned_check_out AND tr.scheduled_check_out > planned_check_in) THEN RAISE EXCEPTION 'Jadwal kamar bentrok dengan booking lain'; END IF;
  ELSE
    UPDATE public.rooms SET status = 'occupied' WHERE id = _room_id AND status = 'ready' AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tidak tersedia untuk check-in'; END IF;
    IF EXISTS (SELECT 1 FROM public.transactions tr WHERE tr.room_id = _room_id AND tr.status = 'booking' AND tr.scheduled_check_in IS NOT NULL AND tr.scheduled_check_out IS NOT NULL AND tr.scheduled_check_in < actual_ends_at AND tr.scheduled_check_out > actual_started_at) THEN RAISE EXCEPTION 'Waktu check-in bentrok dengan booking terjadwal'; END IF;
  END IF;
  selected_guest := reservation_offer_private.resolve_guest(_name, _phone, _address);
  INSERT INTO public.transactions(guest_id, room_id, package_id, status, created_by, price_snapshot, guest_count, extra_guest_count, extra_guest_unit_price, extra_guest_charge, day_mode, scheduled_check_in, scheduled_check_out, started_at, ends_at)
  VALUES (selected_guest, _room_id, _package_id, _mode::public.transaction_status, auth.uid(), total_price, _guest_count, extra_count, 50000, extra_charge, authoritative_day_mode, CASE WHEN _mode = 'booking' THEN planned_check_in END, CASE WHEN _mode = 'booking' THEN planned_check_out END, CASE WHEN _mode = 'check_in' THEN actual_started_at END, CASE WHEN _mode = 'check_in' THEN actual_ends_at END)
  RETURNING id, transaction_number INTO selected_transaction, selected_number;
  FOR component IN SELECT p.method, p.amount, p.idempotency_key FROM jsonb_to_recordset(_payments) AS p(method text, amount numeric, idempotency_key uuid) LOOP
    IF EXISTS (SELECT 1 FROM public.payments WHERE idempotency_key = component.idempotency_key) THEN RAISE EXCEPTION 'Idempotency key pembayaran sudah digunakan'; END IF;
    INSERT INTO public.payments(transaction_id, amount, method, kind, recorded_by, idempotency_key, cash_session_id) VALUES(selected_transaction, component.amount, component.method, CASE WHEN _mode = 'booking' THEN 'dp' ELSE 'payment' END, auth.uid(), component.idempotency_key, _session_id) RETURNING id INTO payment_id;
    created_payment_ids := array_append(created_payment_ids, payment_id);
  END LOOP;
  UPDATE b25_limited_walkin.quotes SET consumed_transaction_id=selected_transaction, consent_at=clock_timestamp(), request_key=_request_idempotency_key, committed_start=actual_started_at, actual_normal_end=current_normal_end WHERE id=_quote_id;
  UPDATE public.finance_payment_batch_idempotency SET transaction_id = selected_transaction, transaction_number = selected_number, payment_ids = to_jsonb(created_payment_ids) WHERE request_idempotency_key = _request_idempotency_key;
  RETURN jsonb_build_object('transaction_id', selected_transaction, 'transaction_number', selected_number, 'payment_ids', to_jsonb(created_payment_ids));
END;
$function$;
revoke all on function public.limited_walkin_ready() from public,anon,authenticated;
revoke all on function public.quote_limited_walkin(uuid,uuid,uuid,integer) from public,anon,authenticated;
revoke all on function public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.limited_walkin_ready() to authenticated;
grant execute on function public.quote_limited_walkin(uuid,uuid,uuid,integer) to authenticated;
grant execute on function public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer) to authenticated;


-- Reconcile a lost reply without storing guest/payment payloads in browser.
-- Lock the same quote row as commit. Before expiry absence is not proof of
-- rollback. After expiry a waiting commit cannot pass the server time check.
create function public.reconcile_limited_walkin(_quote_id uuid,_request_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare q b25_limited_walkin.quotes; n text;
begin
 if auth.uid() is null or not coalesce(public.finance_is_booking_operator(auth.uid()),false)
    or coalesce(public.finance_training_is_restricted(auth.uid()),true)
    or _quote_id is null or _request_key is null then raise exception 'Akses ditolak'; end if;
 select * into q from b25_limited_walkin.quotes where id=_quote_id and actor=auth.uid() for update;
 if not found then raise exception 'Penawaran tidak ditemukan'; end if;
 if q.consumed_transaction_id is not null then
   if q.request_key is distinct from _request_key then raise exception 'Permintaan tidak cocok'; end if;
   select transaction_number into n from public.transactions where id=q.consumed_transaction_id;
   if n is null then raise exception 'Transaksi perlu diperiksa Owner'; end if;
   return jsonb_build_object('status','COMMITTED','transaction_number',n);
 end if;
 if clock_timestamp()>=q.expires_at then return jsonb_build_object('status','EXPIRED_NOT_COMMITTED'); end if;
 return jsonb_build_object('status','PENDING');
end $fn$;
revoke all on function public.reconcile_limited_walkin(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reconcile_limited_walkin(uuid,uuid) to authenticated;

-- Narrow guard: protect active shortened stays, including when the feature
-- is disabled after a successful transaction. Do not impose a buffer.
-- Existing ordinary schedules retain their prior validation.
create function b25_limited_walkin.guard_schedule() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare own_limited boolean; new_start timestamptz; new_end timestamptz;
begin
 if new.status not in ('booking','check_in') then return new; end if;
 if tg_op='UPDATE' then
   if new.room_id is not distinct from old.room_id and new.status is not distinct from old.status
      and new.started_at is not distinct from old.started_at and new.ends_at is not distinct from old.ends_at
      and new.scheduled_check_in is not distinct from old.scheduled_check_in and new.scheduled_check_out is not distinct from old.scheduled_check_out then return new; end if;
 end if;
 if not exists(select 1 from b25_limited_walkin.config where id and enabled)
    and not exists(select 1 from b25_limited_walkin.quotes where consumed_transaction_id is not null) then return new; end if;
 -- Serialize with existing creation, reschedule and transfer room locks.
 perform 1 from public.rooms r where r.id=new.room_id for update;
 own_limited := exists(select 1 from b25_limited_walkin.quotes q where q.consumed_transaction_id=new.id);
 if new.status='booking' then
   new_start:=new.scheduled_check_in; new_end:=new.scheduled_check_out;
 else
   new_start:=new.started_at; new_end:=new.ends_at;
 end if;
 if exists(
   select 1 from public.transactions t
   join b25_limited_walkin.quotes q on q.consumed_transaction_id=t.id
   where t.room_id=new.room_id and t.id is distinct from new.id and t.status='check_in'
   and (new.status='check_in' or new_start is null or new_end is null or new_end<=new_start
      or t.started_at is null or t.ends_at is null or t.ends_at<=t.started_at
      or (new_start<t.ends_at and t.started_at<new_end))
 ) then raise exception 'Jadwal bentrok dengan hunian berdurasi disesuaikan'; end if;
 if own_limited and new.status='check_in' then
   if new_start is null or new_end is null or new_end<=new_start then raise exception 'Jadwal hunian tidak valid'; end if;
   if exists(select 1 from public.transactions t where t.room_id=new.room_id and t.id is distinct from new.id and
     (t.status='check_in' or (t.status='booking' and
       (t.scheduled_check_in is null or t.scheduled_check_out is null or t.scheduled_check_out<=t.scheduled_check_in
        or (t.scheduled_check_in<new_end and new_start<t.scheduled_check_out)))))
   then raise exception 'Perubahan hunian bentrok dengan Booking atau hunian aktif'; end if;
 end if;
 return new;
end $fn$;
revoke all on function b25_limited_walkin.guard_schedule() from public,anon,authenticated;
create trigger b25_limited_walkin_schedule_guard before insert or update of room_id,status,started_at,ends_at,scheduled_check_in,scheduled_check_out
on public.transactions for each row execute function b25_limited_walkin.guard_schedule();

-- No config activation in this review. All other mutation routes need runtime
-- concurrency / extension / transfer review before enablement.
$b25_src_28$,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(source_sql,'UTF8')),'hex') <> 'b60261f37306dda50039e32868dcabeabf69df3274cf681d908a3a26619f43ac' THEN RAISE EXCEPTION 'B25 SQL bytes mismatch 0028_limited_walkin'; END IF;
  FOREACH part IN ARRAY string_to_array(source_sql,'--> statement-breakpoint') LOOP
    IF length(btrim(part))>0 THEN EXECUTE part; END IF;
  END LOOP;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('b60261f37306dda50039e32868dcabeabf69df3274cf681d908a3a26619f43ac',1797255180000);

  -- 0029_pos58_live_compatibility
  source_sql := replace($b25_src_29$-- DRAFT RELEASE CANDIDATE: only execute with supported transactional migration runner.
-- Source: 06_POS58_REVIEW_ONLY.sql; outer transaction boundaries owned by runner.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- REVIEW ONLY. LIVE catalog inspected 11 Dec 2026. Do not run automatically.
-- Existing receipts, issuance, templates and transaction/payment rows preserved.
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $guard$
begin
  if to_regnamespace('b25_receipt_internal') is not null
     or to_regprocedure('public.prepare_receipt_gdi(uuid,uuid,text)') is not null
     or md5(pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure)) <> '1eeb33688214987a20063522725b593d'
     or md5(pg_get_functiondef('public.request_receipt_print(uuid,uuid)'::regprocedure)) <> '717e5feb976d69d619c7a34706ad8477'
     or md5(pg_get_functiondef('public.record_receipt_print_result(uuid,text,text,text,boolean)'::regprocedure)) <> '600b9d6fe8145f2044a745deb73a27c1'
  then raise exception 'LIVE POS58 catalog drift: stop and review'; end if;
  if not exists (select 1 from pg_constraint
    where conrelid='public.receipt_print_requests'::regclass and conname='receipt_print_requests_status_check'
    and pg_get_constraintdef(oid) like '%PRINT_DIALOG_OPENED%'
    and pg_get_constraintdef(oid) like '%CONFIRMED%'
    and pg_get_constraintdef(oid) like '%FAILED%'
    and pg_get_constraintdef(oid) like '%UNKNOWN%'
    and pg_get_constraintdef(oid) not like '%SPOOL_SUBMITTED%')
  then raise exception 'Unexpected legacy status constraint'; end if;
  if has_table_privilege('authenticated','public.receipt_print_requests','INSERT,UPDATE,DELETE')
     or has_table_privilege('authenticated','public.payment_receipts','INSERT,UPDATE,DELETE')
  then raise exception 'Unexpected direct receipt write grant'; end if;
end
$guard$;
alter table public.receipt_print_requests drop constraint receipt_print_requests_status_check;
alter table public.receipt_print_requests add constraint receipt_print_requests_status_check
  check(status in ('REQUESTED','PRINT_DIALOG_OPENED','CONFIRMED','FAILED','UNKNOWN',
                   'SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN','PHYSICAL_CONFIRMED'));
create schema if not exists b25_receipt_internal;
revoke all on schema b25_receipt_internal from public, anon, authenticated;

-- Preserve original issuer definition and ACL. Only new snapshots gain a frozen deadline.
create table b25_receipt_internal.issuer_backup (
  singleton boolean primary key check (singleton),
  definition text not null,
  patched_hash text not null
);
alter table b25_receipt_internal.issuer_backup enable row level security;
revoke all on b25_receipt_internal.issuer_backup from public,anon,authenticated;
do $issuer$
declare original text; revised text;
  needle text := $needle$'actual_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.checked_out_at ELSE NULL END,$needle$;
  replacement text := $replacement$'actual_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.checked_out_at ELSE NULL END,
    'estimated_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.ends_at ELSE NULL END,$replacement$;
begin
  select pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) into strict original;
  if (length(original)-length(replace(original,needle,''))) <> length(needle)
    then raise exception 'LIVE issuer checkout anchor drift'; end if;
  revised := replace(original,needle,replacement);
  execute revised;
  insert into b25_receipt_internal.issuer_backup values
    (true, original, md5(pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure)));
end
$issuer$;


create table b25_receipt_internal.gdi_terminals (
  actor_id uuid not null,
  terminal_id text not null check (terminal_id ~ '^[A-Za-z0-9+/]{43}=$'),
  primary key (actor_id, terminal_id)
);
create table b25_receipt_internal.gdi_request_terminal (
  print_request_id uuid primary key references public.receipt_print_requests(id),
  terminal_id text not null
);
create table b25_receipt_internal.gdi_evidence (
  event_id uuid primary key,
  print_request_id uuid not null references public.receipt_print_requests(id),
  terminal_id text not null,
  job_id integer,
  status text not null,
  confirmed_by uuid,
  evidence_ref text not null,
  recorded_at timestamptz not null default clock_timestamp()
);
alter table b25_receipt_internal.gdi_terminals enable row level security;
alter table b25_receipt_internal.gdi_request_terminal enable row level security;
alter table b25_receipt_internal.gdi_evidence enable row level security;

alter function public.request_receipt_print(uuid, uuid) set schema b25_receipt_internal;
alter function public.record_receipt_print_result(uuid, text, text, text, boolean) set schema b25_receipt_internal;
revoke execute on function b25_receipt_internal.request_receipt_print(uuid, uuid) from public, anon, authenticated;
revoke execute on function b25_receipt_internal.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon, authenticated;

create function public.request_receipt_print(_receipt_id uuid, _idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
  result jsonb;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if _receipt_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan cetak tidak lengkap.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  select * into existing from public.receipt_print_requests where idempotency_key = _idempotency_key;
  if found and (existing.receipt_id is distinct from _receipt_id or existing.requested_by is distinct from actor) then
    raise exception 'Kunci permintaan cetak tidak cocok.' using errcode = '22023';
  end if;

  if existing.id is not null and exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id=existing.id) then
    raise exception 'Permintaan ini milik jalur GDI.' using errcode='42501';
  end if;
  result := b25_receipt_internal.request_receipt_print(_receipt_id, _idempotency_key);
  if not exists (
    select 1 from public.receipt_print_requests p
    where p.id::text = result->>'print_request_id' and p.receipt_id = _receipt_id
      and p.requested_by = actor and p.idempotency_key = _idempotency_key
      and p.print_no::text = result->>'print_no'
  ) then
    raise exception 'Binding hasil cetak tidak valid.' using errcode = '22023';
  end if;
  return result;
end;
$$;

create function public.record_receipt_print_result(
  _print_request_id uuid, _status text, _error_code text default null,
  _error_message text default null, _physical_confirmed boolean default false
)
returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  existing public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses audit cetak ditolak.' using errcode = '42501';
  end if;
  select * into existing from public.receipt_print_requests where id = _print_request_id for update;
  if not found or existing.requested_by is distinct from actor then
    raise exception 'Akses permintaan cetak ditolak.' using errcode = '42501';
  end if;
  -- Existing browser statuses remain unchanged. GDI requests are exclusively audited by server.
  if exists (select 1 from b25_receipt_internal.gdi_request_terminal where print_request_id = _print_request_id) then
    raise exception 'Permintaan GDI memerlukan kanal audit terverifikasi.' using errcode = '42501';
  end if;
  perform b25_receipt_internal.record_receipt_print_result(
    _print_request_id, _status, _error_code, _error_message, _physical_confirmed
  );
end;
$$;

-- Single GDI preparation operation. Browser never supplies the financial data,
-- actor, receipt ID, print ordinal or snapshot.
create function public.prepare_receipt_gdi(_payment_id uuid, _idempotency_key uuid, _terminal_id text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  issued_receipt_id uuid;
  receipt public.payment_receipts%rowtype;
  request jsonb;
  transaction_number text;
  prior public.receipt_print_requests%rowtype;
begin
  if actor is null or not coalesce(public.can_frontdesk(actor), false) then
    raise exception 'Akses cetak ditolak.' using errcode = '42501';
  end if;
  if not exists (select 1 from b25_receipt_internal.gdi_terminals t where t.actor_id = actor and t.terminal_id = _terminal_id) then
    raise exception 'Terminal operator belum terdaftar.' using errcode = '42501';
  end if;
  if _payment_id is null or _idempotency_key is null then
    raise exception 'Binding permintaan tidak lengkap.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b25.receipt.request:' || _idempotency_key::text, 0));
  issued_receipt_id := public.issue_payment_receipt(_payment_id);
  select * into receipt from public.payment_receipts
    where id = issued_receipt_id and payment_id = _payment_id;
  if not found then raise exception 'Binding pembayaran tidak valid.' using errcode = '22023'; end if;
  -- LIVE snapshot uses registration_number/payment_reference, not STAGING's transaction_number/current_payment.payment_id.
  if not exists (select 1 from public.payments p where p.id=_payment_id and p.transaction_id=receipt.transaction_id)
    or receipt.receipt_snapshot->>'payment_reference' is distinct from _payment_id::text
    or nullif(receipt.receipt_snapshot->>'registration_number','') is null
    or (receipt.receipt_snapshot#>>'{current_payment,amount}')::numeric is distinct from receipt.payment_amount
  then raise exception 'Binding snapshot LIVE tidak valid.' using errcode='22023'; end if;
  transaction_number := receipt.receipt_snapshot->>'registration_number';
  select * into prior from public.receipt_print_requests where idempotency_key=_idempotency_key;
  if found and (prior.receipt_id is distinct from receipt.id or prior.requested_by is distinct from actor
    or not exists(select 1 from b25_receipt_internal.gdi_request_terminal t where t.print_request_id=prior.id and t.terminal_id=_terminal_id))
  then raise exception 'Kunci atau terminal permintaan tidak cocok.' using errcode='22023'; end if;
  request := b25_receipt_internal.request_receipt_print(receipt.id, _idempotency_key);
  if not exists(select 1 from public.receipt_print_requests p where p.id::text=request->>'print_request_id'
    and p.receipt_id=receipt.id and p.requested_by=actor and p.idempotency_key=_idempotency_key
    and p.print_no::text=request->>'print_no' and p.print_no between 1 and 9999)
  then raise exception 'Binding hasil cetak tidak valid.' using errcode='22023'; end if;
  insert into b25_receipt_internal.gdi_request_terminal(print_request_id, terminal_id)
  values ((request->>'print_request_id')::uuid, _terminal_id) on conflict do nothing;
  if not exists (
    select 1 from b25_receipt_internal.gdi_request_terminal
    where print_request_id = (request->>'print_request_id')::uuid and terminal_id = _terminal_id
  ) then raise exception 'Binding terminal permintaan tidak cocok.' using errcode = '22023'; end if;
  return jsonb_build_object(
    'receipt_id', receipt.id, 'payment_id', receipt.payment_id, 'actor_id', actor,
    'transaction_number', transaction_number, 'print_request_id', request->>'print_request_id',
    'print_no', request->'print_no', 'receipt_snapshot', receipt.receipt_snapshot || jsonb_build_object('total_paid_basis','gross')
  );
end;
$$;

-- Server-only ingress. The application must verify terminal attestation and,
-- for physical confirmation, an independent Owner session before calling it.
create function public.record_receipt_gdi_evidence(
  _event_id uuid, _print_request_id uuid, _terminal_id text, _job_id integer,
  _status text, _confirmed_by uuid, _evidence_ref text
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  previous_status text;
  old_event b25_receipt_internal.gdi_evidence%rowtype;
begin
  if _event_id is null or _evidence_ref is null or length(_evidence_ref) not between 1 and 160
     or _status is null or _status not in ('SPOOL_SUBMITTED','SUBMISSION_UNCERTAIN','PHYSICAL_CONFIRMED')
     or (_job_id is not null and _job_id < 1) then
    raise exception 'Bukti cetak tidak valid.' using errcode = '22023';
  end if;
  select r.status into previous_status
  from public.receipt_print_requests r join b25_receipt_internal.gdi_request_terminal b on b.print_request_id = r.id
  where r.id = _print_request_id and b.terminal_id = _terminal_id for update of r;
  if not found then raise exception 'Binding bukti cetak ditolak.' using errcode = '42501'; end if;
  select * into old_event from b25_receipt_internal.gdi_evidence where event_id = _event_id;
  if found then
    if (old_event.print_request_id, old_event.terminal_id, old_event.job_id, old_event.status, old_event.confirmed_by, old_event.evidence_ref)
       is distinct from (_print_request_id, _terminal_id, _job_id, _status, _confirmed_by, _evidence_ref) then
      raise exception 'Replay bukti cetak tidak cocok.' using errcode = '22023';
    end if;
    return;
  end if;
  if _status = 'PHYSICAL_CONFIRMED' then
    if _confirmed_by is null or not coalesce(public.has_role(_confirmed_by, 'owner'),false) or _job_id is null
       or previous_status <> 'SPOOL_SUBMITTED'
       or not exists (
         select 1 from b25_receipt_internal.gdi_evidence
         where print_request_id = _print_request_id and job_id = _job_id and terminal_id=_terminal_id and status='SPOOL_SUBMITTED'
       ) then raise exception 'Konfirmasi fisik tidak berwenang atau tanpa bukti job.' using errcode = '42501'; end if;
  elsif _confirmed_by is not null or previous_status <> 'REQUESTED'
        or (_status = 'SPOOL_SUBMITTED' and _job_id is null) then
    raise exception 'Transisi bukti spooler ditolak.' using errcode = '22023';
  end if;
  insert into b25_receipt_internal.gdi_evidence
    (event_id,print_request_id,terminal_id,job_id,status,confirmed_by,evidence_ref)
    values (_event_id,_print_request_id,_terminal_id,_job_id,_status,_confirmed_by,_evidence_ref);
  update public.receipt_print_requests
  set status = _status, physical_confirmed_at = case when _status = 'PHYSICAL_CONFIRMED' then clock_timestamp() end
  where id = _print_request_id;
end;
$$;

revoke all on function public.request_receipt_print(uuid, uuid) from public, anon;
revoke all on function public.record_receipt_print_result(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.prepare_receipt_gdi(uuid, uuid, text) from public, anon;
revoke all on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.request_receipt_print(uuid, uuid) to authenticated;
grant execute on function public.record_receipt_print_result(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.prepare_receipt_gdi(uuid, uuid, text) to authenticated;
grant execute on function public.record_receipt_gdi_evidence(uuid, uuid, text, integer, text, uuid, text) to service_role;

create function public.confirm_pos58_owner_evidence(
  _print_request_id uuid, _spool_event_id uuid, _confirmation_id uuid, _owner_id uuid
) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  spool b25_receipt_internal.gdi_evidence%rowtype;
begin
  if not coalesce(public.has_role(_owner_id,'owner'),false) then
    raise exception 'Hanya Owner dapat mengonfirmasi hasil fisik.' using errcode='42501';
  end if;
  select * into spool from b25_receipt_internal.gdi_evidence
    where event_id=_spool_event_id and print_request_id=_print_request_id
      and status='SPOOL_SUBMITTED' and job_id is not null;
  if not found then raise exception 'Bukti spooler terverifikasi belum tersedia.' using errcode='42501'; end if;
  perform public.record_receipt_gdi_evidence(_confirmation_id, _print_request_id,
    spool.terminal_id, spool.job_id, 'PHYSICAL_CONFIRMED', _owner_id,
    'owner-confirmed:' || spool.event_id::text);
end;
$$;
revoke all on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid) to service_role;

create function public.list_pos58_pending_owner_confirmation(
  _owner_id uuid, _limit integer default 25
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare result jsonb;
begin
  if _owner_id is null or not coalesce(public.has_role(_owner_id, 'owner'), false) then
    raise exception 'Hanya Owner dapat membaca daftar konfirmasi cetak.' using errcode = '42501';
  end if;
  if _limit is null or _limit not between 1 and 50 then
    raise exception 'Batas daftar audit tidak valid.' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(to_jsonb(q) order by q.observed_at desc, q.print_request_id), '[]'::jsonb)
  into result
  from (
    select
      r.id as print_request_id,
      e.event_id as spool_event_id,
      pr.receipt_snapshot ->> 'registration_number' as transaction_number,
      r.print_no,
      coalesce(pr.receipt_snapshot #>> '{current_payment,method}', '') as payment_method,
      coalesce((pr.receipt_snapshot #>> '{current_payment,amount}')::numeric, 0) as payment_amount,
      e.job_id,
      e.terminal_id,
      e.recorded_at as observed_at,
      r.status
    from public.receipt_print_requests r
    join public.payment_receipts pr on pr.id = r.receipt_id
    join b25_receipt_internal.gdi_request_terminal t on t.print_request_id = r.id
    join lateral (
      select ev.event_id, ev.job_id, ev.terminal_id, ev.recorded_at
      from b25_receipt_internal.gdi_evidence ev
      where ev.print_request_id = r.id and ev.terminal_id = t.terminal_id
        and ev.status = 'SPOOL_SUBMITTED' and ev.job_id is not null
      order by ev.recorded_at desc, ev.event_id desc
      limit 1
    ) e on true
    where r.status = 'SPOOL_SUBMITTED'
      and not exists (
        select 1 from b25_receipt_internal.gdi_evidence done
        where done.print_request_id = r.id and done.status = 'PHYSICAL_CONFIRMED'
      )
    order by e.recorded_at desc, r.id
    limit _limit
  ) q;

  return result;
end;
$$;

revoke all on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.list_pos58_pending_owner_confirmation(uuid, integer)
  to service_role;

$b25_src_29$,chr(13)||chr(10),chr(10));
  IF encode(sha256(convert_to(source_sql,'UTF8')),'hex') <> '98aaeeac0f36397ab6baa9f7319729c59fba38aaad68fb745697aa5e2a042794' THEN RAISE EXCEPTION 'B25 SQL bytes mismatch 0029_pos58_live_compatibility'; END IF;
  FOREACH part IN ARRAY string_to_array(source_sql,'--> statement-breakpoint') LOOP
    IF length(btrim(part))>0 THEN EXECUTE part; END IF;
  END LOOP;
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('98aaeeac0f36397ab6baa9f7319729c59fba38aaad68fb745697aa5e2a042794',1797255240000);

  IF EXISTS (
    WITH expected(created_at,hash) AS (VALUES
    (1790567917357::bigint,'54479684359fc2c082e4303047d23c57a7d579700e9e72797871c1a6acdb0e07'::text),
    (1790567949052::bigint,'7558a91335e452adb0f0e563cda527b60c14b10c1ec4c04df1df6866395bccf2'::text),
    (1790568063938::bigint,'21fdb20d95838df6dc543df0cae28c96c99d2ae1f858878a37a9149d2892e889'::text),
    (1790568140953::bigint,'20ea512337b56f86b2b41faceeb4903c459b37ffdb7dcfb17564a6780b792d50'::text),
    (1790568174308::bigint,'57f488dbe36a1c4949c721ee7beb23668c2b4a9f92b8c232d771ac8bf4cffd5d'::text),
    (1790899725065::bigint,'801c51c75bcccdca6546451004324161d90c7f55947e37ed8261cbb931ddc540'::text),
    (1792769178207::bigint,'52f30ee3129c780ae3925c32a8adc99de7ff0ab73c4661fd9f0d772ae51646f3'::text),
    (1792791432980::bigint,'5cd28b2c4d0a1b3ecd674cbaa82b8957934c14cdb86ab6f8022bf37aed773a43'::text),
    (1792791812094::bigint,'249336cc9abf43c63427c68c7529536e7fa2e1c2713914895f508f52b576eb26'::text),
    (1794767080280::bigint,'07ae5f56766dba5632c30b3dabb51b6aa8a5fc163e46a6beed18e78d03e39080'::text),
    (1794768425689::bigint,'44fd43ae8a49374ffb8800b980a2a0323cdcdcc7b1d7d73a07ecd57561baea19'::text),
    (1794770420387::bigint,'09b3f61b455cabd4e88793a4d4924d87e304be7f69c31e5daaa294cded3eb38c'::text),
    (1796219676566::bigint,'0832f5160b17169f96e6d96580a9dd512a9fa4db6b29cb05e2298fb735e9c38e'::text),
    (1796233393863::bigint,'e149b649836debcf8a3ac42b2904a83920cb89173175fb8b5c3849f8fa7fa94f'::text),
    (1796233728475::bigint,'0afeb9e9d7384de30c93e24f5d254f2be99fc65a9fc75d7f893f2cfb309512d0'::text),
    (1796234064055::bigint,'3a37071416e0eda36f0981742e709f9e08343fd6ac81a19a926b131f553d498a'::text),
    (1796235900000::bigint,'5a9eca867b17b31bc5209126a73e30f487bbbf4d5a5d1c2acbf8fbd1d29946c9'::text),
    (1796246100000::bigint,'2e9369eeaf7931083d9f251315b1168d12d1ade07927d78349591a7f16e01888'::text),
    (1796558400000::bigint,'9fa868831d7b3af5023849bc3762209f7b1348834567e97ac81f8eae4e352187'::text),
    (1796562000000::bigint,'57d3d040bbdfa0c9577231935816f9e590b77b18208e6f517f6c9870190e1e84'::text),
    (1796565600000::bigint,'4d1daef5fdc65e042711b65bac162bf8ce8ebc26bb573ae11f1874eea7bc4ee7'::text),
    (1796688000000::bigint,'639a0d0e35cae81e05400d0ca9e1b84d6234166fcad12cd42270647520bb9cac'::text),
    (1796707694176::bigint,'9667b9c32d0d922b3e7112632e55af68a4d1d01bafd9acf14c46a341e64e4c64'::text),
    (1797243600000::bigint,'dfc0386e2d01f930847d4544b3fecaa2bb0088b6a709893cb61c7b85e67d5124'::text),
    (1797251400000::bigint,'df6efeddf92b115ff47ac8e3a5fbc95b8873bd8694c54ee24da97ed170fcdc93'::text),
    (1797255000000::bigint,'5dec833acb086fb84c89b86a4a9ece9057070d62883ffdcb25494d3cfd1805b1'::text),
    (1797255060000::bigint,'24b26381c91b289ba237e183d862e8e4d7b3b37d5d0f395801c81adf67dc7b16'::text),
    (1797255120000::bigint,'dd7e6b7a4a9cd71c01bc2821814bcf45e3c2d17061b16faabca373bd8171d97b'::text),
    (1797255180000::bigint,'b60261f37306dda50039e32868dcabeabf69df3274cf681d908a3a26619f43ac'::text),
    (1797255240000::bigint,'98aaeeac0f36397ab6baa9f7319729c59fba38aaad68fb745697aa5e2a042794'::text)
    ),
    actual AS (SELECT created_at,hash FROM drizzle.__drizzle_migrations),
    diff AS ((SELECT * FROM expected EXCEPT ALL SELECT * FROM actual) UNION ALL (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected))
    SELECT 1 FROM diff
  ) THEN RAISE EXCEPTION 'B25 journal mismatch: STOP'; END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.read_payment_confirmation_refunds(uuid)')) IS DISTINCT FROM '23ab59e05e6222a1df0057d90a25e6da' THEN RAISE EXCEPTION 'B25 final receipt RPC mismatch'; END IF;
  IF (SELECT count(*) FROM public.hk_linen_policy_config WHERE NOT enforce_ready)<>1 OR EXISTS(SELECT 1 FROM public.hk_linen_policy_config WHERE enforce_ready) THEN RAISE EXCEPTION 'B25 linen gate not OFF'; END IF;
  IF (SELECT count(*) FROM b25_limited_walkin.config WHERE NOT enabled)<>1 OR EXISTS(SELECT 1 FROM b25_limited_walkin.config WHERE enabled) THEN RAISE EXCEPTION 'B25 walkin gate not OFF'; END IF;
  RAISE NOTICE 'B25 SQL 0023-0029 and exact journal 30/30 complete';
END;
$b25_atomic_activation$;
