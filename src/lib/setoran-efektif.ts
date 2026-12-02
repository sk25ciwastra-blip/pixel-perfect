/** Records approved by Owner or awaiting a decision belong in the
 * operational Setoran register. Rejected/failed attempts remain preserved
 * in the database audit trail, but they are NOT money received or an active
 * request and must not inflate the visible operational totals.
 * Distinct genuinely accepted deposits must never be arbitrarily collapsed.
 */
export type SetoranRingkas = { id: string; status: string; created_at: string };

export function setoranEfektif<T extends SetoranRingkas>(rows: readonly T[]): T[] {
  return rows
    .filter(row => row.status === 'DITERIMA' || row.status === 'MENUNGGU_KONFIRMASI_OWNER')
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
      || b.id.localeCompare(a.id));
}

export function nilaiSetoran(rows: readonly { amount: number | string }[]): number {
  return rows.reduce((jumlah, item) => jumlah + Number(item.amount), 0);
}
