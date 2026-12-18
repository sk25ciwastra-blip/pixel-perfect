const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');

const css = readFileSync('src/components/dashboard-panel.css', 'utf8');
const route = readFileSync('src/routes/index.tsx', 'utf8');
assert.match(route, /className="db-activity-payment-method" title=\{metodeDitampilkan\}>\{metodeDitampilkan\}/);
assert.equal((route.match(/<colgroup><col \/><col \/><col \/><col \/><col \/><\/colgroup>/g) || []).length, 2);

const methods = ['TRANSFER', 'CASH', 'QRIS', 'CASH · TRANSFER', 'QRIS · TRANSFER', 'CASH · QRIS · TRANSFER'];
const columns = '<colgroup><col/><col/><col/><col/><col/></colgroup>';
const headings = '<thead><tr><th>Waktu</th><th>Detail Transaksi</th><th>ID Transaksi</th><th>Metode</th><th>Nominal</th></tr></thead>';
const body = methods.map(method => '<tr><td>12.00</td><td class="db-activity-identity"><p class="db-activity-name">CHECK-IN</p></td><td><span class="db-activity-number">BTRDTRX-000289</span></td><td><span class="db-activity-payment-method">' + method + '</span></td><td><span class="db-activity-amount">+Rp160.000</span></td></tr>').join('');
const cases = [
  { viewport: 1280, panel: 320 },
  { viewport: 1366, panel: 350 },
  { viewport: 1440, panel: 400 },
  { viewport: 1920, panel: 520 },
  { viewport: 1024, panel: 820 },
  { viewport: 390, panel: 340 },
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const font of ['Arial, sans-serif', 'system-ui, sans-serif']) {
      const page = await browser.newPage();
      for (const entry of cases) {
        await page.setViewportSize({ width: entry.viewport, height: 900 });
        await page.setContent('<style>*{box-sizing:border-box}body{margin:0;--font-sans:'+font+';--premium-ink:#222;--premium-paper:#fff;--premium-line:#ddd;--premium-highlight:#f7efdc;--success-paper:#fff;--premium-surface:#fff;--gold-dark:#9c8039}.fixture{width:'+entry.panel+'px}.db-activity-table{margin:0 16px;display:flex;flex-direction:column;height:240px}.db-activity-table-inner{display:flex;flex-direction:column;flex:1 1 0%;width:100%}.db-activity-table-scroll{flex:1 1 0%}'+css+'</style><section class="fixture db-panel-operasional"><div class="db-activity-table"><div class="db-activity-table-inner"><div class="db-activity-table-head"><table class="db-activity-grid">'+columns+headings+'</table></div><div class="db-activity-table-scroll"><table class="db-activity-grid">'+columns+'<tbody>'+body+'</tbody></table></div></div></div></section>');
        const result = await page.evaluate(() => {
          const heading = document.querySelector('.db-activity-table-head th:nth-child(4)').getBoundingClientRect();
          const cells = [...document.querySelectorAll('.db-activity-payment-method')].map(span => {
            const cell = span.parentElement.getBoundingClientRect();
            const node = span.firstChild;
            const words = [...node.textContent.matchAll(/CASH|QRIS|TRANSFER/g)].map(match => {
              const range = document.createRange();
              range.setStart(node, match.index);
              range.setEnd(node, match.index + match[0].length);
              const rect = range.getBoundingClientRect();
              return { word: match[0], lines: range.getClientRects().length, inside: rect.left >= cell.left - 1 && rect.right <= cell.right + 1 };
            });
            return { width: cell.width, aligned: Math.abs(cell.left - heading.left) <= 1 && Math.abs(cell.right - heading.right) <= 1, words };
          });
          const frame = document.querySelector('.db-activity-table');
          return { cells, phoneScroll: frame.scrollWidth > frame.clientWidth };
        });
        for (const cell of result.cells) {
          assert.ok(cell.aligned, 'Header/body column positions differ: '+JSON.stringify({entry, cell}));
          if (entry.viewport >= 1280) assert.ok(cell.width >= 83, 'Desktop method column is too narrow: '+JSON.stringify({entry, cell}));
          for (const word of cell.words) assert.ok(word.inside && word.lines === 1, 'Payment label clipped or split: '+JSON.stringify({entry, cell, word}));
        }
        if (entry.viewport <= 640) assert.equal(result.phoneScroll, true, 'Mobile horizontal scroll must be preserved');
        console.log('PASS', entry.viewport, 'panel', entry.panel, font);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
