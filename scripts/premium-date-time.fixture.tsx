import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PremiumDateTime} from '../src/components/premium-date-time';
import {installPremiumFormValidation} from '../src/lib/premium-form-validation';
import '../src/components/premium-form-validation.css';
function Fixture(){
 const [date,setDate]=useState('');
 const [time,setTime]=useState('08:30');
 const [datetime,setDatetime]=useState('2026-12-10T13:00');
 return <form id="fixture" onSubmit={e=>{e.preventDefault();document.getElementById('count')!.textContent='1';}}>
  <PremiumDateTime type="date" aria-label="Tanggal uji" required value={date} min="2026-12-01" max="2026-12-31" onChange={e=>setDate(e.target.value)}/>
  <PremiumDateTime type="time" aria-label="Jam uji" value={time} onChange={e=>setTime(e.target.value)}/>
  <PremiumDateTime type="datetime-local" aria-label="Jadwal uji" value={datetime} onChange={e=>setDatetime(e.target.value)}/>
  <PremiumDateTime type="date" aria-label="Terkunci" readOnly value="2026-12-10" onChange={()=>{throw Error('Read-only changed');}}/>
  <button type="submit">Submit</button>
 </form>;
}
const check=(condition:unknown,label:string)=>{if(!condition)throw new Error(label);};
const settle=()=>new Promise(resolve=>setTimeout(resolve,100));
const trigger=(label:string)=>document.querySelector<HTMLButtonElement>('button[aria-label="'+label+'"]')!;
const proxy=(label:string)=>Array.from(document.querySelectorAll<HTMLInputElement>('[data-b25-date-proxy]')).find(el=>el.getAttribute('data-b25-date-proxy')===trigger(label).id)!;
const panel=()=>document.querySelector('.b25-date-panel')!;
const button=(text:string)=>Array.from(panel().querySelectorAll('button')).find(el=>el.textContent===text)!;
const edit=(label:string,value:string)=>{const field=panel().querySelector<HTMLInputElement>('input[aria-label="'+label+'"]')!;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,value);field.dispatchEvent(new Event('input',{bubbles:true}));};
const selectDay=(date:string)=>{const day=panel().querySelector<HTMLButtonElement>('[data-day="'+date+'"] button');check(day&&!day.disabled,'Calendar day available: '+date);day!.click();};
async function open(label:string){trigger(label).click();await settle();check(panel(),'Panel opens: '+label);}
async function run(){
 installPremiumFormValidation(document);
 createRoot(document.getElementById('root')!).render(<Fixture/>);await settle();
 const form=document.getElementById('fixture') as HTMLFormElement;
 form.requestSubmit();await settle();
 check(document.getElementById('count')!.textContent==='0'&&document.activeElement===trigger('Tanggal uji'),'Required hidden date blocks submission and focuses visible trigger');
 check(trigger('Terkunci').disabled&&proxy('Terkunci').readOnly,'Read-only preserved');
 await open('Tanggal uji');
 selectDay('2026-12-11');await settle();
 check(panel().querySelector('.b25-date-preview')?.textContent?.includes('11 Des'),'Calendar selection updates draft before Apply');
 button('Terapkan').click();await settle();
 check(proxy('Tanggal uji').value==='2026-12-11','Date preserved as ISO civil date; actual='+proxy('Tanggal uji').value+'; panel error='+(panel()?.querySelector('[role="alert"]')?.textContent??'none'));
 await open('Jam uji');edit('Jam','24');await settle();button('Terapkan').click();await settle();
 check(panel().querySelector('[role="alert"]')&&proxy('Jam uji').value==='08:30','Invalid hour rejected');
 edit('Jam','9');await settle();edit('Menit','5');await settle();button('Terapkan').click();await settle();
 check(proxy('Jam uji').value==='09:05','24-hour time padded without timezone conversion');
 await open('Jam uji');edit('Jam','12');await settle();button('Batal').click();await settle();check(proxy('Jam uji').value==='09:05','Cancel does not change stored time');
 await open('Jadwal uji');selectDay('2026-12-12');await settle();edit('Jam','14');await settle();edit('Menit','35');await settle();button('Terapkan').click();await settle();
 check(proxy('Jadwal uji').value==='2026-12-12T14:35','Local datetime preserved without UTC shift');
 form.requestSubmit();await settle();check(document.getElementById('count')!.textContent==='1','Valid form submits');
 await open('Tanggal uji');check(!panel().querySelector('[data-day="2027-01-01"] button:not(:disabled)'),'Outside date range not selectable');
 button('Batal').click();await settle();
}
run().then(()=>document.getElementById('result')!.textContent='B25_DATE_PASS').catch(error=>document.getElementById('result')!.textContent='B25_DATE_FAIL: '+error.message);
