// Synthetic preview only; this does not grant access to Finance or employee records.
export function canViewKinerjaPreview(peran:string,posisi:string|null) {
  return peran==='owner'||['receptionist','housekeeping','supervisor'].includes(posisi??'');
}
