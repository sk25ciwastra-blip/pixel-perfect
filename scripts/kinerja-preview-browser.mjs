import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {mkdir,readFile} from 'node:fs/promises';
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
  assert.equal(await page.locator('.kk-analytics-panel').count(),3);
  assert.equal(await page.locator('.kk-donut').count(),1);
  assert.equal(await page.locator('.kk-hk-metrics>div').count(),4);
  assert.equal(await page.locator('.kk-summary-table .ta-table').count(),1);
  assert.match(await page.locator('.kk-comparison-note').filter({hasText:'Pembanding:'}).innerText(),/November 2026/);
  await page.locator('.kk-trend-svg g[role=button]').first().focus();
  assert.match(await page.locator('.kk-trend-detail').innerText(),/01 Des 2026/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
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
  const historyPopup=page.getByRole('dialog',{name:'Detail Komisi Harian'});
  await historyPopup.waitFor();
  assert.match(await historyPopup.innerText(),/Kamis|Rabu|Selasa|Senin|Jumat|Sabtu|Minggu/);
  assert.match(await historyPopup.innerText(),/MENUNGGU CLOSING/);
  await page.screenshot({path:dir+'/history-popup-'+size.width+'.png',animations:'disabled'});
  await page.keyboard.press('Escape');await historyPopup.waitFor({state:'hidden'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'history wrapper overflows viewport');
  await page.screenshot({path:dir+'/history-'+size.width+'.png',fullPage:true});
  await page.getByRole('button',{name:'Achievement',exact:true}).click();
  assert.equal(await page.locator('.kk-achievement-card').count(),12);
  assert.equal(await page.getByRole('combobox',{name:'Periode contoh'}).count(),0);
  assert.equal(await page.locator('.kk-podium').count(),12);
  assert.equal(await page.locator('.kk-podium-place[data-rank="1"]').count(),12);
  assert.equal(await page.locator('.kk-podium-place[data-rank="2"]').count(),12);
  assert.equal(await page.locator('.kk-podium-place[data-rank="3"]').count(),12);
  assert.equal(await page.locator('.kk-podium-place').count(),36);
  assert.equal(await page.locator('.kk-laurel').count(),36);
  assert.equal(await page.locator('.kk-podium-block-art').count(),36);
  assert.equal(await page.locator('.kk-podium-medal-ribbon').count(),36);
  const medals=await page.locator('.kk-podium-rank').evaluateAll(es=>es.map(e=>{
    const style=getComputedStyle(e),rect=e.getBoundingClientRect(),plinth=e.parentElement.getBoundingClientRect();
    const ribbon=e.parentElement.querySelector('.kk-podium-medal-ribbon').getBoundingClientRect();
    return {rank:e.textContent,face:style.backgroundImage,rim:style.borderTopColor,
      round:style.borderRadius==='50%'&&Math.abs(rect.width-rect.height)<1,
      centered:Math.abs((rect.left+rect.right-plinth.left-plinth.right)/2)<1,
      attached:ribbon.top<plinth.top&&ribbon.bottom>rect.top&&rect.bottom<=plinth.bottom+1};
  }));
  for(const m of medals){assert.ok(m.round&&m.centered&&m.attached,'medal not naturally attached: '+JSON.stringify(m));assert.ok(m.face.includes('radial-gradient'));}
  assert.equal(new Set(medals.map(m=>m.rim)).size,3,'different medal metals');

  await page.waitForFunction(()=>[...document.querySelectorAll('.kk-podium-block-art')].every(img=>img.complete&&img.naturalWidth===540));
  assert.ok(await page.locator('.kk-podium').first().evaluate(e=>getComputedStyle(e).backgroundImage.includes('hall-of-fame-stage')));
  assert.match(await page.locator('.kk-record-group-title').first().innerText(),/• REKOR OMZET HARIAN/);
  const headingStyle=await page.locator('.kk-record-group-title').first().evaluate(e=>({color:getComputedStyle(e).color,weight:+getComputedStyle(e).fontWeight}));
  assert.equal(headingStyle.color,'rgb(17, 17, 17)');
  assert.ok(headingStyle.weight>=800);
  const compact=await page.locator('.kk-achievement-grid[data-group="Harian"] .kk-podium').evaluateAll(stages=>stages.map(e=>{
    const style=getComputedStyle(e),overlay=getComputedStyle(e,'::before');
    const ranks=[1,2,3].map(n=>e.querySelector('.kk-podium-place[data-rank="'+n+'"] .kk-podium-plinth').getBoundingClientRect().height);
    return {height:e.getBoundingClientRect().height,background:style.backgroundColor,lighting:overlay.backgroundImage,
      ranks,textureOpacity:+getComputedStyle(e.querySelector('.kk-podium-block-art')).opacity,
      scoreFits:[...e.querySelectorAll('.kk-podium-score')].every(s=>s.scrollWidth<=s.clientWidth+1&&+parseFloat(getComputedStyle(s).fontSize)>=12)};
  }));
  assert.equal(compact.length,2);
  for(const stage of compact){
    assert.ok(stage.height<=285,'daily award stage not compact: '+stage.height);
    assert.equal(stage.background,'rgb(5, 5, 5)');
    assert.ok(stage.lighting.includes('radial-gradient'));
    assert.ok(stage.ranks[0]>stage.ranks[1]&&stage.ranks[1]>stage.ranks[2]);
    assert.ok(stage.textureOpacity<.2,'metal texture too bright');
    assert.ok(stage.scoreFits,'score clipped or too small');
  }

  await page.waitForFunction(()=>[...document.querySelectorAll('.kk-laurel-art')].every(img=>img.complete&&img.naturalWidth===400));
  assert.equal(await page.locator('.kk-achievement-icon').count(),12);
  assert.equal(await page.locator('.kk-achievement-top h3').first().evaluate(e=>getComputedStyle(e).fontStyle),'normal');
  assert.ok(await page.locator('.kk-podium-place[data-vacant="true"]').count()>0);
  const team=page.getByRole('group',{name:'Podium Omzet Tim Harian Tertinggi'});
  assert.ok(await team.locator('.kk-podium-frame .kk-team-portraits [role="img"]').count()>0);
  assert.equal(await team.locator('.kk-laurel').count(),3);
  assert.equal(await team.locator('.kk-team-portraits').first().evaluate(e=>getComputedStyle(e).gap),'0px');
  await team.getByRole('button',{name:'Lihat anggota tim peringkat 1'}).click();
  const teamPopup=page.getByRole('dialog',{name:'Anggota Tim Pencapaian'});
  await teamPopup.waitFor();
  assert.ok(await teamPopup.locator('.kk-roster-person').count()>=2);
  assert.match(await teamPopup.innerText(),/CONTOH-/);
  await page.keyboard.press('Escape');await teamPopup.waitFor({state:'hidden'});
  assert.ok(await page.locator('.kk-podium-id').first().innerText().then(x=>x.startsWith('CONTOH-')));
  const podium=await page.locator('.kk-achievement').innerText();
  assert.equal(await page.getByRole('button',{name:'Riwayat Rekor'}).count(),0);
  await page.getByRole('button',{name:'Ringkasan',exact:true}).click();
  await page.getByRole('combobox',{name:'Periode contoh'}).click();
  await page.getByRole('option',{name:'November 2026',exact:true}).click();
  await page.getByRole('button',{name:'Achievement',exact:true}).click();
  assert.equal(await page.locator('.kk-achievement').innerText(),podium);
  await page.getByRole('button',{name:'Ringkasan',exact:true}).click();
  await page.getByRole('combobox',{name:'Periode contoh'}).click();
  await page.getByRole('option',{name:'Desember 2026',exact:true}).click();
  await page.getByRole('button',{name:'Achievement',exact:true}).click();
  await page.screenshot({path:dir+'/achievement-'+size.width+'.png',fullPage:true});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.getByRole('button',{name:'Salary',exact:true}).click();
  assert.match(await page.locator('.kk-issue-banner').innerText(),/01 Jan 2027.*00.00 WIB/s);
  assert.match(await page.locator('.kk-issue-banner').innerText(),/DRAF/);
  await page.screenshot({path:dir+'/salary-'+size.width+'.png',fullPage:true});
  await page.getByRole('button',{name:'Lihat Slip'}).first().click();
  const slip=page.getByRole('dialog',{name:'Slip Pendapatan Karyawan'});
  await slip.waitFor();
  await slip.getByRole('link',{name:'Unduh PDF'}).waitFor();
  assert.match(await slip.locator('iframe').getAttribute('src'),/^blob:/);
  const download=page.waitForEvent('download');
  await slip.getByRole('link',{name:'Unduh PDF'}).click();
  const file=dir+'/salary-slip-'+size.width+'.pdf';
  await (await download).saveAs(file);
  assert.equal((await readFile(file)).subarray(0,5).toString(),'%PDF-');
  const assertSlipPdf=async path=>{
    const doc=await PDFDocument.load(await readFile(path));
    assert.equal(doc.getPageCount(),1);
    const {width,height}=doc.getPage(0).getSize();
    assert.ok(Math.abs(width-210*72/25.4)<.1&&Math.abs(height-148*72/25.4)<.1,'slip must remain A5 landscape');
    assert.match(doc.getTitle(),/SIMULASI/);
  };
  await assertSlipPdf(file);

  await page.screenshot({path:dir+'/salary-slip-'+size.width+'.png',animations:'disabled'});
  await page.keyboard.press('Escape');await slip.waitFor({state:'hidden'});
  await page.getByRole('combobox',{name:'Periode contoh'}).click();
  await page.getByRole('option',{name:'November 2026',exact:true}).click();
  assert.match(await page.locator('.kk-issue-banner').innerText(),/TERBIT CONTOH/);
  await page.getByRole('button',{name:'Lihat Slip'}).last().click();
  await slip.waitFor();
  await slip.getByRole('link',{name:'Unduh PDF'}).waitFor();
  const issuedDownload=page.waitForEvent('download');
  await slip.getByRole('link',{name:'Unduh PDF'}).click();
  const issuedFile=dir+'/salary-slip-issued-'+size.width+'.pdf';
  await (await issuedDownload).saveAs(issuedFile);
  await assertSlipPdf(issuedFile);
  await page.keyboard.press('Escape');await slip.waitFor({state:'hidden'});

  await page.getByRole('button',{name:'Ringkasan',exact:true}).click();
  assert.equal(await page.locator('.kk-card').count(),3);
  await page.getByRole('combobox',{name:'Periode contoh'}).click();
  await page.getByRole('option',{name:'Januari 2027',exact:true}).click();
  assert.ok((await page.locator('.kk-kpis').innerText()).includes('Rp 0'));
  await page.getByRole('button',{name:'Salary',exact:true}).click();
  assert.match(await page.locator('.kk-issue-banner').innerText(),/BELUM ADA DATA/);
  await page.getByRole('button',{name:'Lihat Slip'}).nth(1).click();
  await slip.waitFor();
  await slip.getByRole('link',{name:'Unduh PDF'}).waitFor();
  const emptyDownload=page.waitForEvent('download');
  await slip.getByRole('link',{name:'Unduh PDF'}).click();
  const emptyFile=dir+'/salary-slip-empty-'+size.width+'.pdf';
  await (await emptyDownload).saveAs(emptyFile);
  await assertSlipPdf(emptyFile);
  await page.keyboard.press('Escape');await slip.waitFor({state:'hidden'});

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
