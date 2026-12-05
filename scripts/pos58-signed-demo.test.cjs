const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, verify } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, requireModule = require, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const context = { exports: {}, require: requireModule, Buffer, ...globals };
  vm.runInNewContext(outputText, context);
  return context.exports;
}

const issuer = load('src/lib/pos58-demo-package.server.ts');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const sampleTerminal = Buffer.alloc(32, 4).toString('base64');

test('signs exact server fixture and fails verification after a nominal edit', () => {
  const { requestId, contents } = issuer.signPos58Demo(sampleTerminal, pem, 1000);
  const [version, payload, signature] = contents.split('.');
  const bytes = Buffer.from(payload, 'base64');
  const sig = Buffer.from(signature, 'base64');
  const snapshot = JSON.parse(bytes);
  assert.equal(version, 'B25POS58S1');
  assert.equal(snapshot.print_request_id, requestId);
  assert.equal(snapshot.terminal_id, sampleTerminal);
  assert.equal(snapshot.expires_at_ms, 1_801_000);
  assert.equal(snapshot.amount, 80_000);
  assert.equal(snapshot.print_no, 1);
  assert(verify('RSA-SHA256', bytes, publicKey, sig));
  assert(!verify('RSA-SHA256', Buffer.from(JSON.stringify({ ...snapshot, amount: 1 })), publicKey, sig));
});

test('server boundary rejects browser amounts, unauthorized roles, wrong origin and unpaired terminals', async () => {
  let schema, handler, middleware;
  const auth = {};
  const origin = 'https://staging.example.test';
  let url = origin;
  const env = { POS58_DEMO_ENABLED: 'true', POS58_DEMO_ORIGIN: origin,
    POS58_DEMO_TERMINALS: sampleTerminal, POS58_DEMO_PRIVATE_KEY_PEM: pem };
  const chain = {
    middleware(value) { middleware = value; return this; },
    validator(value) { schema = value; return this; },
    handler(value) { handler = value; return value; },
  };
  const modules = {
    '@tanstack/react-start': { createServerFn: () => chain },
    '@tanstack/react-start/server': { getRequest: () => ({ url }) },
    '@/integrations/supabase/auth-middleware': { requireSupabaseAuth: auth },
    './pos58-demo-package.server': issuer,
  };
  load('src/lib/pos58-demo.functions.ts', name => modules[name] ?? require(name), { process: { env }, URL });
  assert.equal(middleware[0], auth);
  assert.equal(schema.safeParse({ terminalId: sampleTerminal, amount: 1 }).success, false);
  let owner = false;
  const context = { userId: 'receptionist', supabase: { async rpc(name, args) {
    assert.equal(name, 'has_role');
    assert.equal(args._role, 'owner');
    assert.equal(args._user_id, context.userId);
    return { data: owner };
  } } };
  const data = schema.parse({ terminalId: sampleTerminal });
  await assert.rejects(handler({ data, context }), /Hanya Owner/);
  owner = true;
  context.userId = 'owner';
  url = 'https://production.example.test';
  await assert.rejects(handler({ data, context }), /belum tersedia/);
  url = origin;
  await assert.rejects(handler({ data: { terminalId: Buffer.alloc(32, 5).toString('base64') }, context }), /belum tersedia/);
  const result = await handler({ data, context });
  assert.match(result.contents, /^B25POS58S1\./);
});

test('Windows imports only a valid signed terminal-bound DEMO without printing', {
  skip: process.platform !== 'win32' || process.env['POS58_VERIFY_WINDOWS'] !== '1',
}, () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'pos58-signed-test-'));
  try {
    for (const file of ['scripts/pos58-print-companion.ps1', 'scripts/pos58-gdi-demo.ps1',
      'src/assets/receipt-thermal-logo-monochrome.png']) {
      const dest = path.join(scratch, file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(__dirname, '..', file), dest);
    }
    const script = path.join(scratch, 'scripts/pos58-print-companion.ps1');
    const runFile = (file, ...args) => execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, ...args,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const run = (...args) => runFile(script, ...args);
    const runCommand = command => execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], cwd: scratch });
    const queue = () => runCommand("$ErrorActionPreference='Stop'; Get-PrintJob -PrinterName 'POS-58 (1)' | Select-Object -ExpandProperty ID").trim();
    const jobsBefore = queue();
    const terminal = run('-ShowTerminalId').trim();
    const jwk = publicKey.export({ format: 'jwk' });
    const b64 = value => Buffer.from(value, 'base64url').toString('base64');
    fs.writeFileSync(path.join(scratch, 'scripts/pos58-demo-public-key.json'),
      JSON.stringify({ modulus: b64(jwk.n), exponent: b64(jwk.e) }));
    const packagePath = path.join(scratch, 'demo.pos58');
    const preview = path.join(scratch, 'preview.png');
    const valid = issuer.signPos58Demo(terminal, pem).contents;
    fs.writeFileSync(packagePath, valid);
    const output = run('-PackagePath', packagePath, '-PreviewOnly', '-PreviewPath', preview);
    assert.match(output, /352 x 612/);
    assert.match(output, /57[,.]81 x 76[,.]70 mm/);
    const baseline = process.env['POS58_BASELINE_PNG'];
    if (baseline) assert.deepEqual(fs.readFileSync(preview), fs.readFileSync(baseline));
    assert.throws(() => run('-PackagePath', packagePath, '-PrintOnce'), /Preview Only/);
    assert.throws(() => run('-PackagePath', packagePath, '-PrintOnce', '-PreviewOnly'), /Preview Only/);
    assert.match(run('-PackagePath', packagePath, '-PreviewOnly'), /352 x 612/); // replay may preview only
    assert.throws(() => run('-PackagePath', packagePath, '-PrintOnce'), /Preview Only/);

    // Exercise the renderer entry points as well as the companion. If the
    // managed guard regresses, a missing logo still prevents PrintDocument use.
    const local = path.join(scratch, 'local.pos58');
    run('-NewDemoPackage', local);
    assert.throws(() => run('-PackagePath', local, '-PrintOnce', '-PreviewOnly'), /Preview Only/);
    const renderer = path.join(scratch, 'scripts/pos58-gdi-demo.ps1');
    assert.throws(() => runFile(renderer, '-PreviewOnly', '-PrintOnce', '-FullReceipt'), /Preview Only/);
    assert.match(runCommand([
      "$ErrorActionPreference='Stop'",
      "& .\\scripts\\pos58-gdi-demo.ps1 -FullReceipt -PreviewOnly | Out-Null",
      "try { [Pos58GdiDemo]::Run($true,$true,'missing-demo-logo.png',$null,$null,$null,[guid]::Empty) }",
      "catch { if ($_.Exception.InnerException.Message -ne 'Preview Only: physical GDI submission is disabled.') { throw }; 'Managed entry refused'; exit 0 }",
      "throw 'The managed entry did not reject physical GDI submission'",
    ].join('; ').replace(' }; catch', ' } catch')), /Managed entry refused/);
    assert.equal(queue(), jobsBefore);

    const [version, payload, sig] = valid.split('.');
    const snapshot = JSON.parse(Buffer.from(payload, 'base64'));
    for (const [value, expected] of [
      [`${version}.${Buffer.from(JSON.stringify({ ...snapshot, amount: 1 })).toString('base64')}.${sig}`, /Tanda tangan/],
      [issuer.signPos58Demo(sampleTerminal, pem).contents, /identitas terminal/],
      [issuer.signPos58Demo(terminal, pem, Date.now() - 40 * 60 * 1000).contents, /Masa berlaku/],
    ]) {
      fs.writeFileSync(packagePath, value);
      assert.throws(() => run('-PackagePath', packagePath), expected);
    }
    const extra = Buffer.from(JSON.stringify({ ...snapshot, command: 'Start-Process calc' }));
    fs.writeFileSync(packagePath, `${version}.${extra.toString('base64')}.${sign('RSA-SHA256', extra, privateKey).toString('base64')}`);
    assert.throws(() => run('-PackagePath', packagePath), /Skema/);
  } finally {
    // Remove only the files created by this test.
    for (const file of ['demo.pos58', 'local.pos58', 'preview.png', 'scripts/pos58-demo-public-key.json',
      'scripts/pos58-print-companion.ps1', 'scripts/pos58-gdi-demo.ps1', 'src/assets/receipt-thermal-logo-monochrome.png']) {
      fs.rmSync(path.join(scratch, file), { force: true });
    }
    for (const directory of ['scripts', 'src/assets', 'src', '.']) {
      const target = path.join(scratch, directory);
      if (fs.existsSync(target)) fs.rmdirSync(target);
    }
  }
});
