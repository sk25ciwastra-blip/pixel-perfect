const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = path => fs.readFileSync(path, 'utf8');
const component = read('src/components/premium-select.tsx');
assert.ok(component.includes('@radix-ui/react-select'));
assert.ok(component.includes("const encoded = (v: string) => 'option:' + v"));
assert.ok(component.includes('!option.props.hidden'));
assert.ok(component.includes('!item.props.disabled'));
assert.ok(component.includes('data-b25-select-proxy={id}'));
assert.ok(component.includes('required={required ?? false}') && component.includes('disabled={disabled ?? false}'));
assert.ok(component.includes("value={selected ? value : ''}") && component.includes('change(optionValue(option))') && component.includes('onChange?.({ target: { value: next } })'));
const validation = read('src/lib/premium-form-validation.ts');
assert.ok(validation.includes("field.getAttribute('data-b25-select-proxy')"));
assert.ok(validation.includes('target.focus({ preventScroll: true })'));
const expected = {
  'src/components/formulir-pemesanan.tsx':3,
  'src/routes/index.tsx':1,
  'src/routes/booking.tsx':4,
  'src/components/booking-revision-dialog.tsx':3,
  'src/components/finance-expense-mutation.tsx':2,
  'src/components/checkout-time-resolution.tsx':1,
};
for (const [path,count] of Object.entries(expected)) {
  const source = read(path);
  assert.equal((source.match(/<PremiumSelect\b/g)||[]).length,count,path);
  assert.equal((source.match(/<\/PremiumSelect>/g)||[]).length,count,path);
  assert.ok(!/<select\s/.test(source), path + ' native dropdown still exposed');
}
console.log('PASS: 14 operational dropdown call sites use shared component and validation proxy');
