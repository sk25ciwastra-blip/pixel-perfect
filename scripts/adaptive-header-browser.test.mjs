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
assert.ok(!header.includes('b25-header-brand-caption')&&header.includes('b25-brand-lodging')&&header.includes('b25-brand-divider'));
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
   await page.locator('.b25-header-brand[data-brand-fitted="true"]').waitFor();
   await page.evaluate(()=>document.fonts.ready);
   const logo=page.locator('.b25-header-logo'),l=await logo.boundingBox();
   const brand=await page.locator('.b25-header-brand').boundingBox(),lockup=await page.locator('.b25-header-lockup').boundingBox(),pin=await page.locator('.b25-brand-lodging').boundingBox(),divider=await page.locator('.b25-brand-divider').boundingBox();
   assert.ok(l&&brand&&lockup&&pin&&divider);
   assert.ok(Math.abs(brand.height-b.height)<2&&Math.abs(brand.y-b.y)<2,'brand block aligned');
   assert.ok(Math.abs(lockup.x-brand.x)<1,'lockup begins at left edge');
   assert.ok(pin.width>=15.9&&pin.width<=28.1&&divider.height<=24.1&&divider.height<pin.height,'responsive pin and shorter divider');
   assert.ok(pin.x+pin.width<=divider.x+1&&divider.x+divider.width<=l.x+1,'pin divider wordmark order');
   assert.ok(l.x+l.width<=b.x-3,`wordmark leaves space before bell at ${width}px: end=${l.x+l.width}, bell=${b.x}`);
   assert.ok(Math.abs(pin.y+pin.height/2-l.y-l.height/2)<1&&Math.abs(divider.y+divider.height/2-l.y-l.height/2)<1,'all vertically centered');
   assert.equal(await page.getByText('MANAJEMEN',{exact:true}).count(),0);
   assert.equal(await page.locator('.b25-brand-lodging').evaluate(e=>getComputedStyle(e).color),'rgb(242, 242, 239)');
   assert.equal(await logo.locator('.b25-brand-name').evaluate(e=>getComputedStyle(e).color),'rgb(242, 242, 239)');
   assert.equal(await logo.locator('.b25-brand-homestay').evaluate(e=>getComputedStyle(e).color),'rgb(233, 198, 118)');
   assert.ok(await logo.locator('.b25-brand-name').evaluate(e=>getComputedStyle(e).textShadow!=='none'),'white dimensional finish');
   assert.ok(await logo.locator('.b25-brand-homestay').evaluate(e=>{const s=getComputedStyle(e);return s.backgroundImage.includes('rgb(240, 208, 138)')&&s.backgroundImage.includes('rgb(226, 191, 111)')&&s.backgroundClip==='text'&&s.filter!=='none';}),'reference gold gradient and depth');
   assert.ok(await logo.locator('.b25-brand-divider').count()===0,'divider remains outside wordmark');
   assert.ok(await page.locator('.b25-brand-divider').evaluate(e=>getComputedStyle(e).backgroundImage.includes('rgb(240, 208, 138)')),'divider uses reference palette');
   assert.ok(await logo.locator('.b25-brand-badge-face').evaluate(e=>{const fill=e.getAttribute('fill');const id=fill?.match(/^url\(#(.+)\)$/)?.[1];const gradient=id&&document.getElementById(id);return !!gradient&&gradient.querySelectorAll('stop').length===3&&getComputedStyle(gradient.querySelector('stop')).stopColor==='rgb(240, 208, 138)'&&e.getAttribute('d').startsWith('M12 1C13.4');}),'rounded reference badge with resolved shared gradient');
   assert.ok(await logo.locator('.b25-brand-verified').evaluate(e=>getComputedStyle(e).filter!=='none'),'dimensional mark');
   assert.ok(await logo.evaluate(e=>{const [a,b,c]=[...e.children].map(x=>x.getBoundingClientRect());const bounds=e.getBoundingClientRect();return a.x>=bounds.x-1&&a.right<=b.x+1&&b.right<=c.x+1&&c.right<=bounds.right+1&&Math.abs(a.y-b.y)<1;}),'wordmark stays on a single line');
   const fontSize=await logo.evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
   assert.ok(fontSize>=9&&fontSize<=20.25,`responsive font at ${width}px: ${fontSize}`);
   if(width>=768)assert.ok(fontSize>=19.5,'larger wordmark when space permits');
   if(fontSize<19.5&&width>=360){const remaining=b.x-10-l.x-l.width;assert.ok(remaining<=8,`reduced font uses available space at ${width}px: ${remaining}`);}
   if(width===430){await page.setViewportSize({width:320,height:800});await page.waitForFunction(()=>{const logo=document.querySelector('.b25-header-logo'),bell=document.querySelector('.b25-global-mobile-header .b25-header-bell');return logo&&bell&&logo.getBoundingClientRect().right<=bell.getBoundingClientRect().left-3;});await page.setViewportSize({width,height:800});await page.waitForFunction(()=>{const logo=document.querySelector('.b25-header-logo');return logo&&parseFloat(getComputedStyle(logo).fontSize)>14;});}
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
