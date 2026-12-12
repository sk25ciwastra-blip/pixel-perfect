/** Show a Booking from 24h before its scheduled arrival until it is explicitly
 * resolved. A late/no-show Booking must never disappear at midnight or after
 * planned checkout merely because the clock advanced. Invalid schedules stay
 * visible for staff verification. Only callers decide whether status is BOOKING.
 * This is display-only: never alter occupancy, pricing or finance here.
 */
const JAM_24_MS = 24 * 60 * 60 * 1000;

export function bookingDalamPantauanStatusKamar(
  scheduledCheckIn: string | null | undefined,
  scheduledCheckOut: string | null | undefined,
  sekarang: number,
): boolean {
  if (!Number.isFinite(sekarang)) return false;
  const ci = Date.parse(scheduledCheckIn ?? '');
  // Unknown check-in cannot be dismissed as available; show PERLU VERIFIKASI.
  if (!Number.isFinite(ci)) return true;
  // Invalid checkout is handled by the status renderer, not hidden here.
  void scheduledCheckOut;
  return ci - sekarang <= JAM_24_MS;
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

/** Sort by the same deadline displayed by the Timer column, globally across
 * rooms and bookings. Overdue deadlines first (longest overdue first), then
 * shortest remaining time. Unknown schedule last; stable ID tie-breaker.
 * This never changes Booking eligibility or any operational status. */
type TimerRow = {
  room: {id:string};
  terisi?: {transaksi: {id:string;ends_at?:string|null}} | undefined;
  booking?: {id:string;scheduled_check_in:string|null;scheduled_check_out?:string|null} | undefined;
};
export function batasTimerStatusKamar(row: TimerRow, nowMs:number):number {
  if (!Number.isFinite(nowMs)) return Infinity;
  if (row.terisi) {
    const end=Date.parse(row.terisi.transaksi.ends_at ?? '');
    return Number.isFinite(end)?end:Infinity;
  }
  const ci=Date.parse(row.booking?.scheduled_check_in ?? '');
  const co=Date.parse(row.booking?.scheduled_check_out ?? '');
  if (!Number.isFinite(ci)||!Number.isFinite(co)||co<=ci) return Infinity;
  return nowMs<=ci?ci:co;
}
export function urutkanBarisStatusKamar<T extends TimerRow>(rows:readonly T[],nowMs:number):T[] {
  return [...rows].sort((a,b)=>{
    const x=batasTimerStatusKamar(a,nowMs),y=batasTimerStatusKamar(b,nowMs);
    if(x!==y)return x<y?-1:1;
    const key=(r:TimerRow)=>r.terisi?.transaksi.id??r.booking?.id??r.room.id;
    return key(a).localeCompare(key(b));
  });
}
