export type WelcomeStatus = 'disabled' | 'not_applicable' | 'accepted' | 'not_sent' | 'failed';
type Send = (userId: string, email: string) => Promise<{ sent: boolean }>;
export async function maybeSendWelcome(input: { userId: string; email: string; wasActive: boolean; isActive: boolean }, enabled: boolean, send: Send): Promise<WelcomeStatus> {
  if (!enabled) return 'disabled';
  if (input.wasActive || !input.isActive || !input.email) return 'not_applicable';
  try { return (await send(input.userId, input.email)).sent ? 'accepted' : 'not_sent'; }
  catch { return 'failed'; } // Never log recipient, token, password or provider response.
}
export async function notifyEmployeeWelcome(input: Parameters<typeof maybeSendWelcome>[0]): Promise<WelcomeStatus> {
  return maybeSendWelcome(input, process.env['B25_WELCOME_EMAIL_ENABLED'] === 'true', async (userId, email) => {
    const { sendTemplateEmail } = await import('./send-email');
    return sendTemplateEmail('employee-welcome', email, { idempotencyKey: 'b25-employee-welcome:' + userId, replyTo: 'hello@baturaden25.com', essential: true });
  });
}
