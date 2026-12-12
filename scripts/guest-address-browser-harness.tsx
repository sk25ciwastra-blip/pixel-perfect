import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {KelurahanAddressInput} from '@/components/kelurahan-address-input';
import {changedGuestProfileFields,untouchedGuestEdit} from '@/lib/guest-profile-edit';
import {capitalizeLiveText} from '@/lib/live-auto-capitalization';
import {formatGuestAddress} from '@/lib/guest-entry-format';
import '@/styles.css';
import '@/components/detail-tamu.css';
const original={full_name:'TAMU UJI',address:'Jl. LAMA',phone:'081234567890',email:null};
function Harness(){
  const [address,setAddress]=useState(original.address);
  const [edited,setEdited]=useState(false);
  const [patch,setPatch]=useState('{}');
  return <main className="mx-auto max-w-[720px] p-5">
    <h1>Perbarui Data — QA</h1>
    <form onSubmit={event=>{event.preventDefault();setPatch(JSON.stringify(changedGuestProfileFields(original,{...original,address:formatGuestAddress(address)},{...untouchedGuestEdit,address:edited})));}}>
      <div className="guest-address-field min-w-0 text-base">
        <label htmlFor="tamu-alamat">Alamat</label>
        <KelurahanAddressInput inputId="tamu-alamat" value={address} onChange={next=>{setAddress(capitalizeLiveText(next,'words'));setEdited(true);}} onBlurValue={next=>{if(edited)setAddress(next);}} className="mt-2 h-12 w-full rounded-lg border border-input bg-navy-deep/50 px-3 text-base"/>
      </div>
      <button type="submit" className="mt-4 rounded border px-4 py-2">Simpan</button>
      <output data-testid="patch">{patch}</output>
    </form>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);