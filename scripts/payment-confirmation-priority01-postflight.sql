-- Priority 01 digital proof: read-only postflight; no fake payment or receipt.
-- Native runner must have registered exact tracked migrations, never manually insert rows.
WITH expected(created_at,hash) AS (
  VALUES (1797243600000::bigint,'dfc0386e2d01f930847d4544b3fecaa2bb0088b6a709893cb61c7b85e67d5124'),
         (1797251400000::bigint,'df6efeddf92b115ff47ac8e3a5fbc95b8873bd8694c54ee24da97ed170fcdc93')
)
SELECT e.created_at, count(m.id)=1 AND coalesce(bool_and(m.hash=e.hash),false) AS exact_registered
FROM expected e LEFT JOIN drizzle.__drizzle_migrations m ON m.created_at=e.created_at GROUP BY e.created_at ORDER BY e.created_at;
SELECT count(*)=25 AS expected_ledger_count, max(created_at)=1797251400000 AS expected_last_migration FROM drizzle.__drizzle_migrations;
SELECT p.oid::regprocedure::text AS rpc,md5(p.prosrc) AS body_md5,
  p.prosecdef AND p.provolatile='s' AND pg_get_userbyid(p.proowner)='postgres'
  AND 'search_path=""'=ANY(p.proconfig) AS expected_security_metadata,
  has_function_privilege('authenticated',p.oid,'EXECUTE') AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  AND NOT has_function_privilege('service_role',p.oid,'EXECUTE') AS expected_execute_acl,
  position('payment_staff' in p.prosrc)>0 AND position('charge_context' in p.prosrc)>0 AS expected_projection_markers
FROM pg_proc p WHERE p.oid=to_regprocedure('public.read_payment_confirmation_refunds(uuid)');
-- Metadata alone is insufficient: compare final function hash to exact tracked 0024 source,
-- then Owner/Receptionist browser UAT using an existing transaction; no LIVE test payments.
