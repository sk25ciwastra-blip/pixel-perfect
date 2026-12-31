// Browser-only synthetic Dashboard geometry; no LIVE credentials, network or transaction.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '../node_modules/.dashboard-browser-tools/node_modules/playwright/index.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const css=read('src/components/dashboard-stay-kpis.css')+'\n'+read('src/components/dashboard-fnb-summary.css');
const component=read('src/components/dashboard-fnb-summary.tsx');
assert.ok(component.includes("open?'OPEN':'CLOSED'"));
assert.ok(component.includes('onClick={()=>setStage(key)}')&&component.includes('dashboardStage={stage}'));
assert.ok(component.includes('fnbPaidTurnover')&&component.includes('aria-label="Lihat Aktivitas Pesanan"'));
assert.ok(!component.includes('QR BUKA')&&!component.includes('db-fnb-stage-top'));
const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 2h20v20H2z" fill="none" stroke="currentColor"/></svg>';
const heading=(label)=>'<header class="db-kpi-heading">'+icon+'<h2>'+label+'</h2></header>';
const tiles=(labels)=>'<div class="db-kpi-tiles">'+labels.map(x=>'<button><span>'+x+'</span><b>10</b></button>').join('')+'</div>';
const metric='<div class="db-occupancy-ring"></div><div class="db-occupancy-count"><strong class="db-activity-total">8 <span class="db-occupancy-capacity">/ 11</span></strong><p class="db-activity-caption">Jumlah kamar</p></div>';
const panel=(status,amount,count)=>'<article class="panel-mewah db-fnb-summary db-fnb-current"><header class="db-fnb-heading db-kpi-heading">'+icon+'<h2>Dapur Baturaden</h2><span class="db-fnb-qr-state" data-open="'+(status==='OPEN'?'true':status==='CLOSED'?'false':'unknown')+'"><i></i>'+status+'</span></header><div class="db-fnb-stages">'+['Pesanan Masuk','Sedang Disiapkan','Siap Diantar','Selesai Hari Ini'].map((s,i)=>'<button class="db-fnb-stage" data-tone="'+['incoming','preparing','ready','complete'][i]+'">'+icon+'<span>'+s+'</span><strong>'+count+'</strong></button>').join('')+'</div><div class="db-fnb-turnover"><div class="db-fnb-turnover-value"><span>Omzet F&B Hari Ini</span><strong>'+amount+'</strong></div><a class="db-fnb-link" href="#orders"><span>Lihat Aktivitas</span>'+icon+'</a></div></article>';
const document=(panel,mode)=>`<html data-mode-tampilan="${mode}"><head><style>
*{box-sizing:border-box} body{margin:0;font:14px Arial,sans-serif;color:var(--foreground);background:#202020} h2,p{margin:0} button{font:inherit;color:inherit;background:none}
:root{--gold:#d0a950;--gold-light:#edcf85;--border:#655133;--card:#181818;--background:#101010;--foreground:#f9f6ee;--muted-foreground:#d0cbbb}
:root[data-mode-tampilan=pagi]{--gold:#68c6ef;--gold-light:#92d7f0;--border:#385969}
.panel-mewah{border:1px solid var(--border);border-radius:18px;background:var(--card)}
.db-dashboard-root{margin-inline:16px}.db-top-kpi-layout{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
@media(min-width:1280px){.db-dashboard-root{margin-left:248px;margin-right:20px}}
.quick-fixture{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:16px}
.quick-fixture button{border:1px solid var(--border);border-radius:8px;min-height:58px}
${css}</style></head><body><main class="db-dashboard-root"><div class="db-top-kpi-layout db-top-kpi-desktop"><section class="panel-mewah" aria-labelledby="judul-aksi-cepat" style="padding:14px"><h2 id="judul-aksi-cepat">AKSI CEPAT</h2><div class="quick-fixture"><button>CHECK-IN</button><button>RESERVASI</button><button>EXPENSE</button><button>ORDER</button></div></section><div class="db-stay-kpis"><div class="db-stay-mini-stack" style="grid-template-rows:1fr">${panel}</div><article class="db-stay-activity panel-mewah">${heading('Rincian Aktivitas Hari Ini')}<div class="db-activity-main db-transactions-main">${metric}</div>${tiles(['Tamu Baru','Tamu Lama'])}</article><div class="db-occupancy-card"><article class="db-occupancy-detail panel-mewah">${heading('Kamar Terisi')}<div class="db-occupancy-main">${metric}</div>${tiles(['Standard','Superior','Deluxe']).replace('db-kpi-tiles','db-kpi-tiles db-occupancy-tiles')}</article></div></div></div></main></body></html>`;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
 const page=await browser.newPage();
 for(const width of [1920,1440,1280,768,390,375,320]){
  await page.setViewportSize({width,height:900});
  for(const mode of ['pagi','malam']){
   await page.setContent(document('<article class="panel-mewah db-fnb-summary">'+heading('Dapur Baturaden')+'</article>',mode));
   const baseline=await page.locator('.db-top-kpi-layout').evaluate(e=>e.getBoundingClientRect().height);
   for(const status of ['OPEN','CLOSED','—']){
    await page.setContent(document(panel(status,'Rp147.000','5'),mode));
    const result=await page.evaluate(()=>{
     const q=s=>document.querySelector(s), rect=e=>e.getBoundingClientRect(),a=q('.db-fnb-current'),p=rect(a),status=rect(q('.db-fnb-qr-state'));
     const overflow=[...a.querySelectorAll('header,h2,button,button span,button strong,.db-fnb-turnover,.db-fnb-link,.db-fnb-turnover-value')].filter(e=>e.scrollWidth>e.clientWidth+2||rect(e).right>p.right+1||rect(e).left<p.left-1).map(e=>e.className||e.textContent);
     const row=rect(q('.db-top-kpi-layout')).height;
     const heights=['section[aria-labelledby="judul-aksi-cepat"]','.db-fnb-current','.db-stay-activity','.db-occupancy-detail'].map(s=>rect(q(s)).height);
     return {overflow,statusInside:status.right<=p.right&&status.left>=p.left,row,heights,bodyOverflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.deepEqual(result.overflow,[],JSON.stringify({width,mode,status,...result}));
    assert.ok(result.statusInside&&!result.bodyOverflow,JSON.stringify({width,mode,status,...result}));
    if(width>=1280){
     assert.ok(result.row<=baseline+6,JSON.stringify({width,mode,status,baseline,...result}));
     assert.ok(Math.max(...result.heights)-Math.min(...result.heights)<=2,JSON.stringify({width,mode,status,...result}));
    }
    console.log('PASS',width,mode,status,'row',result.row,'baseline',baseline);
   }
  }
 }
} finally {await browser.close();}
