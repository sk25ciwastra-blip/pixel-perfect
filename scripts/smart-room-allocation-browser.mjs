import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.B25_PLAYWRIGHT_MODULE??'playwright');
const origin='http://127.0.0.1:4191';
await mkdir('test-results/smart-room-uat',{recursive:true});
let ready=false;
for(let i=0;i<60;i++){try{if((await fetch(origin+'/qa/smart-room-uat/')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}
assert.ok(ready,'Synthetic static server ready');
const browser=await chromium.launch({headless:true});
try {
 for(const width of [390,1366]){
 const p=await browser.newPage({viewport:{width,height:900}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')console.log('console:',m.text().slice(0,250))});
 await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 await p.goto(origin+'/qa/smart-room-uat/');
 const type=p.getByRole('combobox',{name:'Tipe Kamar'}),room=p.getByRole('combobox',{name:'No. Kamar'}),pkg=p.getByRole('combobox',{name:'Pilih Paket'});
 const select=async(el,label)=>{await el.click();await p.getByRole('option',{name:label,exact:true}).click();};
 const options=async(el)=>{await el.click();await p.getByRole('listbox').waitFor();let opts=await p.getByRole('option').allTextContents();await p.keyboard.press('Escape');return opts};
 try{
 await type.waitFor({timeout:20000});
 await p.waitForFunction(()=>window.smartUat.reads()>0);
 await p.waitForTimeout(300);
 await select(type,'Superior B');
 let o=await options(room);
 console.log(width,'initial',o);
 assert.match(o[0],/Kamar 07.*Rekomendasi sementara/);assert.ok(!o.join(' ').includes('Kamar 02'));
 await select(room,o[0]);
 await select(pkg,'Paket 6 Jam');
 await p.getByText(/Kamar memiliki Booking berikutnya. Durasi tersedia/).waitFor();
 assert.match(await room.textContent(),/Kamar 07/);
 o=await options(room);assert.match(o[0],/Kamar 09.*Rekomendasi/);
 await select(room,'Kamar 11');
 await select(pkg,'Paket 6 Jam');
 assert.match(await room.textContent(),/Kamar 11/);
 o=await options(room);console.log(width,'P6',o);assert.match(o[0],/Kamar 09.*Rekomendasi/);
 assert.match(await room.textContent(),/Kamar 11/);
 await p.evaluate(()=>window.smartUat.setComplete(false));await p.waitForTimeout(300);
 o=await options(room);assert.ok(!o.join(' ').includes('Rekomendasi'));
 assert.match(await room.textContent(),/Kamar 11/);
 await p.evaluate(()=>window.smartUat.setComplete(true));await p.waitForTimeout(500);
 o=await options(room);assert.match(o[0],/Kamar 09.*Rekomendasi/);
 await p.evaluate(()=>window.smartUat.moveBooking());await p.waitForTimeout(500);
 o=await options(room);console.log(width,'after realtime',o);assert.match(o[0],/Kamar 11.*Rekomendasi/);
 await p.evaluate(()=>window.smartUat.disconnect());await p.waitForTimeout(200);
 o=await options(room);assert.ok(!o.join(' ').includes('Rekomendasi'));
 await p.evaluate(()=>window.smartUat.reconnect());await p.waitForTimeout(400);
 o=await options(room);assert.match(o[0],/Kamar 11.*Rekomendasi/);
 await select(type,'Superior A');o=await options(room);assert.equal(o.length,1);assert.match(o[0],/Kamar 02/);
 assert.ok(!(await room.textContent()).includes('Kamar 11'));
 assert.deepEqual(errors,[]);
 await p.screenshot({path:'test-results/smart-room-uat/pass-'+width+'.png'});
 console.log('PASS '+width+' px actual form');
 }catch(e){console.log('errors',errors);console.log('body', (await p.locator('body').innerText()).slice(0,2500));await p.screenshot({path:'test-results/smart-room-uat/fail-'+width+'.png'});throw e}finally{await p.close();}
 }
 for(const [query,label] of [['role=owner','owner'],['role=supervisor','supervisor'],['role=receptionist&training=1','training'],['role=housekeeping','housekeeping']]){
 const p=await browser.newPage({viewport:{width:390,height:900}});
 await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 await p.goto(origin+'/qa/smart-room-uat/?'+query);
 let type=p.getByRole('combobox',{name:'Tipe Kamar'}),room=p.getByRole('combobox',{name:'No. Kamar'});
 await type.click();await p.getByRole('option',{name:'Superior B',exact:true}).click();await p.waitForTimeout(600);
 await room.click();let o=await p.getByRole('option').allTextContents();
 const enabled=label==='owner'||label==='supervisor';assert.equal(o.join(' ').includes('Rekomendasi'),enabled);
 assert.equal(await p.evaluate(()=>window.smartUat.reads()>0),enabled);
 console.log('PASS role '+label);await p.close();
 }
}finally{await browser.close()}
