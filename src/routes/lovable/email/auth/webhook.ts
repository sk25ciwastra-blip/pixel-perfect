import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/lovable/email/auth/webhook')({
  server: { handlers: { POST: async ({ request }) => {
    if (process.env['B25_AUTH_EMAIL_ENABLED'] !== 'true') return Response.json({ error: 'Not enabled' }, { status: 503 });
    if (!process.env['LOVABLE_API_KEY']) return Response.json({ error: 'Server configuration error' }, { status: 503 });
    // SDK validates the signed request and deduplicates provider retry deliveries.
    const { createB25AuthEmailHandler } = await import('@/lib/email-templates/b25-auth-handler.server');
    return createB25AuthEmailHandler()(request);
  } } },
});
