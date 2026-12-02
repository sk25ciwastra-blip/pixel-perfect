import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Filter, ReceiptText, Search, Wallet, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useTable } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { financeExpensePeriodWib, financeExpenseDayWib, financeExpenseDayLabel, financeShiftMonth } from '@/lib/finance-expense-period';
import { splitExpenseNote, expenseCashSessionEmployee, displayExpenseOptionName, type ExpenseOptionAlias } from '@/lib/finance-expense-display';

type ExpenseRow = {
  id: string;
  expense_number: string | null;
  category: string;
  note: string;
  method: string;
  amount: number;
  recorded_by: string;
  session_id: string;
  created_at: string;
};

function tanggalWib(iso: string) {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso)) + ' WIB';
}

export function RiwayatPengeluaranKeuangan({ isTraining }: { isTraining: boolean }) {
  // Like Daftar Transaksi: today is open on arrival, not a month-long ledger.
  const [day, setDay] = useState<string>(() => financeExpenseDayWib());
  const month = day.slice(0,7);
  const today = financeExpenseDayWib();
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<ExpenseRow | null>(null);
  const period = useMemo(() => financeExpensePeriodWib(month, day), [month, day]);
  const sessions = useTable('finance_cash_sessions', !isTraining);
  const employees = useTable('employees', !isTraining);
  const options = useTable('finance_expense_options', !isTraining);
  const aliases = useTable('finance_expense_option_aliases', !isTraining);
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['finance-expense-history-wib', period.startIso, period.endIso, isTraining],
    enabled: !isTraining,
    queryFn: async () => {
      const result: ExpenseRow[] = [];
      // Fetch every accessible expense for ONE WIB day, not a capped screen page.
      // Respect the existing RLS policies. Never use service-role or hidden SQL.
      const pageSize = 200;
      const limit = 20000;
      for (let offset = 0; offset < limit; offset += pageSize) {
        const { data: rows, error: queryError } = await supabase.from('finance_expenses')
          .select('id,expense_number,category,note,method,amount,recorded_by,session_id,created_at')
          .gte('created_at', period.startIso)
          .lt('created_at', period.endIso)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (queryError) throw new Error(queryError.message);
        if (!rows) throw new Error('Riwayat pengeluaran belum tersedia.');
        result.push(...rows.map(row => ({ ...row, amount: Number(row.amount) })) as ExpenseRow[]);
        if (rows.length < pageSize) return { rows: result, truncated: false };
      }
      // A date with more than 20k rows must fail loudly; never silently claim
      // that a partial sum is the full daily expense total.
      throw new Error('Riwayat harian melebihi batas keamanan 20.000 pengeluaran. Jangan gunakan total parsial.');
    },
    staleTime: 20_000,
    refetchOnWindowFocus: true,
  });
  // Nearest *recorded* day, skipping empty days and crossing months/years.
  // Query just one timestamp in each direction, including across sessions.
  const neighbor = useQuery({
    queryKey: ['finance-expense-nearest-days-wib', period.startIso, period.endIso, isTraining],
    enabled: !isTraining,
    queryFn: async () => {
      const [before, after] = await Promise.all([
        supabase.from('finance_expenses').select('created_at')
          .lt('created_at', period.startIso).order('created_at', {ascending:false}).limit(1),
        supabase.from('finance_expenses').select('created_at')
          .gte('created_at', period.endIso).order('created_at', {ascending:true}).limit(1),
      ]);
      if (before.error || after.error) throw new Error(
        before.error?.message ?? after.error?.message ?? 'Navigasi tanggal tidak tersedia');
      return {
        sebelumnya: before.data?.[0] ? financeExpenseDayWib(before.data[0].created_at) : null,
        berikutnya: after.data?.[0] ? financeExpenseDayWib(after.data[0].created_at) : null,
      };
    },
    staleTime: 15_000,
    refetchOnWindowFocus:true,
  });
  const aliasesRead = aliases.rows as ExpenseOptionAlias[];
  const optionRows = options.rows as { id:string;kind:string;name:string }[];
  const resolved = (kind: 'jenis' | 'keperluan', original: string) => displayExpenseOptionName(kind, original, optionRows, aliasesRead);
  const displayCategory = (category: string) => resolved('jenis', category);
  const displayPurpose = (note: string) => resolved('keperluan', splitExpenseNote(note).keperluan);
  const operator = (id: string) => employees.rows.find(e => e.user_id === id)?.name ?? '—';
  const sessionEmployee = (id: string) => expenseCashSessionEmployee(id, sessions.rows, employees.rows);
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('id-ID');
    return (data?.rows ?? []).filter(row =>
      (!method || row.method.toUpperCase() === method) &&
      (!category || displayCategory(row.category) === category) &&
      (!term || [row.expense_number ?? '', row.category, displayCategory(row.category), row.note ?? '', displayPurpose(row.note), row.method]
        .some(text => text.toLocaleLowerCase('id-ID').includes(term))));
  }, [data?.rows, search, method, category, options.rows, aliases.rows]);
  const categories = useMemo(() => [...new Set((data?.rows ?? []).map(row => displayCategory(row.category)))].sort(), [data?.rows, options.rows, aliases.rows]);
  const visible = filtered; // Every filtered expense recorded on selected day.
  const sum = filtered.reduce((amount, row) => amount + row.amount, 0);
  const totalRows = data?.rows.length ?? 0;
  const pilihTanggal = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    try { financeExpensePeriodWib(value.slice(0,7), value); }
    catch { return; }
    setDay(value);
    setCategory(''); setMethod(''); setSearch(''); setSelected(null);
  };
  const updateMonth = (value: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
    // Historical month: anchor to its last day. "Sebelumnya" jumps directly
    // to the previous date that actually contains expenses.
    const year = Number(value.slice(0,4));
    const monthNo = Number(value.slice(5,7));
    const last = new Date(Date.UTC(year,monthNo,0)).getUTCDate();
    pilihTanggal(value === today.slice(0,7) ? today : value + '-' + String(last).padStart(2,'0'));
  };
  const updateDay = (value: string) => { if (value) pilihTanggal(value); };

  return <section className="kf-panel min-w-0" aria-label="Riwayat pengeluaran khusus">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="ikon-bulat shrink-0 text-gold"><ReceiptText size={21} aria-hidden="true" /></span>
        <div><h2 className="font-serif text-xl">Riwayat Pengeluaran</h2><p className="mt-1 text-xs text-muted-foreground">
          Arsip pengeluaran berdasarkan tanggal pencatatan (WIB).
        </p></div>
      </div>
      <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>Muat Ulang</Button>
    </div>

    <div className="grid gap-3 rounded-xl border border-gold/25 bg-background/35 p-3 sm:grid-cols-2 xl:grid-cols-4">
      <label className="text-xs text-muted-foreground">Bulan (WIB)
        <div className="mt-1 flex items-center gap-1">
          <Button type="button" variant="outline" size="icon" aria-label="Bulan sebelumnya" onClick={() => updateMonth(financeShiftMonth(month, -1))}><ArrowLeft size={15}/></Button>
          <input aria-label="Bulan pengeluaran" type="month" value={month} onChange={e => updateMonth(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-lg border border-gold/20 bg-background/65 px-2 text-sm text-foreground" />
          <Button type="button" variant="outline" size="icon" aria-label="Bulan berikutnya" onClick={() => updateMonth(financeShiftMonth(month, 1))}><ArrowRight size={15}/></Button>
        </div>
      </label>
      <label className="text-xs text-muted-foreground">Pilih tanggal (WIB)
        <div className="relative mt-1"><CalendarDays size={15} className="pointer-events-none absolute left-3 top-3 text-gold"/>
          <input aria-label="Tanggal pengeluaran" type="date" value={day}
            onChange={e => updateDay(e.target.value)}
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-2 text-sm text-foreground" /></div>
      </label>
      <label className="text-xs text-muted-foreground">Jenis pengeluaran
        <div className="relative mt-1"><Filter size={15} className="pointer-events-none absolute left-3 top-3 text-gold" />
          <select aria-label="Jenis pengeluaran" value={category} onChange={e => setCategory(e.target.value)}
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-2 text-sm text-foreground">
            <option value="">Semua jenis</option>{categories.map(value=><option key={value} value={value}>{value}</option>)}
          </select></div>
      </label>
      <label className="text-xs text-muted-foreground">Metode pembayaran
        <select aria-label="Metode pengeluaran" value={method} onChange={e => setMethod(e.target.value)}
          className="mt-1 h-10 w-full rounded-lg border border-gold/20 bg-background/65 px-2 text-sm text-foreground">
          <option value="">Semua metode</option><option value="CASH">Cash</option><option value="QRIS">QRIS</option><option value="TRANSFER">Transfer</option>
        </select>
      </label>
      <label className="text-xs text-muted-foreground sm:col-span-2 xl:col-span-4">Cari nomor, jenis, atau keperluan
        <div className="relative mt-1"><Search size={16} className="pointer-events-none absolute left-3 top-3 text-gold"/>
          <input value={search} onChange={e => setSearch(e.target.value)} type="search"
            placeholder="Contoh: BTRDEXP-, Opex, listrik, Prive…"
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-3 text-sm text-foreground" /></div>
      </label>
    </div>

    <section className="kf-expense-day-nav my-4 rounded-xl border p-3 sm:p-4" aria-label="Navigasi manual riwayat pengeluaran per hari">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="kf-expense-day-icon flex size-10 shrink-0 items-center justify-center rounded-xl"><CalendarDays size={21} aria-hidden="true"/></span>
          <div className="min-w-0">
            <h3 className="font-serif text-lg font-semibold leading-tight">{financeExpenseDayLabel(day)}</h3>
            <p className="mt-1 text-sm">
              <strong className="tabular-nums">{isPending ? 'Memuat…' : totalRows}</strong> transaksi pengeluaran
              {!isPending && filtered.length !== totalRows ? <span> · {filtered.length} sesuai filter</span> : null}
              {!isPending && !error && <span> · {filtered.length !== totalRows ? 'Total sesuai filter' : 'Total pengeluaran'} {rupiah(sum)}</span>}
            </p>
          </div>
        </div>
        <nav className="flex flex-wrap items-center gap-2" aria-label="Tanggal riwayat pengeluaran">
          <Button type="button" size="sm" variant="outline" className="kf-expense-day-button"
            disabled={neighbor.isPending || neighbor.isError || !neighbor.data?.sebelumnya}
            onClick={() => { if(neighbor.data?.sebelumnya) pilihTanggal(neighbor.data.sebelumnya); }}>
            <ChevronLeft size={16} aria-hidden="true"/> Sebelumnya
          </Button>
          <Button type="button" size="sm" variant="outline" className="kf-expense-day-button"
            disabled={neighbor.isPending || neighbor.isError || !neighbor.data?.berikutnya}
            onClick={() => { if(neighbor.data?.berikutnya) pilihTanggal(neighbor.data.berikutnya); }}>
            Berikutnya <ChevronRight size={16} aria-hidden="true"/>
          </Button>
          {day !== today && <Button type="button" size="sm" className="kf-expense-day-today"
            onClick={() => pilihTanggal(today)}>Hari Ini</Button>}
        </nav>
      </div>
      {neighbor.isError && <p role="alert" className="mt-2 text-xs">Riwayat hari sebelumnya belum dapat ditelusuri. <button type="button" className="font-bold underline" onClick={() => void neighbor.refetch()}>Coba lagi</button></p>}
    </section>
    {isTraining && <p role="alert" className="rounded-lg border border-gold/30 p-4 text-sm">Riwayat pengeluaran operasional tidak tersedia selama Training.</p>}
    {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-900/20 p-4 text-sm text-red-200">
      Riwayat pengeluaran gagal dimuat. Nominal belum dapat diverifikasi: {error instanceof Error ? error.message : 'periksa akses keuangan'}.
    </p>}
    {isPending && !isTraining && <p role="status" className="py-5 text-sm text-muted-foreground">Memuat riwayat pengeluaran dari database…</p>}
    {!isPending && !error && !isTraining && <>
      <div className="kf-expense-warm-table overflow-x-auto rounded-xl border border-[#dac49d]">
        <table className="w-full min-w-[1080px] font-sans text-left text-sm">
          <thead className="kf-expense-ledger-head uppercase">
            <tr><th scope="col" className="px-3 py-3 text-center">No.</th><th className="px-3 py-3">Waktu</th><th className="px-3 py-3">ID Pengeluaran</th><th className="px-3 py-3">Jenis</th>
              <th className="px-3 py-3">Keperluan</th><th className="px-3 py-3">Catatan</th><th className="px-3 py-3">Sesi Kas</th>
              <th className="px-3 py-3 text-right">Nominal</th><th className="px-3 py-3 text-center">Detail</th></tr>
          </thead>
          <tbody>{visible.map((row,index)=><tr key={row.id}>
            <td className="kf-expense-ledger-number whitespace-nowrap px-3 py-3 text-center tabular-nums">{index + 1}</td>
            <td className="kf-expense-ledger-time whitespace-nowrap px-3 py-3">{new Date(row.created_at).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})} WIB</td>
            <td className="kf-expense-ledger-id px-3 py-3 font-sans">{row.expense_number || '—'}</td>
            <td className="kf-expense-ledger-kind px-3 py-3">{displayCategory(row.category)}</td>
            <td className="kf-expense-purpose max-w-[300px] break-words px-3 py-3">{displayPurpose(row.note)}</td>
            <td className="kf-expense-note max-w-[180px] break-words px-3 py-3">{splitExpenseNote(row.note).catatan}</td>
            <td className="kf-expense-ledger-session max-w-[180px] break-words px-3 py-3">{sessionEmployee(row.session_id)}</td>
            <td className="kf-expense-ledger-amount whitespace-nowrap px-3 py-3 text-right tabular-nums">{rupiah(row.amount)}</td>
            <td className="px-3 py-3 text-center"><Button size="sm" variant="outline" className="kf-expense-warm-detail" onClick={()=>setSelected(row)}>Lihat</Button></td>
          </tr>)}{visible.length===0 && <tr><td colSpan={9} className="p-6 text-center">Tidak ada pengeluaran pada {financeExpenseDayLabel(day)}{filtered.length===0 && totalRows>0 ? ' yang sesuai filter.' : '. Gunakan Sebelumnya untuk melihat hari terdahulu.'}</td></tr>}</tbody>
        </table>
      </div>
    </>}

    {selected && <div className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 backdrop-blur-md" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <section role="dialog" aria-modal="true" aria-labelledby="expense-detail-title" className="kf-expense-detail-dialog w-full max-w-lg rounded-2xl border border-gold/50 bg-[#151310] p-5 text-[#fff8e8] shadow-[0_25px_70px_rgba(0,0,0,.5)]">
        <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-2 text-gold-light"><Wallet size={21}/><h3 id="expense-detail-title" className="font-serif text-xl">Detail Pengeluaran</h3></div>
          <Button size="icon" variant="ghost" aria-label="Tutup detail pengeluaran" onClick={()=>setSelected(null)}><X size={18}/></Button></div>
        <p className="mt-2 font-mono text-xs text-gold-light">{selected.expense_number ?? 'Nomor tidak tersedia'}</p>
        <dl className="mt-4 space-y-3 text-sm">{([
          ['Tanggal / Waktu',tanggalWib(selected.created_at)], ['Kategori',displayCategory(selected.category)],
          ['Keperluan',displayPurpose(selected.note)],['Catatan',splitExpenseNote(selected.note).catatan],['Metode',selected.method],['Sesi Kas',sessionEmployee(selected.session_id)],
          ['Dicatat oleh',operator(selected.recorded_by)],['Nominal',rupiah(selected.amount)],
        ] as const).map(([label,value])=><div key={label} className="grid grid-cols-[125px_1fr] gap-3 border-b border-gold/15 pb-2"><dt className="text-[#cfb581]">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl>
      </section>
    </div>}
  </section>;
}
