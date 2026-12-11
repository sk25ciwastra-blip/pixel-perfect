import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PremiumSelect} from '../src/components/premium-select';
import {installPremiumFormValidation} from '../src/lib/premium-form-validation';
import '../src/components/premium-form-validation.css';
function Fixture(){
 const [room,setRoom]=useState('');
 const [locked,setLocked]=useState(false);
 const [number,setNumber]=useState(7);
 return <form id="fixture" onSubmit={event=>{event.preventDefault(); document.getElementById('count')!.textContent=String(Number(document.getElementById('count')!.textContent)+1);}} onReset={()=>setRoom('')}>
   <PremiumSelect id="room" name="room" aria-label="Kamar" value={room} required onChange={event=>setRoom(event.target.value)}>
     <option value="" disabled hidden>Pilih kamar</option><option value="02">Kamar 02</option><option value="03" disabled>Kamar 03</option>
   </PremiumSelect>
   <fieldset disabled={locked}><PremiumSelect id="direction" name="direction" aria-label="Jenis perubahan" defaultValue="add">
      <option value="add">Tambah</option><option value="subtract">Kurangi</option>
   </PremiumSelect></fieldset>
   <PremiumSelect id="gender" name="gender" aria-label="Jenis kelamin" defaultValue="Perempuan"><option>Laki-laki</option><option>Perempuan</option></PremiumSelect>
   <PremiumSelect id="period" name="period" aria-label="Periode" value={number} onChange={event=>setNumber(Number(event.target.value))}><option value={1}>Hari ini</option><option value={7}>7 hari</option></PremiumSelect>
   <button type="button" id="lock" onClick={()=>setLocked(value=>!value)}>Lock</button><button type="submit">Simpan</button>
 </form>;
}
const check=(condition:unknown,label:string)=>{if(!condition)throw new Error(label);};
const settle=()=>new Promise(resolve=>setTimeout(resolve,100));
const key=(el:Element,k:string)=>el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
const choose=async(id:string,text:string)=>{
 const trigger=document.getElementById(id)!;
 trigger.focus();key(trigger,'ArrowDown');await settle();
 const list=document.querySelector('[role="listbox"]');
 check(list,'Custom listbox opens: '+id);
 const opt=Array.from(list!.querySelectorAll('[role="option"]')).find(el=>el.textContent===text);
 check(opt,'Option exists: '+text);
 key(opt!,'Enter');await settle();
 check(trigger.textContent?.includes(text),'Selection updates trigger: '+text);
};
async function run(){
 installPremiumFormValidation(document);
 createRoot(document.getElementById('root')!).render(<Fixture/>);
 await settle();
 const form=document.getElementById('fixture') as HTMLFormElement;
 const data=()=>new FormData(form);
 check(data().get('direction')==='add' && data().get('gender')==='Perempuan' && data().get('period')==='7','Original defaults and numeric values');
 form.requestSubmit();await settle();
 check(document.getElementById('count')!.textContent==='0','Required proxy blocks submit');
 check(document.activeElement?.id==='room' && document.getElementById('room')!.getAttribute('aria-invalid')==='true','Required feedback focuses trigger');
 await choose('room','Kamar 02');
 check(data().get('room')==='02','Original room ID submitted');
 check(!document.querySelector('.b25-validation-feedback'),'Valid selection clears feedback');
 await choose('direction','Kurangi');check(data().get('direction')==='subtract','Uncontrolled field data');
 await choose('gender','Laki-laki');check(data().get('gender')==='Laki-laki','Implicit text option');
 await choose('period','Hari ini');check(data().get('period')==='1','Numeric controlled option');
 form.requestSubmit();await settle();check(document.getElementById('count')!.textContent==='1','Valid form submits');
 document.getElementById('lock')!.click();await settle();
 check((document.getElementById('direction') as HTMLButtonElement).matches(':disabled')&&!data().has('direction'),'Disabled fieldset excludes value and locks trigger');
 document.getElementById('lock')!.click();await settle();form.reset();await settle();
 check(data().get('direction')==='add'&&data().get('gender')==='Perempuan'&&document.getElementById('direction')!.textContent?.includes('Tambah'),'Reset restores uncontrolled defaults');
 check(data().get('room')==null||data().get('room')==='','Controlled parent reset');
}
run().then(()=>document.getElementById('result')!.textContent='B25_DROPDOWN_PASS').catch(error=>document.getElementById('result')!.textContent='B25_DROPDOWN_FAIL: '+error.message);
