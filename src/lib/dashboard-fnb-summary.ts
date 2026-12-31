import type { GuestStatus } from './fnb-guest';
export type DashboardFnbStage='incoming'|'preparing'|'ready'|'complete';
export type DashboardFnbOrder={status:GuestStatus;events:{status:GuestStatus;occurred_at:string}[]};
export const dashboardFnbStages=['incoming','preparing','ready','complete'] as const;
export function fnbWibDate(value:Date|number|string){
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.getTime()))return '';
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
}
export function dashboardFnbStage(order:DashboardFnbOrder,day:string):DashboardFnbStage|null{
 switch(order.status){
  case 'WAITING_PAYMENT':case 'RECEIVED':return 'incoming';
  case 'PREPARING':return 'preparing';
  case 'READY':return 'ready';
  case 'COMPLETE':{
   const latest=(order.events??[]).filter(e=>e.status==='COMPLETE'&&Number.isFinite(Date.parse(e.occurred_at))).sort((a,b)=>Date.parse(b.occurred_at)-Date.parse(a.occurred_at))[0];
   return latest&&fnbWibDate(latest.occurred_at)===day?'complete':null;
  }
  default:return null;
 }
}
export function dashboardFnbCounts(orders:DashboardFnbOrder[],day:string){
 const counts={incoming:0,preparing:0,ready:0,complete:0};
 for(const order of orders){const stage=dashboardFnbStage(order,day);if(stage)counts[stage]++;}
 return {counts,historyLimited:orders.filter(o=>o.status==='COMPLETE'||o.status==='CANCELLED').length>=100};
}
export function fnbPaidTurnover(report:unknown,day:string):number{
 if(!report||typeof report!=='object')throw Error('Laporan F&B tidak tersedia.');
 const {date,sales}=report as {date?:unknown;sales?:unknown};
 if(date!==day||!Array.isArray(sales))throw Error('Tanggal laporan F&B tidak cocok.');
 const seen=new Set<string>();let total=0;
 for(const sale of sales){
  if(typeof sale?.order_id!=='string'||seen.has(sale.order_id)||!['CASH','QRIS'].includes(sale.method)||!Number.isSafeInteger(sale.total)||sale.total<0||fnbWibDate(sale.paid_at)!==day)throw Error('Rincian omzet F&B tidak valid.');
  seen.add(sale.order_id);total+=sale.total;
  if(!Number.isSafeInteger(total))throw Error('Nominal omzet F&B tidak valid.');
 }
 return total;
}
