import {ClipboardCheck,CookingPot,ConciergeBell,CircleCheck,Check} from 'lucide-react';
import type {GuestStatus} from '@/lib/fnb-guest';
import '@/components/fnb-progress.css';

export const fnbStages=['incoming','preparing','ready','complete'] as const;
export type FnbStage=typeof fnbStages[number];
export const stageLabels:Record<FnbStage,string>={incoming:'Pesanan Masuk',preparing:'Sedang Disiapkan',ready:'Siap Diantar',complete:'Selesai'};
export const stageIcons={incoming:ClipboardCheck,preparing:CookingPot,ready:ConciergeBell,complete:CircleCheck};
export function stageOf(status:GuestStatus):FnbStage|null{
 switch(status){case 'WAITING_PAYMENT':case 'RECEIVED':return 'incoming';case 'PREPARING':return 'preparing';case 'READY':return 'ready';case 'COMPLETE':return 'complete';default:return null;}
}
export function progressLabel(status:GuestStatus){const stage=stageOf(status);return stage?stageLabels[stage]:'Dibatalkan';}
const guestMessages:Record<FnbStage,string>={incoming:'Horeee! Pesanan Kakaku sudah masuk!',preparing:'Sabar ya, Kakaku! Lagi aku masakin nih!',ready:'Yeeay! Makanannya sudah siap nih!',complete:'Selamat menikmati, Kakaku!'};
export function FnbProgress({status,guest=false}:{status:GuestStatus;guest?:boolean}){
 const stage=stageOf(status);
 if(!stage)return <p className="fnb-flow-cancelled">Pesanan dibatalkan</p>;
 const index=fnbStages.indexOf(stage);
 return <div className={'fnb-flow'+(guest?' fnb-flow-guest':'')} role="group" aria-label={'Progres pesanan: '+stageLabels[stage]}>
  {guest&&<div className="fnb-chef-card"><div aria-hidden="true" className="fnb-chef-sprite" data-stage={stage}/><strong>{guestMessages[stage]}</strong></div>}
  <ol className="fnb-flow-steps">{fnbStages.slice(0,3).map((step,i)=>{const passed=i<index;const Icon=passed?Check:stageIcons[step];return <li key={step} data-state={passed?'passed':i===index?'current':'pending'} data-line={i<index?'passed':'pending'} aria-current={i===index?'step':undefined}><span className="fnb-flow-icon"><Icon aria-hidden="true" strokeWidth={passed?3:2}/></span><span className="fnb-flow-label">{stageLabels[step]}</span></li>;})}</ol>
 </div>;
}
