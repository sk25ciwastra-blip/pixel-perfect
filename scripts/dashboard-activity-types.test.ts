import { test, expect } from "bun:test";
import { jenisPembayaranAktivitas } from "../src/lib/dashboard-activity-type";

test("types reflect persisted payment or charge events, never fabricated extra guest cash", () => {
  expect(jenisPembayaranAktivitas("payment", undefined, false)).toBe("Walk-in");
  expect(jenisPembayaranAktivitas("dp", undefined, true)).toBe("Booking");
  expect(jenisPembayaranAktivitas("payment", undefined, true)).toBe("Booking");
  expect(jenisPembayaranAktivitas("payment", "extend", true, true)).toBe("Extend");
  expect(jenisPembayaranAktivitas("payment", "overtime", false, true)).toBe("Overtime");
  expect(jenisPembayaranAktivitas("payment", "room_transfer", true, true)).toBe("Pindah Kamar");
  expect(jenisPembayaranAktivitas("extra_guest", undefined, false)).toBe("ExtraGuest");
  expect(jenisPembayaranAktivitas("payment", undefined, true, true)).toBe("Pembayaran");
  expect(jenisPembayaranAktivitas("payment", undefined, false, true)).toBe("Pembayaran");
});
