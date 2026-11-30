-- BATURADEN 25 HOMESTAY — READ ONLY push migration compatibility gate
-- Safe for both Lovable LIVE and dedicated Baturaden-25-Staging.
-- No migrations, inserts, test transactions, grants or other mutations.
WITH required(schemaname, tablename, colname) AS (
  VALUES
    ('public', 'transactions', 'id'),
    ('public', 'transactions', 'status'),
    ('public', 'transactions', 'started_at'),
    ('public', 'transactions', 'ends_at'),
    ('public', 'transactions', 'checked_out_at'),
    ('public', 'transactions', 'scheduled_check_in'),
    ('public', 'transactions', 'demo_archived_at'),
    ('public', 'employees', 'user_id'),
    ('public', 'employees', 'active'),
    ('public', 'employees', 'position'),
    ('public', 'employees', 'deleted_at'),
    ('public', 'payments', 'charge_event_id'),
    ('public', 'payments', 'idempotency_key'),
    ('public', 'finance_charge_events', 'kind'),
    ('public', 'finance_cash_sessions', 'closed_at'),
    ('public', 'finance_session_allocations', 'allocation_type'),
    ('public', 'finance_deposits', 'status'),
    ('public', 'finance_deposits', 'confirmed_at'),
    ('public', 'finance_drawer_handoffs', 'status'),
    ('public', 'housekeeping_history', 'to_status'),
    ('public', 'user_roles', 'user_id'),
    ('public', 'user_roles', 'role')
),
missing AS (
  SELECT r.tablename, r.colname
  FROM required AS r
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns AS c
    WHERE c.table_schema = r.schemaname
      AND c.table_name = r.tablename
      AND c.column_name = r.colname
  )
)
SELECT
  CASE WHEN count(*) = 0 THEN 'SCHEMA_COMPATIBLE_NOT_APPROVED'
       ELSE 'BLOCKED_SCHEMA_DRIFT' END AS notification_release_gate,
  count(*) AS missing_column_count,
  coalesce(string_agg(tablename || '.' || colname, ', ' ORDER BY tablename, colname), '') AS missing_columns
FROM missing;
