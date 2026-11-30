// Baturaden 25 Homestay — background Web Push (STAGED, NOT DEPLOYED).
// Supabase schedule every minute calls POST with CRON_SECRET, never through
// a browser. GET returns only the VAPID public key for an authenticated PWA.
// Financial data is never included in the OS notification body.
import { createClient } from 'npm:@supabase/supabase-js@2.117.2';
import webpush from 'npm:web-push@3.6.7';

type Job = {
  id: number; event_key: string; kind: string; title: string; route: string;
  audience: string[]; transaction_id: string | null; scheduled_for: string | null;
};
type Subscription = {
  id: string; user_id: string; endpoint: string;
  p256dh: string; auth_secret: string;
};

const url = Deno.env.get('SUPABASE_URL') ?? '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const cronSecret = Deno.env.get('B25_NOTIFICATION_CRON_SECRET') ?? '';
const vapidPublic = Deno.env.get('B25_VAPID_PUBLIC_KEY') ?? '';
const vapidPrivate = Deno.env.get('B25_VAPID_PRIVATE_KEY') ?? '';
const vapidSubject = Deno.env.get('B25_VAPID_SUBJECT') ?? '';
const enabled = Deno.env.get('B25_PUSH_ENABLED') === 'true';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};
const result = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const client = () => createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function sameInstant(a: string | null | undefined, b: string | null): boolean {
  return Boolean(a && b && Number.isFinite(Date.parse(a)) && Date.parse(a) === Date.parse(b));
}
function recipients(roles: { user_id: string; role: string }[], employees: {
  user_id: string; position: string; active: boolean; deleted_at: string | null;
}[], audience: string[]) {
  const permitted = new Set<string>();
  for (const role of roles) {
    if (role.role === 'owner' && audience.includes('owner')) permitted.add(role.user_id);
    if (role.role !== 'employee') continue;
    const employee = employees.find(x => x.user_id === role.user_id && x.active && !x.deleted_at);
    if (employee && audience.includes(employee.position)) permitted.add(role.user_id);
  }
  return [...permitted];
}
async function stillRelevant(db: ReturnType<typeof client>, job: Job): Promise<boolean> {
  if (!['booking30','time_end','grace_end'].includes(job.kind)) return true;
  if (!job.transaction_id || !job.scheduled_for) return false;
  const { data: trx, error } = await db.from('transactions')
    .select('status,scheduled_check_in,ends_at,checked_out_at,started_at,demo_archived_at')
    .eq('id', job.transaction_id).maybeSingle();
  if (error || !trx || trx.checked_out_at || trx.demo_archived_at) return false;
  const now = Date.now();
  const target = Date.parse(job.scheduled_for);
  if (job.kind === 'booking30') {
    return trx.status === 'booking' && !trx.started_at
      && sameInstant(trx.scheduled_check_in, job.scheduled_for)
      && now >= target - 30 * 60_000 && now < target;
  }
  if (trx.status !== 'check_in' || !sameInstant(trx.ends_at, job.scheduled_for)) return false;
  return job.kind === 'time_end'
    ? now >= target && now < target + 15 * 60_000
    : now >= target + 15 * 60_000 && now < target + 30 * 60_000;
}
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method === 'GET') {
    return result(200, {
      enabled: enabled && !!vapidPublic && !!vapidPrivate && !!vapidSubject,
      publicKey: enabled ? vapidPublic : '',
    });
  }
  if (request.method !== 'POST') return result(405, { error: 'Method not allowed' });
  if (!cronSecret || request.headers.get('Authorization') !== 'Bearer ' + cronSecret)
    return result(401, { error: 'Unauthorized scheduler' });
  if (!enabled || !url || !key || !vapidPublic || !vapidPrivate || !vapidSubject)
    return result(503, { error: 'Push server not configured; no jobs processed' });
  try {
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
    const db = client();
    const reminder = await db.rpc('b25_enqueue_notification_reminders');
    if (reminder.error) throw reminder.error;
    const claimed = await db.rpc('b25_claim_notification_jobs', { _batch_size: 25 });
    if (claimed.error) throw claimed.error;
    const jobs = (claimed.data || []) as Job[];
    if (!jobs.length) return result(200, { processed: 0 });
    const [roles, employees] = await Promise.all([
      db.from('user_roles').select('user_id,role'),
      db.from('employees').select('user_id,position,active,deleted_at'),
    ]);
    if (roles.error || employees.error) throw roles.error || employees.error;
    let processed = 0, failed = 0;
    for (const job of jobs) {
      if (!await stillRelevant(db, job)) {
        const skip = await db.from('b25_notification_jobs')
          .update({ sent_at: new Date().toISOString() }).eq('id', job.id);
        if (skip.error) failed++; else processed++;
        continue;
      }
      const ids = recipients(roles.data || [], employees.data || [], job.audience);
      if (!ids.length) {
        const done = await db.from('b25_notification_jobs').update({ sent_at: new Date().toISOString() }).eq('id', job.id);
        if (done.error) failed++; else processed++;
        continue;
      }
      const subs = await db.from('b25_push_subscriptions')
        .select('id,user_id,endpoint,p256dh,auth_secret')
        .eq('enabled', true).in('user_id', ids);
      if (subs.error) { failed++; continue; }
      const already = await db.from('b25_notification_deliveries')
        .select('subscription_id').eq('job_id', job.id);
      if (already.error) { failed++; continue; }
      const sent = new Set((already.data || []).map(row => row.subscription_id));
      let retry = false;
      for (const subscription of (subs.data || []) as Subscription[]) {
        if (sent.has(subscription.id)) continue;
        try {
          await webpush.sendNotification({
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret },
          }, JSON.stringify({
            id: job.event_key,
            title: job.title,
            url: job.route,
          }), { TTL: 120, urgency: job.kind.includes('end') ? 'high' : 'normal' });
          const delivery = await db.from('b25_notification_deliveries')
            .upsert({ job_id: job.id, subscription_id: subscription.id }, { onConflict: 'job_id,subscription_id' });
          if (delivery.error) retry = true;
        } catch (cause) {
          const http = (cause as { statusCode?: number }).statusCode;
          if (http === 404 || http === 410) {
            await db.from('b25_push_subscriptions').delete().eq('id', subscription.id);
          } else {
            retry = true;
            console.error('B25 push endpoint failed', { job: job.id, status: http ?? 0 });
          }
        }
      }
      if (retry) { failed++; continue; }
      const done = await db.from('b25_notification_jobs').update({ sent_at: new Date().toISOString() }).eq('id', job.id);
      if (done.error) failed++; else processed++;
    }
    return result(200, { processed, failed });
  } catch (error) {
    console.error('B25 notifications dispatch failed', String(error));
    return result(500, { error: 'Dispatcher failed, retry scheduled' });
  }
});
