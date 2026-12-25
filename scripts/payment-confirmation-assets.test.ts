import { test, expect } from 'bun:test';
import { createPaymentConfirmationAssetLoader, isConfirmationFontFile } from '../src/lib/payment-confirmation-assets';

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
  expect(a.fontBytes!.regular[0]).toBe('f-regular'.length);
  await load();
  expect(calls).toHaveLength(7);
});

test('one missing official webfont falls back safely and retries premium fonts on the next download', async () => {
  let attempts = 0;
  const load = createPaymentConfirmationAssetLoader('logo', urls, async (url) => {
    if (url === 'f-regular' && ++attempts === 1) throw new Error('Font PDF tidak tersedia.');
    return new Uint8Array([url.length]);
  });
  const first = await load();
  expect(first.logoPng).toBeInstanceOf(Uint8Array);
  expect(first.fontBytes).toBeUndefined(); // PDF + PDF-derived JPG must remain downloadable.
  const second = await load();
  expect(second.fontBytes!.regular[0]).toBe('f-regular'.length);
  expect(attempts).toBe(2);
  expect(await load()).toBe(second); // Cache complete premium assets only.
});

test('missing official logo still blocks unbranded proof, and is retried after recovery', async () => {
  let fail = true;
  const load = createPaymentConfirmationAssetLoader('logo', urls, async (url) => {
    if (url === 'logo' && fail) throw new Error('Logo resmi PDF tidak tersedia.');
    return new Uint8Array([url.length]);
  });
  await expect(load()).rejects.toThrow('Logo resmi PDF');
  fail = false;
  expect((await load()).logoPng[0]).toBe(4);
});

test('HTML fallback with status 200 is not a font; valid project TTF is recognized', () => {
  const { readFileSync } = require('node:fs');
  const data = new Uint8Array(readFileSync('public/fonts/pdf/roboto-latin-400-normal.ttf'));
  expect(isConfirmationFontFile(data)).toBe(true);
  expect(isConfirmationFontFile(new TextEncoder().encode('<!doctype html><html><body>SPA fallback</body></html>'))).toBe(false);
  expect(isConfirmationFontFile(new Uint8Array())).toBe(false);
  const hook = readFileSync('src/lib/use-payment-confirmation.ts', 'utf8') as string;
  // PDF is the sole operational payment-proof format; optional font fallback remains.
  expect(hook.match(/generatePaymentConfirmationPdf\(\{ \.\.\.data, guestRequest \}, logoPng, fontBytes, forceSummary\)/g)).toHaveLength(1);
  expect(hook).not.toContain("import('./payment-confirmation-jpg')");
  expect(hook).toContain('revalidatePaymentConfirmation(data, supabase)');
});

test('A5 guest and stay-time supplements also have safe font fallback without bypassing ledger validation', () => {
  const { readFileSync } = require('node:fs');
  for (const path of ['src/lib/extra-guest-mini-pdf.ts', 'src/lib/stay-time-mini-pdf.ts']) {
    const src = readFileSync(path, 'utf8') as string;
    const master = readFileSync('src/lib/payment-proof-master-a5.ts','utf8') as string;
    expect(src).toContain('generateMasterSupplementPdf(document,');
    expect(master).toContain('StandardFonts.Helvetica');
    expect(master).toContain('StandardFonts.HelveticaBold');
    expect(src).toContain('loadPaymentConfirmation(input.transactionId, supabase)');
    expect(src).toContain('revalidatePaymentConfirmation');
  }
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

test('official Daily & Weekly logo pinned by exact public Git blob and all proof types include business email',()=>{
  const {readFileSync}=require('node:fs');
  const {createHash}=require('node:crypto');
  const png=readFileSync('public/assets/email/b25-daily-weekly.png');
  expect(createHash('sha1').update('blob '+png.length+String.fromCharCode(0)).update(png).digest('hex')).toBe('19fad2e474a0c947e8ff1e0d6ffa234cfe824375');
  const full=readFileSync('src/lib/payment-confirmation-pdf.ts','utf8');
  expect(full).toContain("CONFIRMATION_LOGO = '/assets/email/b25-daily-weekly.png'");
  expect(full).toContain("CONFIRMATION_EMAIL = 'hello@baturaden25.com'");
  for(const path of ['src/lib/extra-guest-mini-pdf.ts','src/lib/stay-time-mini-pdf.ts','src/lib/payment-history-proof.ts']) {
    const source=readFileSync(path,'utf8');
    expect(source.includes('CONFIRMATION_EMAIL') || (source.includes('generateMasterSupplementPdf') && readFileSync('src/lib/payment-proof-master-a5.ts','utf8').includes('hello@baturaden25.com'))).toBe(true);
  }
});

test('Owner-approved white paper, neutral ink, logo accent and separate feedback contacts',()=>{
  const {readFileSync}=require('node:fs');
  const main=readFileSync('src/lib/payment-confirmation-pdf.ts','utf8');
  expect(main).toContain("CONFIRMATION_WHATSAPP_LABEL = 'Reservasi & Informasi'");
  expect(main).toContain("CONFIRMATION_FEEDBACK_LABEL = 'Kritik & Saran'");
  expect(main).not.toContain('rgb(0.985, 0.99, 1)');
  for(const path of ['src/lib/extra-guest-mini-pdf.ts','src/lib/stay-time-mini-pdf.ts','src/lib/payment-history-proof.ts']){
    const source=readFileSync(path,'utf8');
    const renderer = source.includes('generateMasterSupplementPdf') ? readFileSync('src/lib/payment-proof-master-a5.ts','utf8') : source;
    expect(renderer.includes('CONFIRMATION_WHATSAPP_LABEL')||renderer.includes('Reservasi & Informasi')).toBe(true);
    expect(renderer.includes('CONFIRMATION_FEEDBACK_LABEL')||renderer.includes('Kritik & Saran')).toBe(true);
    expect(source).not.toContain('rgb(0.995, 0.985, 0.96)');
  }
});

test('All PDF renderers retain the exact official logo proportions; approved A5 logo is smaller',()=>{
 const {readFileSync}=require('node:fs');
 const main=readFileSync('src/lib/payment-confirmation-pdf.ts','utf8');
 expect(main).toContain('CONFIRMATION_LOGO_HEIGHT = 58');
 expect(main).toContain('confirmationLogoSize(logo)');
 const master=readFileSync('src/lib/payment-proof-master-a5.ts','utf8');
 expect(master).toContain('lh*logo.width/logo.height');
 for(const path of ['src/lib/extra-guest-mini-pdf.ts','src/lib/stay-time-mini-pdf.ts','src/lib/room-transfer-mini-pdf.ts'])expect(readFileSync(path,'utf8')).toContain('generateMasterSupplementPdf');
 expect(readFileSync('src/lib/payment-history-proof.ts','utf8')).toMatch(/confirmationLogoSize\((image|logo)\)/);
});

test('optional Lato failure preserves six official fonts and retries only through asset loader',async()=>{
 let fail=true;
 const load=createPaymentConfirmationAssetLoader('logo',{...urls,termsItalic:'terms-i',termsBoldItalic:'terms-b'},async url=>{
  if(url==='terms-i'&&fail)throw Error('optional missing');return new Uint8Array([url.length]);
 });
 const first=await load();expect(first.fontBytes?.regular).toBeInstanceOf(Uint8Array);expect(first.fontBytes?.termsItalic).toBeUndefined();
 fail=false;const second=await load();expect(second.fontBytes?.termsItalic).toBeInstanceOf(Uint8Array);expect(await load()).toBe(second);
});
