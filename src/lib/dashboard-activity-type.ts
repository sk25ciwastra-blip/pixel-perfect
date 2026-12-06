// Presentation-only classifier for Dashboard Activity. Never creates transactions.
// ExtraGuest appears only when a payment is independently marked as such;
// the extra-guest surcharge inside an original room price is NOT a second payment.
export function jenisPembayaranAktivitas(
  paymentKind: string,
  chargeKind: string | undefined,
  viaBooking: boolean,
  hasChargeEvent = false,
): string {
  const charge = (chargeKind ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const payment = paymentKind.toLowerCase().replace(/[^a-z]/g, "");
  if (charge === "extend" || payment === "extend") return "Extend";
  if (charge === "overtime" || payment === "overtime") return "Overtime";
  if (charge === "extraguest" || payment === "extraguest") return "ExtraGuest";
  if (charge === "roomtransfer" || payment === "roomtransfer") return "Pindah Kamar";
  // A charge event without a readable kind must not be mislabeled Booking.
  if (hasChargeEvent) return "Pembayaran";
  if (payment === "dp") return "Booking";
  return viaBooking ? "Booking" : "Walk-in";
}
