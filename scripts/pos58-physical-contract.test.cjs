const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, randomUUID, sign, verify } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}, globals = {}) {
  const code = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const compiled = ts.transpileModule(code.replaceAll('import.meta.env', '__env'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = { exports: {}, Buffer, require(name) {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    return require(name);
  }, ...globals };
  vm.runInNewContext(compiled, context);
  return context.exports;
}

const signature = load('src/lib/pos58-official-package.server.ts');
const previewKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const printKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const previewPem = previewKeys.privateKey.export({ type: 'pkcs8', format: 'pem' });
const printPem = printKeys.privateKey.export({ type: 'pkcs8', format: 'pem' });
const terminal = Buffer.alloc(32, 7).toString('base64');
const fixture = {
  receipt_id: randomUUID(), payment_id: randomUUID(), actor_id: randomUUID(),
  transaction_number: 'BTRDTRX-TEST-001', print_request_id: randomUUID(), print_no: 2,
  receipt_snapshot: {
    registration_number: 'REG-TEST-001', payment_reference: 'PAY-TEST-001',
    transaction_type: 'WALK_IN',
    room: { number: '09', type: 'Standard' }, package: 'Paket 2 Jam',
    actual_check_in: '2026-12-05T14:00:00+07:00',
    estimated_check_out: '2026-12-05T16:00:00+07:00',
    current_payment: { method: 'Cash', amount: 80000, kind: 'PAYMENT', created_at: '2026-12-05T14:00:00+07:00' },
    payment_history: [],
    total_bill: 80000, total_paid: 80000, outstanding_balance: 0,
    payment_status: 'PAID IN FULL',
  },
};

function unpack(contents) {
  const [prefix, body, signatureBytes] = contents.split('.');
  return { prefix, raw: Buffer.from(body, 'base64'), signatureBytes: Buffer.from(signatureBytes, 'base64'),
    payload: JSON.parse(Buffer.from(body, 'base64').toString('utf8')) };
}

test('physical and preview use distinct signed payload schema and independent keys', () => {
  const preview = unpack(signature.signPos58OfficialPreview(fixture, terminal, previewPem, 0));
  const physical = unpack(signature.signPos58OfficialPhysical(fixture, terminal, printPem, 0));
  assert.equal(preview.prefix, 'B25POS58O1');
  assert.equal(physical.prefix, 'B25POS58P1');
  assert.equal(preview.payload.schema, 'pos58-official-preview-v1');
  assert.equal(physical.payload.schema, 'pos58-official-print-v1');
  for (const key of ['payment_id', 'receipt_id', 'actor_id', 'print_request_id', 'transaction_number', 'print_no']) {
    assert.equal(physical.payload[key], fixture[key]);
  }
  assert.equal(physical.payload.current_payment.amount, 80000);
  assert.equal(physical.payload.expires_at_ms, 300000);
  assert(verify('RSA-SHA256', physical.raw, printKeys.publicKey, physical.signatureBytes));
  assert(!verify('RSA-SHA256', physical.raw, previewKeys.publicKey, physical.signatureBytes));
  assert(verify('RSA-SHA256', preview.raw, previewKeys.publicKey, preview.signatureBytes));
  assert(!verify('RSA-SHA256', preview.raw, printKeys.publicKey, preview.signatureBytes));
});

test('physical server adapter fails closed until all Owner, origin and terminal gates are enabled', async () => {
  const handlers = [];
  const chainFactory = () => {
    const chain = { middleware() { return this; }, validator(v) { this.validatorSchema = v; return this; },
      handler(fn) { handlers.push(fn); return fn; } };
    return chain;
  };
  const origin = 'http://127.0.0.1:4179';
  let currentOrigin = origin;
  const env = { POS58_OFFICIAL_PHYSICAL_ORIGIN: origin,
    POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM: printPem,
    POS58_OFFICIAL_PHYSICAL_BINDINGS: JSON.stringify({ [fixture.actor_id]: terminal }) };
  load('src/lib/pos58-official.functions.ts', {
    '@tanstack/react-start': { createServerFn: chainFactory },
    '@tanstack/react-start/server': { getRequest: () => ({ url: currentOrigin }) },
    '@/integrations/supabase/auth-middleware': { requireSupabaseAuth: {} },
    './pos58-official-package.server': { signPos58OfficialPhysical: signature.signPos58OfficialPhysical },
  }, { process: { env }, URL });
  const physical = handlers.at(-1);
  let count = 0;
  const data = { paymentId: fixture.payment_id, requestKey: randomUUID() };
  const context = { userId: fixture.actor_id, supabase: { async rpc(name, args) {
    assert.equal(name, 'prepare_receipt_gdi');
    assert.equal(args._terminal_id, terminal);
    count++;
    return { data: fixture, error: null };
  } } };
  await assert.rejects(physical({ data, context }), /belum diaktifkan/);
  env.POS58_OFFICIAL_PHYSICAL_ENABLED = 'true';
  await assert.rejects(physical({ data, context }), /belum diaktifkan/);
  env.POS58_OFFICIAL_PHYSICAL_OWNER_APPROVED = 'true';
  await assert.rejects(physical({ data, context }), /belum diaktifkan/);
  env.POS58_OFFICIAL_RPC_REVIEWED = 'true';
  currentOrigin = 'https://other.invalid';
  await assert.rejects(physical({ data, context }), /belum diaktifkan/);
  currentOrigin = origin;
  await assert.rejects(physical({ data, context: { ...context, userId: randomUUID() } }), /belum terdaftar/);
  assert.equal(count, 0);
  const first = await physical({ data, context });
  const signed = unpack(first.contents);
  assert.equal(signed.prefix, 'B25POS58P1');
  assert.equal(signed.payload.print_request_id, fixture.print_request_id);
  assert.equal(count, 1);
});

test('browser physical handoff writes separate packages and reuses idempotency after an uncertain delivery', async () => {
  const contents = [];
  const keys = new Map();
  const store = { getItem: name => keys.get(name), setItem: (name, value) => keys.set(name, value) };
  const download = load('src/lib/pos58-official-download.ts', {
    './pos58-official.functions': { async downloadPos58OfficialPhysical({ data }) {
      return { contents: 'signed-physical-' + data.paymentId + '-' + data.requestKey };
    } },
  }, { sessionStorage: store, crypto: { randomUUID }, window: {} });
  const folder = {
    async getFileHandle(name) {
      return { async createWritable() {
        return { async write(payload) { contents.push({ name, payload }); }, async close() {}, async abort() {} };
      } };
    },
  };
  const ids = [randomUUID(), randomUUID()];
  await download.openPos58OfficialPrint(ids, folder);
  assert.equal(contents.length, 2);
  assert(contents.every(value => value.name.startsWith('baturaden-struk-resmi-')));
  const firstKey = download.pos58PhysicalRequestKey(ids[0], store);
  assert.equal(download.pos58PhysicalRequestKey(ids[0], store), firstKey);
  assert.notEqual(download.pos58RequestKey(ids[0], store), firstKey);
  await assert.rejects(download.openPos58OfficialPrint([ids[0], ids[0]], folder), /berbeda/);
});

test('Windows accepts a physical package only with its distinct pinned key, without printing', {
  skip: process.platform !== 'win32',
}, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'b25-pos58-physical-verify-'));
  const scriptDir = path.join(folder, 'scripts');
  fs.mkdirSync(scriptDir);
  const script = path.join(scriptDir, 'pos58-print-companion.ps1');
  fs.copyFileSync(path.join(__dirname, '..', 'scripts/pos58-print-companion.ps1'), script);
  const run = (...args) => execFileSync('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const jwk = key => key.export({ format: 'jwk' });
  const keyFile = (name, key) => {
    const data = jwk(key);
    fs.writeFileSync(path.join(scriptDir, name), JSON.stringify({
      modulus: Buffer.from(data.n, 'base64url').toString('base64'),
      exponent: Buffer.from(data.e, 'base64url').toString('base64'),
    }));
  };
  try {
    const id = run('-ShowTerminalId').trim();
    const physical = signature.signPos58OfficialPhysical(fixture, id, printPem);
    const preview = signature.signPos58OfficialPreview(fixture, id, previewPem);
    const file = path.join(folder, 'receipt.pos58');
    fs.writeFileSync(file, physical);
    assert.throws(() => run('-PackagePath', file, '-VerifyPackageOnly'), /Kunci paket belum dipasang/);
    keyFile('pos58-official-print-public-key.json', printKeys.publicKey);
    assert.match(run('-PackagePath', file, '-VerifyPackageOnly'), /PASS: paket bertanda tangan valid/);
    assert.throws(() => run('-PackagePath', file, '-VerifyPackageOnly', '-PrintOnce',
      '-EnableOfficialPhysicalPrint'), /tidak boleh digabung/);
    fs.writeFileSync(file, preview);
    assert.throws(() => run('-PackagePath', file, '-VerifyPackageOnly'), /Kunci paket belum dipasang/);
    keyFile('pos58-official-preview-public-key.json', previewKeys.publicKey);
    assert.match(run('-PackagePath', file, '-VerifyPackageOnly'), /PASS: paket bertanda tangan valid/);
    const [tag, body, sig] = physical.split('.');
    const altered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64')), total_paid: 99999 }));
    fs.writeFileSync(file, tag + '.' + altered.toString('base64') + '.' + sig);
    assert.throws(() => run('-PackagePath', file, '-VerifyPackageOnly'), /Tanda tangan/);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});


test('physical GDI document and spool observer use identical request-bound names; actual receipt is not preview', () => {
  const renderer = fs.readFileSync(path.join(__dirname, '..', 'scripts/pos58-gdi-demo.ps1'), 'utf8');
  const observer = fs.readFileSync(path.join(__dirname, '..', 'scripts/pos58-spool-evidence.ps1'), 'utf8');
  assert.match(renderer, /document\.DocumentName = officialPreview && printOnce \? "B25 STRUK RESMI GDI"/);
  assert.match(renderer, /document\.DocumentName \+= " " \+ requestId\.ToString\("D"\)/);
  assert.ok(observer.includes("$name = 'B25 STRUK RESMI GDI ' + $RequestId.ToString('D')"));
  assert.ok(observer.includes('Where-Object DocumentName -ceq $name'));
  assert.ok(renderer.includes('RenderReceipt(logoPath, details, copyLabel, officialPreview, officialPreview && printOnce)'));
  assert.ok(renderer.includes('physicalPrint ? "BUKTI PEMBAYARAN" : officialPreview ? "PRATINJAU - BELUM DICETAK" : "DEMO - STRUK UJI"'));
  assert.ok(renderer.includes('physicalPrint ? "AKHIR STRUK" : officialPreview ? "AKHIR PRATINJAU" : "AKHIR DEMO"'));
  assert.ok(renderer.includes('const int bottomPadding = 48;'));
  assert.ok(renderer.includes('new PaperSize("DEMO 58 mm", 228, height)'));
  assert.ok(renderer.includes('VerifyMedia(dc, "Preflight", targetHeight, receipt)'));
});
