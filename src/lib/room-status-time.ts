/** Presentation helpers for the Dashboard Status Kamar table.
 * Dates are always rendered in WIB; authoritative booking/checkout values
 * continue to come from the server, never reconstructed in the browser.
 */
function durationHms(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map(value => String(value).padStart(2, '0')).join(':');
}

/** Remaining time has no minus sign; '+' is reserved for overtime. */
export function formatTimerKamar(endsAt: string | null | undefined, nowMs: number): string {
  if (!endsAt) return '—';
  const diff = Date.parse(endsAt) - nowMs;
  if (!Number.isFinite(diff)) return '—';
  return diff < 0 ? `+${durationHms(-diff)}` : durationHms(diff);
}

export function tanggalRingkasKamarWib(value: string | null | undefined): string {
  const timestamp = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(timestamp)) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
  }).format(new Date(timestamp));
}

export function tanggalWaktuKamarWib(value: string | null | undefined): string {
  const timestamp = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(timestamp)) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
    hour12: false,
  }).format(new Date(timestamp)) + ' WIB';
}

/** Explain why P12/P24 actual deadlines may differ from the booking record. */
export function labelCheckoutKamar(
  actualCheckout: string | null | undefined,
  scheduledCheckout: string | null | undefined,
  occupied: boolean,
): string {
  if (!occupied) return `Batas Check-out Booking: ${tanggalWaktuKamarWib(scheduledCheckout)}`;
  const current = `Batas Check-out aktual: ${tanggalWaktuKamarWib(actualCheckout)}`;
  if (!scheduledCheckout || !actualCheckout ||
      Date.parse(scheduledCheckout) === Date.parse(actualCheckout)) return current;
  return `${current} | Jadwal awal Booking: ${tanggalWaktuKamarWib(scheduledCheckout)}`;
}
