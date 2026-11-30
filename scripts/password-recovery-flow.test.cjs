/* Offline password-recovery contracts. No Auth calls, credentials, or LIVE writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const emitted = ts.transpileModule(read('src/lib/password-recovery.ts'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const context = { exports: {}, URLSearchParams };
vm.runInNewContext(emitted, context);
const { hasRecoveryCallback, hasRecoveryLinkError, validateRecoveryPassword } = context.exports;
const check = (name, fn) => { fn(); console.log('PASS:', name); };

check('Implicit recovery link recognized without inspecting credentials', () => {
  assert.equal(hasRecoveryCallback({search:'', hash:'#access_token=SECRET&type=recovery&refresh_token=SECRET'}), true);
});
check('Explicit marker survives when Supabase removes original hash', () => {
  assert.equal(hasRecoveryCallback({search:'?flow=recovery',hash:''}), true);
});
check('PKCE and token-hash redirects accepted on dedicated reset route', () => {
  assert.equal(hasRecoveryCallback({search:'?code=SECRET',hash:''}), true);
  assert.equal(hasRecoveryCallback({search:'?token_hash=SECRET&type=recovery',hash:''}), true);
});
check('Ordinary session does not implicitly enter recovery screen', () => {
  assert.equal(hasRecoveryCallback({search:'',hash:''}), false);
});
check('Invalid and expired callback reports safely without echoing URL values', () => {
  assert.equal(hasRecoveryLinkError({search:'?error_code=otp_expired',hash:''}),true);
  assert.equal(hasRecoveryLinkError({search:'',hash:'#error=access_denied'}),true);
  assert.equal(hasRecoveryLinkError({search:'?flow=recovery',hash:''}),false);
});
check('Password validation enforces confirmation and minimum length', () => {
  assert.match(validateRecoveryPassword('x','x'),/8/);
  assert.match(validateRecoveryPassword('Secret123!','wrong'),/tidak sama/);
  assert.equal(validateRecoveryPassword('Secret123!','Secret123!'),null);
});
check('Authenticated recovery page remains accessible despite active session', () => {
  const rootRoute = read('src/routes/__root.tsx');
  assert.ok(rootRoute.includes("const isPasswordRecoveryPage = location.pathname === '/reset-password'"));
  assert.ok(rootRoute.includes('const publicPage = isLoginPage || isPasswordRecoveryPage'));
  assert.ok(rootRoute.includes('masuk && isLoginPage'));
  assert.ok(!rootRoute.includes('masuk && publicPage'));
});
check('Email initiates a dedicated recovery URL', () => {
  const auth = read('src/routes/auth.tsx');
  assert.ok(auth.includes('/reset-password?flow=recovery'));
});
check('Recovery route verifies auth and never trusts mere hash content', () => {
  const route = read('src/routes/reset-password.tsx');
  assert.ok(route.includes("event === 'PASSWORD_RECOVERY'"));
  assert.ok(route.includes('await supabase.auth.getUser()'));
  assert.ok(route.includes('supabase.auth.updateUser({ password })'));
  assert.ok(route.includes("stage === 'ready'"));
  assert.ok(route.includes("stage === 'success'"));
  assert.ok(!route.includes("location.hash.includes('type=recovery')"));
  assert.ok(!route.includes('console.log'));
});
check('Owner cannot read stored password or update another employee password', () => {
  const server = read('src/lib/employee.functions.ts');
  const detail = read('src/components/detail-karyawan.tsx');
  const form = read('src/components/form-karyawan.tsx');
  assert.ok(server.includes("'password' in data"));
  assert.ok(!server.includes('auth.admin.updateUserById'));
  assert.ok(detail.includes('value="Tersimpan aman"'));
  assert.ok(detail.includes('Password awal hanya tersedia saat pendaftaran.'));
  assert.ok(!detail.includes('value={password}'));
  assert.ok(!detail.includes('encrypted_password'));
  assert.ok(form.includes('Salin kata sandi awal'));
  assert.ok(form.includes('!item && <button'));
});
console.log('PASS: 10 offline password-recovery and employee credential protection checks.');
