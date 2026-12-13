import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AdaptiveMobileHeader,HeaderActions,HeaderProfileButton,HeaderNotificationButton,MobileDashboardGreeting} from '@/components/adaptive-header';
import '@/styles.css';
function Harness(){
 const [unread,setUnread]=useState(125),[panel,setPanel]=useState(''),[profile,setProfile]=useState(false);
 function actions(compact:boolean){return <HeaderActions compact={compact}>
  <HeaderNotificationButton unread={unread} onClick={()=>setPanel('Pusat Notifikasi')}/>
  <HeaderProfileButton compact={compact} expanded={profile} onClick={()=>{setProfile(x=>!x);setPanel('Menu profil')}} avatar={<span className={`grid shrink-0 place-items-center rounded-full bg-gold text-black ${compact?'size-7':'size-9'}`}>P</span>} name="Nama Resepsionis Sangat Panjang" position="Resepsionis"/>
 </HeaderActions>;}
 return <><AdaptiveMobileHeader>{actions(true)}</AdaptiveMobileHeader><div className="hidden items-center justify-end p-4 lg:flex">{actions(false)}</div>
 <main className="p-4"><MobileDashboardGreeting greeting="Selamat malam" role="Resepsionis" date="Minggu, 13 Des 2026" time="18.11"/><button type="button" onClick={()=>setUnread(8)}>Delapan</button><button type="button" onClick={()=>setUnread(0)}>Nol</button><output>{panel}</output></main></>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
