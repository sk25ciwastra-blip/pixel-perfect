import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';

const spoolEvidence = z.object({
  event_id: z.string().uuid(),
  print_request_id: z.string().uuid(),
  terminal_id: z.string().length(44).regex(/^[A-Za-z0-9+/]{43}=$/),
  job_id: z.number().int().min(1).max(2147483647).nullable(),
  status: z.enum(['SPOOL_SUBMITTED', 'SUBMISSION_UNCERTAIN']),
  observed_at_ms: z.number().int(),
}).strict().refine(event => event.status === 'SUBMISSION_UNCERTAIN' || event.job_id !== null);

/** Internal only. Accepts an enrolled terminal key, never one from the request. */
export function verifyPos58SpoolEvidence(
  signed: { payload: string; signature: string },
  terminal: { id: string; publicKeyPem: string },
  now = Date.now(),
) {
  if (signed.payload.length > 2048 || signed.signature.length > 1024) throw new Error('Bukti spooler terlalu besar.');
  const bytes = Buffer.from(signed.payload, 'base64');
  const signature = Buffer.from(signed.signature, 'base64');
  const key = createPublicKey(terminal.publicKeyPem);
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 ||
      !verify('RSA-SHA256', bytes, key, signature)) throw new Error('Tanda tangan bukti spooler tidak valid.');
  const evidence = spoolEvidence.parse(JSON.parse(bytes.toString('utf8')));
  if (evidence.terminal_id !== terminal.id || Math.abs(evidence.observed_at_ms - now) > 300_000) {
    throw new Error('Terminal atau waktu bukti spooler tidak valid.');
  }
  return {
    _event_id: evidence.event_id,
    _print_request_id: evidence.print_request_id,
    _terminal_id: evidence.terminal_id,
    _job_id: evidence.job_id,
    _status: evidence.status,
    _confirmed_by: null,
    _evidence_ref: `terminal-event:${evidence.event_id}`,
  };
}

type EvidenceArgs = ReturnType<typeof verifyPos58SpoolEvidence>;

export async function recordVerifiedPos58SpoolEvidence(
  signed: Parameters<typeof verifyPos58SpoolEvidence>[0],
  terminal: Parameters<typeof verifyPos58SpoolEvidence>[1],
  serverRpc: (name: 'record_receipt_gdi_evidence', args: EvidenceArgs) => PromiseLike<{ error: unknown }>,
) {
  const evidence = verifyPos58SpoolEvidence(signed, terminal);
  const { error } = await serverRpc('record_receipt_gdi_evidence', evidence);
  if (error) throw new Error('Bukti spooler belum dapat dicatat. Jangan kirim ulang cetakan.');
}
