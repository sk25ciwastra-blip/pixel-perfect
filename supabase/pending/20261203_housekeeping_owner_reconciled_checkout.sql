-- Hotfix: Housekeeping can associate an Owner-reconciled checkout.
-- Baturaden 25 Homestay, 2026-12-03. The checkout status/amounts/history
-- were already settled; this patch ONLY broadens the accepted evidence action.
-- SAFE REQUIREMENTS:
--   * Keep the exact prior function text except four action comparisons.
--   * Retain existing auth/ownership, history/job uniqueness and time guards.
--   * Do NOT alter any room, checkout, payment, Closing or HK row.
--   * Abort on unexpected source drift. No accidental reapplication.
BEGIN;

DO $b25_hotfix$
DECLARE
  prior_definition text;
  prior_source text;
  next_definition text;
  old_predicate constant text := 'l.action = ''check_out''';
  new_predicate constant text := 'l.action IN (''check_out'', ''check_out_owner_reconciled'')';
  occurrences integer;
  function_oid oid;
BEGIN
  function_oid := to_regprocedure('public.resolve_housekeeping_transaction(uuid)');
  IF function_oid IS NULL THEN
    RAISE EXCEPTION 'HK HOTFIX ABORT: expected resolve_housekeeping_transaction(uuid) missing';
  END IF;

  SELECT pg_get_functiondef(p.oid), p.prosrc
  INTO prior_definition, prior_source
  FROM pg_proc p WHERE p.oid = function_oid;
  IF md5(prior_source) <> 'f37cd4c2c30d3cb43dd82586f2218451' THEN
    RAISE EXCEPTION 'HK HOTFIX ABORT: function source drift, reconcile manually';
  END IF;

  occurrences := (length(prior_definition) -
    length(replace(prior_definition, old_predicate, '')))
    / length(old_predicate);
  IF occurrences <> 4 THEN
    RAISE EXCEPTION 'HK HOTFIX ABORT: expected 4 checkout evidence predicates, got %', occurrences;
  END IF;

  next_definition := replace(prior_definition, old_predicate, new_predicate);
  EXECUTE next_definition;

  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = function_oid)
    = md5(prior_source) THEN
    RAISE EXCEPTION 'HK HOTFIX ABORT: function definition unchanged';
  END IF;

  IF (length(pg_get_functiondef(function_oid)) -
      length(replace(pg_get_functiondef(function_oid), new_predicate, '')))
     / length(new_predicate) <> 4 THEN
    RAISE EXCEPTION 'HK HOTFIX ABORT: new predicates not present four times';
  END IF;
END
$b25_hotfix$;

COMMIT;
