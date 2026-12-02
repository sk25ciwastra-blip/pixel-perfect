/** Read-only, role-scoped operational notification projection.
 *  Events are derived from successfully persisted transactions/finance records.
 *  This is the foreground PWA tier; never changes financial state or sends WA.
 */
export type NoticeCategory = 'booking' | 'transaction' | 'finance' | 'housekeeping' | 'deadline';
export type OperationalNotice = {
  id: string;
  title: string;
  body: string;
  time: string;
  url: '/' | '/booking' | '/transaksi' | '/keuangan' | '/housekeeping' | '/kamar';
  category: NoticeCategory;
  urgent?: boolean;
};
type Trx = {
  id: string; transaction_number: string; status: string;
  created_at: string; updated_at?: string; started_at: string | null; ends_at: string | null;
  scheduled_check_in: string | null; checked_out_at: string | null;
};
type Payment = {
  id: string; transaction_id: string; charge_event_id: string | null;
  idempotency_key?: string | null;
  created_at: string; kind: string; amount: number;
};
type Charge = { id: string; kind: string; transaction_id: string; amount: number };
type Expense = { id: string; expense_number: string | null; category: string; created_at: string; amount: number };
type Refund = { id: string; transaction_id: string; created_at: string; amount: number };
type Session = { id: string; opened_by: string; status: string; closed_at: string | null };
type Allocation = { id: string; session_id: string; allocation_type: string; amount: number; created_at: string };
type Deposit = { id: string; session_id: string; submitted_by: string; amount: number; status: string; created_at: string; confirmed_at: string | null };
type Handoff = { id: string; status: string; created_at: string; confirmed_at: string | null };
type HK = { id: string; room_id: string; to_status: string | null; action: string; created_at: string };
type Staff = { user_id: string; name: string };

export type NotificationSources = {
  transactions: Trx[];
  payments: Payment[];
  charges: Charge[];
  expenses: Expense[];
  refunds: Refund[];
  sessions: Session[];
  allocations: Allocation[];
  deposits: Deposit[];
  handoffs: Handoff[];
  housekeeping: HK[];
  employees: Staff[];
};

const MIN = 60_000;
const maybeTime = (value: string | null | undefined): number => value ? Date.parse(value) : NaN;
const brief = (id: string) => id.slice(0, 8).toUpperCase();
const amount = (value: number) => 'Rp' + Math.round(Number(value)).toLocaleString('id-ID');
function clean(events: OperationalNotice[], now: number): OperationalNotice[] {
  const unique = new Map<string, OperationalNotice>();
  for (const event of events) {
    const date = Date.parse(event.time);
    if (!event.id || !Number.isFinite(date) || date > now + MIN) continue;
    unique.set(event.id, event);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 120);
}

/** One payment = one recorded payment event. Each charge event gets ONE
 *  Extend/Overtime notification, even with two payment methods.
 */
export function projectOperationalNotices(
  sources: NotificationSources,
  now: number,
  role: string,
  userId?: string,
): OperationalNotice[] {
  const events: OperationalNotice[] = [];
  const byTrx = new Map(sources.transactions.map(item => [item.id, item]));
  const byCharge = new Map(sources.charges.map(item => [item.id, item]));
  const employeeName = (uid: string) => sources.employees.find(x => x.user_id === uid)?.name || 'Karyawan';
  const finance = role === 'owner' || role === 'supervisor';
  const bookings = role === 'owner' || role === 'supervisor' || role === 'receptionist';
  const housekeeping = role === 'owner' || role === 'supervisor' || role === 'housekeeping';
  if (bookings) {
    for (const t of sources.transactions) {
      if (t.started_at) {
        events.push({ id: 'checkin:' + t.id + ':' + t.started_at, title: 'Check-in Berhasil',
          body: t.transaction_number + ' · Kamar mulai disewa', time: t.started_at,
          url: '/transaksi', category: 'transaction' });
      } else if (t.status === 'booking' && t.scheduled_check_in) {
        events.push({ id: 'booking:' + t.id, title: 'Booking Resmi Tercatat',
          body: t.transaction_number + ' · Menunggu check-in', time: t.created_at,
          url: '/booking', category: 'booking' });
      }
      if (t.status === 'cancelled') events.push({ id: 'cancelled:' + t.id,
        title: 'Transaksi Dibatalkan', body: t.transaction_number + ' · Pembatalan resmi tercatat',
        time: t.updated_at || t.created_at, url: '/transaksi', category: 'transaction' });
      if (t.checked_out_at) events.push({ id: 'checkout:' + t.id, title: 'Check-out Berhasil',
        body: t.transaction_number + ' · Masuk alur Housekeeping', time: t.checked_out_at,
        url: '/transaksi', category: 'transaction' });

      const checkin = maybeTime(t.scheduled_check_in);
      const end = maybeTime(t.ends_at);
      if (t.status === 'booking' && !t.started_at && Number.isFinite(checkin)
        && now >= checkin - 30 * MIN && now < checkin) {
        events.push({ id: 'booking30:' + t.id + ':' + checkin, title: 'Booking 30 Menit Lagi',
          body: t.transaction_number + ' · Jadwal check-in segera tiba',
          time: new Date(checkin - 30 * MIN).toISOString(), url: '/booking', category: 'deadline', urgent: true });
      }
      if (t.status === 'check_in' && !t.checked_out_at && Number.isFinite(end)) {
        if (now >= end && now < end + 15 * MIN) {
          events.push({ id: 'checkoutend:' + t.id + ':' + end, title: 'Waktu Menginap Habis',
            body: t.transaction_number + ' · Masa toleransi 15 menit dimulai',
            time: new Date(end).toISOString(), url: '/transaksi', category: 'deadline', urgent: true });
        } else if (now >= end + 15 * MIN && now < end + 24 * 60 * MIN) {
          events.push({ id: 'graceend:' + t.id + ':' + end, title: 'Masa Toleransi Berakhir',
            body: t.transaction_number + ' · Periksa tindakan operasional, tanpa charge otomatis',
            time: new Date(end + 15 * MIN).toISOString(), url: '/transaksi', category: 'deadline', urgent: true });
        }
      }
    }
    for (const p of sources.payments) {
      const trx = byTrx.get(p.transaction_id);
      if (!trx) continue;
      const charge = p.charge_event_id ? byCharge.get(p.charge_event_id) : null;
      const special = charge?.kind === 'extend' || charge?.kind === 'overtime';
      events.push({
        id: special ? 'payment-charge:' + charge.id : 'payment:' + (p.idempotency_key || p.id),
        title: special ? (charge.kind === 'extend' ? 'Extend Berhasil Dibayar' : 'Overtime Berhasil Dibayar') : 'Pembayaran Tercatat',
        body: trx.transaction_number + ' · ' + (special ? 'Pembayaran ' + (charge.kind === 'extend' ? 'perpanjangan' : 'overtime') : 'Pembayaran') + ' berhasil dicatat',
        time: p.created_at,
        url: '/transaksi',
        category: 'transaction',
      });
    }
  }
  if (finance) {
    for (const e of sources.expenses) events.push({ id: 'expense:' + e.id,
      title: 'Pengeluaran Berhasil Dicatat', body: (e.expense_number || e.category) + ' · ' + amount(e.amount),
      time: e.created_at, url: '/keuangan', category: 'finance' });
    for (const r of sources.refunds) events.push({ id: 'refund:' + r.id,
      title: 'Refund Berhasil Dicatat', body: (byTrx.get(r.transaction_id)?.transaction_number || 'Transaksi') + ' · ' + amount(r.amount),
      time: r.created_at, url: '/keuangan', category: 'finance' });
    for (const s of sources.sessions) if (s.closed_at) events.push({ id: 'closing:' + s.id,
      title: 'Closing Sesi Kas Selesai',
      body: employeeName(s.opened_by) + ' · Sesi ' + brief(s.id) + ' telah ditutup',
      time: s.closed_at, url: '/keuangan', category: 'finance' });
    for (const a of sources.allocations) {
      const cashier = sources.sessions.find(x => x.id === a.session_id)?.opened_by;
      const cashierLabel = cashier ? employeeName(cashier) : 'Sesi ' + brief(a.session_id);
      const title = a.allocation_type === 'DIBAWA' ? 'Kas Dibawa Setelah Closing'
        : a.allocation_type === 'SETOR' ? 'Alokasi Setoran Closing'
        : a.allocation_type === 'DI_LACI' ? 'Kas Diserahkan ke Laci' : null;
      if (!title) continue;
      events.push({ id: 'allocation:' + a.id, title,
        body: cashierLabel + ' · ' + amount(a.amount) + ' telah dialokasikan',
        time: a.created_at, url: '/keuangan', category: 'finance' });
    }
    for (const h of sources.handoffs) if (h.status === 'SELESAI' && h.confirmed_at)
      events.push({ id: 'handoff:' + h.id, title: 'Serah Terima Kas Selesai',
        body: 'Serah terima laci telah dikonfirmasi', time: h.confirmed_at,
        url: '/keuangan', category: 'finance' });
  }
  if (bookings) for (const d of sources.deposits) {
      // The event projector must also enforce role isolation for fixture, stale cache and client reuse.
      if (!finance && (!userId || d.submitted_by !== userId)) continue;
      const cashier = sources.sessions.find(x => x.id === d.session_id)?.opened_by;
      const cashierLabel = cashier ? employeeName(cashier) : 'Sesi ' + brief(d.session_id);
      events.push({ id: 'deposit:' + d.id, title: 'Setoran Diajukan',
        body: cashierLabel + ' · ' + amount(d.amount) + ' · Pengajuan tercatat',
        time: d.created_at, url: '/keuangan', category: 'finance' });
      // LIVE uses the exact Indonesian statuses from finance_deposits_status_check:
      // MENUNGGU_KONFIRMASI_OWNER, DITERIMA, DITOLAK, BELUM_DITERIMA.
      // "Diajukan" is not evidence of receipt. Notify receipt only when DITERIMA.
      if (d.confirmed_at && d.status === 'DITERIMA') events.push({ id: 'deposit-confirmed:' + d.id,
        title: 'Setoran Diterima Owner', body: cashierLabel + ' · ' + amount(d.amount) + ' diterima',
        time: d.confirmed_at, url: '/keuangan', category: 'finance' });
      if (d.confirmed_at && (d.status === 'DITOLAK' || d.status === 'BELUM_DITERIMA')) events.push({
        id: 'deposit-not-received:' + d.id + ':' + d.status,
        title: d.status === 'DITOLAK' ? 'Setoran Ditolak' : 'Setoran Belum Diterima',
        body: cashierLabel + ' · ' + amount(d.amount) + ' perlu ditinjau',
        time: d.confirmed_at, url: '/keuangan', category: 'finance', urgent: true,
      });
  }
  if (housekeeping) {
    for (const h of sources.housekeeping) {
      if (h.to_status !== 'dirty' && h.to_status !== 'ready') continue;
      events.push({ id: 'housekeeping:' + h.id,
        title: h.to_status === 'dirty' ? 'Kamar Perlu Dibersihkan' : 'Kamar Kembali Siap',
        body: 'Status Housekeeping diperbarui · ID kamar ' + brief(h.room_id),
        time: h.created_at, url: '/housekeeping', category: 'housekeeping' });
    }
  }
  return clean(events, now);
}
