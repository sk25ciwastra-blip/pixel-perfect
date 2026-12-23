import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.B25_PLAYWRIGHT_MODULE);
const browser=await chromium.launch({headless:true});
const origin='http://127.0.0.1:4187';
const dir='test-results/kinerja-preview';
await mkdir(dir,{recursive:true});
try{
 for(const size of [{width:1280,height:900},{width:390,height:844}]){
  const page=await browser.newPage({viewport:size});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Deny any external network requests in the synthetic browser fixture.
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  for(let i=0;i<40;i++){try{await page.goto(origin+'/qa/kinerja-preview.html');break;}catch(e){if(i===39)throw e;await new Promise(r=>setTimeout(r,500));}}
  await page.getByRole('heading',{name:'Kinerja Karyawan',exact:true}).waitFor();
  assert.equal(await page.locator('.kk-card').count(),3);
  assert.equal(await page.getByRole('heading',{name:'Kinerja Karyawan',exact:true}).count(),1);
  const photo=page.locator('[data-header-tema="kinerja-tim"] img');
  await photo.waitFor();await page.waitForFunction(()=>{const e=document.querySelector('[data-header-tema="kinerja-tim"] img');return e instanceof HTMLImageElement&&e.complete&&e.naturalWidth>0;});
  assert.equal(await photo.evaluate(e=>e.naturalWidth),1536);
  assert.ok((await page.locator('.kk-preview').evaluate(e=>getComputedStyle(e).fontFamily)).includes('Plus Jakarta Sans'));
  assert.equal(await page.locator('.kk-nav button').first().evaluate(e=>getComputedStyle(e).fontSize),'13px');
  assert.equal(await page.getByText('DATA CONTOH',{exact:true}).count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'summary overflows viewport');
  await page.screenshot({path:dir+'/summary-'+size.width+'.png',fullPage:true});
  assert.equal(await page.locator('.kk-chart-bar').count(),5);
  assert.equal(await page.locator('.kk-person .kk-portrait').count(),3);
  assert.equal(await page.locator('.kk-employee-id').count(),3);
  await page.getByRole('button',{name:'Lihat Detail'}).first().click();
  let popup=page.getByRole('dialog',{name:'Detail Kinerja Karyawan'});
  await popup.waitFor();
  assert.match(await popup.innerText(),/Tamu baru/);
  assert.match(await popup.innerText(),/Booking lunas/);
  assert.match(await popup.innerText(),/Pencatatan pengeluaran/);
  assert.match(await popup.innerText(),/Cash · jumlah penerimaan/);
  assert.ok(await popup.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'dialog horizontal overflow');
  await page.screenshot({path:dir+'/detail-receptionist-'+size.width+'.png',animations:'disabled'});
  await page.keyboard.press('Escape');
  await popup.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Lihat Detail'}).last().click();
  await popup.waitFor();
  assert.match(await popup.innerText(),/Rincian pekerjaan HK/);
  assert.doesNotMatch(await popup.innerText(),/Penerimaan pembayaran/);
  await page.screenshot({path:dir+'/detail-hk-'+size.width+'.png',animations:'disabled'});
  await popup.getByRole('button',{name:'Tutup',exact:true}).click();
  await popup.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Riwayat Komisi',exact:true}).click();
  await page.getByRole('combobox',{name:'Filter karyawan'}).click();
  await page.getByRole('option',{name:'Receptionist A',exact:true}).click();
  assert.equal(await page.getByRole('heading',{name:'Riwayat Komisi Harian'}).count(),1);
  const headers=page.locator('.kk-table-wrap th[data-staff-column="a"]');
  await page.screenshot({path:dir+'/history-before-detail-'+size.width+'.png',fullPage:true});
  assert.equal(await headers.count(),1,await page.locator('.kk-history').innerText());
  assert.match(await headers.innerText(),/Komisi\s*A/i);
  assert.equal(await page.locator('.kk-table-wrap th').filter({hasText:'Total Komisi'}).count(),0);
  await page.getByRole('button',{name:'Lihat',exact:true}).first().click();
  assert.equal(await page.locator('.kk-expanded').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'history wrapper overflows viewport');
  await page.screenshot({path:dir+'/history-'+size.width+'.png',fullPage:true});
  await page.getByRole('button',{name:'Ringkasan',exact:true}).click();
  assert.equal(await page.locator('.kk-card').count(),3);
  await page.getByRole('combobox',{name:'Periode contoh'}).click();
  await page.getByRole('option',{name:'Januari 2027',exact:true}).click();
  assert.ok((await page.locator('.kk-kpis').innerText()).includes('Rp 0'));
  await page.getByRole('button',{name:'Riwayat Komisi',exact:true}).click();
  assert.equal(await page.getByText('Belum ada catatan untuk periode contoh ini.').count(),1);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 for(const height of [720,768,900,560]){
  const page=await browser.newPage({viewport:{width:1280,height}});
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await page.goto(origin+'/qa/kinerja-preview.html?sidebar=1');
  const nav=page.getByRole('navigation',{name:'Menu utama'});
  await nav.waitFor();
  assert.equal(await nav.getByRole('link').count(),11);
  assert.equal(await nav.locator('section').count(),4);
  assert.ok(Math.abs((await nav.locator('.b25-sidebar-link').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize)))-13.44)<0.05,'original compact font');
  assert.equal(await nav.locator('h2').first().evaluate(e=>getComputedStyle(e).fontSize),'10px');
  assert.ok(await nav.locator('.b25-sidebar-link .truncate').evaluateAll(items=>items.every(e=>e.scrollWidth<=e.clientWidth+1)),'sidebar labels fit without truncation');
  const fit=await nav.evaluate(e=>({height:e.clientHeight,content:e.scrollHeight}));
  if(height>=720)assert.ok(fit.content<=fit.height+1,'sidebar scroll at '+height+': '+JSON.stringify(fit));
  await page.screenshot({path:dir+'/sidebar-'+height+'.png'});
  await page.close();
 }
 console.log('PASS: sidebar 720/768/900px fits, short viewport preserves overflow fallback');
 console.log('PASS: desktop and mobile, summary/detail/period rollover, no page errors or horizontal page overflow');
} finally {await browser.close();}
