// Pure synthetic transport test. Does not connect to WhatsApp, Cloud or real guests.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Node 24 executes the production TS pure modules; resolve their extensionless imports.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:') && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      const candidate = new URL(specifier + '.ts', context.parentURL);
      if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate.href, context);
    }
    return nextResolve(specifier, context);
  }
});

const { requestWhatsAppPwa, whatsAppTargetLinks, renderWhatsAppTarget, openWhatsApp, WHATSAPP_PWA_EXTENSION_ID } = await import('../src/lib/whatsapp.ts');
const { SMART_BOOKING, SMART_GRACE, SMART_OVERTIME, SMART_THANK_YOU, roomContactKind, renderRoomContact } = await import('../src/lib/whatsapp-smart-templates.ts');
const { renderConfirmationTemplate } = await import('../src/lib/whatsapp-confirmation-template.ts');
const { reserveConfirmationWhatsAppWindow } = await import('../src/lib/payment-confirmation-whatsapp.ts');
const { renderWhatsAppTemplate } = await import('../src/lib/whatsapp-template-core.ts');
const { makeExternalHandler, APP_ORIGIN } = await import('./whatsapp-pwa-extension/core.js');

const phone = '6281234567890';
const name = 'Tamu Uji & Reka + #';
const stay = {id:'fixture', transaction_number:'BTRDTRX-000001', status:'check_in',
  scheduled_check_in:null, ends_at:'2026-12-29T12:00:00+07:00', checked_out_at:null};
const end = Date.parse(stay.ends_at);
const booking = {transactionId:'fixture', transactionNumber:stay.transaction_number, transactionStatus:'booking',
  guest:{name,phone}, room:{number:'09',type:'Superior A'}, package:{name:'Paket 2 Jam'}, guests:{total:2},
  times:{scheduledCheckIn:'29 Des 2026, 10:00 WIB',scheduledCheckOut:'29 Des 2026, 12:00 WIB'},
  totals:{bill:120000,netPaid:60000,remaining:60000,refunded:0,status:'PARTIALLY PAID'}, history:[]};
const cases = [
  ['Booking',renderConfirmationTemplate('KONFIRMASI_BOOKING',SMART_BOOKING,booking)],
  ['Toleransi',renderRoomContact(stay,name,'09',SMART_GRACE,end+60000)],
  ['Overtime',renderRoomContact(stay,name,'09',SMART_OVERTIME,end+960000)],
  ['Checkout',renderWhatsAppTemplate('UCAPAN_TERIMA_KASIH',SMART_THANK_YOU,{NAMA_TAMU:name})],
];
const calls = [];
const tab = {id:5,windowId:12,url:'https://web.whatsapp.com/'};
const handle = makeExternalHandler({
  tabs:{query:async()=>[tab],get:async()=>tab,update:async(id,options)=>{calls.push({id,...options});}},
  windows:{update:async()=>{}}
});
const runtime = {sendMessage(id,request,reply) {
  assert.equal(id,WHATSAPP_PWA_EXTENSION_ID);
  void handle(request,{url:APP_ORIGIN+'/',origin:APP_ORIGIN,frameId:0}).then(reply);
}};
class FixtureNode {
  children=[];style={};attrs={};listeners={};value='';textContent='';href='';
  constructor(tag){this.tag=tag;}
  get ownerDocument(){return fixtureDoc;}
  append(...nodes){this.children.push(...nodes);}
  appendChild(node){this.children.push(node);return node;}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(key,value){this.attrs[key]=value;}
  addEventListener(name,listener){this.listeners[name]=listener;}
  select(){}
}
let copied='';
const fixtureDoc={createElement:tag=>new FixtureNode(tag),defaultView:{navigator:{clipboard:{writeText:async value=>{copied=value;}}}}};
const oldWindow=globalThis.window,oldChrome=globalThis.chrome,oldDocument=globalThis.document,oldDialog=globalThis.HTMLDialogElement;
const navigatorDescriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
const dialogs=[];
class FixtureDialog extends FixtureNode {
  constructor(){super('dialog');}
  showModal(){dialogs.push(this);}
  close(){}
  remove(){}
}
fixtureDoc.body=new FixtureNode('body');
fixtureDoc.getElementById=()=>null;
const originalCreate=fixtureDoc.createElement;
fixtureDoc.createElement=tag=>tag==='dialog'?new FixtureDialog():originalCreate(tag);
globalThis.document=fixtureDoc;
globalThis.HTMLDialogElement=FixtureDialog;
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Mozilla/5.0 Windows NT 10.0 Edg/158.0'}});
globalThis.window={location:{origin:APP_ORIGIN}};
globalThis.chrome={runtime};
try {
  for(const [label,draft] of cases) {
    assert.ok(draft.length>0&&draft.length<=1500,label+' bridge limit');
    assert.ok(!/\[[A-Z_]+\]/.test(draft),label+' no unresolved tokens');
    assert.ok(draft.includes(name) && draft.includes('\n') && draft.includes('*') && draft.includes('_'));
    const before=calls.length;
    assert.equal(await requestWhatsAppPwa(phone,draft,runtime),'focused');
    assert.equal(calls.length,before+1);
    assert.equal(calls.at(-1).id,tab.id);
    assert.equal(calls.at(-1).url,'https://web.whatsapp.com/send?phone='+phone+'&text='+encodeURIComponent(draft));
    assert.equal(new URL(calls.at(-1).url).searchParams.get('text'),draft);
    const root=new FixtureNode('root');
    // Simulate an older number-only fallback caller: renderer must retain draft.
    renderWhatsAppTarget(root,whatsAppTargetLinks(phone),draft);
    const nodes=root.children[0].children;
    assert.equal(nodes.find(n=>n.tag==='textarea').value,draft);
    for(const link of nodes.filter(n=>n.tag==='a')) assert.equal(new URL(link.href).searchParams.get('text'),draft);
    await nodes.find(n=>n.textContent==='Buka WhatsApp PWA').listeners.click();
    assert.equal(calls.length,before+2);
    assert.equal(new URL(calls.at(-1).url).searchParams.get('text'),draft);
    await nodes.find(n=>n.textContent==='Salin pesan sesuai transaksi').listeners.click();
    assert.equal(copied,draft);
    console.log('PASS',label,'('+draft.length+' chars): rendered, exact same PWA tab, fallback PWA/HTTPS, copy');
  }
  assert.equal(roomContactKind(stay,end-1),null);
  assert.equal(roomContactKind(stay,end+900000),'PENGINGAT_WAKTU_HABIS');
  assert.equal(roomContactKind(stay,end+900001),'PEMBERITAHUAN_OVERTIME');
  assert.equal(await requestWhatsAppPwa(phone,undefined,runtime),'focused');
  assert.equal(new URL(calls.at(-1).url).searchParams.has('text'),false);
  assert.equal(whatsAppTargetLinks(phone).official,'https://wa.me/'+phone);
  // Old extension response is not a successful draft handoff; no automatic repeat.
  let oldCalls=0;
  assert.equal(await requestWhatsAppPwa(phone,cases[0][1],{sendMessage(_id,_req,reply){oldCalls++;reply({ok:true,focused:true});}}),'draft-unconfirmed');
  assert.equal(oldCalls,1);
  assert.equal(await requestWhatsAppPwa(phone,'a'.repeat(1501),runtime),'unavailable');
  // Test the production entrypoint: one direct navigation, with the same draft
  // still available in Management even when the extension confirms navigation.
  const before=calls.length;
  openWhatsApp(phone,cases[0][1]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,before+1);
  assert.equal(new URL(calls.at(-1).url).searchParams.get('text'),cases[0][1]);
  assert.equal(dialogs.length,1);
  assert.equal(dialogs[0].children[0].children.find(n=>n.tag==='textarea').value,cases[0][1]);
  openWhatsApp(phone);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,before+2);
  assert.equal(dialogs.length,1); // ordinary contact does not show recovery.
  // Non-Windows desktop confirmation must also retain explicit draft.
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Linux Chrome'}});
  const urls=[];
  const popup={closed:false,opener:{},close(){this.closed=true;},document:{
    createElement:()=>({}),head:{appendChild(){}},body:{},title:''
  },location:{replace:url=>urls.push(url)}};
  globalThis.window.open=()=>popup;
  reserveConfirmationWhatsAppWindow().navigate(phone,cases[0][1]);
  assert.equal(new URL(urls[0]).searchParams.get('text'),cases[0][1]);
  console.log('PASS normal contacts, exact tolerance boundary, old bridge acknowledgement, bounded draft, direct entrypoint and non-Windows confirmation');
} finally {globalThis.window=oldWindow;globalThis.chrome=oldChrome;globalThis.document=oldDocument;globalThis.HTMLDialogElement=oldDialog;if(navigatorDescriptor)Object.defineProperty(globalThis,'navigator',navigatorDescriptor);else delete globalThis.navigator;}
