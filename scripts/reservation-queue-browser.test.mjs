// Chromium component UAT: real queue, Radix, React Query and app CSS.
 // Entirely synthetic reservation records; the Supabase module is replaced before bundling.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { build } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';

const root = process.cwd();
const dir = fs.mkdtempSync(path.join(root, '.b25-reservation-browser-'));
try {
  const mock = path.join(dir, 'mock.ts');
  fs.writeFileSync(mock, `
export const row = {
 id: 'fixture-1', guest_name: 'Tamu Simulasi Nama Panjang Untuk Pengujian', phone_last4: '1234',
 room_id: 'fixture-room', package_id: 'fixture-package', room_number: '02', room_type: 'Superior A',
 package_name: 'Paket 2 Jam', scheduled_check_in: '2026-12-15T08:25:00+07:00',
 scheduled_check_out: '2026-12-15T10:25:00+07:00', day_mode: 'weekday', guest_count: 2,
 total: 120000, minimum_dp: 60000, minimum_dp_mode: 'PERCENTAGE', minimum_dp_value: 50,
 status: 'SENT', created_at: '2026-12-14T00:00:00Z', sent_marked_at: null,
 transaction_number: null, reason: null
};
export const state = { reads: 0, unexpected: [] as string[], resolve: null as null | (() => void) };
const channel = { on: () => channel, subscribe: () => channel };
export const supabase = {
 channel: () => channel, removeChannel: async () => {},
 rpc: async (name: string, args: {_id?: string; _page?: number}) => {
  if (name !== 'read_reservation_offers') {
   state.unexpected.push(name); throw new Error('Unexpected operation in fixture: ' + name);
  }
  if (!args._id) return { data: { rows: [row], count: 1, failed_count: 0 }, error: null };
  state.reads++;
  await new Promise<void>(resolve => { state.resolve = resolve; });
  return { data: { ...row, guest_name: 'Tamu Simulasi Data Terbaru', phone: '0000000000', address: 'Alamat Simulasi' }, error: null };
 }
};
`);
  const entry = path.join(dir, 'entry.tsx');
  fs.writeFileSync(entry, `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {OfferQueue} from '@/components/reservation-offer-queue';
import {row, state} from './mock';
import '@/styles.css';
const client = new QueryClient({defaultOptions: {queries: {retry:false, refetchOnWindowFocus:false}}});
let converted: unknown[] = [];
let selected: unknown[] = [];
const check = (value: unknown, message: string) => { if (!value) throw Error(message); };
const wait = async (fn: () => unknown) => {
 for(let i=0;i<100;i++){const result=fn(); if(result) return result; await new Promise(r=>setTimeout(r,20));}
 throw Error('Timed out waiting for UI');
};
const visible = (el: Element | null) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
const button = (scope: Element, text: string) => [...scope.querySelectorAll('button')].find(b=>visible(b)&&b.textContent?.trim()===text);
const mount = createRoot(document.getElementById('root')!);
const render = (allowed:boolean) => mount.render(<QueryClientProvider client={client}><OfferQueue selected={null} select={id=>selected.push(id)} owner={false} conversionAllowed={allowed} convert={item=>converted.push(item)}/></QueryClientProvider>);
async function run(){
 render(true);
 const opener = await wait(()=>document.querySelector('button[aria-label="Buka Antrean Reservasi Menunggu Pembayaran"]')) as HTMLButtonElement;
 opener.click();
 const dialog = await wait(()=>document.querySelector('[role="dialog"]')) as HTMLElement;
 await wait(()=>dialog.textContent?.includes(row.guest_name));
 const mobile = innerWidth < 1024;
 check(mobile ? innerWidth===360 : innerWidth===1280, 'Unexpected viewport '+innerWidth);
 const cards = dialog.querySelector('[aria-label="Daftar reservasi mobile"]');
 const table = dialog.querySelector('table[aria-label="Daftar reservasi menunggu pembayaran"]');
 check(visible(cards)===mobile && visible(table)===!mobile, 'Responsive view incorrect');
 const surface = (mobile ? cards : table)!;
 check(surface.textContent?.includes('Check-out') && surface.textContent?.includes('TRX belum terbit'), 'Missing checkout or pending TRX');
 check(surface.textContent?.includes('120.000') && surface.textContent?.includes('60.000'), 'Missing official amounts');
 const rect = dialog.getBoundingClientRect();
 check(rect.left >= -1 && rect.right <= innerWidth+1, 'Dialog exceeds viewport');
 check(dialog.scrollWidth <= dialog.clientWidth+2, 'Horizontal overflow: '+dialog.scrollWidth+' / '+dialog.clientWidth);
 check(!!button(surface,'Detail'), 'Missing secondary action');
 const paid = button(surface,'Telah Dibayar')!;
 check(!!paid && !paid.disabled, 'Missing available payment action');
 paid.click(); paid.click();
 await wait(()=>state.resolve);
 await wait(()=>paid.disabled);
 check(state.reads===1 && converted.length===0, 'Double click or early conversion');
 state.resolve!();
 await wait(()=>converted.length===1);
 await wait(()=>!document.querySelector('[role="dialog"]'));
 check((converted[0] as any).guest_name==='Tamu Simulasi Data Terbaru', 'Stale data passed into confirmation');
 check(selected.length===0 && state.unexpected.length===0, 'Unexpected action / mutation');
 render(false);
 await new Promise(r=>setTimeout(r,80));
 opener.click();
 const viewer = await wait(()=>document.querySelector('[role="dialog"]')) as HTMLElement;
 await wait(()=>viewer.textContent?.includes(row.guest_name));
 check(!button(viewer,'Telah Dibayar') && !!button(viewer,'Detail'), 'Role restrictions not reflected in UI');
 check(state.reads===1 && state.unexpected.length===0, 'Viewer caused unexpected request');
 return 'PASS ' + innerWidth + 'px';
}
run().then(result=>parent.postMessage(result,'*')).catch(error=>parent.postMessage('FAIL '+innerWidth+'px: '+error.message,'*'));
`);
  const out = path.join(dir, 'dist');
  await build({
    configFile: false, root, plugins:[react(),tailwindcss()],
    // Vite library mode preserves process.env by default; a browser has no Node process.
    define:{'process.env.NODE_ENV':JSON.stringify('production'),'process.env':JSON.stringify({NODE_ENV:'production'})},
    resolve:{alias:[
      {find:'@/integrations/supabase/client',replacement:mock},
      {find:'@',replacement:path.join(root,'src')}
    ]},
    build:{lib:{entry,formats:['iife'],name:'B25ReservationFixture',fileName:()=> 'fixture.js',cssFileName:'fixture'},
      outDir:out,emptyOutDir:true,minify:false,cssCodeSplit:false}
  });
  // Inline the built assets into srcdoc: Chromium file-origin CSP otherwise
  // may block local asset loading. Connect-src remains disabled.
  const css = fs.readFileSync(path.join(out,'fixture.css'),'utf8').replace(/<\/style/gi,'<\\/style');
  const js = fs.readFileSync(path.join(out,'fixture.js'),'utf8').replace(/<\/script/gi,'<\\/script');
  const childHtml = '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'"><style>'+css+'</style></head><body><div id="root"></div><script>addEventListener("error",e=>parent.postMessage("FAIL "+innerWidth+"px: "+e.message,"*"));addEventListener("unhandledrejection",e=>parent.postMessage("FAIL "+innerWidth+"px: "+String(e.reason),"*"));</script><script>'+js+'</script></body></html>';
  const outer = path.join(out,'index.html');
  const encoded = JSON.stringify(childHtml).replace(/</g,'\\u003c');
  fs.writeFileSync(outer, '<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>const results=[];addEventListener("message",e=>{if(typeof e.data==="string"&&/^(PASS|FAIL) /.test(e.data)){results.push(e.data);document.getElementById("result").textContent=results.join(" | ")}});const fixture='+encoded+';for(const w of [360,1280]){const f=document.createElement("iframe");f.width=w;f.height=820;f.srcdoc=fixture;document.body.appendChild(f)}</script>');
  const chrome = process.env.CHROME_BIN || ['google-chrome','chromium','chromium-browser'].find(bin=>spawnSync(bin,['--version'],{encoding:'utf8'}).status===0);
  assert.ok(chrome,'Chromium executable required');
  const result = spawnSync(chrome, ['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--allow-file-access-from-files','--user-data-dir='+path.join(dir,'profile'),'--window-size=1400,1000','--virtual-time-budget=15000','--dump-dom',pathToFileURL(outer).href],{encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024});
  assert.equal(result.status,0,result.error?.message||result.stderr);
  const report = result.stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1] ?? 'Missing browser report';
  if (report === 'PENDING') console.error(result.stderr.slice(-5000));
  assert.ok(report.includes('PASS 360px') && report.includes('PASS 1280px') && !report.includes('FAIL'),report);
  console.log('PASS: real reservation queue Chromium fixture, '+report+'; no LIVE writes or network.');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
