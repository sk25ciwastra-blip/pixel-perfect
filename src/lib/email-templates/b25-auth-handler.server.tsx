import { createAuthEmailHandler } from '@lovable.dev/email-js';
import { AUTH_COPY, AuthLinkEmail, ReauthenticationEmail } from './b25-auth';

// Intentionally not registered as an active webhook. The platform must bind
// this signed handler to the existing Lovable Cloud auth email integration.
// No browser invocation or unsigned fallback.
export function createB25AuthEmailHandler() {
  const apiKey = process.env['LOVABLE_API_KEY'];
  if (!apiKey || process.env['B25_AUTH_EMAIL_ENABLED'] !== 'true') throw new Error('Custom auth email is not enabled');
  return createAuthEmailHandler({
    apiKey,
    from: { name: 'Baturaden 25 Management', address: 'noreply@notify.baturaden25.com' },
    replyTo: { name: 'Baturaden 25 Homestay', address: 'hello@baturaden25.com' },
    ...(process.env['LOVABLE_SEND_URL'] ? { sendUrl: process.env['LOVABLE_SEND_URL'] } : {}),
    emails: {
      signup: { subject: AUTH_COPY.signup.title, render: data => <AuthLinkEmail action="signup" url={data.url} /> },
      invite: { subject: AUTH_COPY.invite.title, render: data => <AuthLinkEmail action="invite" url={data.url} /> },
      magiclink: { subject: AUTH_COPY.magiclink.title, render: data => <AuthLinkEmail action="magiclink" url={data.url} /> },
      recovery: { subject: AUTH_COPY.recovery.title, render: data => <AuthLinkEmail action="recovery" url={data.url} /> },
      email_change: { subject: AUTH_COPY.email_change.title, render: data => <AuthLinkEmail action="email_change" url={data.url} /> },
      reauthentication: { subject: 'Kode Verifikasi Akun', render: data => <ReauthenticationEmail token={data.token ?? ''} /> },
    },
  });
}
