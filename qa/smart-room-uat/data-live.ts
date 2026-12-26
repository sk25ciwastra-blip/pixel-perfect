import {rooms,types,packages,prices,originalBlocks} from './state';
const empty:any[]=[];
const sources:any={rooms,room_types:types,packages,package_room_type_prices:prices,transactions:originalBlocks,finance_settings:[{minimum_dp_mode:'PERCENTAGE',minimum_dp_value:50}]};
const result=(rows:any[])=>({rows,loading:false,error:'',refresh:async()=>{}});
export const useTable=(name:string)=>result(sources[name]??empty);
export const useTransaksiOperasional=()=>result(originalBlocks);
export const rpc=async(name:string)=>{if(name==='get_operational_day_mode')return {data:'weekday',error:null};if(name==='limited_walkin_ready')return {data:true,error:null};throw new Error('Unexpected RPC '+name);};
