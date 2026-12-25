// Placeholder access only; grants no operational or financial permissions.
export function canViewFnbPlaceholder(peran:string,posisi:string|null){
  return peran==='owner'||posisi==='receptionist'||posisi==='supervisor';
}
