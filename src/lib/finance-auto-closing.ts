/** Authenticated, server-authoritative, system-calculated Closing preview.
 * A calculated amount is a SETORAN OBLIGATION, never a physically verified count.
 * The server must independently recompute all values at FINAL.
 */
export type ClosingAutoPreview = {
  fingerprint: string;
  status: 'OPEN';
  total_gross: number;
  cash: number;
  qris: number;
  transfer: number;
  commission_due: number;
  commission_paid_cash: number;
  commission_reserved: number;
  expenses_cash_total: number;
  expenses_cash_noncommission: number;
  refunds_total: number;
  refunds_cash: number;
  opening_cash: number;
  owner_net: number;
  cash_expected: number;
  wajib_setor_cash: number;
  deficit: number;
  payment_counts: { cash: number; qris: number; transfer: number; total: number };
  expense_cash_count: number;
};

const toInteger = (raw: unknown, key: string) => {
  if (raw === null || raw === undefined || raw === '') throw Error('Kolom perhitungan Closing belum tersedia: ' + key);
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) throw Error('Angka Closing tidak valid: ' + key);
  return value;
};

/** Fail-closed on missing, stale or inconsistent figures. UI is read-only. */
export function parseClosingAutoPreview(data: unknown): ClosingAutoPreview {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Rincian Closing resmi tidak valid');
  const raw = data as Record<string, unknown>;
  if ((raw['status'] ?? raw['session_status']) !== 'OPEN') throw Error('Sesi kas bukan OPEN. Muat ulang halaman.');
  if (typeof raw['fingerprint'] !== 'string' || raw['fingerprint'].length < 12) throw Error('Bukti versi Closing belum tersedia');
  // Backend publishes its canonical finance keys (cash_expenses_*, gross_count,
  // cash_count, session_status); adapt names for presentation only. Never
  // substitute zero for an absent value.
  const money = (key: string, alternative?: string) =>
    toInteger(raw[key] ?? (alternative ? raw[alternative] : undefined), key);
  const v = {
    total_gross: money('total_gross'),
    cash: money('cash'),
    qris: money('qris'),
    transfer: money('transfer'),
    commission_due: money('commission_due'),
    commission_paid_cash: money('commission_paid_cash'),
    commission_reserved: money('commission_reserved'),
    expenses_cash_total: money('expenses_cash_total', 'cash_expenses_total'),
    expenses_cash_noncommission: money('expenses_cash_noncommission', 'cash_expenses_noncommission'),
    refunds_total: money('refunds_total'),
    refunds_cash: money('refunds_cash'),
    opening_cash: money('opening_cash'),
    owner_net: money('owner_net'),
    cash_expected: money('cash_expected'),
    wajib_setor_cash: money('wajib_setor_cash'),
    deficit: money('deficit'),
  };
  const countObj = raw['payment_counts'];
  const counts = countObj && typeof countObj === 'object' && !Array.isArray(countObj)
    ? countObj as Record<string, unknown>
    : { cash: raw['cash_count'], qris: raw['qris_count'], transfer: raw['transfer_count'], total: raw['gross_count'] };
  const payment_counts = {
    cash: toInteger(counts['cash'],'count_cash'),
    qris: toInteger(counts['qris'],'count_qris'),
    transfer: toInteger(counts['transfer'],'count_transfer'),
    total: toInteger(counts['total'],'count_total'),
  };
  const expense_cash_count = toInteger(raw['expense_cash_count'] ?? raw['cash_expenses_count'], 'count_expense_cash');
  if (Object.values(payment_counts).some(x => x < 0) || expense_cash_count < 0 ||
    payment_counts['total'] !== payment_counts['cash'] + payment_counts['qris'] + payment_counts['transfer']) {
    throw Error('Jumlah pembayaran tidak konsisten');
  }
  if (v.total_gross < 0 || v.cash < 0 || v.qris < 0 || v.transfer < 0 ||
      v.commission_due < 0 || v.commission_paid_cash < 0 || v.commission_reserved < 0 ||
      v.expenses_cash_total < 0 || v.expenses_cash_noncommission < 0 ||
      v.refunds_total < 0 || v.refunds_cash < 0 || v.opening_cash < 0 ||
      v.wajib_setor_cash < 0 || v.deficit < 0 ||
      v.cash + v.qris + v.transfer !== v.total_gross ||
      v.commission_paid_cash + v.commission_reserved !== v.commission_due ||
      v.expenses_cash_noncommission + v.commission_paid_cash !== v.expenses_cash_total ||
      v.owner_net !== v.total_gross - v.commission_due - v.refunds_total ||
      v.cash_expected !== v.opening_cash + v.cash - v.expenses_cash_noncommission
        - v.refunds_cash - v.commission_due ||
      v.wajib_setor_cash !== Math.max(0,v.cash_expected) ||
      v.deficit !== Math.max(0,-v.cash_expected)) {
    throw Error('Perhitungan Closing berbeda dari buku kas. Final Closing ditahan.');
  }
  return {
    fingerprint: raw['fingerprint'],
    status: 'OPEN',
    ...v,
    payment_counts,
    expense_cash_count,
  };
}
