// Browser cascade regression without loading the app, users or any backend.
// The fixture uses the actual relevant source styles, with feature CSS loaded last.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const styles = read('src/styles.css');
const root = styles.slice(styles.indexOf(':root {'), styles.indexOf('\n.dark {'));
const files = ['premium-select','premium-date-time','keuangan','keuangan-tim-akses','transaksi-warm','notifikasi-operasional','tim-akses','booking-transaksi-table','checkout-premium-popup','owner-account-cards','food-beverage'];
const css = root + '\n*{scrollbar-width:thin;scrollbar-color:oklch(0.6 0.08 82 / 0.45) transparent;}\n' +
  '.tabel-tamu-premium > div{scrollbar-color:var(--gold-krem) var(--premium-paper)}\n' +
  read('src/components/mode-tampilan.css') + '\n' +
  files.map(f => read('src/components/' + f + '.css')).join('\n') + '\n' +
  read('src/routes/pengaturan-manajemen-kamar.css');
const html = `<!doctype html><html data-mode-tampilan="malam"><meta charset="utf-8"><style>${css}</style><body>
<div id="nested" style="--gold:#b89249;overflow:auto"><div style="height:200px"></div></div>
<div class="ta-table-scroll" id="team"></div><div class="tx-table-page"><div class="tx-table-scroll" id="trx"></div><div class="tx-payments-cash" id="cash"></div></div>
<div class="kf-closing-confirm-dialog" id="closing"></div><div class="b25-notice-dialog" id="notice"></div>
<div class="tabel-tamu-premium"><div id="guest"></div></div>
<div data-orientation="vertical" data-state="visible"><div class="rounded-full bg-border" id="radix"></div></div>
<div id="probe" style="color:var(--mode-scroll-thumb)"></div>
<button class="b25-select-trigger" id="select"><svg class="b25-select-chevron" id="chevron"></svg></button>
<div class="b25-select-option" data-state="checked" id="option"></div>
<div class="b25-date-calendar"><div class="rdp-selected"><button class="rdp-day_button" id="date"></button></div></div>
<div class="b25-date-actions"><button class="b25-date-apply" id="apply"></button></div>
<div class="mk-page"><span class="mk-room-number" id="room"></span><span class="mk-condition-dirty" id="dirty"></span></div>
<div class="bk-table-page"><div class="bk-card-number"><button class="tx-trx-link" id="booking"></button></div></div>
<div class="kf-halaman"><button class="kf-closing-pending-review" id="review"></button></div>
<div class="owner-accounts-channel"><button aria-pressed="true" id="owner"></button></div>
<div class="fnb-stage-card" aria-pressed="true" id="fnb"></div>
<pre id="result">NOT_RUN</pre><script>
const ids=['nested','team','trx','closing','notice','guest','radix','chevron','option','date','apply','room','dirty','cash','booking','review','owner','fnb'];
const snap=()=>Object.fromEntries(ids.map(id=>{let s=getComputedStyle(document.getElementById(id));return [id,[s.scrollbarColor,s.color,s.backgroundColor,s.backgroundImage,s.borderTopColor]]}));
const night=snap();document.documentElement.dataset.modeTampilan='pagi';const day=snap();
const blue=getComputedStyle(document.getElementById('probe')).color;
const failures=[];let c=0;const check=(cond,name)=>{c++;if(!cond)failures.push(name)};
for(const id of ['nested','team','trx','closing','notice','guest'])check(day[id][0].startsWith(blue),id+' scrollbar '+day[id][0]);
check(day.radix[2]===blue,'radix thumb '+day.radix[2]);
for(const id of ['chevron','option','date','apply','room','booking','review','owner','fnb'])check(day[id].slice(1).join()!=night[id].slice(1).join(),id+' accent');
for(const id of ['dirty','cash'])check(day[id].slice(1).join()===night[id].slice(1).join(),id+' semantic');
document.documentElement.dataset.modeTampilan='malam';check(JSON.stringify(snap())===JSON.stringify(night),'night restored');
document.getElementById('result').textContent=JSON.stringify({checks:c,failures});
</script></body></html>`;
const dir = mkdtempSync(join(tmpdir(), 'b25-mode-'));
try {
  const fixture = join(dir, 'mode.html');
  writeFileSync(fixture, html);
  const browser = process.env.CHROME_BIN || 'google-chrome';
  const run = spawnSync(browser, ['--headless','--no-sandbox','--disable-gpu','--no-proxy-server','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom','file://'+fixture], {encoding:'utf8', maxBuffer: 8*1024*1024, timeout:30000});
  assert.equal(run.status, 0, run.error?.message || run.stderr);
  const match = run.stdout.match(/<pre id="result">([^<]*)<\/pre>/);
  assert.ok(match && match[1] !== 'NOT_RUN', 'Browser fixture did not run');
  const result = JSON.parse(match[1]);
  assert.deepEqual(result.failures, []);
  console.log('PASS: '+result.checks+' browser cascade checks (morning, night restore, semantic colours).');
} finally { rmSync(dir, {recursive:true, force:true}); }
