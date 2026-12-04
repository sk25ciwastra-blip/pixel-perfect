import { createPrivateKey, randomUUID, sign } from 'node:crypto';

// Only the isolated DEMO issuer calls this fixture. Browser inputs never supply
// receipt fields, payment IDs, amounts or print numbering.
export function signPos58Demo(terminalId: string, privateKeyPem: string, now = Date.now()) {
  if (terminalId.length !== 44 || !/^[A-Za-z0-9+/]{43}=$/.test(terminalId)) {
    throw new Error('ID terminal tidak valid.');
  }
  const key = createPrivateKey(privateKeyPem);
  const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
  if (key.asymmetricKeyType !== 'rsa' || bits < 2048 || bits > 4096 ||
      key.asymmetricKeyDetails?.publicExponent !== 65537n) {
    throw new Error('Kunci penandatangan DEMO tidak valid.');
  }
  const requestId = randomUUID();
  const snapshot = {
    schema: 'pos58-web-demo-v1',
    terminal_id: terminalId,
    print_request_id: requestId,
    payment_id: randomUUID(),
    print_no: 1,
    reference: 'DEMO-001',
    room: '09',
    room_type: 'Standard',
    package_name: '2 Jam',
    check_in: '04/12/2026 14:00',
    check_out: '04/12/2026 16:00',
    amount: 80_000,
    paid: 80_000,
    expires_at_ms: now + 30 * 60 * 1000,
  };
  const bytes = Buffer.from(JSON.stringify(snapshot), 'utf8');
  const signature = sign('RSA-SHA256', bytes, key);
  return {
    requestId,
    contents: `B25POS58S1.${bytes.toString('base64')}.${signature.toString('base64')}`,
  };
}
