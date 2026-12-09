import type { Database } from '@/integrations/supabase/types';

type Deposit = Database['public']['Tables']['finance_deposits']['Row'];
type CashSession = Database['public']['Tables']['finance_cash_sessions']['Row'];

const cashInteger = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};
const snapshotOf = (session: CashSession | undefined): Record<string, unknown> | null =>
  session?.closing_snapshot && typeof session.closing_snapshot === 'object' && !Array.isArray(session.closing_snapshot)
    ? session.closing_snapshot as Record<string, unknown> : null;

/** Read-only pre-approval reconciliation. No data writes, no fabricated amounts.
 * Database decide_finance_deposit remains the final authority.
 */
export function reviewOwnerDeposit(
  selected: Deposit,
  session: CashSession | undefined,
  deposits: Deposit[],
  sessions: CashSession[] = [],
) {
  const snapshot = snapshotOf(session);
  const isSplit = snapshot?.['allocation_mode'] === 'SETOR_DIBAWA';
  const method = selected.method.toUpperCase();
  const amount = cashInteger(selected.amount);
  const wajibSetor = cashInteger(snapshot?.['wajib_setor_cash']);
  const dibawa = cashInteger(snapshot?.['dibawa'] ?? 0);
  const requestedTotal = isSplit ? cashInteger(snapshot?.['setoran_terencana']) : null;
  const isLegacyAllCarried = Boolean(isSplit && wajibSetor !== null && wajibSetor > 0 && dibawa === wajibSetor && requestedTotal === 0);
  const successor = isLegacyAllCarried ? sessions.find(row => row.opening_source_session_id === session?.id && row.status === 'OPEN') : undefined;
  const allocated = isLegacyAllCarried ? wajibSetor : cashInteger(method === 'CASH' ? snapshot?.['setor_cash'] : method === 'TRANSFER' ? snapshot?.['setor_transfer'] : null);
  const pendingForSession = deposits.filter(row => row.session_id === selected.session_id && row.status === 'MENUNGGU_KONFIRMASI_OWNER');
  const acceptedForMethod = deposits.filter(row => row.session_id === selected.session_id &&
    row.status === 'DITERIMA' && row.method.toUpperCase() === method);
  const acceptedAmount = acceptedForMethod.reduce((sum, row) => sum + Number(row.amount), 0);
  const receivedTotal = deposits.filter(row => row.session_id === selected.session_id && row.status === 'DITERIMA')
    .reduce((sum, row) => sum + Number(row.amount), 0);
  const totalPending = pendingForSession.reduce((sum, row) => sum + Number(row.amount), 0);
  const left = allocated === null ? null : allocated - acceptedAmount;
  const plannedCash = cashInteger(snapshot?.['setor_cash']);
  const plannedTransfer = cashInteger(snapshot?.['setor_transfer']);
  const splitValid = !isSplit || (
    wajibSetor !== null && dibawa !== null && requestedTotal !== null &&
    plannedCash !== null && plannedTransfer !== null &&
    requestedTotal + dibawa === wajibSetor &&
    plannedCash + plannedTransfer === requestedTotal
  );
  const problems: string[] = [];
  if (!session || session.status !== 'FINAL') problems.push('Sesi belum FINAL atau tidak ditemukan.');
  if (!snapshot) problems.push('Snapshot Closing belum tersedia.');
  if (method !== 'CASH' && method !== 'TRANSFER') problems.push('Metode setoran tidak dikenal.');
  if (amount === null || amount <= 0) problems.push('Nominal pengajuan tidak valid.');
  if (allocated === null || allocated <= 0) problems.push('Alokasi Setoran untuk metode ini belum dapat diverifikasi.');
  if (!Number.isSafeInteger(acceptedAmount) || acceptedAmount < 0 ||
      !Number.isSafeInteger(receivedTotal) || receivedTotal < 0 ||
      !Number.isSafeInteger(totalPending) || totalPending < 0) {
    problems.push('Riwayat nominal setoran tidak konsisten.');
  }
  if (left !== null && amount !== null && amount > left) problems.push('Pengajuan melebihi sisa alokasi yang belum diterima Owner.');
  if (pendingForSession.length > 1) problems.push('Terdapat beberapa pengajuan aktif pada sesi yang sama. Periksa kemungkinan pengajuan berulang.');
  if (!splitValid) problems.push('Pembagian Setor dan Dibawa tidak cocok dengan Wajib Setor Cash.');
  if (isLegacyAllCarried && (!successor || Number(successor.opening_cash) < Number(amount))) {
    problems.push('Saldo dibawa harus masih tercatat pada sesi berikutnya yang OPEN sebelum Owner menerima setoran.');
  }
  if (isSplit && !isLegacyAllCarried && requestedTotal !== null && amount !== null && amount !== requestedTotal) {
    problems.push('Nominal pengajuan tidak sama dengan alokasi Setoran yang ditetapkan saat Final Closing.');
  }
  if (selected.status !== 'MENUNGGU_KONFIRMASI_OWNER') problems.push('Pengajuan sudah diputuskan atau tidak lagi menunggu.');
  return {
    method, amount, allocated, acceptedAmount, receivedTotal, totalPending, left,
    pendingCount: pendingForSession.length,
    wajibSetor, dibawa, requestedTotal, isSplit, isLegacyAllCarried, successorDate: successor?.operational_date ?? null,
    snapshot,
    problems,
    canAccept: problems.length === 0,
  };
}
