import { test, expect } from 'bun:test';
import { createPaymentConfirmationAssetLoader } from '../src/lib/payment-confirmation-assets';

const urls = {
  serif: 'f-serif', regular: 'f-regular', medium: 'f-medium',
  bold: 'f-bold', italic: 'f-italic', script: 'f-script',
};

test('public logo and six fonts load concurrently once and can be reused by PDF and JPG', async () => {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    await Promise.resolve();
    return new Uint8Array([url.length, 42]);
  };
  const load = createPaymentConfirmationAssetLoader('logo', urls, fetcher);
  const [a,b,c] = await Promise.all([load(), load(), load()]);
  expect(calls.sort()).toEqual(['logo', ...Object.values(urls)].sort());
  expect(a).toBe(b);
  expect(b).toBe(c);
  expect(a.logoPng[0]).toBe(4);
  expect(a.fontBytes.regular[0]).toBe('f-regular'.length);
  await load();
  expect(calls).toHaveLength(7);
});

test('failed asset fetch invalidates only asset promise so the next click can retry safely', async () => {
  let attempts = 0;
  const load = createPaymentConfirmationAssetLoader('logo', urls, async (url) => {
    if (url === 'f-regular' && ++attempts === 1) throw new Error('Font PDF tidak tersedia.');
    return new Uint8Array([url.length]);
  });
  await expect(load()).rejects.toThrow('Font PDF');
  expect((await load()).fontBytes.regular[0]).toBe('f-regular'.length);
  expect(attempts).toBe(2);
});

test('financial data are not arguments or members of the shared asset cache', () => {
  const source = require('node:fs').readFileSync('src/lib/payment-confirmation-assets.ts', 'utf8');
  expect(source).not.toContain('transactionId');
  expect(source).not.toContain('ledgerRevision');
  expect(source).not.toContain('guest.phone');
});

test('Detail Transaksi prewarms only public PDF assets for permitted operators', () => {
  const source = require('node:fs').readFileSync('src/components/detail-transaksi.tsx', 'utf8') as string;
  expect(source).toContain('if (restricted || viewOnly || !konfirmasi.pdfAvailable || !transaction) return;');
  expect(source).toContain("import('@/lib/payment-confirmation-assets')");
  expect(source).toContain('loadConfirmationPdfAssets()');
  // Preload must never request ledger, guest or transaction data.
  const warmBlock = source.slice(source.indexOf('// Warm only public logo/font assets'),
    source.indexOf('  if (!transaction) {', source.indexOf('// Warm only public logo/font assets')));
  expect(warmBlock).not.toContain('loadPaymentConfirmation');
  expect(warmBlock).not.toContain('supabase');
});

test('authorized financial snapshot reads overlap but retain final ledger/actor checks', () => {
  const source = require('node:fs').readFileSync('src/lib/payment-confirmation-data.ts', 'utf8') as string;
  expect(source).toContain('const [initialRefunds, t] = await Promise.all([');
  expect(source).toContain('const [latest, finalAccess, finalRefunds] = await Promise.all([');
  expect(source).toContain('initialRefunds.revision !== finalRefunds.revision');
  expect(source).toContain('access.userId !== finalAccess.userId');
  expect(source).toContain('initialRefunds.paymentCount !== finalRefunds.paymentCount');
});
