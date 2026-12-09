import type { PosisiAkses } from './peran';

/** Sending physical cash is an operator action; Owner only reviews receipt.
 * Backend RPC additionally enforces the original session opener or Supervisor.
 * Training and non-operational roles must never be able to request a remittance.
 */
export function canRequestLegacyRemittance(role: PosisiAkses, isTraining: boolean) {
  return !isTraining && (role === 'receptionist' || role === 'supervisor');
}

/** Do not leak a raw PostgREST error or imply that an unrecorded transfer succeeded. */
export function legacyRemittanceErrorMessage(error: unknown): string {
  const detail = error && typeof error === 'object'
    ? error as { code?: unknown; message?: unknown } : {};
  const code = typeof detail.code === 'string' ? detail.code : '';
  const message = typeof detail.message === 'string' ? detail.message : '';
  if (code === 'PGRST202' ||
      (/request_finance_carried_deposit/i.test(message) && /schema cache|could not find the function/i.test(message))) {
    return 'Pengajuan belum tercatat. Fitur Setoran Closing lama belum aktif di server. Hubungi Owner untuk pembaruan sistem; jangan mengulang pengajuan sebelum fitur siap.';
  }
  if (code === '42501') {
    return 'Pengajuan ditolak karena akun bukan petugas pembuka sesi atau Supervisor berwenang. Hubungi Owner untuk pemeriksaan.';
  }
  return 'Status pengajuan belum dapat dipastikan karena gangguan sistem. Periksa Riwayat Setoran dan hubungi Owner sebelum mencoba kembali.';
}
