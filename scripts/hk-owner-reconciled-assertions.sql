-- Disposable PostgreSQL test. No LIVE changes or user data.
-- Fixture defines exact pre-hotfix function, then the pending hotfix is applied.
BEGIN;
INSERT INTO public.transactions(id,room_id,status,checked_out_at) VALUES
('6f1cf6ce-8c07-46b9-9811-c13241433265','118d68b5-790c-40db-b10d-ebe7baba5ffd','check_out','2026-12-02 17:00+00'),
('f97f39e7-7a47-44b3-998e-2b89ba3e341f','118d68b5-790c-40db-b10d-ebe7baba5ffd','check_out','2026-12-02 02:53:43+00');
INSERT INTO public.activity_logs(id,entity_id,action,created_at) VALUES
('02213ac6-9abd-48cc-9edb-e5bfb9991d90','6f1cf6ce-8c07-46b9-9811-c13241433265','check_out_owner_reconciled','2026-12-02 21:49:55+00'),
('fa32a41a-1958-49e3-91b6-a876993a2c1c','f97f39e7-7a47-44b3-998e-2b89ba3e341f','check_out','2026-12-02 02:53:43+00');
INSERT INTO public.housekeeping_history(room_id,transaction_id,created_at) VALUES
('118d68b5-790c-40db-b10d-ebe7baba5ffd','f97f39e7-7a47-44b3-998e-2b89ba3e341f','2026-12-02 02:54:50+00');

DO $assert$
DECLARE candidate uuid;
BEGIN
  candidate := public.resolve_housekeeping_transaction('118d68b5-790c-40db-b10d-ebe7baba5ffd');
  IF candidate <> '6f1cf6ce-8c07-46b9-9811-c13241433265'::uuid OR candidate IS NULL THEN
    RAISE EXCEPTION 'FAIL: Owner reconciled checkout WAWA was not resolved';
  END IF;
END
$assert$;

-- A transaction with a prior Housekeeping job cannot generate a second job.
INSERT INTO public.housekeeping_jobs(transaction_id)
VALUES('6f1cf6ce-8c07-46b9-9811-c13241433265');
DO $assert$
BEGIN
  BEGIN
    PERFORM public.resolve_housekeeping_transaction('118d68b5-790c-40db-b10d-ebe7baba5ffd');
    RAISE EXCEPTION 'FAIL: duplicate job was allowed';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Transaksi checkout untuk pekerjaan Housekeeping tidak dapat dipastikan%'
      THEN RAISE; END IF;
  END;
END
$assert$;
DELETE FROM public.housekeeping_jobs
WHERE transaction_id='6f1cf6ce-8c07-46b9-9811-c13241433265';

-- Ambiguous evidence still cannot pick an arbitrary checkout.
INSERT INTO public.transactions(id,room_id,status,checked_out_at)
VALUES('77777777-7777-4777-8777-777777777777',
       '118d68b5-790c-40db-b10d-ebe7baba5ffd','check_out',
       '2026-12-02 20:00+00');
INSERT INTO public.activity_logs(id,entity_id,action,created_at)
VALUES('88888888-8888-4888-8888-888888888888',
       '77777777-7777-4777-8777-777777777777','check_out_owner_reconciled',
       '2026-12-02 22:00+00');
DO $assert$
BEGIN
  BEGIN
    PERFORM public.resolve_housekeeping_transaction('118d68b5-790c-40db-b10d-ebe7baba5ffd');
    RAISE EXCEPTION 'FAIL: ambiguous checkouts were accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Lebih dari satu transaksi checkout belum terhubung ke Housekeeping%'
      THEN RAISE; END IF;
  END;
END
$assert$;

-- Structural verification: only valid evidence action changed.
DO $assert$
DECLARE def text;
BEGIN
  def := pg_get_functiondef('public.resolve_housekeeping_transaction(uuid)'::regprocedure);
  IF (length(def)-length(replace(def,
       'l.action IN (''check_out'', ''check_out_owner_reconciled'')','')))
       /length('l.action IN (''check_out'', ''check_out_owner_reconciled'')') <> 4
    THEN RAISE EXCEPTION 'FAIL: expected four guarded evidence checks'; END IF;
END
$assert$;
ROLLBACK;
