-- B25 | audited LIVE migration-history repair, no operational DML.
-- Applies ONLY after independent source-code/function hash validation.
-- 0016 and 0017 are already installed LIVE and verified byte-equivalent in
-- canonical PostgreSQL definitions; this records their native Drizzle history.
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '15s';
DO $$
DECLARE
  migration_count integer;
  last_id integer;
  last_when bigint;
  last_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('b25-drizzle-history-reconciliation-2026-12-06',0));
  SELECT count(*),max(id),max(created_at)
    INTO migration_count,last_id,last_when FROM drizzle.__drizzle_migrations;
  SELECT hash INTO last_hash FROM drizzle.__drizzle_migrations
    ORDER BY created_at DESC LIMIT 1;
  IF migration_count<>16 OR last_id<>16 OR last_when<>1796234064055 OR
      last_hash<>'3a37071416e0eda36f0981742e709f9e08343fd6ac81a19a926b131f553d498a'
  THEN RAISE EXCEPTION 'LIVE Drizzle history changed; reconciliation aborted'; END IF;

  -- All three functions from 0016 match canonical definitions after
  -- rollback-only application of the migration in staging.
  IF md5(pg_get_functiondef('public.close_finance_cash_session_allocated(uuid,text,text,numeric,numeric,uuid)'::regprocedure))
       <> '5996b34b12943ec6d752fe1afddad378'
    OR md5(pg_get_functiondef('public.read_visible_finance_deposit_totals_v2()'::regprocedure))
       <> '7ffb30742dd43fcacbdc8584684de1e6'
    OR md5(pg_get_functiondef('public.decide_finance_deposit(uuid,text,text)'::regprocedure))
       <> '722fee61df40e8cc78df2e4bbde71264'
  THEN RAISE EXCEPTION '0016 function definition drift; abort'; END IF;

  -- Both functions and the aliases access-control objects from 0017 match.
  IF md5(pg_get_functiondef('public.rename_finance_expense_option(uuid,text,text)'::regprocedure))
       <> '61bb1871af3659ed4e299bf97c3f73df'
    OR md5(pg_get_functiondef('reservation_offer_private.resolve_guest(text,text,text)'::regprocedure))
       <> 'fe7671eb82cbe5c6d6ee2103c2483779'
    OR NOT (SELECT relrowsecurity FROM pg_class
      WHERE oid='public.finance_expense_option_aliases'::regclass)
    OR (SELECT count(*) FROM pg_indexes
      WHERE schemaname='public' AND tablename='finance_expense_option_aliases'
        AND indexname IN ('finance_expense_alias_kind_name_unique',
        'finance_expense_alias_option_idx')) <> 2
    OR NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public'
      AND tablename='finance_expense_option_aliases'
      AND policyname='finance_expense_alias_read')
    OR has_table_privilege('anon','public.finance_expense_option_aliases','SELECT')
    OR NOT has_table_privilege('authenticated','public.finance_expense_option_aliases','SELECT')
  THEN RAISE EXCEPTION '0017 schema/function/permission drift; abort'; END IF;

  IF to_regclass('public.stay_time_actions') IS NOT NULL
    OR to_regprocedure('public.quote_stay_time_action(uuid,text,uuid)') IS NOT NULL
    OR to_regprocedure('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)') IS NOT NULL
    OR md5(pg_get_functiondef('public.check_out_transaction(uuid)'::regprocedure))
      <> 'bd8555f5a5760e0bcea36b42136134ab'
  THEN RAISE EXCEPTION '0018 prerequisites have changed; abort'; END IF;
END $$;

-- SHA-256 hashes of EXACT current SQL files, created_at from _journal.json.
-- No SQL from 0016/0017 is rerun. No business data is changed.
INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES
 ('5a9eca867b17b31bc5209126a73e30f487bbbf4d5a5d1c2acbf8fbd1d29946c9',1796235900000),
 ('2e9369eeaf7931083d9f251315b1168d12d1ade07927d78349591a7f16e01888',1796246100000);
DO $$
DECLARE n integer; last_when bigint;
BEGIN
 SELECT count(*),max(created_at) INTO n,last_when FROM drizzle.__drizzle_migrations;
 IF n<>18 OR last_when<>1796246100000 THEN
  RAISE EXCEPTION 'Post-reconciliation row count or timestamp unexpected'; END IF;
END $$;
COMMIT;