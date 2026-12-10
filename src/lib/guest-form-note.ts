/** Read-only guest note preview for Check-in / Reservasi.
 * It follows Detail Tamu's newest-first note order, never creates notes,
 * and never allows a note from one guest to leak into another guest's form.
 */
export type GuestFormNote = {
  id: string;
  guest_id: string;
  body: string;
  created_at: string | null;
};

export function latestGuestFormNote(
  guestId: string | null | undefined,
  rows: readonly GuestFormNote[],
  legacyNote?: string | null,
): string {
  if (!guestId) return '—';
  const latest = rows
    .filter(item => item.guest_id === guestId && item.body.trim())
    .sort((a,b) =>
      (b.created_at ?? '').localeCompare(a.created_at ?? '') ||
      b.id.localeCompare(a.id))[0];
  return latest?.body.trim() || legacyNote?.trim() || '—';
}
