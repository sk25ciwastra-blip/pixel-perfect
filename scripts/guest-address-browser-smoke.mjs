import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const origin='http://127.0.0.1:4187';
const {chromium}=await import(process.env.B25_PLAYWRIGHT_MODULE??'playwright');
await mkdir('test-results/guest-address',{recursive:true});
let ready=false;
for(let i=0;i<60;i++){try{if((await fetch(origin+'/qa/guest-address.html')).ok){ready=true;break;}}catch{} await new Promise(r=>setTimeout(r,500));}
assert.ok(ready,'local harness started');
const browser=await chromium.launch({headless:true});
try{
 for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:720},locale:'id-ID'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  try{
   await page.goto(origin+'/qa/guest-address.html');
   const input=page.getByRole('combobox',{name:'Alamat'});
   const save=page.getByRole('button',{name:'Simpan'});
   const patch=page.getByTestId('patch');
   await input.click();await save.click();
   assert.equal(await input.inputValue(),'Jl. LAMA');
   assert.equal(await patch.textContent(),'{}','focus/blur must not change untouched address');
   await input.fill('Mekarjaya');
   const choice=page.getByRole('option',{name:'Mekarjaya, Banjaran, Kabupaten Bandung',exact:true});
   await choice.waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
   await page.screenshot({path:'test-results/guest-address/'+width+'-suggestions.png'});
   await choice.click();await save.click();
   assert.equal(await input.inputValue(),'Mekarjaya, Banjaran, Kabupaten Bandung');
   assert.deepEqual(JSON.parse(await patch.textContent()),{address:'Mekarjaya, Banjaran, Kabupaten Bandung'});
   await input.fill('Bojongloa Kaler');
   await page.getByRole('option',{name:'Kecamatan Bojongloa Kaler, Kota Bandung',exact:true}).waitFor();
   await page.getByRole('option',{name:'Kecamatan Bojongloa Kaler, Kota Bandung',exact:true}).click();
   await save.click();
   assert.deepEqual(JSON.parse(await patch.textContent()),{address:'Kecamatan Bojongloa Kaler, Kota Bandung'});
   await input.fill('Jl. Uji Manual 25');
   await save.click();
   assert.deepEqual(JSON.parse(await patch.textContent()),{address:'Jl. Uji Manual 25'});
   assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px: shared local suggestions, selected address only, free-text, no fake edit');
  }finally{await page.close();}
 }
}finally{await browser.close();}