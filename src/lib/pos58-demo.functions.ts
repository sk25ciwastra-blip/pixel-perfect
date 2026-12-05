import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const downloadPos58Demo = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ terminalId: z.string().length(44).regex(/^[A-Za-z0-9+/]{43}=$/) }).strict())
  .handler(async ({ data, context }) => {
    const expectedOrigin = process.env['POS58_DEMO_ORIGIN'];
    const actualOrigin = new URL(getRequest().url).origin;
    const allowed = (process.env['POS58_DEMO_TERMINALS'] ?? '').split(',').map(value => value.trim());
    const signingKey = process.env['POS58_DEMO_PRIVATE_KEY_PEM'];
    if (process.env['POS58_DEMO_ENABLED'] !== 'true' || !expectedOrigin ||
        actualOrigin !== expectedOrigin || !allowed.includes(data.terminalId) || !signingKey) {
      throw new Error('Paket DEMO belum tersedia untuk terminal ini.');
    }
    const { data: owner, error } = await context.supabase.rpc('has_role', {
      _user_id: context.userId,
      _role: 'owner',
    });
    if (error || owner !== true) throw new Error('Hanya Owner dapat menyiapkan paket DEMO.');
    const { signPos58Demo } = await import('./pos58-demo-package.server');
    return signPos58Demo(data.terminalId, signingKey);
  });
