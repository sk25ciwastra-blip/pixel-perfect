// Catalog access only; grants no order, cash or finance permissions.
export function canViewFnbPlaceholder(peran:string,posisi:string|null){
  return peran==='owner'||(peran==='karyawan'&&['receptionist','supervisor','housekeeping'].includes(posisi??''));
}
export function canManageFnbCatalog(peran:string){return peran==='owner';}
export function canChangeFnbStock(peran:string,posisi:string|null,training:boolean){
  return peran==='owner'||(peran==='karyawan'&&!training&&['receptionist','supervisor'].includes(posisi??''));
}
