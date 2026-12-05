import { z } from 'zod';
import { verifyPos58SpoolEvidence } from './pos58-spool-evidence.server';

export function pos58AuditAllowed(request: Request) {
  return process.env['POS58_AUDIT_ENABLED'] === 'true' &&
    new URL(request.url).origin === process.env['POS58_AUDIT_ORIGIN'];
}

const envelope = z.object({
  terminal_id: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  payload: z.string().max(2048),
  signature: z.string().max(1024),
}).strict();

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Body required');
  const buffer = new Uint8Array(4096);
  let offset = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (offset + chunk.value.length > buffer.length) {
      await reader.cancel();
      throw new Error('Body exceeds limit');
    }
    buffer.set(chunk.value, offset);
    offset += chunk.value.length;
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, offset)));
}

export async function handlePos58Audit(request: Request) {
  if (!pos58AuditAllowed(request)) return new Response(null, { status: 404 });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') {
    return new Response(null, { status: 415 });
  }
  let evidence: ReturnType<typeof verifyPos58SpoolEvidence>;
  try {
    const body = envelope.parse(await readBody(request));
    const keys = JSON.parse(process.env['POS58_AUDIT_TERMINAL_PUBLIC_KEYS'] ?? '{}') as Record<string, string>;
    const publicKeyPem = Object.hasOwn(keys, body.terminal_id) ? keys[body.terminal_id] : undefined;
    if (typeof publicKeyPem !== 'string') return new Response(null, { status: 403 });
    evidence = verifyPos58SpoolEvidence(body, { id: body.terminal_id, publicKeyPem });
  } catch {
    return new Response(null, { status: 400 });
  }
  const { supabaseAdmin } = await import('../integrations/supabase/client.server');
  const client = supabaseAdmin as unknown as {
    rpc(name: 'record_receipt_gdi_evidence', args: typeof evidence): Promise<{ error: unknown }>;
  };
  const { error } = await client.rpc('record_receipt_gdi_evidence', evidence);
  return new Response(null, { status: error ? 409 : 204 });
}
