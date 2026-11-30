// Source-only release gate: does NOT connect to or mutate Cloud.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const sql=readFileSync(new URL('../supabase/pending/20261130_b25_pwa_push_notifications_RELEASE_GATE.sql',import.meta.url),'utf8');
const edge=readFileSync(new URL('../supabase/functions/b25-notifications/index.ts',import.meta.url),'utf8');
const client=readFileSync(new URL('../src/lib/notifikasi-web-push.ts',import.meta.url),'utf8');
const config=readFileSync(new URL('../supabase/config.toml',import.meta.url),'utf8');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
const docs=readFileSync(new URL('../DOKUMEN_PROYEK/NOTIFIKASI_PWA_PUSH_RELEASE_GATE_20261130.md',import.meta.url),'utf8');
const preflight=readFileSync(new URL('./notifikasi-push-schema-preflight.READ_ONLY.sql',import.meta.url),'utf8');
for(const part of [
 'create table if not exists public.b25_push_subscriptions',
 'create table if not exists public.b25_notification_jobs',
 'create table if not exists public.b25_notification_deliveries',
 'alter table public.b25_push_subscriptions enable row level security',
 'alter table public.b25_notification_jobs enable row level security',
 'alter table public.b25_notification_deliveries enable row level security',
 'user_id = (select auth.uid())',
 'from anon, authenticated',
 'on conflict (event_key) do nothing',
 'when others then',
 "TG_TABLE_NAME = 'payments'",
 "charge_kind in ('extend','overtime')",
 "'paid-charge:'||new.charge_event_id",
 "TG_TABLE_NAME = 'finance_cash_sessions'",
 "TG_TABLE_NAME = 'finance_session_allocations'",
 "'DIBAWA'",
 "'SETOR'",
 "TG_TABLE_NAME = 'finance_deposits'",
 "TG_TABLE_NAME = 'finance_drawer_handoffs'",
 'b25_enqueue_notification_reminders',
 'b25_claim_notification_jobs',
 'for update skip locked',
 'grant execute on function public.b25_claim_notification_jobs(integer) to service_role',
]) assert.ok(sql.toLowerCase().includes(part.toLowerCase()),'SQL gate missing: '+part);
for(const part of [
 "Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')",
 "Deno.env.get('B25_NOTIFICATION_CRON_SECRET')",
 "Deno.env.get('B25_VAPID_PRIVATE_KEY')",
 "Deno.env.get('B25_PUSH_ENABLED') === 'true'",
 "request.headers.get('Authorization') !== 'Bearer ' + cronSecret",
 "await stillRelevant(db, job)",
 "trx.checked_out_at",
 "employee && audience.includes(employee.position)",
 "db.from('b25_notification_deliveries')",
 'webpush.sendNotification(',
]) assert.ok(edge.includes(part),'Dispatcher gate missing: '+part);
assert.ok(config.includes('[functions.b25-notifications]')&&config.includes('verify_jwt = false'));
assert.ok(client.includes('registerWebPushForCurrentUser')&&client.includes('unregisterWebPushBeforeSignOut'));
assert.ok(client.includes("onConflict: 'endpoint'")&&client.includes("user_id: user.id"));
assert.ok(!client.includes('SERVICE_ROLE_KEY')&&!client.includes('VAPID_PRIVATE_KEY'));
assert.ok(sw.includes('ALLOWED_NOTICE_PATHS')&&sw.includes('event.notification.close()'));

// Staging parity/readiness: migration must fail before DDL if critical LIVE
// fields are missing, rather than installing broken event triggers.
assert.ok(sql.includes("B25 PUSH BLOCKED: schema LIVE parity is missing"));
const readonlyQuery=preflight.slice(preflight.indexOf('WITH required'));
assert.ok(readonlyQuery.startsWith('WITH required'));
assert.ok(!/\b(ALTER|INSERT|UPDATE|DELETE|CREATE|DROP|GRANT|TRUNCATE)\b/i.test(readonlyQuery),
  'Read-only parity preflight must never mutate Cloud');
const requiredColumns=[...preflight.matchAll(/\('public', '[^']+', '[^']+'\)/g)].map(x=>x[0]);
assert.ok(requiredColumns.length >= 20);
for(const item of requiredColumns) assert.ok(sql.includes(item),
  'Pending migration must verify every required schema field: ' + item);
assert.ok(sql.includes("('public', 'transactions', 'demo_archived_at')"));
assert.ok(sql.includes("('public', 'employees', 'deleted_at')"));
assert.ok(sql.includes("grant select, delete on public.b25_push_subscriptions to service_role"));
assert.ok(sql.includes("new.status = 'DITERIMA'"), 'Use exact LIVE approved deposit status');
assert.ok(sql.includes("new.status in ('DITOLAK', 'BELUM_DITERIMA')"));
assert.ok(!sql.includes("lower(new.status) in ('confirmed','diterima','accepted')"),
  'Do not use invented deposit statuses');
// Check all 4 quoted bodies have intact delimiters. A previous draft had
// "end $;" which passed string-only contract tests but is invalid PL/pgSQL.
assert.equal((sql.match(/as \$\$/g) || []).length, 4);
assert.equal((sql.match(/\$\$;/g) || []).length, 4);
assert.ok(!sql.includes('end $;'), 'No broken dollar-quote close in SQL');
assert.ok(docs.includes('BELUM AKTIF')&&docs.includes('approval Owner'));
console.log('PASS staged push release gate: RLS, roles, server secrets, idempotency, expiry, no financial rollback');
