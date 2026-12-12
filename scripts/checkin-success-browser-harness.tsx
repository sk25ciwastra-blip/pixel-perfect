import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DialogCheckInBerhasil } from '@/components/konfirmasi-pembayaran';
import '@/styles.css';

function Harness() {
  const [open,setOpen]=useState(false);
  const [thermal,setThermal]=useState(false);
  const [prints,setPrints]=useState(0);
  const hook = {
    state: open ? {status:'ready',identity:{transactionId:'synthetic',transactionNumber:'BTRDTRX-000001'},checkIn:{started_at:'2026-12-12T05:55:00Z',ends_at:'2026-12-12T09:00:00Z'}} : {status:'closed',identity:null},
    thermalAvailable:thermal,pdfAvailable:true,
    clear:()=>setOpen(false),
    print:async()=>{setPrints(x=>x+1);},
    download:async()=>({ledgerRevision:'synthetic'}),downloadJpg:async()=>({}),openWhatsApp:async()=>{},
  } as unknown as Parameters<typeof DialogCheckInBerhasil>[0]['hook'];
  return <main><button type="button" onClick={()=>{setThermal(false);setOpen(true)}}>Uji cetak nonaktif</button><button type="button" onClick={()=>{setThermal(true);setOpen(true)}}>Uji cetak aktif</button><output data-testid="prints">{prints}</output><DialogCheckInBerhasil hook={hook}/></main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);