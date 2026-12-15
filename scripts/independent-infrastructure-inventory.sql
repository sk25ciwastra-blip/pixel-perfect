-- Read-only inventory. Run separately on source and isolated destination.
-- Do not commit outputs containing sensitive business aggregates or any row-level data.
SELECT
  (SELECT count(*) FROM public.transactions) AS transactions,
  (SELECT count(*) FROM public.payments) AS payments,
  (SELECT count(*) FROM public.rooms) AS rooms,
  (SELECT count(*) FROM public.employees) AS employees,
  (SELECT count(*) FROM public.housekeeping_jobs) AS hk_jobs,
  (SELECT count(*) FROM auth.users) AS auth_users,
  (SELECT count(*) FROM storage.buckets) AS storage_buckets,
  (SELECT count(*) FROM storage.objects) AS storage_objects,
  (SELECT count(*) FROM drizzle.__drizzle_migrations) AS applied_migrations,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relkind='r') AS public_tables,
  (SELECT coalesce(sum(pg_total_relation_size(c.oid)),0)
     FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relkind='r') AS public_table_bytes;
-- Counts are a first checkpoint, NOT proof of row parity or backup completeness.
