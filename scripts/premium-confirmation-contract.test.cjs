// Static regression checks; no production data access.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const p = path.join(dir, entry.name);
  return entry.isDirectory() ? files(p) : [p];
});
const native = /\b(?:window|globalThis)\s*\.\s*(?:confirm|prompt|alert)\s*\(/;
for (const file of files(path.join(root, 'src')).filter(f => /\.[jt]sx?$/.test(f))) {
  assert.ok(!native.test(fs.readFileSync(file, 'utf8')), 'Native modal remains in ' + file);
}
const modal = read('src/components/premium-confirmation.tsx');
assert.ok(modal.includes('AlertDialog.Cancel asChild') && modal.includes('AlertDialog.Action asChild'));
assert.ok(modal.includes('if (signal.aborted || pending.current) return Promise.resolve(null)'));
assert.ok(modal.includes('controller.abort()') && modal.includes('return signal.aborted ? null : result'));
assert.ok(modal.includes('disabled={options.reasonRequired && !reason.trim()}'));
assert.ok(modal.includes("finish(options.reasonRequired ? reason.trim() : '')"));
assert.ok(modal.includes('if (!open) finish(null)'));
assert.ok(!modal.includes('<X '));
assert.ok(read('src/routes/__root.tsx').includes('<PremiumConfirmationProvider><AccessGate><Outlet />'));
const hk = read('src/routes/housekeeping.tsx');
const override = hk.slice(hk.indexOf('async function overrideReady('), hk.indexOf('async function savedChecklist('));
assert.ok(override.includes("if (!canOverride || !['dirty', 'cleaning'].includes(room.status) || processingId) return;"));
assert.ok(override.includes('reasonRequired: true') && override.includes('if (!reason?.trim()) return;'));
assert.ok(override.indexOf('await askConfirmation(') < override.indexOf("supabase.rpc('override_room_ready'"));
assert.ok(override.includes('_note: reason.trim()'));
const checklist = read('src/components/checklist-housekeeping.tsx');
const legacy = checklist.slice(checklist.indexOf('async function saveLegacyFallback('));
assert.ok(legacy.indexOf('await askConfirmation(') < legacy.indexOf("rpc('record_housekeeping_maintenance'"));
assert.ok(legacy.includes("currentRoom?.status !== 'cleaning'"));
for (const file of ['src/components/form-karyawan.tsx', 'src/components/formulir-pemesanan.tsx', 'src/components/papan-informasi.tsx', 'src/routes/index.tsx', 'src/routes/tamu.tsx']) {
  assert.ok(read(file).includes('await askConfirmation('), file + ' must await confirmation');
}
console.log('PASS: shared premium confirmation, cancellation, reason validation, guarded operations, no native modal calls in src');
