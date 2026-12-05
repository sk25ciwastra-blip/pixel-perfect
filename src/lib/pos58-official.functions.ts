import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

const terminalPattern = /^[A-Za-z0-9+/]{43}=$/;

export const downloadPos58OfficialPreview = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ paymentId: z.string().uuid(), requestKey: z.string().uuid() }).strict())
  .handler(async ({ data, context }) => {
    const origin = process.env['POS58_OFFICIAL_PREVIEW_ORIGIN'];
    const key = process.env['POS58_OFFICIAL_PREVIEW_PRIVATE_KEY_PEM'];
    const bindings = process.env['POS58_OFFICIAL_PREVIEW_BINDINGS'];
    if (process.env['POS58_OFFICIAL_PREVIEW_ENABLED'] !== 'true' ||
        process.env['POS58_OFFICIAL_RPC_REVIEWED'] !== 'true' ||
        !origin || new URL(getRequest().url).origin !== origin || !key || !bindings) {
      throw new Error('Jalur paket POS58 belum diizinkan.');
    }
    const paired = z.record(z.string().uuid(), z.string().length(44).regex(terminalPattern)).parse(JSON.parse(bindings));
    const terminal = Object.hasOwn(paired, context.userId) ? paired[context.userId] : undefined;
    if (!terminal) throw new Error('Terminal operator belum terdaftar.');

    // The generated client contract remains unchanged until the pending SQL is
    // reviewed and applied in staging. This adapter supplies no service role.
    const client = context.supabase as unknown as {
      rpc(name: 'prepare_receipt_gdi', args: {
        _payment_id: string; _idempotency_key: string; _terminal_id: string;
      }): Promise<{ data: unknown; error: unknown }>;
    };
    const result = await client.rpc('prepare_receipt_gdi', {
      _payment_id: data.paymentId,
      _idempotency_key: data.requestKey,
      _terminal_id: terminal,
    });
    if (result.error || !result.data || typeof result.data !== 'object') {
      throw new Error('Server belum dapat mengonfirmasi permintaan struk. Gunakan permintaan yang sama untuk cek ulang.');
    }
    const bound = result.data as Record<string, unknown>;
    if (bound['payment_id'] !== data.paymentId.toLowerCase() || bound['actor_id'] !== context.userId) {
      throw new Error('Binding pembayaran atau operator tidak cocok.');
    }
    const { signPos58OfficialPreview } = await import('./pos58-official-package.server');
    return { contents: signPos58OfficialPreview(bound, terminal, key) };
  });
