/** Web Push device enrollment: never includes VAPID private key or admin key.
 * Server remains opt-in and disabled until the Owner's Cloud release gate.
 */
import { supabase } from '@/integrations/supabase/client';

type PushTable = {
  upsert: (payload: unknown, options: { onConflict: string }) =>
    PromiseLike<{ error: { message: string } | null }>;
  delete: () => { eq: (field: string, value: string) => {
    eq: (field: string, value: string) => PromiseLike<{ error: { message: string } | null }>;
  } };
};
function table(): PushTable {
  // Supabase generated types will include b25_push_subscriptions after the
  // approved migration; do not edit generated types prematurely.
  return (supabase.from as unknown as (name: string) => PushTable)('b25_push_subscriptions');
}
export function locallyEnrolledForPush(userId: string): boolean {
  try { return window.localStorage.getItem('b25-push-enrolled:' + userId) === 'yes'; }
  catch { return false; }
}
function rememberEnrollment(userId: string, enabled: boolean) {
  try {
    if (enabled) window.localStorage.setItem('b25-push-enrolled:' + userId, 'yes');
    else window.localStorage.removeItem('b25-push-enrolled:' + userId);
  } catch { /* PWA remains functional without local storage. */ }
}
function publicKeyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const normalized = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = window.atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  return Uint8Array.from(binary, x => x.charCodeAt(0));
}

export type PushEnrollment =
  | { active: true; message: string }
  | { active: false; message: string };

export async function registerWebPushForCurrentUser(): Promise<PushEnrollment> {
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('PushManager' in window))
    return { active: false, message: 'Perangkat atau browser ini belum mendukung Web Push.' };
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { active: false, message: 'Silakan masuk ke akun karyawan terlebih dahulu.' };
  // GET exposes only the public VAPID key. Backend never ships private keys.
  const { data: config, error: configError } = await supabase.functions.invoke('b25-notifications', {
    method: 'GET',
  });
  if (configError || !config?.enabled || !config?.publicKey)
    return { active: false, message: 'Izin perangkat aktif, tetapi Push Server belum diaktifkan Owner.' };
  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKeyBytes(config.publicKey),
    });
    const values = subscription.toJSON();
    if (!values.endpoint || !values.keys?.['p256dh'] || !values.keys?.['auth'])
      throw new Error('Kunci perangkat tidak lengkap');
    const result = await table().upsert({
      user_id: user.id,
      endpoint: values.endpoint,
      p256dh: values.keys['p256dh'],
      auth_secret: values.keys['auth'],
      device_label: navigator.userAgent.slice(0, 120),
      enabled: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' });
    if (result.error) throw new Error(result.error.message);
    rememberEnrollment(user.id, true);
    return { active: true, message: 'Perangkat terdaftar untuk notifikasi ketika PWA tertutup.' };
  } catch (reason) {
    return { active: false, message: 'Web Push belum terdaftar: ' +
      (reason instanceof Error ? reason.message : 'Coba lagi setelah aktivasi server.') };
  }
}

/** Clear one shared-device push endpoint BEFORE account sign-out. Keep closing
 * snapshots and notification records untouched. Other user devices stay active.
 */
export async function unregisterWebPushBeforeSignOut(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    // Never block logout waiting indefinitely for a worker that failed to install.
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) return;
    const current = await registration.pushManager?.getSubscription();
    if (!current) return;
    const deleted = await table().delete().eq('user_id', user.id).eq('endpoint', current.endpoint);
    if (deleted.error) return; // Never silently unsubscribe while server still holds endpoint.
    await current.unsubscribe();
    rememberEnrollment(user.id, false);
  } catch {
    // Log out is still allowed; backend filters active employee membership.
  }
}
