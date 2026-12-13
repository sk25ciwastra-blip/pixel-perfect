import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
const origin='http://127.0.0.1:4188';
const {chromium}=await import(process.env.B25_PLAYWRIGHT_MODULE??'playwright');
const frame=readFileSync('src/components/kerangka.tsx','utf8'),ui=readFileSync('src/components/notifikasi-operasional.tsx','utf8'),header=readFileSync('src/components/adaptive-header.tsx','utf8');
assert.ok(frame.includes('<AdaptiveMobileHeader>')&&frame.includes('<MenuProfil ringkas />')&&frame.includes('<LoncengNotifikasi />'));
assert.ok(frame.includes('selectAssistedSession')&&frame.includes('unregisterWebPushBeforeSignOut'));
assert.ok(ui.includes('HeaderNotificationButton unread={unread} onClick={() => setOpen(true)}')&&ui.includes('markAllRead'));
assert.ok(frame.includes('logo-baturaden-25.png.asset.json'),'desktop official logo preserved');
assert.ok(header.includes('b25-brand-name')&&header.includes('b25-brand-homestay')&&header.includes('b25-brand-verified'));
assert.ok(header.includes('b25-header-brand-caption'));
assert.ok(readFileSync('src/routes/index.tsx','utf8').includes('db-dashboard-subtitle'));
assert.ok(readFileSync('src/routes/index.tsx','utf8').includes('<MobileDashboardGreeting greeting='));
await mkdir('test-results/adaptive-header',{recursive:true});
let ready=false;for(let i=0;i<60;i++){try{if((await fetch(origin+'/qa/adaptive-header.html')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert.ok(ready);
const browser=await chromium.launch({headless:true});
try{for(const width of [320,360,375,390,430,768,1023,1024,1280,1920]){
 const page=await browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const url=r.request().url();if(url.includes('/__l5e/assets-v1/'))return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="900" height="287"><rect width="900" height="287" fill="#101010"/><text x="20" y="120" fill="white" font-size="90">Baturaden 25</text><text x="20" y="235" fill="#d4af37" font-size="90">Homestay</text></svg>'});return url.startsWith(origin)?r.continue():r.abort();});
 try{
  await page.goto(origin+'/qa/adaptive-header.html');
  const bell=page.getByRole('button',{name:'Pusat notifikasi, 125 belum dibaca'}),profile=page.getByRole('button',{name:'Menu profil'});
  await bell.waitFor();const b=await bell.boundingBox(),p=await profile.boundingBox();
  assert.ok(b&&p);assert.ok(b.width>=43&&b.height>=43&&p.height>=43);
  assert.ok(Math.abs(b.y-p.y)<2&&Math.abs(b.height-p.height)<2,'equal control height');
  assert.ok(b.x+b.width<=p.x+1&&p.x+p.width<=width+1,'buttons fit');
  const many=bell.locator('.b25-header-notice-many');
  if(width<1024){
   const logo=page.locator('.b25-header-logo'),l=await logo.boundingBox();assert.ok(l&&l.width>=125&&l.x+l.width<=b.x,'logo fits');
   const brand=await page.locator('.b25-header-brand').boundingBox();assert.ok(brand&&Math.abs(brand.height-b.height)<2&&Math.abs(brand.y-b.y)<2,'brand block aligned');assert.ok(await page.getByText('MANAJEMEN',{exact:true}).isVisible());
   const caption=page.locator('.b25-header-brand-caption');
   const cap=await caption.boundingBox();assert.ok(cap&&Math.abs(l.x-brand.x)<1,'wordmark begins at left edge');assert.ok(Math.abs(cap.x+cap.width/2-l.x-l.width/2)<1,'caption centered under wordmark, not header');
   assert.ok(await logo.locator('.b25-brand-name').evaluate(e=>getComputedStyle(e).textShadow.split('rgb').length>=5),'white dimensional finish');
   assert.ok(await logo.locator('.b25-brand-homestay').evaluate(e=>getComputedStyle(e).textShadow.split('rgb').length>=5),'gold dimensional finish');
   assert.ok(await logo.locator('.b25-brand-verified').evaluate(e=>getComputedStyle(e).filter!=='none'),'dimensional mark');
   const measurements=await caption.evaluate(e=>({size:parseFloat(getComputedStyle(e).fontSize),weight:getComputedStyle(e).fontWeight,gap:parseFloat(getComputedStyle(e).gap),main:parseFloat(getComputedStyle(e.parentElement.querySelector('.b25-header-logo')).fontSize),lines:[...e.children].map(c=>c.getBoundingClientRect().width)}));
   assert.ok(measurements.size>=5.5&&measurements.size<=6.5&&measurements.weight==='500'&&measurements.gap<=5,'secondary caption and close lines');
   assert.ok(measurements.main>=11&&measurements.main<=19.5&&measurements.main>measurements.size&&measurements.lines.length===2&&Math.abs(measurements.lines[0]-measurements.lines[1])<1,'main brand dominates and lines symmetric');
   assert.ok(await logo.evaluate(e=>{const [a,b,c]=[...e.children].map(x=>x.getBoundingClientRect());const bounds=e.getBoundingClientRect();return a.x>=bounds.x-1&&a.right<=b.x+1&&b.right<=c.x+1&&c.right<=bounds.right+1&&Math.abs(a.y-b.y)<1;}),'wordmark stays on a single line');
   assert.ok(!(await many.locator('span').isVisible()),'mobile overflow uses dot');
   assert.ok(!(await profile.getByText('Resepsionis',{exact:true}).isVisible()));
   assert.ok((await page.locator('.b25-global-mobile-header').boundingBox()).height<=80);
  }else{
   assert.ok(await many.getByText('99+').isVisible());
   assert.ok(await profile.getByText('Resepsionis',{exact:true}).isVisible());
  }
  const greet=page.locator('.b25-mobile-dashboard-greeting');
  if(width<640){const left=await greet.locator('p').boundingBox(),right=await greet.locator('div').boundingBox();assert.ok(left&&right);assert.ok(left.x+left.width<=right.x&&right.x+right.width<=width);assert.ok(Math.abs(left.y+left.height/2-right.y-right.height/2)<2,'greeting/date aligned');assert.equal(await greet.locator('p').evaluate(e=>getComputedStyle(e).fontSize),'14px');assert.equal(await greet.locator('div').evaluate(e=>getComputedStyle(e).fontSize),'12px');}else{assert.ok(!(await greet.isVisible()));}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const panel=page.locator('#qa-income'),chart=page.locator('#qa-chart'),expense=panel.getByLabel('Ringkasan pengeluaran hari ini');await expense.waitFor();
  assert.ok(await expense.getByText('Pengeluaran Anda hari ini').isVisible());
  assert.equal(await panel.locator('svg circle').count(),4,'expense never a slice');
  assert.ok(await panel.getByText('Rp1.075.000',{exact:true}).count() || await panel.getByText('Rp 1.075.000',{exact:true}).count());
  if(width>=1024){
    const before=await panel.boundingBox(),peer=await chart.boundingBox(),ring=await panel.locator('.db-analytic-ring').boundingBox(),legend=await panel.locator('.db-income-legend').boundingBox();
    assert.ok(before&&peer&&ring&&legend&&Math.abs(before.height-peer.height)<2&&before.height<=310,'desktop cards equal and compact');
    assert.ok(ring.x+ring.width<=legend.x+1,'desktop ring and legend side by side');
    await page.getByRole('button',{name:'Sembunyikan pengeluaran QA'}).click();
    const after=await panel.boundingBox();assert.ok(after&&before.height<=after.height+2,'expense must not increase row height');
    await page.getByRole('button',{name:'Sembunyikan pengeluaran QA'}).click();
  }
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'income panel fits');
  await page.screenshot({path:'test-results/adaptive-header/'+width+'.png'});
  await bell.click();await page.getByText('Pusat Notifikasi',{exact:true}).waitFor();
  await profile.click();assert.equal(await profile.getAttribute('aria-expanded'),'true');
  await page.getByRole('button',{name:'Delapan'}).click();await page.getByRole('button',{name:'Pusat notifikasi, 8 belum dibaca'}).getByText('8',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Nol'}).click();assert.equal(await page.getByRole('button',{name:'Pusat notifikasi, 0 belum dibaca'}).locator('.b25-header-notice-count').count(),0);
  assert.deepEqual(errors,[]);console.log('PASS '+width+'px: layout, logo, badge, profile, callbacks');
 }catch(e){await page.screenshot({path:'test-results/adaptive-header/'+width+'-FAIL.png'});throw e;}finally{await page.close();}
}}finally{await browser.close();}
