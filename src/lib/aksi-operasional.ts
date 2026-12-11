import type { PosisiAkses } from './peran';
import { whatsAppReservationRecipient } from './whatsapp';

// Preserve the transaction list's existing check-in permission at its new location.
export function bolehCheckIn(posisi: PosisiAkses) {
  return ['owner', 'supervisor', 'receptionist'].includes(posisi ?? '');
}

export function bolehHubungiTamu(posisi: PosisiAkses, phone: string | null | undefined) {
  return bolehCheckIn(posisi) && Boolean(whatsAppReservationRecipient(phone ?? ''));
}