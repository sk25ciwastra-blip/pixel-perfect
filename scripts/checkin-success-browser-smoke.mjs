import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const origin='http://127.0.0.1:4188';
const {chromium}=await import(process.env.B25_PLAYWRIGHT_MODULE??'playwright');
await mkdir('test-results/checkin-popup',{recursive:true});
let ready=false;
for(let i=0;i<60;i++){try{if((await fetch(origin+'/qa/checkin-success-popup.html')).ok){ready=true;break;}}catch{} await new Promise(r=>setTimeout(r,500));}
assert.ok(ready,'local harness started');
const browser=await chromium.launch({headless:true});
try{
 for(const width of [320,360,375,390,430,768,1280,1920]){
  const height=width<768?640:800;
  const page=await browser.newPage({viewport:{width,height},locale:'id-ID',reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  try{
   await page.goto(origin+'/qa/checkin-success-popup.html');
   const dialog=page.getByRole('dialog',{name:'Check-in Berhasil'});
   await page.getByRole('button',{name:'Uji cetak nonaktif'}).click();
   await dialog.waitFor();
   const group=dialog.getByRole('group',{name:'Aksi Check-in Berhasil'});
   const print=group.getByRole('button',{name:/Cetak Struk/});
   const send=group.getByRole('button',{name:'Kirim Struk'});
   const done=group.getByRole('button',{name:'Selesai'});
   assert.ok(await print.isDisabled());
   assert.ok(await dialog.getByText('Cetak struk belum aktif.',{exact:true}).isVisible());
   const check=async()=>{
    // Wait for Radix entrance / button active transforms to settle.
    await dialog.evaluate(async el=>{
      await Promise.allSettled(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished));
    });
    const b=await dialog.boundingBox(),p=await print.boundingBox(),s=await send.boundingBox(),d=await done.boundingBox();
    const g=await group.boundingBox();
    console.log(JSON.stringify({width,dialog:b,group:g,print:p,send:s,done:d}));
    assert.ok(g);
    assert.ok(b&&p&&s&&d);
    assert.ok(b.x>=-1&&b.x+b.width<=width+1,'dialog fits');
    assert.ok(b.y>=-1&&b.y+b.height<=height+1,'dialog height fits');
    assert.ok(Math.abs(p.y-s.y)<2&&Math.abs(p.height-s.height)<2,'first two aligned');
    assert.ok(p.x+p.width<=s.x+1,'buttons do not overlap');
    if(width<640){assert.ok(d.y>=p.y+p.height-1,'done below');assert.ok(Math.abs(d.width-g.width)<2&&Math.abs(d.x-g.x)<2,'done spans entire group');}
    else{assert.ok(Math.abs(d.y-p.y)<2&&Math.abs(d.height-p.height)<2);assert.ok(s.x+s.width<=d.x+1);}
    const fits=await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&[...el.querySelectorAll('button')].every(btn=>btn.scrollWidth<=btn.clientWidth+1));
    assert.ok(fits,'no horizontal text overflow');
   };
   await check();
   await page.screenshot({path:'test-results/checkin-popup/'+width+'-disabled.png'});
   await send.click();
   await dialog.getByRole('button',{name:'1. Unduh PDF'}).waitFor();
   await check();
   await send.click();
   await done.click();await dialog.waitFor({state:'hidden'});
   await page.getByRole('button',{name:'Uji cetak aktif'}).click();await dialog.waitFor();
   assert.ok(await print.isEnabled());await check();
   await print.click();
   await dialog.getByText('Dialog cetak dibuka. Periksa hasil fisik printer.').waitFor();
   await check();
   await page.screenshot({path:'test-results/checkin-popup/'+width+'-active.png'});
   await done.click();await dialog.waitFor({state:'hidden'});
   assert.equal(await page.getByTestId('prints').textContent(),'1');
   assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px: geometry, print enabled/disabled, send panel, close');
  }catch(e){await page.screenshot({path:'test-results/checkin-popup/'+width+'-FAIL.png'});throw e;}finally{await page.close();}
 }
}finally{await browser.close();}