/** Display an upcoming Booking in Status Kamar from precisely 24h before
 * its scheduled check-in (rolling window, not just its WIB calendar date).
 * Keep the prior behavior for an un-checked-in Booking on its arrival day.
 * This is presentation only: no room occupancy or reservation data changes.
 */
const JAM_24_MS = 24 * 60 * 60 * 1000;
const tanggalDiWib = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function bookingDalamPantauanStatusKamar(
  scheduledCheckIn: string | null | undefined,
  scheduledCheckOut: string | null | undefined,
  sekarang: number,
): boolean {
  const ci = Date.parse(scheduledCheckIn ?? '');
  const co = Date.parse(scheduledCheckOut ?? '');
  if (!Number.isFinite(ci) || !Number.isFinite(co) || !Number.isFinite(sekarang) || co <= ci) return false;
  const tepat24Jam = ci > sekarang && ci - sekarang <= JAM_24_MS;
  const masihHariKedatangan = tanggalDiWib.format(ci) === tanggalDiWib.format(sekarang);
  return tepat24Jam || masihHariKedatangan;
}

/** The same room can be occupied now AND have a new Booking due soon.
 * Both transactions need their own dashboard row; each retains its own ID,
 * guest, timer and actions. Check-in still requires the room to be READY.
 */
export function buatBarisPantauanStatusKamar<
  R extends { id: string; room_type_id: string },
  O extends { room?: { id: string } | null | undefined },
  B extends { id: string; room_id: string; scheduled_check_in: string | null },
  RT extends { id: string },
>(
  kamarAktif: readonly R[],
  kamarTerisi: readonly O[],
  bookingDipantau: readonly B[],
  roomTypes: readonly RT[],
) {
  return kamarAktif.flatMap((room) => {
    const terisi = kamarTerisi.find((item) => item.room?.id === room.id);
    const bookings = bookingDipantau.filter((item) => item.room_id === room.id)
      .sort((a, b) => Date.parse(a.scheduled_check_in ?? '') - Date.parse(b.scheduled_check_in ?? ''));
    const roomType = roomTypes.find((item) => item.id === room.room_type_id);
    return [
      ...(terisi ? [{ room, roomType, terisi, booking: undefined, bookingBerikutnya: bookings[0] }] : []),
      ...bookings.map((booking, index) => ({
        room, roomType, terisi: undefined, booking, bookingBerikutnya: bookings[index + 1],
      })),
    ];
  });
}
