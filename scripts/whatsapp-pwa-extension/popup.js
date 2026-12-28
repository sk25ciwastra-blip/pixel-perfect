import {inspect,navigateExisting} from './core.js';
const status=document.querySelector('#status'), go=document.querySelector('#go'), form=document.querySelector('#form'), refresh=document.querySelector('#refresh');
let selected=null;
async function check(){
  go.disabled=true; selected=null;
  try {
    const matches=await inspect(chrome);
    if(matches.length===1){
      selected=matches[0]; status.textContent='Satu jendela WhatsApp terdeteksi. Pastikan itu PWA utama.'; go.disabled=false;
    } else if(matches.length===0) status.textContent='PWA tidak terdeteksi oleh Edge. Berhenti; tidak ada jendela baru dibuat.';
    else status.textContent=matches.length+' tab WhatsApp terdeteksi. Tutup manual tab browser WhatsApp tambahan saja, lalu periksa ulang.';
  } catch {status.textContent='Edge menolak pemeriksaan. Prototipe dihentikan.';}
}
refresh.addEventListener('click',check);
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(!selected || !document.querySelector('#safe').checked) return;
  go.disabled=true; refresh.disabled=true;
  try {
    const result=await navigateExisting(chrome,selected,document.querySelector('#phone').value);
    status.textContent='Navigasi diminta. Periksa chat tujuan secara visual; tidak ada pesan dikirim.';
    document.querySelector('#phone').value=''; document.querySelector('#safe').checked=false;
    try {await chrome.windows.update(result.windowId,{focused:true});}
    catch {status.textContent='Navigasi diminta, tetapi fokus ditolak Edge. Periksa PWA secara manual.';}
  } catch(err){status.textContent=err.message || 'Navigasi tidak berhasil.'; selected=null;}
  finally{go.disabled=!selected;refresh.disabled=false;}
});
check();
