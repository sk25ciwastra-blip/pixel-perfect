// Real Chromium constraint validation, isolated fixture, no application accounts/data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const read = file => fs.readFileSync(file, 'utf8');
const source = read('src/lib/premium-form-validation.ts');
const root = read('src/routes/__root.tsx');
assert.ok(root.includes('installPremiumFormValidation(document)'));
assert.ok(!source.includes('noValidate') && !source.includes('.submit('));
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
}}).outputText;
const fixture = async function () {
  const check = (value, label) => { if (!value) throw new Error(label); };
  const settle = () => new Promise(resolve => setTimeout(resolve, 25));
  const form = document.querySelector('form');
  const email = document.querySelector('#email');
  const room = document.querySelector('#room');
  const amount = document.querySelector('#amount');
  const terms = document.querySelector('#terms');
  const date = document.querySelector('#date');
  const time = document.querySelector('#time');
  const feedback = () => document.querySelector('.b25-validation-feedback');
  let submits = 0;
  let invalidCount = 0;
  let allCanceled = true;
  form.addEventListener('submit', event => { event.preventDefault(); submits++; });
  const stop = exports.installPremiumFormValidation(document);
  document.addEventListener('invalid', event => {
    invalidCount++;
    allCanceled &&= event.defaultPrevented;
  }, true);
  const change = (field, value) => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const submit = async () => { form.requestSubmit(); await settle(); };
  await submit();
  check(submits === 0 && invalidCount >= 4 && allCanceled, 'Native constraint guards still block submit; default UI canceled');
  check(document.activeElement === email, 'Only first invalid receives focus');
  check(feedback()?.textContent === 'Kolom ini wajib diisi.', 'Indonesian required feedback');
  check(email.getAttribute('aria-describedby').includes('original-help') &&
    email.getAttribute('aria-describedby').includes(feedback().id), 'Original help retained with accessible error');
  check(email.getAttribute('aria-invalid') === 'true', 'Field marked invalid');
  const rect = feedback().getBoundingClientRect();
  check(rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth + 1 && rect.top >= 0 && rect.bottom <= innerHeight + 1, 'Feedback fits viewport');
  change(email, 'wrong');
  await settle();
  check(feedback()?.textContent === 'Masukkan alamat email yang valid.', 'Invalid format feedback updates');
  change(email, 'crew@example.test');
  await settle();
  check(!feedback() && email.getAttribute('aria-describedby') === 'original-help' &&
    email.getAttribute('aria-invalid') === 'false', 'Correction removes error and restores original attributes');
  await submit();
  check(submits === 0 && document.activeElement === room && feedback()?.textContent.includes('pilih'), 'Required dropdown still blocked');
  change(room, '02');
  await settle();
  await submit();
  check(document.activeElement === amount && feedback()?.textContent === 'Nilai minimal 1.', 'Numeric minimum enforced');
  change(amount, '20');
  await settle();
  await submit();
  check(feedback()?.textContent === 'Nilai maksimal 10.', 'Numeric maximum enforced');
  change(amount, '5');
  await settle();
  await submit();
  check(document.activeElement === terms && feedback()?.textContent.includes('dikonfirmasi'), 'Required checkbox enforced');
  terms.checked = true;
  terms.dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
  await submit();
  check(document.activeElement === date && feedback()?.textContent === 'Silakan pilih tanggal.', 'Required date enforced');
  change(date, '2026-12-11');
  await settle();
  await submit();
  check(document.activeElement === time && feedback()?.textContent === 'Silakan pilih waktu.', 'Required time enforced');
  change(time, '13:00');
  await settle();
  await submit();
  check(submits === 1 && !feedback(), 'Valid form submits exactly once');
  change(email, '');
  await submit();
  check(Boolean(feedback()), 'Feedback reappears after invalid resubmit');
  email.remove();
  await settle();
  check(!feedback(), 'Removed control cleans up feedback');
  change(room, '');
  await submit();
  check(Boolean(feedback()), 'Feedback works after form changes');
  const proxyTrigger = document.createElement('button');
  proxyTrigger.type = 'button'; proxyTrigger.id = 'premium-test-trigger'; proxyTrigger.textContent = 'Pilih kamar';
  room.parentElement.insertBefore(proxyTrigger, room);
  room.setAttribute('data-b25-select-proxy', proxyTrigger.id);
  room.hidden = true; room.style.display = 'none';
  await submit();
  check(document.activeElement === proxyTrigger && proxyTrigger.getAttribute('aria-invalid') === 'true' && Boolean(feedback()), 'Hidden native proxy blocks submission and focuses visible custom trigger');
  change(room, '02'); await settle();
  check(!feedback() && !proxyTrigger.hasAttribute('data-b25-invalid'), 'Valid proxy clears visible error');
  stop();
  check(!feedback() && !room.hasAttribute('data-b25-invalid'), 'Unmount cleans up feedback and field state');
};
const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
  read('src/components/premium-form-validation.css') +
  'body{margin:16px;font:16px system-ui}form{display:grid;gap:18px;max-width:440px}input,select{min-height:36px;box-sizing:border-box;max-width:100%}</style></head><body>' +
  '<form><input id="email" type="email" required aria-describedby="original-help" aria-invalid="false"><span id="original-help">Email akun</span>' +
  '<select id="room" required><option value="">Pilih</option><option value="02">02</option></select>' +
  '<input id="amount" type="number" required min="1" max="10" value="0">' +
  '<input id="terms" type="checkbox" required><input id="date" type="date" required><input id="time" type="time" required><button>Submit</button></form>' +
  '<pre id="result">PENDING</pre><script>const exports={};\n' + compiled +
  '\n(' + fixture.toString() + ')().then(()=>document.getElementById("result").textContent="B25_BROWSER_PASS").catch(error=>document.getElementById("result").textContent="B25_BROWSER_FAIL: "+error.message);</script></body></html>';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b25-validation-'));
try {
  const file = path.join(dir, 'fixture.html');
  fs.writeFileSync(file, html);
  const chrome = process.env.CHROME_BIN || ['google-chrome', 'chromium', 'chromium-browser'].find(bin =>
    spawnSync(bin, ['--version'], { encoding: 'utf8' }).status === 0);
  assert.ok(chrome, 'Chromium executable required');
  for (const size of ['400,800', '1366,900']) {
    const result = spawnSync(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--user-data-dir=' + path.join(dir, size), '--window-size=' + size, '--virtual-time-budget=10000',
      '--dump-dom', pathToFileURL(file).href], { encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    assert.ok(result.stdout.includes('<pre id="result">B25_BROWSER_PASS</pre>'),
      result.stdout.match(/<pre id="result">[^<]*<\/pre>/)?.[0] || 'No test result');
    console.log('PASS: Chromium isolated validation fixture, requested window ' + size);
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
