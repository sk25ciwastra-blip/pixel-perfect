import {role,training} from './state';
export const usePeran=()=>({posisiKode:role,masuk:true,peran:role==='owner'?'owner':'karyawan',training:{is_training:training}});
