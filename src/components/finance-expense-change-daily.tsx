import { History } from 'lucide-react';
import { rupiah } from '@/lib/data-contoh';
import { splitExpenseNote } from '@/lib/finance-expense-display';
import { financeExpenseDayLabel } from '@/lib/finance-expense-period';
import { expenseChangesForWibDay, FINANCE_EXPENSE_AUDIT_RPC_LIMIT, type ExpenseAuditChange, type ExpenseAuditSnapshot } from '@/lib/finance-expense-change-history';
import './finance-expense-change-daily.css';

type Props = {
  day: string;
  changes: ExpenseAuditChange[] | undefined;
  loading: boolean;
  unavailable: boolean;
  error: string | null;
  employeeName: (id: string) => string;
  categoryName: (value: string) => string;
  purposeName: (note: string) => string;
};

function SnapshotCell({ value, previous, categoryName, purposeName }: {
  value: ExpenseAuditSnapshot | null;
  previous?: ExpenseAuditSnapshot;
  categoryName: Props['categoryName'];
  purposeName: Props['purposeName'];
}) {
  if (!value) return <strong className="kf-expense-change-deleted">Dihapus</strong>;
  const parsedNote = splitExpenseNote(value.note);
  return <div className="kf-expense-change-snapshot">
    <strong className={previous && previous.amount !== value.amount ? 'kf-expense-change-different' : ''}>{rupiah(Number(value.amount))}</strong>
    <span className={previous && previous.category !== value.category ? 'kf-expense-change-different' : ''}>Jenis: {categoryName(value.category)}</span>
    <span className={previous && previous.note !== value.note ? 'kf-expense-change-different' : ''}>Keperluan: {purposeName(value.note)}</span>
    <span className={previous && previous.note !== value.note ? 'kf-expense-change-different' : ''}>Catatan: {parsedNote.catatan}</span>
    <span className={previous && previous.method !== value.method ? 'kf-expense-change-different' : ''}>Metode: {value.method.toUpperCase()}</span>
  </div>;
}

const hourWib = (iso: string) =>
  new Date(iso).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }) + ' WIB';

export function FinanceExpenseChangeDaily({
  day, changes, loading, unavailable, error, employeeName, categoryName, purposeName,
}: Props) {
  const dayRows = changes ? expenseChangesForWibDay(changes, day) : [];
  const atLimit = Boolean(changes && changes.length >= FINANCE_EXPENSE_AUDIT_RPC_LIMIT);
  return <section data-expense-change-daily className="kf-expense-change-daily mt-5" aria-labelledby="kf-expense-change-title">
    <header className="kf-expense-change-heading">
      <span className="kf-expense-change-icon" aria-hidden="true"><History size={21}/></span>
      <div className="min-w-0">
        <h3 id="kf-expense-change-title">Riwayat Perubahan Pengeluaran</h3>
        <p>Tanggal tindakan: {financeExpenseDayLabel(day)} · WIB. Edit dan hapus tercatat tanpa mengubah riwayat lama.</p>
      </div>
      {!loading && !unavailable && !error && <span className="kf-expense-change-count">{dayRows.length} perubahan terlihat</span>}
    </header>
    {loading ? <p role="status" className="kf-expense-change-status">Memuat riwayat perubahan dari database…</p>
      : unavailable ? <p role="alert" className="kf-expense-change-status">Riwayat perubahan belum tersedia untuk akun atau server ini.</p>
      : error ? <p role="alert" className="kf-expense-change-status">Riwayat perubahan tidak dapat diverifikasi. {error}</p>
      : <>
        <div className="kf-expense-change-table-wrap" role="region" aria-label="Tabel riwayat perubahan pengeluaran harian" tabIndex={0}>
          <table>
            <thead><tr>
              <th scope="col">No.</th><th scope="col">Waktu</th><th scope="col">ID Pengeluaran</th>
              <th scope="col">Tindakan</th><th scope="col">Sebelum</th><th scope="col">Sesudah</th>
              <th scope="col">Petugas</th><th scope="col">Alasan</th>
            </tr></thead>
            <tbody>{dayRows.map((event, index) => <tr key={event.id}>
              <td data-label="No." className="kf-expense-change-index">{index + 1}</td>
              <td data-label="Waktu" className="kf-expense-change-time">{hourWib(event.recorded_at)}</td>
              <td data-label="ID Pengeluaran"><span className="kf-expense-change-id">{event.expense_number}</span></td>
              <td data-label="Tindakan"><span className="kf-expense-change-badge" data-operation={event.operation}>
                {event.operation === 'EDIT' ? 'EDIT' : 'HAPUS'}</span></td>
              <td data-label="Sebelum"><SnapshotCell value={event.before_snapshot} categoryName={categoryName} purposeName={purposeName}/></td>
              <td data-label="Sesudah"><SnapshotCell value={event.after_snapshot} previous={event.before_snapshot} categoryName={categoryName} purposeName={purposeName}/></td>
              <td data-label="Petugas" className="kf-expense-change-person">{employeeName(event.actor_id)}</td>
              <td data-label="Alasan" className="kf-expense-change-reason">{event.reason}</td>
            </tr>)}
            {dayRows.length === 0 && <tr><td colSpan={8} className="kf-expense-change-empty">
              {atLimit ? 'Tidak ditemukan pada 100 catatan terbaru. Riwayat tanggal ini mungkin berada di luar batas bacaan server.'
                : 'Belum ada edit atau hapus pengeluaran yang tercatat pada tanggal ini.'}
            </td></tr>}
            </tbody>
          </table>
        </div>
        {atLimit && <p role="status" className="kf-expense-change-limited">
          Sistem hanya mengirim 100 perubahan terbaru yang boleh dilihat akun ini. Riwayat tanggal terpilih mungkin belum lengkap;
          jangan menganggap jumlah di atas sebagai total historis yang pasti.
        </p>}
      </>}
  </section>;
}
