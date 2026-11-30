// Prevent Android PWA dropdown regression caused by remounting native <select>
 // on the dashboard's once-per-second refresh. No Cloud/transaction calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
const selectStart = source.indexOf("function PilihPengeluaran(");
const formStart = source.indexOf("function FormulirPengeluaran(");
const nextFn = source.indexOf("function salamWaktu(", formStart);
assert.ok(selectStart > 0 && formStart > selectStart && nextFn > formStart, "Expense native select must be declared at module scope, before FormulirPengeluaran");
const form = source.slice(formStart, nextFn);
assert.ok(!form.includes("const Pilih ="), "Do not define a dropdown component inside the stateful form");
assert.ok(!form.includes("function PilihPengeluaran("), "Do not create a new component type during re-renders");
assert.equal((form.match(/<PilihPengeluaran /g) ?? []).length, 2, "Both expense selects must reuse the same stable component");
for (const field of ['nilai={kategori}', 'nilai={keperluan}']) {
  assert.ok(form.includes(field), `Missing controlled expense dropdown: ${field}`);
}
assert.ok(source.includes("setSekarang(Date.now())"), "Keep the realtime clock while keeping expense fields stable");
const stable = source.slice(selectStart, formStart);
assert.ok(stable.includes("onChange={(e) => ubah(e.target.value)}"), "Native select should still update selected value");
assert.ok(stable.includes("disabled={!daftarSiap || daftar.length === 0}"), "Respect loading/no-option guard");
assert.ok(stable.includes("daftar.map((o)"), "Keep owner-defined expense options");
console.log("PASS: Expense dropdown identity remains stable across dashboard rerenders");
