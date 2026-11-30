// Offline source contracts for Owner's approved employee-detail layout.
// No real employee data, Supabase requests, Auth changes, or Cloud mutations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const detail = read('src/components/detail-karyawan.tsx');
const css = read('src/components/detail-karyawan.css');
const server = read('src/lib/employee-account.functions.ts');
const employeeFns = read('src/lib/employee.functions.ts');
const form = read('src/components/form-karyawan.tsx');
const checks = [
  ['Employee personal phone displayed in account panel only', () => {
    const account = detail.slice(detail.indexOf('<Panel titre="Data Akun & Akses"'),detail.indexOf('<Panel titre="Data Identitas Pribadi"'));
    assert.ok(account.includes('<Champ label="Nomor HP / WhatsApp" value={p?.phone}'));
    assert.equal((detail.match(/<Champ label="Nomor HP \/ WhatsApp"/g)||[]).length,1);
  }],
  ['Emergency number is separate from employee personal phone', () => {
    const emergency = detail.slice(detail.indexOf('<Panel titre="Kontak Darurat"'),detail.indexOf('<Panel titre="Informasi Kepegawaian"'));
    assert.ok(emergency.includes('value={p?.emergency_phone}'));
    assert.ok(!emergency.includes('value={p?.phone}'));
    assert.ok(emergency.includes('value={p?.emergency_relation}'));
  }],
  ['Owner email is read-only and restricted by server-side role check', () => {
    assert.ok(detail.includes('getEmployeeAccountEmail'));
    assert.ok(server.includes('.middleware([requireSupabaseAuth])'));
    assert.ok(server.includes("rpc('has_role'"));
    assert.ok(server.includes("select('user_id')"));
    assert.ok(server.includes('auth.admin.getUserById'));
    assert.ok(server.includes('return { email: account.user.email ?? null }'));
    assert.ok(!server.includes('return account.user'));
  }],
  ['No plain or retrievable password field presented as available', () => {
    assert.ok(detail.includes('value="Tersimpan aman"'));
    assert.ok(detail.includes('Password awal hanya tersedia saat pendaftaran.'));
    assert.ok(!detail.includes('Rahasia — tidak dapat dibaca ulang'));
    assert.ok(!server.includes('encrypted_password'));
    assert.ok(!server.includes('password_hash'));
  }],
  ['Compact info note spans full account grid', () => {
    assert.ok(detail.includes('className="dk-note dk-note-full"'));
    assert.ok(css.includes('.dk-note-full { grid-column: 1 / -1; }'));
  }],
  ['Scrollable detail starts at top without changing photo/document layout', () => {
    assert.ok(detail.includes('useLayoutEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [item.id])'));
    assert.ok(detail.includes('<div className="dk-isi" ref={scrollRef}>'));
    assert.ok(detail.includes('<Panel titre="Pas Foto Wajah"'));
    assert.ok(css.includes('align-content: start'));
  }],
  ['Initial auto password remains visible during employee registration only', () => {
    assert.ok(form.includes('value={item ? \'Tidak dapat dibaca ulang\' : password}'));
    assert.ok(form.includes('Salin kata sandi awal'));
    assert.ok(!employeeFns.includes('auth.admin.updateUserById'));
  }],
  ['No payment, booking, or Cloud schema files involved', () => {
    assert.ok(!server.includes('finance_'));
    assert.ok(!server.includes('transactions'));
  }],
];
for(const [name,fn] of checks){ fn(); console.log('PASS:',name); }
console.log('PASS:',checks.length,'employee-detail offline contracts');
