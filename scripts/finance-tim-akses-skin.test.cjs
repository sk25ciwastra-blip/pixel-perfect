// Presentation-only gate: Tim & Akses skin for all Keuangan views.
// Runs without Cloud/DB; does not create transactions or alter financial state.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = (file) => fs.readFileSync(file,'utf8');
const team = read('src/components/tim-akses.css');
const skin = read('src/components/keuangan-tim-akses.css');
const finance = read('src/routes/keuangan.tsx');
const expense = read('src/components/riwayat-pengeluaran-keuangan.tsx');
const old = read('src/components/keuangan.css');
let count = 0;
function check(name, run) { run(); count++; console.log('PASS:',name); }

check('skin is loaded only by Keuangan after existing styles', () => {
  const standard = finance.indexOf("import '@/components/keuangan.css';");
  const newSkin = finance.indexOf("import '@/components/keuangan-tim-akses.css';");
  assert.ok(standard >= 0 && newSkin > standard);
  assert.ok(!read('src/routes/karyawan.tsx').includes('keuangan-tim-akses.css'));
  assert.ok(!read('src/routes/laporan.tsx').includes('keuangan-tim-akses.css'));
});
check('palette, font, relief derive from Tim & Akses tokens', () => {
  for (const token of ['--premium-paper','--premium-surface','--premium-ink','--premium-muted','--premium-line','--finance-paper-satin','--finance-paper-relief','--success-surface','--success-metal','--font-sans']) {
    assert.ok(team.includes(token), 'Tim & Akses missing '+token);
    assert.ok(skin.includes(token), 'Keuangan missing '+token);
  }
});
check('all nine existing finance views still exist and navigate', () => {
  const views = ['Ringkasan','Sesi Kas','Pengeluaran','Setoran','Refund','Komisi','Arus Kas','Riwayat','Closing'];
  for (const view of views) assert.ok(finance.includes("'"+view+"'"), view);
  assert.ok(finance.includes('className="kf-tabs"'));
  assert.ok(finance.includes('className="kf-kpis kf-session-kpis grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4"'));
  assert.ok(finance.includes('kf-session-kpi-section'));
  assert.ok(finance.includes('className="kf-halaman"'));
  assert.ok(finance.includes("tab === 'Pengeluaran' && <RiwayatPengeluaranKeuangan"));
  assert.ok(old.includes('.kf-grille.kf-focus { grid-template-columns:minmax(0,1fr); }'));
});
check('skin has no reordering, grids or display changes', () => {
  const stripped = skin.replace(/\/\*[\s\S]*?\*\//g,'');
  assert.doesNotMatch(stripped,/\b(grid-template(?:-columns|-rows)?|grid-area|grid-column|grid-row|order|flex-direction|display|position|visibility)\s*:/);
});
check('all finance cards, tables, filters and charts get the same text scale', () => {
  for (const token of ['.kf-kpis', '.kf-panel', '.kf-expense-warm-table', '.kf-komisi-table',
    '.kf-expense-day-nav', '.kf-periode', '.kf-chart-tip', '.kf-session-strip']) {
    assert.ok(skin.includes(token), token);
  }
  assert.ok(skin.includes('font-size: 12px'));
  assert.ok(skin.includes('font-size: 13px'));
  assert.ok(skin.includes('font-family: var(--font-sans'));
});
check('all finance-only overlays are included, no checkout dialog regression', () => {
  assert.ok(finance.includes('kf-deposit-feedback-dialog'));
  assert.ok(expense.includes('kf-expense-detail-dialog'));
  for (const selector of ['.kf-expense-detail-dialog','.kf-deposit-feedback-dialog',
    '.kf-closing-confirm-dialog','.kf-owner-review-choice','.kf-setoran-history-section']) {
    assert.ok(skin.includes(selector),selector);
  }
  assert.ok(finance.includes("rpc('finance_auto_closing_preview'"));
  assert.ok(finance.includes("rpc('close_finance_cash_session_allocated'"));
  assert.ok(finance.includes('calculateClosingAllocation('));
  assert.ok(finance.includes('closingConfirmInFlight.current = true'));
});
console.log('Finance Tim & Akses design guard:',count,'/',count,'PASS');
