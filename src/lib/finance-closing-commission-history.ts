import { useQuery } from '@tanstack/react-query';
import { rpc } from '@/lib/data-live';
import type { Database } from '@/integrations/supabase/types';

type Session = Database['public']['Tables']['finance_cash_sessions']['Row'];

const nonNegativeRupiah = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '' ||
    (typeof value !== 'number' && typeof value !== 'string')) return null;
  const result = Number(value);
  return Number.isSafeInteger(result) && result >= 0 ? result : null;
};
const snapshotOf = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {};

/** Final Closing's commission is a LIABILITY; an expense labelled KOMISI
 * is the separate evidence of a Cash PAYMENT. Never conflate the two.
 */
export function closingCommissionFigures(
  closingSnapshot: unknown,
  officialHistory: number | null,
  cashExpenseRows: readonly { category: string; method: string; amount: number | string }[],
  expenseDataReady: boolean,
) {
  const snapshot = snapshotOf(closingSnapshot);
  const official = nonNegativeRupiah(snapshot['commission_due'] ?? snapshot['komisi_resmi'])
    ?? officialHistory;
  const paidCashFromSnapshot = nonNegativeRupiah(snapshot['commission_paid_cash']);
  const cashRows = cashExpenseRows.filter(row =>
    row.method.trim().toUpperCase() === 'CASH' && row.category.trim().toUpperCase() === 'KOMISI');
  const cashPaidFromExpense = cashRows.reduce((sum, row) => sum + Number(row.amount), 0);
  const cashPaid = paidCashFromSnapshot ??
    (expenseDataReady && Number.isSafeInteger(cashPaidFromExpense) && cashPaidFromExpense >= 0
      ? cashPaidFromExpense : null);
  const remaining = official === null || cashPaid === null ? null : Math.max(0, official - cashPaid);
  const discrepancy = official !== null && cashPaid !== null && cashPaid > official;
  const expenseMismatch = expenseDataReady && paidCashFromSnapshot !== null &&
    cashPaidFromExpense !== paidCashFromSnapshot;
  const status = official === null ? 'Komisi belum terverifikasi'
    : cashPaid === null ? 'Pembayaran belum terverifikasi'
    : discrepancy || expenseMismatch ? 'Perlu rekonsiliasi'
    : remaining === 0 ? 'Pembayaran tercatat penuh'
    : cashPaid > 0 ? 'Pembayaran tercatat sebagian'
    : 'Pembayaran belum tercatat';
  return { official, cashPaid, remaining, status, discrepancy, expenseMismatch,
    hasSnapshot: nonNegativeRupiah(snapshot['commission_due'] ?? snapshot['komisi_resmi']) !== null };
}

/** Read older FINAL sessions with the EXISTING authorized reconciliation RPC.
 * Snapshot from newer sessions remains first-class authoritative history.
 * A per-session failure is visible, never silently turned into zero.
 */
export function useFinalClosingCommission(sessions: readonly Session[], enabled: boolean) {
  const finalSessions = sessions.filter(session => session.status === 'FINAL');
  const signature = finalSessions.map(session => session.id).sort().join('|');
  return useQuery({
    queryKey: ['finance-final-closing-commission-v1', signature],
    enabled: enabled && finalSessions.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(finalSessions.map(async session => {
        const snapshot = snapshotOf(session.closing_snapshot);
        const official = nonNegativeRupiah(snapshot['commission_due'] ?? snapshot['komisi_resmi']);
        if (official !== null) {
          return [session.id, { amount: official, error: '' }] as const;
        }
        try {
          const { data, error } = await rpc('read_finance_retro_commission', { _session_id: session.id });
          if (error) throw Error(error.message);
          if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Ringkasan komisi tidak tersedia');
          const value = nonNegativeRupiah((data as Record<string, unknown>)['payable_total']);
          if (value === null) throw Error('Komisi sesi belum dapat direkonsiliasi');
          if ((data as Record<string, unknown>)['rounding_scope'] !== 'SESSION_PERCENTAGE_TOTAL_FLOOR_RP1000')
            throw Error('Aturan pembulatan tidak sesuai');
          return [session.id, { amount: value, error: '' }] as const;
        } catch (error) {
          return [session.id, { amount: null, error: error instanceof Error ? error.message : 'Tidak dapat diverifikasi' }] as const;
        }
      }));
      return Object.fromEntries(entries) as Record<string,{amount:number|null;error:string}>;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}
