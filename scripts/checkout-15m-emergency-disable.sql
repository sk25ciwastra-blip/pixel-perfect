-- B25 emergency release rollback: disable the new mandatory late Checkout
-- guard without removing any Overtime/Extend payments or their audit events.
-- Reversible; LIVE transactions, receipts and closing snapshots remain untouched.
BEGIN;
SET LOCAL lock_timeout='4s';
UPDATE public.stay_checkout_release_guard
 SET enabled=false, activated_at=NULL WHERE only_row=true AND enabled;
COMMIT;