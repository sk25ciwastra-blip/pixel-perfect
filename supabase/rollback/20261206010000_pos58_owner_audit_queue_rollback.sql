-- Removes ONLY the Owner audit-list RPC added by PR #303. STAGING ONLY.
-- Does not touch receipts, payments, evidence, or terminal registration.
begin;
set local lock_timeout = '5s';
drop function if exists public.list_pos58_pending_owner_confirmation(uuid, integer);
commit;
