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
    if(name==='./year-end-pricing')return load('src/lib/year-end-pricing.ts');
    if(name==='./receipt-payment-groups.functions')return {listReceiptPaymentGroups:async({data})=>data.paymentIds.map(id=>({anchor:id,paymentIds:[id]}))};
    if(name==='./receipt-payment-groups.server')return {resolvePaymentReceiptGroups:async(_client,ids)=>({groups:ids.map(id=>({anchor:id,paymentIds:[id]})),rows:[]})};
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
    './pos58-official-package.server': signature,
  }, { process: { env }, URL });
  const physical = handlers.at(-1);
  let count = 0;
  const data = { paymentId: fixture.payment_id, requestKey: randomUUID() };
  const context = { userId: fixture.actor_id, supabase: { async rpc(name, args) {
    assert.equal(name, 'prepare_receipt_gdi');
    assert.equal(args._terminal_id, terminal);
    assert.equal(args._idempotency_key, data.requestKey);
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
  env.POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM = 'POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM';
  await assert.rejects(physical({ data, context }), /Kunci keamanan POS58 tidak valid/);
  assert.equal(count, 0);
  env.POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM = 'PKCS8_BASE64:' + printKeys.privateKey.export({type:'pkcs8',format:'der'}).toString('base64');
  const first = await physical({ data, context });
  const signed = unpack(first.contents);
  assert.equal(signed.prefix, 'B25POS58P1');
  assert.equal(signed.payload.print_request_id, fixture.print_request_id);
  assert.equal(count, 1);
  const renewed = unpack((await physical({ data, context })).contents);
  assert.equal(renewed.payload.print_request_id, signed.payload.print_request_id);
  assert.equal(renewed.payload.print_no, signed.payload.print_no);
  assert.equal(renewed.payload.payment_id, signed.payload.payment_id);
  assert.ok(renewed.payload.expires_at_ms >= signed.payload.expires_at_ms);
  assert.equal(count, 2);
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

test('a deliberate confirmed copy uses one fresh key; ordinary retry keeps it even after failure', async () => {
  const keys = new Map(), requested = [];
  const store = { getItem: name => keys.get(name), setItem: (name, value) => keys.set(name, value) };
  let fail = false;
  const download = load('src/lib/pos58-official-download.ts', {
    './pos58-official.functions': { async downloadPos58OfficialPhysical({ data }) {
      requested.push(data);
      if (fail) throw Error('Uncertain delivery');
      return { contents: 'signed-fixture' };
    } },
  }, { sessionStorage: store, crypto: { randomUUID }, window: {} });
  const folder = {async getFileHandle(){return {async createWritable(){return {async write(){},async close(){},async abort(){}};}};}};
  const paymentId = randomUUID(), other = randomUUID();
  const initial = download.pos58PhysicalRequestKey(paymentId, store);
  const otherKey = download.pos58PhysicalRequestKey(other, store);
  await assert.rejects(download.openPos58OfficialCopy(paymentId, folder, false), /Konfirmasi/);
  assert.equal(requested.length, 0);
  assert.equal(download.pos58PhysicalRequestKey(paymentId, store), initial);
  fail = true;
  await assert.rejects(download.openPos58OfficialCopy(paymentId, folder, true), /Uncertain delivery/);
  const copyKey = download.pos58PhysicalRequestKey(paymentId, store);
  assert.notEqual(copyKey, initial);
  assert.equal(download.pos58PhysicalRequestKey(other, store), otherKey);
  fail = false;
  await download.openPos58OfficialPrint([paymentId], folder);
  assert.equal(requested.length, 2);
  assert.equal(requested[0].requestKey, copyKey);
  assert.equal(requested[1].requestKey, copyKey);
  assert(requested.every(r => r.paymentId === paymentId));
});
test('transaction-wide copies rotate one key per official group, preserve grouping and retry keys', async () => {
  const keys=new Map(),requested=[],names=[];
  const store={getItem:key=>keys.get(key),setItem:(key,value)=>keys.set(key,value)};
  const anchor=randomUUID(),component=randomUUID(),other=randomUUID();
  let fail=false;
  const download=load('src/lib/pos58-official-download.ts',{
    './receipt-payment-groups.functions':{listReceiptPaymentGroups:async({data})=>{
      const ids=data.paymentIds;
      return [
        ...(ids.includes(anchor)||ids.includes(component)?[{anchor,paymentIds:[anchor,component]}]:[]),
        ...(ids.includes(other)?[{anchor:other,paymentIds:[other]}]:[]),
      ];
    }},
    './pos58-official.functions':{downloadPos58OfficialPhysical:async({data})=>{
      requested.push(data);
      if(fail)throw Error('uncertain');
      return {contents:'signed-fixture'};
    }},
  },{sessionStorage:store,crypto:{randomUUID},window:{}});
  const folder={async getFileHandle(name){names.push(name);return {async createWritable(){return {async write(){},async close(){},async abort(){}};}};}};
  assert.equal(await download.hasPos58PhysicalRequests([component]),false);
  await download.openPos58OfficialPrint([component],folder,undefined,true);
  assert.equal(await download.hasPos58PhysicalRequests([anchor,component]),true);
  assert.equal(await download.hasPos58PhysicalRequests([component,other]),true);
  assert.equal(requested.length,1);
  assert.equal(requested[0].paymentId,anchor);
  assert.equal(requested[0].groupPaymentIds.join(','),[anchor,component].join(','));
  const first=requested[0].requestKey;
  await assert.rejects(download.openPos58OfficialCopies([anchor,component,other],folder,true,undefined,true),/gabungan/);
  assert.equal(download.pos58PhysicalRequestKey(anchor,store),first);
  await assert.rejects(download.openPos58OfficialCopies([anchor,component,other],folder,false),/Konfirmasi/);
  for(let i=0;i<3;i++) await download.openPos58OfficialCopies([anchor,component,other],folder,true);
  assert.equal(requested.length,7);
  assert.equal(new Set(requested.map(r=>r.requestKey)).size,7);
  assert.equal(new Set(names).size,7);
  assert.equal(requested.filter(r=>r.paymentId===component).length,0);
  assert.equal(requested.filter(r=>r.paymentId===anchor).length,4);
  fail=true;
  await assert.rejects(download.openPos58OfficialCopies([component,other],folder,true),/uncertain/);
  const retryKeys=requested.slice(-2).map(r=>r.requestKey).join(',');
  fail=false;
  await download.openPos58OfficialPrint([component,other],folder);
  assert.equal(requested.slice(-2).map(r=>r.requestKey).join(','),retryKeys);
});

test('single payment print button retries same request or explicitly confirms a new copy', async () => {
  const paymentId = randomUUID(), calls = [], answers = [];
  let existing = false;
  const jsx = (type, props) => ({type, props});
  const Button = ()=>{};
  const components = load('src/components/receipt-actions.tsx', {
    react:{useState:v=>[v,()=>{}], useRef:v=>({current:v})},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'lucide-react':{Printer:()=>{}},
    '@/components/ui/button':{Button},
    '@/components/premium-confirmation':{usePremiumConfirmation:()=>async()=>answers.shift() ?? null},
    '@/lib/feature-flags':{featureFlags:{receipt58mm:true}},
    '@/lib/receipt-print':{receiptPaymentIds:async()=>[paymentId]},
    '@/lib/pos58-official-download':{
      hasPos58PhysicalRequests:async()=>existing,
      selectPos58Inbox:async()=>({}),
      openPos58OfficialPrint:async ids=>{existing=true; calls.push(['retry',ids[0]]);},
      openPos58OfficialCopies:async(ids,folder,ok)=>calls.push(['copy',ids[0],ok]),
    },
  }, {__env:{VITE_POS58_OFFICIAL_PHYSICAL_ENABLED:'true'}});
  const element = components.ReceiptPrintButton({paymentId});
  const view = element.type(element.props);
  const buttons = view.props.children.filter(c=>c?.type===Button);
  assert.equal(buttons.length,1);
  const click=async()=>{buttons[0].props.onClick(); await new Promise(setImmediate);};
  await click();
  assert.deepEqual(calls,[['retry',paymentId]]);
  answers.push(null); await click(); // cancelled choice
  assert.equal(calls.length,1);
  answers.push(''); await click(); // same request
  assert.deepEqual(calls,[['retry',paymentId],['retry',paymentId]]);
  answers.push('alternative',null); await click(); // cancelled copy confirmation
  assert.equal(calls.length,2);
  answers.push('alternative',''); await click();
  assert.deepEqual(calls,[['retry',paymentId],['retry',paymentId],['copy',paymentId,true]]);
  const batch=components.ReceiptTransactionButton({transactionNumber:'FIXTURE'});
  const batchButtons=batch.type(batch.props).props.children.filter(c=>c?.type===Button);
  assert.equal(batchButtons.length,1);
  // The transaction-level button must offer actual copies, not silently reuse
  // the request created by the payment-level button.
  for(let i=0;i<3;i++){
    answers.push('alternative','');
    batchButtons[0].props.onClick();await new Promise(setImmediate);
  }
  assert.equal(calls.filter(c=>c[0]==='copy').length,4);
  assert.deepEqual(calls.slice(-3),Array.from({length:3},()=>['copy',paymentId,true]));
});
test('Dashboard print uses exactly the selected transaction, ignores disabled or repeated clicks, reports status', async () => {
  const id=randomUUID(), lookedUp=[], printed=[], statuses=[];
  const jsx=(type,props)=>({type,props});
  const Button=()=>{};
  const components=load('src/components/receipt-actions.tsx',{
    react:{useState:v=>[v,()=>{}],useRef:v=>({current:v})},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'lucide-react':{Printer:()=>{}},
    '@/components/ui/button':{Button},
    '@/components/premium-confirmation':{usePremiumConfirmation:()=>async()=>null},
    '@/lib/feature-flags':{featureFlags:{receipt58mm:true}},
    '@/lib/receipt-print':{receiptPaymentIds:async number=>{lookedUp.push(number);return [id];}},
    '@/lib/pos58-official-download':{
      hasPos58PhysicalRequests:async()=>false,selectPos58Inbox:async()=>({}),
      openPos58OfficialPrint:async ids=>printed.push(ids),
    },
  },{__env:{VITE_POS58_OFFICIAL_PHYSICAL_ENABLED:'true'}});
  const buttonFor=disabled=>{
    const e=components.ReceiptDashboardButton({transactionNumber:'BTRDTRX-FIXTURE',disabled,onStatus:s=>statuses.push(s)});
    return e.type(e.props).props.children;
  };
  const disabled=buttonFor(true);
  assert.equal(disabled.props.disabled,true);
  disabled.props.onClick();
  assert.equal(lookedUp.length,0);
  const enabled=buttonFor(false);
  assert.equal(enabled.props['aria-label'],'Cetak Struk');
  enabled.props.onClick();enabled.props.onClick();
  await new Promise(setImmediate);
  assert.deepEqual(lookedUp,['BTRDTRX-FIXTURE']);
  assert.deepEqual(printed,[[id]]);
  assert.match(statuses.at(-1),/Periksa Pendamping POS58/);
});

test('Walk-in receipt room cell is presentation-only; Booking and additional charges retain time fields',()=>{
  const companion=fs.readFileSync(path.join(__dirname,'../scripts/pos58-print-companion.ps1'),'utf8');
  const renderer=fs.readFileSync(path.join(__dirname,'../scripts/pos58-gdi-demo.ps1'),'utf8');
  const browser=fs.readFileSync(path.join(__dirname,'../src/lib/receipt-print.ts'),'utf8');
  assert.ok(companion.includes("$walkInRoom=$data.transaction_type -ceq 'WALK_IN' -and -not $charge"));
  assert.ok(companion.includes("if($walkInRoom){$firstLabel='No. Kamar';$firstValue=Master-Display $data.room}"));
  assert.ok(companion.includes("$secondValue=if($charge -ceq 'extend'"));
  assert.ok(renderer.includes('bool roomCell=!fnb && label1=="No. Kamar"'));
  assert.ok(renderer.includes('Font leftFont=roomCell && r==2?amount:f;'));
  assert.ok(browser.includes("const walkInRoom=s.transaction_type==='WALK_IN'&&!charge;"));
  assert.ok(browser.includes("let times=(walkInRoom?roomCell:time('Check-in',ci))+time('Check-out',co)"));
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
    // Group authorization uses the same pinned physical key and terminal.
    const firstId=randomUUID(), at=fixture.receipt_snapshot.current_payment.created_at;
    const parts=[{payment_id:firstId,method:'QRIS',amount:50000,created_at:at},{payment_id:fixture.payment_id,method:'Cash',amount:30000,created_at:at}];
    const group={...fixture,receipt_snapshot:{...fixture.receipt_snapshot,
      current_payment:{...fixture.receipt_snapshot.current_payment,amount:30000},
      payment_history:[{...parts[0],kind:'payment'}],verified_payment_components:parts}};
    fs.writeFileSync(file,signature.signPos58OfficialPhysical(group,id,printPem));
    assert.match(run('-PackagePath',file,'-VerifyPackageOnly'),/PASS: paket bertanda tangan valid/);
    // One Tindakan Menginap confirmation: several actions, three payments, one package.
    fs.writeFileSync(file,signature.signPos58OfficialPhysical(stayRequest().request,id,printPem));
    assert.match(run('-PackagePath',file,'-VerifyPackageOnly'),/PASS: paket bertanda tangan valid/);
    fs.writeFileSync(file,physical);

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
  assert.ok(renderer.includes('RenderReceipt(logoPath, details, copyLabel, officialPreview, officialPreview && (printOnce || physicalLayout))'));
  assert.ok(renderer.includes('physicalPrint ? "BUKTI PEMBAYARAN" : officialPreview ? "PRATINJAU - BELUM DICETAK" : "DEMO - STRUK UJI"'));
  assert.ok(renderer.includes('physicalPrint ? "AKHIR STRUK" : officialPreview ? "AKHIR PRATINJAU" : "AKHIR DEMO"'));
  assert.match(renderer,/if \(officialPreview\)\s*\{\s*\/\/ Contact identity only;[\s\S]*?line\("hello@baturaden25\.com", regular, centered\);/);
  // Keep the proven demo baseline, with a separate master-only physical trial.
  assert.ok(renderer.includes('TrimVerticalWhitespace(Bitmap rendered, int bottomPadding = 48)'));
  assert.ok(renderer.includes('return TrimVerticalWhitespace(rendered,24);'));
  assert.ok(renderer.includes('return TrimVerticalWhitespace(rendered);'));
  assert.ok(renderer.includes('new PaperSize("DEMO 58 mm", 228, height)'));
  assert.ok(renderer.includes('VerifyMedia(dc, "Preflight", targetHeight, receipt)'));
});


test('official physical rendering includes full logo and never falls back to short demo', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'scripts/pos58-gdi-demo.ps1'), 'utf8');
  assert.ok(source.includes('$logoPath = if ($FullReceipt -or $OfficialPreview -or $OfficialPrint -or $OfficialPrintPreflight)'));
  assert.ok(source.includes('if (officialPreview && String.IsNullOrEmpty(logoPath))'));
  assert.ok(source.includes('RunCore(true, false, logoPath, null, details, copyLabel, requestId, true)'));
  assert.ok(source.includes('receipt = String.IsNullOrEmpty(logoPath) ? null : RenderReceipt'));
});

test('payment confirmation print honors physical gate for Receptionist and never falls back', async () => {
  const calls = [];
  let rejected = false, lookupChange = false;
  const env = { VITE_POS58_OFFICIAL_PHYSICAL_ENABLED: 'true', VITE_POS58_OFFICIAL_PREVIEW_ENABLED: 'true' };
  const refs = [];
  let cursor = 0;
  const api = load('src/lib/use-payment-confirmation.ts', {
    react: { useState: v => [v, () => {}], useRef: v => { const i=cursor++; return refs[i] ?? (refs[i]={current:v}); },
      useMemo: f => f(), useEffect: () => {} },
    './peran': { usePeran: () => ({siap:true,masuk:true,posisiKode:'receptionist',training:{status:'off'}}) },
    './feature-flags': {featureFlags:{receipt58mm:true}},
    './payment-confirmation-data': {},
    './payment-confirmation-actions': { CLOSED_CONFIRMATION:{},createPaymentConfirmationActions: d => d },
    './payment-confirmation-whatsapp': {},
    './whatsapp': {openWhatsApp: () => {throw Error('Print must not open WhatsApp');}},
    './whatsapp-confirmation-template': {renderConfirmationTemplate: () => { throw Error('Print must not invoke WhatsApp template'); }},
    './payment-confirmation-access': {canUseConfirmationPdf: () => true},
    './reservation-offers': {readReservationGuestRequest: () => { throw Error('Print must not read reservation requests'); }},
    '@/integrations/supabase/client': {supabase:{}},
    './receipt-print': {
      openReceiptPrintWindow: () => { calls.push('browser'); return {closed:false,close(){}}; },
      receiptPaymentIds: async n => { calls.push('lookup:'+n); if (lookupChange) refs[0].current=false; return [fixture.payment_id]; },
      printReceiptBatch: async () => calls.push('batch'),
    },
    './pos58-official-download': {
      selectPos58Inbox: async () => { calls.push('folder'); return {}; },
      openPos58OfficialPrint: async (ids) => { assert.equal(ids[0],fixture.payment_id); calls.push('physical'); if(rejected) throw Error('Status pengiriman tidak pasti.'); },
      openPos58OfficialPreview: async () => calls.push('preview'),
    },
  }, {__env:env});
  const hook = api.usePaymentConfirmation();
  await hook.print('TEST');
  assert.deepEqual(calls.splice(0), ['folder','lookup:TEST','physical']);
  rejected=true;
  await assert.rejects(hook.print('TEST'), /tidak pasti/);
  assert.deepEqual(calls.splice(0), ['folder','lookup:TEST','physical']);
  rejected=false; lookupChange=true;
  await assert.rejects(hook.print('TEST'), /Sesi berubah/);
  assert.deepEqual(calls.splice(0), ['folder','lookup:TEST']);
  refs[0].current=true; lookupChange=false;
  env.VITE_POS58_OFFICIAL_PHYSICAL_ENABLED='false';
  await hook.print('TEST');
  assert.deepEqual(calls.splice(0), ['folder','lookup:TEST','preview']);
  env.VITE_POS58_OFFICIAL_PREVIEW_ENABLED='false';
  await hook.print('TEST');
  assert.deepEqual(calls.splice(0), ['browser','lookup:TEST','batch']);
});


test('compact layout is signed and only available for a positive additional charge', () => {
  assert.throws(() => signature.signPos58OfficialPhysical(fixture, terminal, printPem, 0, 'compact_charge'), /biaya tambahan/);
  for (const kind of ['extra_guest','extend','overtime']) {
    const charge = {...fixture, receipt_snapshot: {...fixture.receipt_snapshot,
      current_payment: {...fixture.receipt_snapshot.current_payment, charge_kind:kind, amount:50000}}};
    const signed=unpack(signature.signPos58OfficialPhysical(charge,terminal,printPem,0,'compact_charge'));
    assert.equal(signed.payload.layout,'compact_charge');
    assert.equal(signed.payload.current_payment.charge_kind,kind);
    assert.equal(signed.payload.current_payment.amount,50000);
    assert(verify('RSA-SHA256',signed.raw,printKeys.publicKey,signed.signatureBytes));
    assert.equal(unpack(signature.signPos58OfficialPhysical(charge,terminal,printPem,0)).payload.layout,undefined);
  }
});

test('compact batch rejects incorrect amount or charge kind before writing and keeps split payments separate', async () => {
  const ids=[randomUUID(),randomUUID()],writes=[],keys=new Map();
  let wrong=false;
  const download=load('src/lib/pos58-official-download.ts',{
    './pos58-official.functions':{async downloadPos58OfficialPhysical({data}) {
      assert.equal(data.layout,'compact_charge');
      const snapshot={...fixture,payment_id:data.paymentId,receipt_snapshot:{...fixture.receipt_snapshot,
        current_payment:{...fixture.receipt_snapshot.current_payment,charge_kind:wrong?'extend':'extra_guest',amount:25000}}};
      return {contents:signature.signPos58OfficialPhysical(snapshot,terminal,printPem,Date.now(),'compact_charge')};
    }}
  },{sessionStorage:{getItem:k=>keys.get(k),setItem:(k,v)=>keys.set(k,v)},crypto:{randomUUID},atob,TextDecoder,Uint8Array});
  const folder={async getFileHandle(name){return{async createWritable(){return{async write(contents){writes.push({name,contents})},async close(){},async abort(){}}}}}};
  await assert.rejects(download.openPos58OfficialPrint(ids,folder,{kind:'extra_guest',amount:60000}),/Nominal snapshot/);
  assert.equal(writes.length,0);
  wrong=true;
  await assert.rejects(download.openPos58OfficialPrint(ids,folder,{kind:'extra_guest',amount:50000}),/Snapshot pembayaran tambahan/);
  assert.equal(writes.length,0);
  wrong=false;
  await download.openPos58OfficialPrint(ids,folder,{kind:'extra_guest',amount:50000});
  assert.equal(writes.length,2);
  assert.deepEqual(writes.map(x=>unpack(x.contents).payload.payment_id),ids);
});


test('LIVE gross refund and STAGING net refund normalize once; missing historical checkout stays null', () => {
  const snapshot = fixture.receipt_snapshot;
  const signFixture = patch => unpack(signature.signPos58OfficialPhysical(
    {...fixture, receipt_snapshot:{...snapshot,...patch}},terminal,printPem,0)).payload;
  const live=signFixture({total_paid:80000,refund_total:20000,total_paid_basis:'gross',outstanding_balance:20000,payment_status:'BALANCE DUE'});
  assert.equal(live.total_paid,60000);
  assert.equal(live.refund_total,20000);
  const staging=signFixture({total_paid:60000,gross_paid:80000,refund_total:20000,outstanding_balance:20000,payment_status:'BALANCE DUE'});
  assert.equal(staging.total_paid,60000);
  assert.equal(staging.refund_total,20000);
  assert.throws(()=>signFixture({total_paid:80000,refund_total:20000,total_paid_basis:'gross',outstanding_balance:0}),/refund snapshot/);
  assert.throws(()=>signFixture({total_paid:10000,refund_total:20000,total_paid_basis:'gross',outstanding_balance:90000}),/refund snapshot/);
  assert.throws(()=>signFixture({total_paid:60000,gross_paid:70000,refund_total:20000,outstanding_balance:20000}),/refund snapshot/);
  assert.equal(signFixture({estimated_check_out:null,actual_check_out:null}).check_out,null);
  assert.equal(signFixture({actual_check_out:'2026-12-05T15:55:00+07:00'}).check_out,'2026-12-05T15:55:00+07:00');
});

test('physical route never opens directory picker, downloads separate signed packages and preserves request keys', async () => {
  const keys = new Map(), downloads = [], blobs = new Map(), timers = [];
  const ids = [randomUUID(),randomUUID()];
  const store = { getItem: k=>keys.get(k), setItem:(k,v)=>keys.set(k,v) };
  let pickerCalls=0, rpcCalls=0;
  const api=load('src/lib/pos58-official-download.ts',{
    './pos58-official.functions': {
      async downloadPos58OfficialPhysical({data}) {
        rpcCalls++;
        return {contents:signature.signPos58OfficialPhysical({...fixture,payment_id:data.paymentId,print_no:1},terminal,printPem)};
      }
    }
  },{
    __env:{VITE_POS58_OFFICIAL_PHYSICAL_ENABLED:'true'},
    sessionStorage:store,crypto:{randomUUID},Blob,
    URL:{createObjectURL(blob){const id='blob:'+randomUUID();blobs.set(id,blob);return id;},revokeObjectURL(id){blobs.delete(id);}},
    window:{showDirectoryPicker(){pickerCalls++;throw Error('Denied');},setTimeout(fn){timers.push(fn);}},
    document:{body:{appendChild(){}},createElement(){return {style:{},click(){downloads.push({name:this.download,blob:blobs.get(this.href)});},remove(){}};}}
  });
  const sink=await api.selectPos58Inbox();
  await api.openPos58OfficialPrint(ids,sink);
  assert.equal(pickerCalls,0);
  assert.equal(rpcCalls,2);
  assert.equal(downloads.length,2);
  for(let i=0;i<2;i++){
    assert.equal(downloads[i].name,'baturaden-struk-resmi-'+api.pos58PhysicalRequestKey(ids[i],store)+'.pos58');
    const packet=unpack(await downloads[i].blob.text());
    assert.equal(packet.prefix,'B25POS58P1');
    assert.equal(packet.payload.payment_id,ids[i]);
    assert.equal(verify('RSA-SHA256',packet.raw,printKeys.publicKey,packet.signatureBytes),true);
  }
  assert.equal(blobs.size,2);
  timers.forEach(fn=>fn());
  assert.equal(blobs.size,0);
  const file=await sink.getFileHandle(downloads[0].name,{create:true});
  const writer=await file.createWritable();
  await assert.rejects(writer.write('B25POS58O1.fake.preview'),/tidak valid/);
  await writer.abort();
  await assert.rejects(writer.close(),/belum lengkap/);
  assert.equal(downloads.length,2);
});

test('RSA key transport supports canonical, flattened, escaped PEM and tagged PKCS8; rejects invalid secrets',()=>{
  const der=printKeys.privateKey.export({format:'der',type:'pkcs8'}).toString('base64');
  const alternatives=[printPem,printPem.replace(/\r?\n/g,' '),printPem.replace(/\r?\n/g,'\\n'),printPem.replace(/\r?\n/g,''),'PKCS8_BASE64:'+der,printKeys.privateKey.export({format:'pem',type:'pkcs1'})];
  for(const candidate of alternatives){
    const packet=unpack(signature.signPos58OfficialPhysical(fixture,terminal,candidate,0));
    assert(verify('RSA-SHA256',packet.raw,printKeys.publicKey,packet.signatureBytes));
  }
  for(const bad of ['POS58_OFFICIAL_PHYSICAL_PRIVATE_KEY_PEM','PKCS8_BASE64:abc',printPem.slice(0,-40),printPem+'extra',printKeys.publicKey.export({format:'pem',type:'spki'}),generateKeyPairSync('rsa',{modulusLength:1024}).privateKey.export({format:'pem',type:'pkcs8'})]){
    assert.throws(()=>signature.readPos58PrivateKey(bad),/Kunci keamanan POS58 tidak valid/);
  }
});

test('signed receipt carries only validated frozen presentation data; old snapshots remain compatible',()=>{
  const s={...fixture.receipt_snapshot,guest:{name:'Fixture Guest',phone:'081234567890',address:'Not for thermal'},served_by:{name:'Fixture Staff',user_id:randomUUID()},guest_count:2,day_mode:'weekday'};
  const packet=unpack(signature.signPos58OfficialPhysical({...fixture,receipt_snapshot:s},terminal,printPem,0));
  assert.deepEqual(packet.payload.display_details,{guest_name:'Fixture Guest',guest_phone:'081234567890',served_by_name:'Fixture Staff',guest_count:2,day_mode:'weekday'});
  assert(verify('RSA-SHA256',packet.raw,printKeys.publicKey,packet.signatureBytes));
  assert.equal(unpack(signature.signPos58OfficialPhysical(fixture,terminal,printPem,0)).payload.display_details,undefined);
  const special=unpack(signature.signPos58OfficialPhysical({...fixture,receipt_snapshot:{...s,day_mode:'new_year'}},terminal,printPem,0));
  assert.equal(special.payload.display_details.day_mode,'new_year');
  assert(verify('RSA-SHA256',special.raw,printKeys.publicKey,special.signatureBytes));
  const invalid=unpack(signature.signPos58OfficialPhysical({...fixture,receipt_snapshot:{...s,guest:{name:'Bad\nName',phone:'<bad>'},guest_count:-1,day_mode:'other'}},terminal,printPem,0));
  assert.deepEqual(invalid.payload.display_details,{served_by_name:'Fixture Staff'});
});
test('season lookup only enriches authorized payment with matching stored arrival and transaction number',async()=>{
  const chain={middleware(){return this},validator(){return this},handler(fn){return fn}};
  const {withVerifiedPos58Season}=load('src/lib/pos58-official.functions.ts',{
    '@tanstack/react-start':{createServerFn:()=>chain},
    '@tanstack/react-start/server':{getRequest:()=>({})},
    '@/integrations/supabase/auth-middleware':{requireSupabaseAuth:{}},
  });
  const tx={transaction_number:fixture.transaction_number,day_mode:'weekend',scheduled_check_in:null,started_at:fixture.receipt_snapshot.actual_check_in};
  const seen=[];
  const client={from(table){return {select(fields){seen.push([table,fields]);return this},eq(field,id){seen.push([field,id]);return this},async maybeSingle(){return {data:table==='payments'?{transaction_id:'fixture-tx'}:tx,error:null}}}}};
  const enriched=await withVerifiedPos58Season(fixture,client);
  assert.equal(enriched.receipt_snapshot.day_mode,'weekend');
  assert.equal(fixture.receipt_snapshot.day_mode,undefined);
  assert(seen.some(x=>x[0]==='id'&&x[1]===fixture.payment_id));
  tx.started_at='2026-12-05T14:01:00+07:00';
  assert.equal((await withVerifiedPos58Season(fixture,client)).receipt_snapshot.day_mode,undefined);
  tx.started_at=fixture.receipt_snapshot.actual_check_in;tx.transaction_number='OTHER';
  assert.equal((await withVerifiedPos58Season(fixture,client)).receipt_snapshot.day_mode,undefined);
});

test('all operational charge receipts use exact payment-bound event data, not latest room or guessed counts', async()=>{
  const {withVerifiedPos58ChargeDetails}=load('src/lib/pos58-charge-details.server.ts');
  const tx=randomUUID(),eventId=randomUUID(),sourceId=randomUUID(),targetId=randomUUID(),sourceType=randomUUID(),targetType=randomUUID(),packageId=randomUUID();
  const paymentId=fixture.payment_id, at='2026-12-17T15:44:00+07:00', before='2026-12-17T15:20:00+07:00',after='2026-12-17T17:20:00+07:00';
  const base={transaction_id:tx,transaction_number:fixture.transaction_number,charge_event_id:eventId,charge_amount:50000,payment_ids:[paymentId]};
  const rows={
    payments:[{id:paymentId,transaction_id:tx,charge_event_id:eventId,amount:50000,method:'Cash',created_at:at}],
    finance_charge_events:[{id:eventId,transaction_id:tx,kind:'room_transfer',amount:50000}],
    room_transfer_events:[{...base,source_room_id:sourceId,target_room_id:targetId,source_group:'standard',target_group:'deluxe'}],
    rooms:[{id:sourceId,room_number:'08',room_type_id:sourceType},{id:targetId,room_number:'05',room_type_id:targetType}],
    room_types:[{id:sourceType,name:'Standard',pricing_group:'standard'},{id:targetType,name:'Deluxe',pricing_group:'deluxe'}],
    transaction_extra_guest_events:[{...base,previous_guest_count:2,added_count:1,current_guest_count:3}],
    stay_time_actions:[{...base,kind:'extend',deadline_before:before,deadline_after:after,hours_billed:0,package_id:packageId}],
    packages:[{id:packageId,name:'Paket 2 Jam'}],
  };
  const read=[];
  const client={from(table){const filters=[];return {select(){return this},eq(k,v){filters.push([k,v]);return this},async maybeSingle(){
    read.push([table,filters]);const matches=rows[table].filter(r=>filters.every(([k,v])=>r[k]===v));return matches.length===1?{data:matches[0],error:null}:{data:null,error:'not unique'};
  }}}};
  function bound(kind){return {...fixture,receipt_snapshot:{...fixture.receipt_snapshot,room:{number:'99',type:'Other'},current_payment:{...fixture.receipt_snapshot.current_payment,charge_kind:kind,method:'Cash',amount:50000,created_at:at}}};}
  const expected={
    room_transfer:{kind:'room_transfer',event_amount:50000,source_room:'08',source_type:'Standard',target_room:'05',target_type:'Deluxe'},
    extra_guest:{kind:'extra_guest',event_amount:50000,previous_guest_count:2,added_count:1,current_guest_count:3},
    extend:{kind:'extend',event_amount:50000,extend_package:'Paket 2 Jam',deadline_before:new Date(before).toISOString(),deadline_after:new Date(after).toISOString()},
    overtime:{kind:'overtime',event_amount:50000,deadline_before:new Date(before).toISOString(),hours_billed:1,hourly_rate:50000},
  };
  for(const kind of Object.keys(expected)){
    rows.finance_charge_events[0].kind=kind;
    if(kind==='overtime') Object.assign(rows.stay_time_actions[0],{kind,deadline_after:before,hours_billed:1,package_id:null});
    const original=bound(kind), completed=await withVerifiedPos58ChargeDetails(original,client);
    const payload=unpack(signature.signPos58OfficialPhysical(completed,terminal,printPem)).payload;
    assert.deepEqual(payload.charge_details,expected[kind]);
    assert.equal(original.receipt_snapshot.verified_charge_details,undefined);
    assert.equal(payload.room,'99'); // frozen room unchanged; event-specific display is separate
  }
  assert(read.some(([table,filters])=>table==='stay_time_actions'&&filters.some(([k,v])=>k==='charge_event_id'&&v===eventId)&&filters.some(([k,v])=>k==='transaction_id'&&v===tx)));
  rows.stay_time_actions[0].payment_ids=[randomUUID()];
  await assert.rejects(withVerifiedPos58ChargeDetails(bound('overtime'),client),/belum dapat diverifikasi/);
  rows.stay_time_actions[0].payment_ids=[paymentId];rows.stay_time_actions[0].transaction_number='OTHER';
  await assert.rejects(withVerifiedPos58ChargeDetails(bound('overtime'),client),/belum dapat diverifikasi/);
  rows.stay_time_actions[0].transaction_number=fixture.transaction_number;
  rows.finance_charge_events[0].amount=10000;
  await assert.rejects(withVerifiedPos58ChargeDetails(bound('overtime'),client),/belum dapat diverifikasi/);
  const mismatch=bound('room_transfer');mismatch.receipt_snapshot.verified_charge_details=expected.extra_guest;
  assert.throws(()=>signature.signPos58OfficialPhysical(mismatch,terminal,printPem),/Rincian aksi/);
});

test('late-issued original room is corrected from first later transfer, without changing frozen receipt',async()=>{
  const {withVerifiedPos58OriginalRoom}=load('src/lib/pos58-charge-details.server.ts');
  const tx=randomUUID(),src=randomUUID(),type=randomUUID(),at=fixture.receipt_snapshot.current_payment.created_at;
  const rows={
    payments:[{id:fixture.payment_id,transaction_id:tx,charge_event_id:null,amount:80000,method:'Cash',created_at:at}],
    room_transfer_events:[{transaction_id:tx,transaction_number:fixture.transaction_number,created_at:'2026-12-05T15:00:00+07:00',source_room_id:src,source_group:'standard'}],
    rooms:[{id:src,room_number:'08',room_type_id:type}],room_types:[{id:type,name:'Standard',pricing_group:'standard'}],
  };
  const client={from(table){const filters=[];return {select(){return this},eq(k,v){filters.push(r=>r[k]===v);return this},gt(k,v){filters.push(r=>Date.parse(r[k])>Date.parse(v));return this},order(){return this},async limit(){return {data:rows[table].filter(r=>filters.every(f=>f(r))),error:null}},async maybeSingle(){return{data:rows[table].find(r=>filters.every(f=>f(r))),error:null}}}}};
  const original={...fixture,receipt_snapshot:{...fixture.receipt_snapshot,room:{number:'05',type:'Deluxe'},room_transfer_charge:35000}};
  const fixed=await withVerifiedPos58OriginalRoom(original,client);
  const body=unpack(signature.signPos58OfficialPhysical(fixed,terminal,printPem)).payload;
  assert.equal(body.room,'08');assert.equal(body.room_type,'Standard');
  assert.equal(body.current_payment.amount,80000);assert.equal(body.total_bill,80000);
  assert.equal(original.receipt_snapshot.room.number,'05');
  rows.room_transfer_events[0].transaction_number='WRONG';
  await assert.rejects(withVerifiedPos58OriginalRoom(original,client),/belum dapat diverifikasi/);
});

test('official tray autostart preserves terminal and replay checks and uses per-user startup only',()=>{
  const read=n=>fs.readFileSync(path.join(__dirname,n),'utf8');
  const companion=read('pos58-print-companion.ps1'), installer=read('pos58-install-tray.ps1'), launcher=read('Pendamping-POS58-Cetak-Resmi.cmd');
  assert.match(launcher,/-WindowStyle Hidden[^\n]*-WatchInbox -EnableOfficialPhysicalPrint -Tray/);
  assert.match(installer,/GetFolderPath\('Startup'\)/);
  assert.match(installer,/GetFolderPath\('DesktopDirectory'\)/);
  assert.match(installer,/Get-PrintJob -PrinterName 'POS-58 \(1\)'/);
  assert.match(installer,/Pendamping masih aktif/);
  assert.match(installer,/Get-FileHash/);
  assert.match(installer,/BACKUP-POS58-/);
  assert(!/Register-ScheduledTask|New-Service|Stop-Process|runas/i.test(installer));
  assert.match(companion,/Open-Pos58WatcherMutex \$terminalId/);
  assert.match(companion,/Initialize-Pos58Seen \$folder \$downloads \$seen/);
  assert.match(companion,/Open-PrintReservation \$ledger \$package/);
  assert.match(companion,/SUBMITTED_PHYSICAL_UNVERIFIED/);
  assert.match(companion,/Dikirim; periksa hasil fisik/);
  assert.match(companion,/if\(-not \$Tray\)\{\[void\]\[Windows\.Forms\.MessageBox\]::Show\(\$message/);
  assert.match(companion,/Start-Transcript -LiteralPath \$logPath/);
});

test('official preflight negotiates bounded height before reserving; never scales or sends preview', () => {
  const renderer = fs.readFileSync(path.join(__dirname, 'pos58-gdi-demo.ps1'), 'utf8');
  const companion = fs.readFileSync(path.join(__dirname, 'pos58-print-companion.ps1'), 'utf8');
  assert.ok(renderer.includes('const int maxExtraHeight = 12;'));
  assert.ok(renderer.includes('height += extra;'));
  assert.ok(renderer.includes('RunCore(false, true, logoPath, null, details, copyLabel, Guid.Empty, true, true);'));
  assert.ok(renderer.includes('dpiX != 203 || dpiY != 203 || printableWidth < receipt.Width'));
  assert.ok(renderer.includes('VerifyMedia(dc, "PrintPage", targetHeight, receipt)'));
  assert.ok(renderer.includes('0, 0, receipt.Width, receipt.Height, GraphicsUnit.Pixel'));
  const receive = companion.slice(companion.indexOf('function Receive-Pos58Inbox'));
  assert.ok(receive.indexOf('Invoke-DemoRender $package -PreflightPhysical') < receive.indexOf('$reservation = Open-PrintReservation'));
  assert.match(receive, /Assert-EmptyPos58Queue\s+Assert-DemoExpiry \$package\s+\$reservation = Open-PrintReservation/);
});

test('Windows native GDI height negotiation handles exact, rounded, and fractional clip bounds without printing', {
  skip: process.platform !== 'win32',
}, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'b25-gdi-height-'));
  try {
    const renderer = fs.readFileSync(path.join(__dirname, 'pos58-gdi-demo.ps1'), 'utf8').replace(/\r\n/g, '\n');
    const start = renderer.indexOf(" -TypeDefinition @'\n") + " -TypeDefinition @'\n".length;
    const end = renderer.indexOf("\n'@", start);
    assert.ok(start > 20 && end > start);
    const code = renderer.slice(start, end);
    const ps = path.join(folder, 'test.ps1');
    fs.writeFileSync(ps, "$ErrorActionPreference='Stop'\nAdd-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'\n" + code + "\n'@\n" +
      "[Pos58GdiDemo]::AdditionalPageHeightUnits(972,972,972)\n" +
      "[Pos58GdiDemo]::AdditionalPageHeightUnits(972,971,972)\n" +
      "[Pos58GdiDemo]::AdditionalPageHeightUnits(972,970,972)\n" +
      "[Pos58GdiDemo]::AdditionalPageHeightUnits(972,972,971.75)\n" +
      "[Pos58GdiDemo]::AdditionalPageHeightUnits(1000,970,970)\n");
    const actual = execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',ps], { encoding:'utf8' }).trim().split(/\s+/).map(Number);
    assert.deepEqual(actual, [0,1,2,1,16]);
  } finally { fs.rmSync(folder,{recursive:true,force:true}); }
});

test('verified batches group one payment event only; charge events remain distinct',()=>{
  const {groupReceiptPayments}=load('src/lib/receipt-payment-groups.server.ts');
  const tx=randomUUID(), actor=randomUUID(), at='2026-12-18T14:23:30.487172Z', event=randomUUID();
  const mk=(method,amount,charge=null,kind='payment')=>({id:randomUUID(),transaction_id:tx,method,amount,kind,created_at:at,recorded_by:actor,charge_event_id:charge});
  const q=mk('QRIS',50000),cash=mk('Cash',30000),other=mk('Cash',35000,event),unrelated=mk('Transfer',10000);
  const rows=[q,cash,other,unrelated];
  const batches=[{transaction_id:tx,payment_ids:[cash.id,q.id]}];
  const charges=[{id:event,transaction_id:tx,amount:35000}];
  const result=groupReceiptPayments(rows,batches,charges);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),[
    {anchor:cash.id,paymentIds:[q.id,cash.id]},
    {anchor:other.id,paymentIds:[other.id]},
    {anchor:unrelated.id,paymentIds:[unrelated.id]},
  ]);
  assert.throws(()=>groupReceiptPayments(rows,[{transaction_id:tx,payment_ids:[q.id,randomUUID()]}],charges),/tidak cocok/);
  assert.throws(()=>groupReceiptPayments(rows,batches,[{...charges[0],amount:34000}]),/tidak dapat diverifikasi/);
  assert.equal(groupReceiptPayments([q,cash],[],[]).length,2); // Same timestamp is never proof.
});

test('one signed receipt carries both verified components and excludes same-batch payment from prior history',()=>{
  const first=randomUUID(),at='2026-12-05T14:00:00+07:00';
  const components=[{payment_id:first,method:'QRIS',amount:50000,created_at:at},{payment_id:fixture.payment_id,method:'Cash',amount:30000,created_at:at}];
  const request={...fixture,receipt_snapshot:{...fixture.receipt_snapshot,
    current_payment:{...fixture.receipt_snapshot.current_payment,amount:30000},
    payment_history:[{...components[0],kind:'payment'}],verified_payment_components:components}};
  const body=unpack(signature.signPos58OfficialPhysical(request,terminal,printPem,0)).payload;
  assert.deepEqual(body.payment_components,components);
  assert.deepEqual(body.payment_history,[]);
  assert.equal(body.total_paid,80000);
  assert.equal(body.current_payment.amount,30000); // Anchor still bound to actual ledger payment.
  assert.throws(()=>signature.signPos58OfficialPhysical({...request,receipt_snapshot:{...request.receipt_snapshot,payment_history:[]}},terminal,printPem,0),/tidak cocok/);
  assert.throws(()=>signature.signPos58OfficialPhysical({...request,receipt_snapshot:{...request.receipt_snapshot,verified_payment_components:[{...components[0],amount:51000},components[1]]}},terminal,printPem,0),/tidak cocok/);
});

test('browser requests one physical package for a verified two-method batch and retries its anchor key',async()=>{
  const ids=[randomUUID(),randomUUID()], writes=[],calls=[],map=new Map();
  const store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const folder={async getFileHandle(name){return{async createWritable(){return{async write(contents){writes.push({name,contents})},async close(){},async abort(){}}}}}};
  const route=load('src/lib/pos58-official-download.ts',{
    './receipt-payment-groups.functions':{listReceiptPaymentGroups:async()=>[{anchor:ids[1],paymentIds:ids}]},
    './pos58-official.functions':{downloadPos58OfficialPhysical:async({data})=>{calls.push(data);return{contents:'signed-group'}}}
  },{sessionStorage:store,crypto:{randomUUID}});
  await route.openPos58OfficialPrint(ids,folder);
  await route.openPos58OfficialPrint([ids[1]],folder);
  assert.equal(writes.length,2); // Exactly one file per click.
  assert.equal(calls[0].paymentId,ids[1]);
  assert.deepEqual(calls[0].groupPaymentIds,ids);
  assert.equal(calls[0].requestKey,calls[1].requestKey);
  assert.equal(writes[0].name,writes[1].name);
});

// ---- One receipt for one Tindakan Menginap confirmation (PR #511) ----
function stayFixture(){
  const tx=randomUUID(), actor=randomUUID(), at='2026-12-25T13:00:00.123456Z';
  const extendEvent=randomUUID(), guestEvent=randomUUID();
  const mk=(id,method,amount,charge)=>({id,transaction_id:tx,method,amount,kind:'payment',created_at:at,recorded_by:actor,charge_event_id:charge});
  // Ledger order is time, then UUID; fixed IDs keep the anchor deterministic.
  const a=mk('00000000-0000-4000-8000-000000000001','Cash',60000,extendEvent);
  const b=mk('00000000-0000-4000-8000-000000000002','QRIS',40000,extendEvent);
  const c=mk('00000000-0000-4000-8000-000000000003','QRIS',50000,guestEvent);
  const charges=[{id:extendEvent,transaction_id:tx,amount:100000,kind:'extend'},{id:guestEvent,transaction_id:tx,amount:50000,kind:'extra_guest'}];
  const stay={request_id:randomUUID(),transaction_id:tx,payment_ids:[a.id,b.id,c.id],room_id:randomUUID(),target_room_id:randomUUID(),
    package_id:randomUUID(),add_count:1,guest_count:2,old_deadline:'2026-12-25T15:00:00.000Z',new_deadline:'2026-12-25T17:00:00.000Z',
    move_fee:0,extend_fee:100000,guest_fee:50000,total:150000};
  return {tx,actor,at,a,b,c,rows:[a,b,c],charges,stay};
}
const stayActions=at=>[
  {kind:'room_transfer',event_amount:0,source_room:'03',source_type:'Standard',target_room:'11',target_type:'Superior'},
  {kind:'extend',event_amount:100000,extend_package:'Paket 2 Jam',deadline_before:'2026-12-25T15:00:00.000Z',deadline_after:'2026-12-25T17:00:00.000Z'},
  {kind:'extra_guest',event_amount:50000,previous_guest_count:2,added_count:1,current_guest_count:3},
];
function stayRequest(){
  const f=stayFixture(), part=p=>({payment_id:p.id,method:p.method,amount:p.amount,created_at:f.at});
  return {f,request:{...fixture,payment_id:f.c.id,receipt_snapshot:{...fixture.receipt_snapshot,
    current_payment:{method:'QRIS',amount:50000,kind:'payment',charge_kind:'extra_guest',created_at:f.at},
    payment_history:[{payment_id:randomUUID(),method:'Cash',amount:80000,kind:'payment',created_at:'2026-12-25T10:00:00Z'},
      {...part(f.a),kind:'payment',charge_kind:'extend'},{...part(f.b),kind:'payment',charge_kind:'extend'}],
    total_bill:230000,total_paid:230000,extend_charge:100000,extra_guest_charge:50000,
    verified_payment_components:[f.a,f.b,f.c].map(part),verified_stay_actions:stayActions(f.at)}}};
}

test('one confirmation with several stay actions is one receipt group; proof comes only from the batch record',()=>{
  const {groupReceiptPayments}=load('src/lib/receipt-payment-groups.server.ts');
  const f=stayFixture();
  const plain=JSON.parse(JSON.stringify(groupReceiptPayments(f.rows,[],f.charges)));
  assert.deepEqual(plain.map(g=>g.paymentIds),[[f.a.id,f.b.id],[f.c.id]]); // Before activation: one receipt per charge.
  const merged=JSON.parse(JSON.stringify(groupReceiptPayments(f.rows,[],f.charges,[f.stay])));
  assert.equal(merged.length,1);
  assert.deepEqual(merged[0].paymentIds,[f.a.id,f.b.id,f.c.id]);
  assert.equal(merged[0].anchor,f.c.id);
  assert.equal(merged[0].stay.request_id,f.stay.request_id);
  // A single action keeps its existing receipt format.
  const single={...f.stay,target_room_id:null,add_count:0,payment_ids:[f.a.id,f.b.id],guest_fee:0,total:100000};
  assert.deepEqual(JSON.parse(JSON.stringify(groupReceiptPayments(f.rows,[],f.charges,[single]))).map(g=>g.paymentIds),[[f.a.id,f.b.id],[f.c.id]]);
  // Wrong totals, missing members or foreign payments stop the receipt.
  assert.throws(()=>groupReceiptPayments(f.rows,[],f.charges,[{...f.stay,total:140000}]),/tidak dapat diverifikasi/);
  assert.throws(()=>groupReceiptPayments(f.rows,[],f.charges,[{...f.stay,payment_ids:[f.a.id,f.c.id],extend_fee:60000,total:110000}]),/tidak dapat diverifikasi/);
  assert.throws(()=>groupReceiptPayments(f.rows,[],f.charges,[{...f.stay,payment_ids:[f.a.id,f.b.id,randomUUID()]}]),/tidak dapat diverifikasi/);
  assert.throws(()=>groupReceiptPayments(f.rows,[],f.charges,[{...f.stay,transaction_id:randomUUID()}]),/tidak dapat diverifikasi/);
});

test('batch reader output is validated and the pending SQL is read-only, role-checked and unexposed to anon',()=>{
  const {parseStayActionBatches}=load('src/lib/receipt-payment-groups.server.ts');
  const f=stayFixture();
  assert.equal(parseStayActionBatches([f.stay],f.tx)[0].total,150000);
  assert.throws(()=>parseStayActionBatches([{...f.stay,total:'150000'}],f.tx),/tidak valid/);
  assert.throws(()=>parseStayActionBatches([f.stay],randomUUID()),/tidak valid/);
  assert.throws(()=>parseStayActionBatches({},f.tx),/tidak valid/);
  const sql=fs.readFileSync(path.join(__dirname,'..','supabase/pending/20261225_stay_action_receipt_batches.sql'),'utf8');
  assert.match(sql,/STABLE SECURITY DEFINER SET search_path TO ''/);
  assert.match(sql,/public\.can_frontdesk\(actor\)/);
  assert.match(sql,/REVOKE ALL ON FUNCTION public\.read_stay_action_receipt_batches\(uuid\) FROM PUBLIC, anon;/);
  assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.read_stay_action_receipt_batches\(uuid\) TO authenticated;/);
  assert.doesNotMatch(sql.replace(/^--.*$/gm,''),/\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE)\b/i);
  assert.doesNotMatch(sql,/b\.request\b/); // Reason and confirmation text are never returned.
  assert.equal(fs.readFileSync(path.join(__dirname,'..','drizzle/migrations/0038_stay_action_receipt_batches.sql'),'utf8'),sql,'Owner-approved migration must match reviewed SQL');
});

test('one signed receipt lists every stay action, both methods and one total; mismatches are refused',()=>{
  const {f,request}=stayRequest();
  const body=unpack(signature.signPos58OfficialPhysical(request,terminal,printPem,0)).payload;
  assert.deepEqual(body.stay_actions,stayActions(f.at));
  assert.equal(body.payment_components.length,3);
  assert.equal(body.payment_components.reduce((n,p)=>n+p.amount,0),150000);
  assert.equal(body.payment_history.length,1); // Same-confirmation payments are not "earlier" payments.
  assert.equal(body.payment_id,f.c.id);
  assert.ok(!('charge_details' in body));
  const snap=request.receipt_snapshot, sign=s=>signature.signPos58OfficialPhysical({...request,receipt_snapshot:s},terminal,printPem,0);
  assert.throws(()=>sign({...snap,verified_stay_actions:[snap.verified_stay_actions[0],{...snap.verified_stay_actions[1],event_amount:90000},snap.verified_stay_actions[2]]}),/tidak cocok/);
  assert.throws(()=>sign({...snap,verified_stay_actions:[snap.verified_stay_actions[1],snap.verified_stay_actions[1]]}),/tidak cocok/);
  assert.throws(()=>sign({...snap,payment_history:snap.payment_history.slice(0,2)}),/tidak cocok/);
  assert.throws(()=>sign({...snap,verified_payment_components:[snap.verified_payment_components[0],snap.verified_payment_components[0],snap.verified_payment_components[2]]}),/tidak cocok/);
  assert.throws(()=>signature.signPos58OfficialPhysical(request,terminal,printPem,0,'compact_charge'),/tidak cocok/);
  // Without the verified batch, three components are never accepted.
  const {verified_stay_actions:_drop,...noStay}=snap;
  assert.throws(()=>sign(noStay));
});

test('stay receipt details: paid actions use exact charge verification, free actions the batch record, fees must agree',async()=>{
  const f=stayFixture(), probes=[];
  const details={extend:stayActions(f.at)[1],extra_guest:stayActions(f.at)[2]};
  const rooms={[f.stay.room_id]:{room_number:'03',room_type_id:'t1'},[f.stay.target_room_id]:{room_number:'11',room_type_id:'t2'}};
  const types={t1:{name:'Standard'},t2:{name:'Superior'}};
  const client={from:table=>({select:()=>({eq:(_c,id)=>({maybeSingle:async()=>{
    const row=(table==='rooms'?rooms:types)[id]; return {data:row?{id,...row}:null,error:null};}})})})};
  const mod=load('src/lib/pos58-stay-receipt.server.ts',{'./pos58-charge-details.server':{withVerifiedPos58ChargeDetails:async bound=>{
    probes.push(bound.payment_id);
    const kind=bound.receipt_snapshot.current_payment.charge_kind;
    return {...bound,receipt_snapshot:{...bound.receipt_snapshot,verified_charge_details:details[kind]}};
  }}});
  const bound={payment_id:f.c.id,transaction_number:'BTRDTRX-TEST-001',receipt_snapshot:{current_payment:{method:'QRIS',amount:50000,charge_kind:'extra_guest'},verified_charge_details:details.extra_guest,total_bill:230000}};
  const out=await mod.withVerifiedPos58StayActions(bound,f.stay,f.rows,f.charges,client);
  assert.deepEqual(JSON.parse(JSON.stringify(out.receipt_snapshot.verified_stay_actions)),stayActions(f.at));
  assert.ok(!('verified_charge_details' in out.receipt_snapshot));
  assert.equal(out.receipt_snapshot.total_bill,230000);
  assert.deepEqual(probes,[f.b.id,f.c.id]); // One exact verification per charge event.
  await assert.rejects(mod.withVerifiedPos58StayActions(bound,{...f.stay,extend_fee:90000,guest_fee:60000},f.rows,f.charges,client),/belum dapat diverifikasi/);
  await assert.rejects(mod.withVerifiedPos58StayActions(bound,{...f.stay,new_deadline:'2026-12-25T18:00:00.000Z'},f.rows,f.charges,client),/belum dapat diverifikasi/);
  await assert.rejects(mod.withVerifiedPos58StayActions({...bound,payment_id:f.a.id},f.stay,f.rows,f.charges,client),/belum dapat diverifikasi/);
});

test('popup print sends exactly one package for one confirmation and refuses to split it',async()=>{
  const f=stayFixture(), ids=f.stay.payment_ids, writes=[],calls=[],map=new Map();
  const store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const folder={async getFileHandle(name){return{async createWritable(){return{async write(contents){writes.push({name,contents})},async close(){},async abort(){}}}}}};
  let groups=[{anchor:ids[2],paymentIds:ids,stay:f.stay}];
  const route=load('src/lib/pos58-official-download.ts',{
    './receipt-payment-groups.functions':{listReceiptPaymentGroups:async()=>groups},
    './pos58-official.functions':{downloadPos58OfficialPhysical:async({data})=>{calls.push(data);return{contents:'signed-stay'}}}
  },{sessionStorage:store,crypto:{randomUUID}});
  await route.openPos58OfficialPrint(ids,folder,undefined,true);
  assert.equal(writes.length,1);
  assert.equal(calls[0].paymentId,ids[2]);
  assert.deepEqual(calls[0].groupPaymentIds,ids);
  // Not yet activated: two charge groups must not become two receipts from the popup.
  groups=[{anchor:ids[1],paymentIds:ids.slice(0,2)},{anchor:ids[2],paymentIds:[ids[2]]}];
  await assert.rejects(route.openPos58OfficialPrint(ids,folder,undefined,true),/menunggu aktivasi Owner/);
  assert.equal(writes.length,1); assert.equal(calls.length,1);
  const dialog=fs.readFileSync(path.join(__dirname,'..','src/components/stay-actions-dialog.tsx'),'utf8');
  assert.ok(dialog.includes('<ReceiptPaymentsButton paymentIds={proofIds} label="Cetak Struk 58 mm" oneReceipt/>'));
  assert.ok(dialog.includes('Unduh PDF A5') && dialog.includes('>Selesai</Button>') && dialog.includes('Penyesuaian Layanan Berhasil'));
  assert.ok(!dialog.includes('Cetak gabungan POS58 belum tersedia'));
  const actions=fs.readFileSync(path.join(__dirname,'..','src/components/receipt-actions.tsx'),'utf8');
  assert.ok(actions.indexOf("if (oneReceipt) throw new Error('Cetak resmi POS58 belum aktif")<actions.indexOf('popup = openReceiptPrintWindow();'),'No browser print fallback for a combined receipt');
  const companion=fs.readFileSync(path.join(__dirname,'..','scripts/pos58-print-companion.ps1'),'utf8');
  assert.ok(companion.includes("(Master-Token C 'TINDAKAN MENGINAP')") && companion.includes('Assert-OfficialStayAction $action'));
  assert.ok(companion.includes("if($data.stay_actions){ return (Get-StayReceiptLines $data) }"));
});
