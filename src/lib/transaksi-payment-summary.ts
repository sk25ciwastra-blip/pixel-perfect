/** Read-only totals for the transaction rows currently visible in Daftar Transaksi.
 * Payment rows (including DP and later payments) are the source of truth,
 * NOT transaction.price_snapshot. Results are not a per-session cash report.
 */
export type TransactionPaymentRow = {
  transaction_id: string;
  method: string;
  amount: number | string;
};
export type TransactionPaymentTotals = { cash: number; qris: number; transfer: number; total: number };
export type TransactionPaymentSummary = TransactionPaymentTotals & { label: string };

const empty = (): TransactionPaymentTotals => ({ cash: 0, qris: 0, transfer: 0, total: 0 });

export function summarizeTransactionPayments(rows: readonly TransactionPaymentRow[]): Record<string, TransactionPaymentSummary> {
  const methods = new Map<string, Set<string>>();
  const amounts = new Map<string, TransactionPaymentTotals>();
  for (const payment of rows) {
    const method = payment.method?.trim().toUpperCase();
    if (method !== 'CASH' && method !== 'QRIS' && method !== 'TRANSFER') {
      throw new Error('Metode pembayaran tidak dikenal. Ringkasan tidak dapat ditampilkan.');
    }
    const amount = Number(payment.amount);
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new Error('Nominal pembayaran tidak valid. Ringkasan tidak dapat ditampilkan.');
    }
    const list = methods.get(payment.transaction_id) ?? new Set<string>();
    list.add(method);
    methods.set(payment.transaction_id, list);
    const sum = amounts.get(payment.transaction_id) ?? empty();
    if (method === 'CASH') sum.cash += amount;
    else if (method === 'QRIS') sum.qris += amount;
    else sum.transfer += amount;
    sum.total += amount;
    if (![sum.cash, sum.qris, sum.transfer, sum.total].every(Number.isSafeInteger)) {
      throw new Error('Total pembayaran melampaui batas aman.');
    }
    amounts.set(payment.transaction_id, sum);
  }
  return Object.fromEntries([...methods].map(([id, values]) =>
    [id, { label: [...values].join(' + '), ...amounts.get(id)! }]));
}

/** Actual amount received for one ID; call only after the payment query succeeds. */
export function transactionPaymentTotal(
  id: string,
  byTransaction: Readonly<Record<string, TransactionPaymentSummary>>,
): number {
  return byTransaction[id]?.total ?? 0;
}

/** Never double count a transaction ID when forming a page-visible footer. */
export function totalVisibleTransactionPayments(
  transactionIds: readonly string[],
  byTransaction: Readonly<Record<string, TransactionPaymentSummary>>,
): TransactionPaymentTotals {
  const sum = empty();
  for (const id of new Set(transactionIds)) {
    const entry = byTransaction[id];
    if (!entry) continue;
    sum.cash += entry.cash;
    sum.qris += entry.qris;
    sum.transfer += entry.transfer;
    sum.total += transactionPaymentTotal(id, byTransaction);
  }
  if (![sum.cash, sum.qris, sum.transfer, sum.total].every(Number.isSafeInteger)
    || sum.total !== sum.cash + sum.qris + sum.transfer) {
    throw new Error('Total pembayaran tidak konsisten.');
  }
  return sum;
}
