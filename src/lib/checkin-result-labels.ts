/** Read-only labels from the saved transaction, not mutable form choices. */
type ResultRelations = {
  rooms?: {room_number: string | null; room_types?: {name: string | null} | null} | null;
  packages?: {name: string | null} | null;
};
export function checkInResultLabels(transaction: ResultRelations | null | undefined, loading: boolean) {
  if (!transaction && loading) return {room:'Memuat…',packageName:'Memuat…',incomplete:false};
  const number=transaction?.rooms?.room_number?.trim();
  const type=transaction?.rooms?.room_types?.name?.trim();
  const packageName=transaction?.packages?.name?.trim();
  return {
    room:number&&type ? `${number} / ${type}` : number ? `${number} / Tipe belum tersedia` : 'Belum tersedia',
    packageName:packageName || 'Belum tersedia',
    incomplete:!number||!type||!packageName,
  };
}
