import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CalendarDays, Filter, ReceiptText, Search, Wallet, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useTable } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { financeExpensePeriodWib, financeMonthWibToday, financeShiftMonth } from '@/lib/finance-expense-period';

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
  const [month, setMonth] = useState(financeMonthWibToday);
  const [day, setDay] = useState('');
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ExpenseRow | null>(null);
  const period = useMemo(() => financeExpensePeriodWib(month, day), [month, day]);
  const sessions = useTable('finance_cash_sessions', !isTraining);
  const employees = useTable('employees', !isTraining);
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['finance-expense-history-wib', period.startIso, period.endIso, isTraining],
    enabled: !isTraining,
    queryFn: async () => {
      const result: ExpenseRow[] = [];
      // Explicitly fetch all pages for the selected WIB period so subtotals and
      // filters are based on *all accessible records*, not the first 20/1000.
      // Respect RLS: Owner/Supervisor see accessible history; receptionists
      // see only rows they recorded. No service-role or SQL SECURITY DEFINER.
      const pageSize = 200;
      const limit = 5000;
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
      return { rows: result, truncated: true };
    },
    staleTime: 20_000,
    refetchOnWindowFocus: true,
  });
  const operator = (id: string) => employees.rows.find(e => e.user_id === id)?.name ?? '—';
  const sessionDate = (id: string) => sessions.rows.find(s => s.id === id)?.operational_date ?? '—';
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('id-ID');
    return (data?.rows ?? []).filter(row =>
      (!method || row.method.toUpperCase() === method) &&
      (!category || row.category === category) &&
      (!term || [row.expense_number ?? '', row.category, row.note ?? '', row.method]
        .some(text => text.toLocaleLowerCase('id-ID').includes(term))));
  }, [data?.rows, search, method, category]);
  const categories = useMemo(() => [...new Set((data?.rows ?? []).map(row => row.category))].sort(), [data?.rows]);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visible = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const sum = filtered.reduce((amount, row) => amount + row.amount, 0);
  const totalRows = data?.rows.length ?? 0;
  const updateMonth = (value: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
    setMonth(value); setDay(''); setPage(0); setSelected(null);
  };
  const updateDay = (value: string) => {
    if (value && !value.startsWith(month + '-')) return;
    setDay(value); setPage(0);
  };

  return <section className="kf-panel min-w-0" aria-label="Riwayat pengeluaran khusus">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="ikon-bulat shrink-0 text-gold"><ReceiptText size={21} aria-hidden="true" /></span>
        <div><h2 className="font-serif text-xl">Riwayat Pengeluaran</h2><p className="mt-1 text-xs text-muted-foreground">
          Arsip pengeluaran berdasarkan tanggal dibuat (WIB), termasuk sesi kas yang sudah FINAL. Pilih bulan atau tanggal.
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
      <label className="text-xs text-muted-foreground">Tanggal tertentu (opsional)
        <div className="relative mt-1"><CalendarDays size={15} className="pointer-events-none absolute left-3 top-3 text-gold"/>
          <input aria-label="Tanggal pengeluaran" type="date" min={month + '-01'} max={new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5,7)), 0)).toISOString().slice(0, 10)} value={day}
            onChange={e => updateDay(e.target.value)}
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-2 text-sm text-foreground" /></div>
      </label>
      <label className="text-xs text-muted-foreground">Jenis pengeluaran
        <div className="relative mt-1"><Filter size={15} className="pointer-events-none absolute left-3 top-3 text-gold" />
          <select aria-label="Jenis pengeluaran" value={category} onChange={e => {setCategory(e.target.value);setPage(0);}}
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-2 text-sm text-foreground">
            <option value="">Semua jenis</option>{categories.map(value=><option key={value} value={value}>{value}</option>)}
          </select></div>
      </label>
      <label className="text-xs text-muted-foreground">Metode pembayaran
        <select aria-label="Metode pengeluaran" value={method} onChange={e => {setMethod(e.target.value);setPage(0);}}
          className="mt-1 h-10 w-full rounded-lg border border-gold/20 bg-background/65 px-2 text-sm text-foreground">
          <option value="">Semua metode</option><option value="CASH">Cash</option><option value="QRIS">QRIS</option><option value="TRANSFER">Transfer</option>
        </select>
      </label>
      <label className="text-xs text-muted-foreground sm:col-span-2 xl:col-span-4">Cari nomor, jenis, atau keperluan
        <div className="relative mt-1"><Search size={16} className="pointer-events-none absolute left-3 top-3 text-gold"/>
          <input value={search} onChange={e => {setSearch(e.target.value);setPage(0);}} type="search"
            placeholder="Contoh: BTRDEXP-, Opex, listrik, Prive…"
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-3 text-sm text-foreground" /></div>
      </label>
    </div>

    <div className="my-4 flex flex-wrap gap-3">
      <div className="min-w-[180px] rounded-xl border border-gold/25 bg-background/60 p-4"><p className="text-xs text-muted-foreground">Total sesuai filter</p><p className="mt-1 text-xl font-bold tabular-nums text-gold-light">{isPending ? '—' : rupiah(sum)}</p></div>
      <div className="min-w-[140px] rounded-xl border border-gold/25 bg-background/60 p-4"><p className="text-xs text-muted-foreground">Jumlah pengeluaran</p><p className="mt-1 text-xl font-bold tabular-nums">{isPending ? '—' : filtered.length}</p></div>
      <div className="min-w-[140px] rounded-xl border border-gold/25 bg-background/60 p-4"><p className="text-xs text-muted-foreground">Arsip bulan/tanggal</p><p className="mt-1 text-xl font-bold tabular-nums">{isPending ? '—' : totalRows}</p></div>
    </div>

    {isTraining && <p role="alert" className="rounded-lg border border-gold/30 p-4 text-sm">Riwayat pengeluaran operasional tidak tersedia selama Training.</p>}
    {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-900/20 p-4 text-sm text-red-200">
      Riwayat pengeluaran gagal dimuat. Nominal belum dapat diverifikasi: {error instanceof Error ? error.message : 'periksa akses keuangan'}.
    </p>}
    {data?.truncated && <p role="alert" className="mb-3 rounded-lg border border-amber-400/50 p-3 text-xs text-amber-200">Data melebihi 5.000 baris untuk periode ini. Gunakan filter tanggal lebih spesifik; total belum lengkap.</p>}
    {isPending && !isTraining && <p role="status" className="py-5 text-sm text-muted-foreground">Memuat riwayat pengeluaran dari database…</p>}
    {!isPending && !error && !isTraining && <>
      <div className="kf-expense-warm-table overflow-x-auto rounded-xl border border-[#dac49d]">
        <table className="w-full min-w-[940px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider">
            <tr><th scope="col" className="px-3 py-3 text-center">No.</th><th className="px-3 py-3">Tanggal / Waktu WIB</th><th className="px-3 py-3">No. Pengeluaran</th><th className="px-3 py-3">Jenis</th>
              <th className="px-3 py-3">Keperluan / Catatan</th><th className="px-3 py-3">Metode</th><th className="px-3 py-3">Sesi Kas</th>
              <th className="px-3 py-3 text-right">Nominal</th><th className="px-3 py-3 text-center">Detail</th></tr>
          </thead>
          <tbody>{visible.map((row,index)=><tr key={row.id}>
            <td className="whitespace-nowrap px-3 py-3 text-center font-semibold tabular-nums">{safePage * pageSize + index + 1}</td>
            <td className="whitespace-nowrap px-3 py-3 text-xs">{tanggalWib(row.created_at)}</td>
            <td className="px-3 py-3 font-mono text-xs font-semibold text-[#775622]">{row.expense_number || '—'}</td>
            <td className="px-3 py-3 font-semibold">{row.category}</td>
            <td className="max-w-[280px] break-words px-3 py-3">{row.note || '—'}</td>
            <td className="px-3 py-3">{row.method}</td>
            <td className="whitespace-nowrap px-3 py-3 text-xs">{sessionDate(row.session_id)}</td>
            <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums">{rupiah(row.amount)}</td>
            <td className="px-3 py-3 text-center"><Button size="sm" variant="outline" className="kf-expense-warm-detail" onClick={()=>setSelected(row)}>Lihat</Button></td>
          </tr>)}{visible.length===0 && <tr><td colSpan={9} className="p-6 text-center">Tidak ada pengeluaran pada periode dan filter yang dipilih.</td></tr>}</tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{filtered.length ? `Menampilkan ${safePage * pageSize + 1}–${Math.min((safePage + 1) * pageSize,filtered.length)} dari ${filtered.length} pengeluaran` : '0 pengeluaran'} · Semua tanggal dalam WIB</p>
        <div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={safePage===0} onClick={()=>setPage(p=>p-1)}>Sebelumnya</Button><span className="text-xs">Halaman {safePage+1}/{totalPages}</span><Button size="sm" variant="outline" disabled={safePage>=totalPages-1} onClick={()=>setPage(p=>p+1)}>Berikutnya</Button></div>
      </div>
    </>}

    {selected && <div className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 backdrop-blur-md" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <section role="dialog" aria-modal="true" aria-labelledby="expense-detail-title" className="w-full max-w-lg rounded-2xl border border-gold/50 bg-[#151310] p-5 text-[#fff8e8] shadow-[0_25px_70px_rgba(0,0,0,.5)]">
        <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-2 text-gold-light"><Wallet size={21}/><h3 id="expense-detail-title" className="font-serif text-xl">Detail Pengeluaran</h3></div>
          <Button size="icon" variant="ghost" aria-label="Tutup detail pengeluaran" onClick={()=>setSelected(null)}><X size={18}/></Button></div>
        <p className="mt-2 font-mono text-xs text-gold-light">{selected.expense_number ?? 'Nomor tidak tersedia'}</p>
        <dl className="mt-4 space-y-3 text-sm">{([
          ['Tanggal / Waktu',tanggalWib(selected.created_at)], ['Kategori',selected.category],
          ['Keperluan',selected.note||'—'],['Metode',selected.method],['Sesi Kas',sessionDate(selected.session_id)],
          ['Dicatat oleh',operator(selected.recorded_by)],['Nominal',rupiah(selected.amount)],
        ] as const).map(([label,value])=><div key={label} className="grid grid-cols-[125px_1fr] gap-3 border-b border-gold/15 pb-2"><dt className="text-[#cfb581]">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl>
        <p className="mt-4 text-xs text-[#c5b18e]">Riwayat asli bersifat baca saja; detail ini tidak mengubah kas.</p>
      </section>
    </div>}
  </section>;
}
