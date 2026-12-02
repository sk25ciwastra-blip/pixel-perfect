/** Allocation of Cash liability only (not revenue and not guest Transfer/QRIS).
 * The system fixes requiredCash; staff chooses how much to remit vs carry.
 * Amount that is "dibawa" is next session's opening cash, never new income.
 */
export type ClosingAllocationPriority = 'SETOR' | 'DIBAWA';
export type ClosingRemittanceMethod = 'CASH' | 'TRANSFER';

export function calculateClosingAllocation(
  requiredCash: number,
  priority: ClosingAllocationPriority,
  rawFirstAmount: string,
  method: ClosingRemittanceMethod,
) {
  if (!Number.isSafeInteger(requiredCash) || requiredCash < 0)
    throw new Error('Nominal wajib Setor dari sistem tidak valid');
  if (!/^(0|[1-9][0-9]*)$/.test(rawFirstAmount))
    throw new Error('Masukkan nominal rupiah bulat tanpa tanda atau desimal');
  const first = Number(rawFirstAmount);
  if (!Number.isSafeInteger(first) || first > requiredCash)
    throw new Error('Nominal pilihan tidak boleh melebihi Wajib Setor');
  if (priority !== 'SETOR' && priority !== 'DIBAWA')
    throw new Error('Pilih Setor atau Dibawa');
  const setor = priority === 'SETOR' ? first : requiredCash - first;
  const dibawa = requiredCash - setor;
  if (method !== 'CASH' && method !== 'TRANSFER')
    throw new Error('Metode Setoran tidak dikenal');
  if (setor + dibawa !== requiredCash || setor < 0 || dibawa < 0)
    throw new Error('Total pembagian tidak sesuai Wajib Setor');
  return { setor, dibawa, method, requiresOwnerApproval: setor > 0 };
}
