const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, randomUUID, sign, verify } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const file = path.join(__dirname, '../src/lib/pos58-official-package.server.ts');
const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const { signPos58OfficialPreview } = new Function('require', 'exports', source + '\nreturn exports;')(require, {});
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = keys.privateKey.export({ type: 'pkcs8', format: 'pem' });
const terminal = Buffer.alloc(32, 5).toString('base64');
const fixture = {
  receipt_id: randomUUID(), payment_id: randomUUID(), actor_id: randomUUID(),
  transaction_number: 'BTRDTRX-TEST-001', print_request_id: randomUUID(), print_no: 2,
  receipt_snapshot: {
    registration_number: 'REG-SYNTHETIC-001', payment_reference: 'PAY-SYNTHETIC-001',
    transaction_type: 'BOOKING', room: { number: '09', type: 'Standard' }, package: 'Paket 2 Jam',
    scheduled_check_in: '2026-12-05T14:00:00+07:00', scheduled_check_out: '2026-12-05T16:00:00+07:00',
    current_payment: { method: 'QRIS', amount: 50000, kind: 'FINAL_PAYMENT', created_at: '2026-12-05T13:00:00+07:00' },
    payment_history: [{ method: 'Cash', amount: 30000, kind: 'DEPOSIT', created_at: '2026-12-05T12:00:00+07:00' }],
    total_bill: 80000, total_paid: 80000, outstanding_balance: 0, payment_status: 'PAID IN FULL',
  },
};

function load(relative, mocks, extras) {
  const content = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
  const out = ts.transpileModule(content.replaceAll('import.meta.env', '__env'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = { exports: {}, require: name => mocks[name] ?? (name==='./year-end-pricing'?load('src/lib/year-end-pricing.ts',{},{}):name==='./receipt-payment-groups.functions'?{listReceiptPaymentGroups:async({data})=>data.paymentIds.map(id=>({anchor:id,paymentIds:[id]}))}:name==='./receipt-payment-groups.server'?{resolvePaymentReceiptGroups:async(_client,ids)=>({groups:ids.map(id=>({anchor:id,paymentIds:[id]})),rows:[]})}:require(name)), ...extras };
  vm.runInNewContext(out, context);
  return context.exports;
}

test('browser keeps the same idempotency key after remount or retry in the same tab', () => {
  const map = new Map();
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) };
  const loadClient = () => load('src/lib/pos58-official-download.ts', {}, { crypto: { randomUUID } });
  const id = randomUUID();
  const first = loadClient().pos58RequestKey(id, storage);
  assert.equal(loadClient().pos58RequestKey(id, storage), first);
  assert.notEqual(loadClient().pos58RequestKey(randomUUID(), storage), first);
});

test('button ignores a second click while pending and never falls back after an uncertain GDI request', async () => {
  const jsx = (type, props) => ({ type, props });
  let release;
  let preparations = 0;
  let popups = 0;
  const messages = [];
  const { ReceiptPrintButton } = load('src/components/receipt-actions.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useState: value => [value, next => messages.push(next)], useRef: value => ({ current: value }) },
    'lucide-react': { Printer: 'icon' },
    '@/components/ui/button': { Button: 'button' },
    '@/components/premium-confirmation': { usePremiumConfirmation: () => async () => { throw Error('Preview must not request copy confirmation'); } },
    '@/lib/feature-flags': { featureFlags: { receipt58mm: true } },
    '@/lib/receipt-print': { openReceiptPrintWindow() { popups++; } },
    '@/lib/pos58-official-download': {
      selectPos58Inbox() { return Promise.resolve({}); },
      openPos58OfficialPreview() {
        preparations++;
        return new Promise((_, reject) => { release = reject; });
      },
    },
  }, { __env: { VITE_POS58_OFFICIAL_PREVIEW_ENABLED: 'true' }, Error });
  const entry = ReceiptPrintButton({ paymentId: fixture.payment_id });
  const click = entry.type(entry.props).props.children[0].props.onClick;
  click();
  click();
  await new Promise(setImmediate);
  assert.equal(preparations, 1);
  release(Error('Status pengiriman tidak pasti.'));
  await new Promise(setImmediate);
  assert.equal(popups, 0);
  assert(messages.includes('Status pengiriman tidak pasti.'));
});

test('authenticated endpoint fails closed and accepts only the bound server snapshot', async () => {
  let validator, handler;
  const registered = [];
  const auth = {};
  const origin = 'http://127.0.0.1:4179';
  const env = {
    POS58_OFFICIAL_PREVIEW_ENABLED: 'true', POS58_OFFICIAL_PREVIEW_ORIGIN: origin,
    POS58_OFFICIAL_PREVIEW_PRIVATE_KEY_PEM: pem,
    POS58_OFFICIAL_PREVIEW_BINDINGS: JSON.stringify({ [fixture.actor_id]: terminal }),
  };
  const chain = {
    middleware(list) { assert.equal(list[0], auth); return this; },
    validator(schema) { validator = schema; return this; },
    handler(fn) { registered.push(fn); return fn; },
  };
  load('src/lib/pos58-official.functions.ts', {
    '@tanstack/react-start': { createServerFn: () => chain },
    '@tanstack/react-start/server': { getRequest: () => ({ url: origin }) },
    '@/integrations/supabase/auth-middleware': { requireSupabaseAuth: auth },
    './pos58-official-package.server': { signPos58OfficialPreview },
  }, { process: { env }, URL });
  // Physical signing is a separate endpoint added after the established preview.
  handler = registered.at(-2);
  const data = { paymentId: fixture.payment_id, requestKey: randomUUID() };
  assert.equal(validator.safeParse({ ...data, amount: 1 }).success, false);
  let calls = 0;
  let result = fixture;
  const context = { userId: fixture.actor_id, supabase: { rpc(name, args) {
    calls++;
    assert.equal(name, 'prepare_receipt_gdi');
    assert.equal(args._payment_id, data.paymentId);
    assert.equal(args._idempotency_key, data.requestKey);
    assert.equal(args._terminal_id, terminal);
    return { data: result };
  } } };
  await assert.rejects(handler({ data, context }), /belum diizinkan/);
  env.POS58_OFFICIAL_RPC_REVIEWED = 'true';
  await assert.rejects(handler({ data, context: { ...context, userId: randomUUID() } }), /belum terdaftar/);
  assert.equal(calls, 0);
  result = { ...fixture, payment_id: randomUUID() };
  await assert.rejects(handler({ data, context }), /Binding/);
  result = fixture;
  const first = await handler({ data, context });
  const retry = await handler({ data, context });
  for (const envelope of [first, retry]) {
    const parsed = JSON.parse(Buffer.from(envelope.contents.split('.')[1], 'base64'));
    assert.equal(parsed.print_request_id, fixture.print_request_id);
    assert.equal(parsed.current_payment.amount, 50000);
  }
});

test('official preview keeps authoritative IDs, ordinal, method and nominal', () => {
  const [header, body, signature] = signPos58OfficialPreview(fixture, terminal, pem, 0).split('.');
  const bytes = Buffer.from(body, 'base64');
  const payload = JSON.parse(bytes);
  assert.equal(header, 'B25POS58O1');
  for (const field of ['receipt_id', 'payment_id', 'actor_id', 'transaction_number', 'print_request_id', 'print_no']) {
    assert.equal(payload[field], fixture[field]);
  }
  assert.deepEqual(payload.current_payment, fixture.receipt_snapshot.current_payment);
  assert.deepEqual(payload.payment_history, fixture.receipt_snapshot.payment_history);
  assert.equal(payload.payment_status, 'PAID IN FULL');
  assert.equal(payload.expires_at_ms, 300000);
  assert(verify('RSA-SHA256', bytes, keys.publicKey, Buffer.from(signature, 'base64')));
  assert.throws(() => signPos58OfficialPreview({ ...fixture, amount: 1 }, terminal, pem));
  assert.throws(() => signPos58OfficialPreview({ ...fixture, print_no: 0 }, terminal, pem));
});

test('one browser action hands over two independent payment packages to the paired folder', async () => {
  const requests = [];
  const files = [];
  const storage = new Map();
  const client = load('src/lib/pos58-official-download.ts', {
    './pos58-official.functions': { async downloadPos58OfficialPreview({ data }) {
      requests.push(data);
      return { contents: 'signed-for:' + data.paymentId };
    } },
  }, { crypto: { randomUUID }, sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) } });
  const folder = { async getFileHandle(name) {
    return { async createWritable() { return {
      async write(contents) { files.push({ name, contents }); }, async close() {}, async abort() {},
    }; } };
  } };
  const ids = [fixture.payment_id, randomUUID()];
  await client.openPos58OfficialPreview(ids, folder);
  await client.openPos58OfficialPreview(ids, folder);
  assert.equal(new Set(files.map(file => file.name)).size, 2);
  assert.deepEqual(files.slice(0, 2), files.slice(2));
  assert.deepEqual(requests.slice(0, 2), requests.slice(2));
  await assert.rejects(client.openPos58OfficialPreview([ids[0], ids[0]], folder), /berbeda/);
});

test('only signed technical observations enter the server audit adapter', async () => {
  const { recordVerifiedPos58SpoolEvidence } = load('src/lib/pos58-spool-evidence.server.ts', {}, { Buffer });
  const event = { event_id: randomUUID(), print_request_id: fixture.print_request_id,
    terminal_id: terminal, job_id: 18, status: 'SPOOL_SUBMITTED', observed_at_ms: Date.now() };
  const enrolled = { id: terminal, publicKeyPem: keys.publicKey.export({ type: 'spki', format: 'pem' }) };
  function seal(value) {
    const payload = Buffer.from(JSON.stringify(value));
    return { payload: payload.toString('base64'), signature: sign('RSA-SHA256', payload, keys.privateKey).toString('base64') };
  }
  const recorded = [];
  const rpc = async (name, args) => { recorded.push({ name, args }); return { error: null }; };
  await recordVerifiedPos58SpoolEvidence(seal(event), enrolled, rpc);
  assert.equal(recorded[0].name, 'record_receipt_gdi_evidence');
  assert.equal(recorded[0].args._job_id, 18);
  assert.equal(recorded[0].args._confirmed_by, null);
  await assert.rejects(recordVerifiedPos58SpoolEvidence(seal({ ...event, status: 'PHYSICAL_CONFIRMED' }), enrolled, rpc));
  await assert.rejects(recordVerifiedPos58SpoolEvidence(seal({ ...event, observed_at_ms: Date.now() - 360000 }), enrolled, rpc), /waktu/);
  await assert.rejects(recordVerifiedPos58SpoolEvidence(seal(event), { ...enrolled, id: 'other' }, rpc), /Terminal/);
  const signed = seal(event);
  await assert.rejects(recordVerifiedPos58SpoolEvidence({ ...signed, payload: seal({ ...event, job_id: 19 }).payload }, enrolled, rpc), /Tanda tangan/);
  assert.equal(recorded.length, 1);
});

test('HTTP spool intake requires enabled origin, enrolled key and signed technical status', async () => {
  const calls = [];
  const origin = 'http://127.0.0.1:4179';
  const env = { POS58_AUDIT_ORIGIN: origin, POS58_AUDIT_TERMINAL_PUBLIC_KEYS: JSON.stringify({
    [terminal]: keys.publicKey.export({ type: 'spki', format: 'pem' }),
  }) };
  const { handlePos58Audit } = load('src/lib/pos58-audit-http.server.ts', {
    './pos58-spool-evidence.server': load('src/lib/pos58-spool-evidence.server.ts', {}, { Buffer }),
    '../integrations/supabase/client.server': { supabaseAdmin: { async rpc(name, args) {
      calls.push({ name, args });
      return { error: null };
    } } },
  }, { process: { env }, Request, Response, URL, TextDecoder });
  const request = (body, base = origin) => new Request(base + '/api/pos58/spool-evidence', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  function seal(status) {
    const payload = Buffer.from(JSON.stringify({ event_id: randomUUID(), print_request_id: fixture.print_request_id,
      terminal_id: terminal, job_id: 19, status, observed_at_ms: Date.now() }));
    return { terminal_id: terminal, payload: payload.toString('base64'),
      signature: sign('RSA-SHA256', payload, keys.privateKey).toString('base64') };
  }
  const evidence = seal('SPOOL_SUBMITTED');
  assert.equal((await handlePos58Audit(request(evidence))).status, 404);
  env.POS58_AUDIT_ENABLED = 'true';
  assert.equal((await handlePos58Audit(request(evidence, 'https://wrong.invalid'))).status, 404);
  assert.equal((await handlePos58Audit(request({ ...evidence, terminal_id: Buffer.alloc(32, 9).toString('base64') }))).status, 403);
  assert.equal((await handlePos58Audit(request(seal('PHYSICAL_CONFIRMED')))).status, 400);
  assert.equal((await handlePos58Audit(request({ ...evidence, payload: 'A'.repeat(4200) }))).status, 400);
  assert.equal((await handlePos58Audit(request(evidence))).status, 204);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args._confirmed_by, null);
});

test('Owner audit UI lists verified jobs and requires an observation before confirmation', async () => {
  const values = [];
  const refs = [];
  const calls = [];
  let stateIndex = 0;
  let refIndex = 0;
  let effectStarted = false;
  let fail = true;
  const entry = {
    print_request_id: fixture.print_request_id,
    spool_event_id: randomUUID(),
    transaction_number: 'BTRDTRX-TEST-001',
    print_no: 2,
    payment_method: 'QRIS',
    payment_amount: 50000,
    job_id: 18,
    terminal_id: terminal,
    observed_at: '2026-12-05T04:01:02+00:00',
    status: 'SPOOL_SUBMITTED',
  };
  const jsx = (type, props) => ({ type, props });
  const { Pos58OwnerConfirmation } = load('src/components/pos58-owner-confirmation.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useState(initial) {
        const i = stateIndex++;
        if (!(i in values)) values[i] = initial;
        return [values[i], next => { values[i] = typeof next === 'function' ? next(values[i]) : next; }];
      },
      useRef(initial) {
        const i = refIndex++;
        return refs[i] ??= { current: initial };
      },
      useEffect(effect) {
        if (!effectStarted) { effectStarted = true; queueMicrotask(effect); }
      },
    },
    '@/components/ui/button': { Button: 'Button' },
    '@/lib/pos58-official.functions': {
      async listPos58PendingOwnerConfirmation({ data }) {
        assert.equal(data.limit, 25);
        return { items: [entry] };
      },
      async confirmPos58Physical({ data }) {
        calls.push(data);
        if (fail) throw Error('Uncertain');
      },
    },
  }, { crypto: { randomUUID } });
  const render = () => {
    stateIndex = 0;
    refIndex = 0;
    return Pos58OwnerConfirmation();
  };
  const walk = (item, predicate) => {
    if (Array.isArray(item)) return item.flatMap(child => walk(child, predicate));
    if (!item || typeof item !== 'object') return [];
    return [...(predicate(item) ? [item] : []), ...walk(item.props?.children, predicate)];
  };
  render();
  await new Promise(setImmediate);
  let node = render();
  assert.equal(walk(node, e => e.type === 'input').length, 1);
  assert.equal(walk(node, e => e.type === 'Input').length, 0);
  let submit = walk(node, e => e.type === 'Button' && e.props.children === 'Konfirmasi hasil fisik')[0];
  assert.equal(submit.props.disabled, true);

  walk(node, e => e.type === 'input')[0].props.onChange({ target: { checked: true } });
  node = render();
  submit = walk(node, e => e.type === 'Button' && e.props.children === 'Konfirmasi hasil fisik')[0];
  assert.equal(submit.props.disabled, false);
  submit.props.onClick();
  submit.props.onClick();
  await new Promise(setImmediate);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].printRequestId, entry.print_request_id);
  assert.equal(calls[0].spoolEventId, entry.spool_event_id);
  assert.equal(walk(render(), e => e.props?.role === 'alert').length, 1);

  fail = false;
  walk(render(), e => e.type === 'Button' && e.props.children === 'Konfirmasi hasil fisik')[0].props.onClick();
  await new Promise(setImmediate);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].confirmationId, calls[0].confirmationId);
  node = render();
  assert(walk(node, e => e.props?.role === 'status').length >= 1);
  assert.equal(walk(node, e => e.type === 'input').length, 0);
});

test('Owner queue endpoint refuses unauthorized access and only uses service-role RPC', async () => {
  const chains = [];
  let enabled = false;
  const rpcCalls = [];
  const chainFactory = () => {
    const chain = {
      validator(schema) { this.schema = schema; return this; },
      middleware() { return this; },
      handler(fn) { this.fn = fn; return fn; },
    };
    chains.push(chain);
    return chain;
  };
  const { listPos58PendingOwnerConfirmation } = load('src/lib/pos58-official.functions.ts', {
    '@tanstack/react-start': { createServerFn: chainFactory },
    '@tanstack/react-start/server': { getRequest: () => ({ url: 'http://127.0.0.1:4184' }) },
    '@/integrations/supabase/auth-middleware': { requireSupabaseAuth: {} },
    './pos58-audit-http.server': { pos58AuditAllowed: () => enabled },
    '@/integrations/supabase/client.server': { supabaseAdmin: { rpc(name, args) {
      rpcCalls.push({ name, args });
      return { data: [{
        print_request_id: fixture.print_request_id,
        spool_event_id: randomUUID(),
        transaction_number: 'BTRDTRX-TEST-001',
        print_no: 1, payment_method: 'Cash', payment_amount: 80000,
        job_id: 18, terminal_id: terminal, observed_at: new Date().toISOString(),
        status: 'SPOOL_SUBMITTED',
      }], error: null };
    } } },
  });
  const data = { limit: 25 };
  const context = { userId: fixture.actor_id, supabase: { rpc() { return { data: false, error: null }; } } };
  assert.equal(chains[0].schema.safeParse({ limit: 51 }).success, false);
  assert.equal(chains[0].schema.safeParse({ limit: 25, _owner_id: randomUUID() }).success, false);
  await assert.rejects(listPos58PendingOwnerConfirmation({ data, context }), /belum diizinkan/);
  enabled = true;
  await assert.rejects(listPos58PendingOwnerConfirmation({ data, context }), /Hanya Owner/);
  assert.equal(rpcCalls.length, 0);
  context.supabase.rpc = () => ({ data: true, error: null });
  const value = await listPos58PendingOwnerConfirmation({ data, context });
  assert.equal(value.items.length, 1);
  assert.equal(rpcCalls[0].name, 'list_pos58_pending_owner_confirmation');
  assert.equal(rpcCalls[0].args._owner_id, fixture.actor_id);
});

test('Owner confirmation endpoint derives actor from the session and denies other roles', async () => {
  const writes = [];
  let enabled = false;
  const chain = {
    middleware() { return this; },
    validator(schema) { this.schema = schema; return this; },
    handler(fn) { return fn; },
  };
  const { confirmPos58Physical } = load('src/lib/pos58-official.functions.ts', {
    '@tanstack/react-start': { createServerFn: () => chain },
    '@tanstack/react-start/server': { getRequest: () => ({ url: 'http://127.0.0.1:4184' }) },
    '@/integrations/supabase/auth-middleware': { requireSupabaseAuth: {} },
    './pos58-audit-http.server': { pos58AuditAllowed: () => enabled },
    '@/integrations/supabase/client.server': { supabaseAdmin: { rpc(name, args) {
      writes.push({ name, args });
      return { error: null };
    } } },
  });
  const data = { printRequestId: randomUUID(), spoolEventId: randomUUID(), confirmationId: randomUUID() };
  const context = { userId: fixture.actor_id, supabase: { rpc: () => ({ data: false }) } };
  assert.equal(chain.schema.safeParse({ ...data, _owner_id: randomUUID() }).success, false);
  await assert.rejects(confirmPos58Physical({ data, context }), /belum diizinkan/);
  enabled = true;
  await assert.rejects(confirmPos58Physical({ data, context }), /Hanya Owner/);
  assert.equal(writes.length, 0);
  context.supabase.rpc = (name, args) => ({ data: name === 'has_role' && args._user_id === fixture.actor_id && args._role === 'owner' });
  await confirmPos58Physical({ data, context });
  assert.equal(writes[0].name, 'confirm_pos58_owner_evidence');
  assert.equal(writes[0].args._owner_id, fixture.actor_id);
  assert.equal(writes[0].args._spool_event_id, data.spoolEventId);
});

test('Windows verifies the separately pinned key and renders official data only in preview', {
  skip: process.platform !== 'win32' || process.env['POS58_VERIFY_WINDOWS'] !== '1',
}, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos58-official-preview-'));
  const files = ['scripts/pos58-print-companion.ps1', 'scripts/pos58-gdi-demo.ps1',
    'src/assets/receipt-thermal-logo-monochrome.png'];
  try {
    for (const file of files) {
      const dest = path.join(dir, file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(__dirname, '..', file), dest);
    }
    const script = path.join(dir, files[0]);
    const run = (...args) => execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const receiver = run('-ShowTerminalId').trim();
    const packagePath = path.join(dir, 'synthetic.pos58');
    const preview = path.join(dir, 'preview.png');
    const publicKeyPath = path.join(dir, 'scripts/pos58-official-preview-public-key.json');
    const inbox = path.join(dir, 'inbox');
    const jwk = keys.publicKey.export({ format: 'jwk' });
    const b64 = value => Buffer.from(value, 'base64url').toString('base64');
    fs.writeFileSync(packagePath, signPos58OfficialPreview(fixture, receiver, pem));
    assert.throws(() => run('-PackagePath', packagePath), /Kunci paket belum dipasang/);
    fs.writeFileSync(publicKeyPath, JSON.stringify({ modulus: b64(jwk.n), exponent: b64(jwk.e) }));
    const result = run('-PackagePath', packagePath, '-PreviewPath', preview);
    assert.match(result, /optimized: 2\/48 pixels/);
    assert.match(result, /Preflight: target/);
    assert(fs.statSync(preview).size > 5000);
    assert.throws(() => run('-PackagePath', packagePath, '-PrintOnce'), /Preview Only/);
    assert.throws(() => run('-NewDemoPackage', path.join(dir, 'copy.pos58'), '-CopyOf', packagePath), /diterbitkan oleh server/);
    fs.mkdirSync(inbox);
    const fixturePath = process.env['POS58_STAGING_SNAPSHOT_FIXTURE'];
    const receipts = fixturePath
      ? JSON.parse(fs.readFileSync(fixturePath, 'utf8').replace(/^\uFEFF/, ''))
      : [fixture, { ...fixture, print_request_id: randomUUID(), payment_id: randomUUID() }];
    if (fixturePath) assert.deepEqual(receipts.map(item => item.receipt_snapshot.current_payment.method).sort(), ['Cash', 'QRIS']);
    for (const receipt of receipts) {
      fs.writeFileSync(path.join(inbox, `baturaden-struk-preview-${receipt.print_request_id}.pos58`),
        signPos58OfficialPreview(receipt, receiver, pem));
    }
    const delivered = run('-WatchInbox', '-ScanOnce', '-InboxPath', inbox);
    assert.equal((delivered.match(/Preview Only diterima:/g) ?? []).length, 2);
    assert.equal(run('-WatchInbox', '-ScanOnce', '-InboxPath', inbox).trim(), '');

    fs.writeFileSync(packagePath, signPos58OfficialPreview(fixture, terminal, pem));
    assert.throws(() => run('-PackagePath', packagePath), /identitas terminal/);
    fs.writeFileSync(packagePath, signPos58OfficialPreview(fixture, receiver, pem, Date.now() - 360000));
    assert.throws(() => run('-PackagePath', packagePath), /Masa berlaku/);
    const [tag, body, signature] = signPos58OfficialPreview(fixture, receiver, pem).split('.');
    const data = JSON.parse(Buffer.from(body, 'base64'));
    const altered = Buffer.from(JSON.stringify({ ...data, total_paid: 1 }));
    fs.writeFileSync(packagePath, `${tag}.${altered.toString('base64')}.${signature}`);
    assert.throws(() => run('-PackagePath', packagePath), /Tanda tangan/);
    const extra = Buffer.from(JSON.stringify({ ...data, command: 'unexpected' }));
    fs.writeFileSync(packagePath, `${tag}.${extra.toString('base64')}.${sign('RSA-SHA256', extra, keys.privateKey).toString('base64')}`);
    assert.throws(() => run('-PackagePath', packagePath), /Skema/);
  } finally {
    for (const file of [...files,'synthetic.pos58','preview.png','scripts/pos58-official-preview-public-key.json','copy.pos58']) {
      fs.rmSync(path.join(dir, file), { force: true });
    }
    const inbox = path.join(dir, 'inbox');
    const state = path.join(inbox, '.preview-state');
    for (const folder of [state, inbox]) {
      if (!fs.existsSync(folder)) continue;
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        if (entry.isFile()) fs.unlinkSync(path.join(folder, entry.name));
      }
      fs.rmdirSync(folder);
    }
    for (const name of ['scripts','src/assets','src','.']) fs.rmdirSync(path.join(dir, name));
  }
});

test('official signed preview includes only validated add-on fields, preserves old payload shape', () => {
  const data=structuredClone(fixture);
  Object.assign(data.receipt_snapshot,{
    total_bill:315000,total_paid:315000,outstanding_balance:0,
    extra_guest_charge:100000,room_transfer_charge:65000,extend_charge:30000,
  });
  data.receipt_snapshot.current_payment.charge_kind='room_transfer';
  data.receipt_snapshot.payment_history[0].charge_kind='extra_guest';
  const [,body,sig]=signPos58OfficialPreview(data,terminal,pem,0).split('.');
  const bytes=Buffer.from(body,'base64'),payload=JSON.parse(bytes);
  assert(verify('RSA-SHA256',bytes,keys.publicKey,Buffer.from(sig,'base64')));
  assert.equal(payload.room_transfer_charge,65000);
  assert.equal(payload.extend_charge,30000);
  assert.equal(payload.extra_guest_charge,100000);
  assert.equal(payload.current_payment.charge_kind,'room_transfer');
  assert.equal(payload.payment_history[0].charge_kind,'extra_guest');
  assert.ok(!Object.hasOwn(payload,'overtime_charge'),'do not change old payload shape for zero charges');
  const malicious=structuredClone(data);
  malicious.receipt_snapshot.room_transfer_charge=-1;
  assert.throws(()=>signPos58OfficialPreview(malicious,terminal,pem,0));
  malicious.receipt_snapshot.room_transfer_charge=65000;
  malicious.receipt_snapshot.current_payment.charge_kind='unknown_charge';
  assert.throws(()=>signPos58OfficialPreview(malicious,terminal,pem,0));
  const companion=fs.readFileSync(path.join(__dirname,'pos58-print-companion.ps1'),'utf8');
  assert.ok(companion.includes("room_transfer_charge','extend_charge','overtime_charge"));
  assert.ok(companion.includes("'extra_guest','room_transfer','extend','overtime'"));
});
