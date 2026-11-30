import assert from 'node:assert/strict';
import { formatMoneyInput, normalizeMoneyInput } from '../src/lib/money-format.ts';
for (const [raw, display] of [['5','5'],['50','50'],['500','500'],['5000','5.000'],['50000','50.000'],['500000','500.000'],['1250000','1.250.000'],['',''],['0','0']]) {
  assert.equal(formatMoneyInput(raw), display);
  assert.equal(normalizeMoneyInput(display), raw);
}
assert.equal(normalizeMoneyInput('Rp 50.000'), '50000');
assert.equal(formatMoneyInput('-10000'), '-10.000');
assert.equal(normalizeMoneyInput('0005000'), '5000');
console.log('Money input formatting PASS');
