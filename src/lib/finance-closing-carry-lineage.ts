import type { Database } from '@/integrations/supabase/types';

type Session = Pick<Database['public']['Tables']['finance_cash_sessions']['Row'],
  'id' | 'operational_date' | 'status' | 'opening_cash' | 'opening_source_session_id' | 'closing_snapshot'>;
type Deposit = Pick<Database['public']['Tables']['finance_deposits']['Row'],
  'session_id' | 'status' | 'method' | 'amount'>;

type DepositStatus = 'MENUNGGU_KONFIRMASI_OWNER' | 'DITERIMA' | 'DITOLAK' | 'BELUM_DITERIMA' | 'BELUM_TERVERIFIKASI';

const nonNegativeRupiah = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '' ||
      (typeof value !== 'string' && typeof value !== 'number')) return null;
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
};

const snapshotOf = (session: Session | undefined): Record<string, unknown> | null => {
  const snapshot = session?.closing_snapshot;
  return snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
    ? snapshot as Record<string, unknown> : null;
};

function matchesRecordedOpening(session: Session, amount: number): boolean {
  const snapshot = snapshotOf(session);
  // Older Closing may not store a carried-opening snapshot. When it does,
  // its immutable number must match the session row.
  return nonNegativeRupiah(session.opening_cash) === amount &&
    (snapshot?.['opening_cash_carried'] === undefined ||
     nonNegativeRupiah(snapshot['opening_cash_carried']) === amount);
}

function depositStatus(sessionId: string, allocated: number, deposits: readonly Deposit[],
  depositsReady: boolean): DepositStatus {
  if (!depositsReady) return 'BELUM_TERVERIFIKASI';
  // One exact-matching request is needed to explain Owner status.
  // Do not claim approval if requests were duplicated or cannot be read.
  const rows = deposits.filter(row => row.session_id === sessionId);
  if (rows.length !== 1 || nonNegativeRupiah(rows[0]?.amount) !== allocated ||
      !['CASH','TRANSFER'].includes((rows[0]?.method ?? '').toUpperCase())) return 'BELUM_TERVERIFIKASI';
  const status = rows[0]?.status;
  return status === 'MENUNGGU_KONFIRMASI_OWNER' ||
    status === 'DITERIMA' || status === 'DITOLAK' || status === 'BELUM_DITERIMA'
    ? status : 'BELUM_TERVERIFIKASI';
}

/**
 * Read-only lineage for a FINAL Closing. The authoritative facts are the
 * immutable Closing snapshots and opening_source_session_id. Never add a
 * remittance, clear a payable, or modify another Closing here.
 */
export function closingCarryLineage(
  current: Session | undefined,
  sessions: readonly Session[],
  deposits: readonly Deposit[],
  depositsReady: boolean,
) {
  if (!current || current.status !== 'FINAL') return { incoming: null, outgoing: null };
  const snapshot = snapshotOf(current);
  if (!snapshot || snapshot['settlement_mode'] !== 'SYSTEM_CALCULATED') {
    return { incoming: null, outgoing: null };
  }

  const opening = nonNegativeRupiah(current.opening_cash);
  const required = nonNegativeRupiah(snapshot['wajib_setor_cash']);
  const expected = nonNegativeRupiah(snapshot['expected_cash']);
  const sourceMatches = sessions.filter(s => s.id === current.opening_source_session_id);
  const source = sourceMatches.length === 1 ? sourceMatches[0] : undefined;
  const carriedFromSource = nonNegativeRupiah(snapshotOf(source)?.['dibawa']);

  const incoming = opening !== null && opening > 0 && required !== null &&
    expected === required && source && source.status === 'FINAL' &&
    source.operational_date < current.operational_date &&
    carriedFromSource === opening && matchesRecordedOpening(current, opening)
    ? {
        fromDate: source.operational_date,
        amount: opening,
        currentSessionNetCash: required - opening,
        totalRequired: required,
      }
    : null;

  const carry = nonNegativeRupiah(snapshot['dibawa']);
  if (carry === null || carry === 0) return { incoming, outgoing: null };
  const successors = sessions.filter(s => s.opening_source_session_id === current.id);
  const successor = successors.length === 1 ? successors[0] : undefined;
  const verifiedSuccessor = successor && successor.operational_date > current.operational_date &&
    matchesRecordedOpening(successor, carry) ? successor : undefined;
  const nextSnapshot = snapshotOf(verifiedSuccessor);
  const successorDue = verifiedSuccessor?.status === 'FINAL'
    ? nonNegativeRupiah(nextSnapshot?.['wajib_setor_cash']) : null;
  const successorExpected = nonNegativeRupiah(nextSnapshot?.['expected_cash']);
  const successorAllocated = nonNegativeRupiah(nextSnapshot?.['setoran_terencana']);
  const successorCarry = nonNegativeRupiah(nextSnapshot?.['dibawa']);
  const includedInNextSetoran = successorDue !== null && successorDue >= carry &&
    successorExpected === successorDue &&
    successorAllocated === successorDue && successorCarry === 0;
  const outgoing = {
    amount: carry,
    toDate: verifiedSuccessor?.operational_date ?? null,
    successorStatus: verifiedSuccessor?.status ?? null,
    includedInNextSetoran,
    successorSetoran: includedInNextSetoran ? successorDue : null,
    depositStatus: includedInNextSetoran && verifiedSuccessor && successorDue !== null
      ? depositStatus(verifiedSuccessor.id, successorDue, deposits, depositsReady)
      : 'BELUM_TERVERIFIKASI' as DepositStatus,
  };

  return { incoming, outgoing };
}

export function ownerDepositStatusText(value: DepositStatus): string {
  switch (value) {
    case 'MENUNGGU_KONFIRMASI_OWNER': return 'Menunggu keputusan Owner';
    case 'DITERIMA': return 'Diterima Owner';
    case 'DITOLAK': return 'Ditolak Owner';
    case 'BELUM_DITERIMA': return 'Belum diterima Owner';
    default: return 'Status penerimaan belum terverifikasi';
  }
}
