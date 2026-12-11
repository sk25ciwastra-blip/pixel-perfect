import { PremiumDateTime } from '@/components/premium-date-time';
import { PremiumSelect } from '@/components/premium-select';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, FileClock, Filter, History, Pencil, Search, Trash2, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { rpc, useTable } from '@/lib/data-live';
import { rupiah } from '@/lib/data-contoh';
import { financeExpensePeriodWib, financeExpenseDayWib, financeExpenseDayLabel, financeShiftMonth, financeShiftExpenseDay, financeExpenseDayForMonth } from '@/lib/finance-expense-period';
import { splitExpenseNote, expenseCashSessionEmployee, displayExpenseOptionName, type ExpenseOptionAlias } from '@/lib/finance-expense-display';
import { ExpenseMutationDialog, type ExpenseMutation, type ExpenseMutationSuccess } from '@/components/finance-expense-mutation';
import { FinanceExpenseChangeDaily } from '@/components/finance-expense-change-daily';
import { parseFinanceExpenseChanges } from '@/lib/finance-expense-change-history';
import { PopupBerhasil } from '@/components/check-in-berhasil';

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

export function RiwayatPengeluaranKeuangan({ isTraining, position }: {
  isTraining: boolean;
  position: string | null;
}) {
  const queryClient = useQueryClient();
  // Like Daftar Transaksi: today is open on arrival, not a month-long ledger.
  const [day, setDay] = useState<string>(() => financeExpenseDayWib());
  const month = day.slice(0,7);
  const today = financeExpenseDayWib();
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<ExpenseRow | null>(null);
  const [mutation, setMutation] = useState<ExpenseMutation | null>(null);
  const [mutationSuccess, setMutationSuccess] = useState<ExpenseMutationSuccess | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  // Fail closed if LIVE backend has not yet installed migration 0020.
  const mutationCapability = useQuery({
    queryKey: ['expense-mutation-capability', position],
    enabled: !isTraining && ['owner','supervisor','receptionist'].includes(position ?? ''),
    queryFn: async () => {
      const { data, error } = await rpc('read_finance_expense_changes', { _expense_id: null });
      return !error && Array.isArray(data);
    },
    staleTime: 60_000,
    retry: false,
  });
  // Same append-only RPC powers the existing all-history popup and the new
  // day-specific table below the expense ledger. Never query the private audit
  // table directly; the RPC enforces Owner/Supervisor/Receptionist permissions.
  const auditHistory = useQuery({
    queryKey: ['expense-change-history'],
    enabled: !isTraining && mutationCapability.data === true,
    queryFn: async () => {
      const { data, error } = await rpc('read_finance_expense_changes', { _expense_id: null });
      if (error) throw new Error(error.message);
      return parseFinanceExpenseChanges(data);
    },
    staleTime: 20_000,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const actorId = useQuery({
    queryKey: ['expense-history-actor'],
    enabled: !isTraining,
    queryFn: async () => {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) throw error;
      return user?.id ?? null;
    },
    staleTime: 10 * 60_000,
  });
  const period = useMemo(() => financeExpensePeriodWib(month, day), [month, day]);
  const sessions = useTable('finance_cash_sessions', !isTraining);
  const deposits = useTable('finance_deposits', !isTraining);
  const employees = useTable('employees', !isTraining);
  const options = useTable('finance_expense_options', !isTraining);
  const aliases = useTable('finance_expense_option_aliases', !isTraining);
  const { data, error, isPending } = useQuery({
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
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const aliasesRead = aliases.rows as ExpenseOptionAlias[];
  const optionRows = options.rows as { id:string;kind:string;name:string }[];
  const resolved = (kind: 'jenis' | 'keperluan', original: string) => displayExpenseOptionName(kind, original, optionRows, aliasesRead);
  const displayCategory = (category: string) => resolved('jenis', category);
  const displayPurpose = (note: string) => resolved('keperluan', splitExpenseNote(note).keperluan);
  const operator = (id: string) => employees.rows.find(e => e.user_id === id)?.name ?? (id ? id.slice(0, 8) : 'Tidak diketahui');
  const sessionEmployee = (id: string) => expenseCashSessionEmployee(id, sessions.rows, employees.rows);
  const allowedToMutate = (row: ExpenseRow) => {
    const session = sessions.rows.find(value => value.id === row.session_id);
    if (mutationCapability.data !== true || !session || session.status !== 'OPEN' ||
      session.closed_at || session.closing_snapshot ||
      deposits.loading || deposits.error ||
      deposits.rows.some(deposit => deposit.session_id === session.id)) return false;
    const actor = actorId.data;
    const privileged = position === 'owner' || position === 'supervisor';
    return !isTraining && Boolean(actor) && (privileged ||
      (position === 'receptionist' && actor === row.recorded_by && actor === session.opened_by));
  };
  function openMutation(row: ExpenseRow, action: 'EDIT' | 'DELETE') {
    if (!allowedToMutate(row)) return;
    setSelected(null);
    setMutation({ action, expense: row });
  }
  function saveMutation(value: ExpenseMutationSuccess) {
    setMutation(null);
    setSelected(null);
    setMutationSuccess(value);
    // The financial mutation already committed on the server. Refreshing the
    // read model cannot undo success or safely justify repeating the write.
    void Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: ['finance-expense-history-wib'] }),
      queryClient.invalidateQueries({ queryKey: ['expense-change-history'] }),
    ]);
  }

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('id-ID');
    return (data?.rows ?? []).filter(row =>
      (!method || row.method.toUpperCase() === method) &&
      (!category || displayCategory(row.category) === category) &&
      (!term || [row.expense_number ?? '', row.category, displayCategory(row.category), row.note ?? '', displayPurpose(row.note), row.method]
        .some(text => text.toLocaleLowerCase('id-ID').includes(term))));
  }, [data?.rows, search, method, category, options.rows, aliases.rows]);
  // Include Owner-configured types and historical names, so the filter stays
  // selected even when moving to a day without matching expenses.
  const categories = useMemo(() => [...new Set([
    ...optionRows.filter(option => option.kind === 'jenis').map(option => option.name),
    ...(data?.rows ?? []).map(row => displayCategory(row.category)),
    ...(category ? [category] : []),
  ])].sort((a,b) => a.localeCompare(b, 'id-ID')), [data?.rows, options.rows, aliases.rows, category]);
  const visible = filtered; // Every filtered expense recorded on selected day.
  const sum = filtered.reduce((amount, row) => amount + row.amount, 0);
  const totalRows = data?.rows.length ?? 0;
  const hasFilter = Boolean(search.trim() || method || category);
  const pilihTanggal = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today || value < '2020-01-01') return;
    try { financeExpensePeriodWib(value.slice(0, 7), value); }
    catch { return; }
    setDay(value);
    setSelected(null);
  };
  const updateMonth = (value: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value < '2020-01' || value > today.slice(0, 7)) return;
    try { pilihTanggal(financeExpenseDayForMonth(day, value, today)); }
    catch { return; }
  };
  const previousDay = day > '2020-01-01' ? financeShiftExpenseDay(day, -1) : null;
  const nextDay = day < today ? financeShiftExpenseDay(day, 1) : null;

  return <section className="kf-panel min-w-0" aria-label="Riwayat pengeluaran khusus">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="kf-expense-header-icon ikon-bulat shrink-0"><FileClock size={22} strokeWidth={2} aria-hidden="true" /></span>
        <div><h2 className="font-serif text-xl">Riwayat Pengeluaran</h2><p className="mt-1 text-xs text-muted-foreground">
          Arsip pengeluaran per tanggal pencatatan. Semua waktu menggunakan WIB.
        </p></div>
      </div>
      {mutationCapability.data === true && <Button type="button" size="sm" variant="outline"
        className="kf-expense-day-button" onClick={() => setAuditOpen(true)}>
        <History size={15} /> Riwayat Koreksi
      </Button>}
    </div>

    <div className="kf-expense-filters grid gap-3 rounded-xl border border-gold/25 bg-background/35 p-3 sm:grid-cols-2 xl:grid-cols-4">
      <label className="text-xs text-muted-foreground">Bulan
        <div className="mt-1 flex items-center gap-1">
          <Button type="button" variant="outline" size="icon" aria-label="Bulan sebelumnya" disabled={month <= '2020-01'} onClick={() => updateMonth(financeShiftMonth(month, -1))}><ArrowLeft size={15}/></Button>
          <input aria-label="Bulan pengeluaran" type="month" min="2020-01" max={today.slice(0, 7)} value={month} onChange={e => updateMonth(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-lg border border-gold/20 bg-background/65 px-2 text-sm text-foreground" />
          <Button type="button" variant="outline" size="icon" aria-label="Bulan berikutnya" disabled={month >= today.slice(0, 7)} onClick={() => updateMonth(financeShiftMonth(month, 1))}><ArrowRight size={15}/></Button>
        </div>
      </label>
      <label className="text-xs text-muted-foreground">Tanggal
        <div className="relative mt-1"><CalendarDays size={15} className="pointer-events-none absolute left-3 top-3 text-gold"/>
          <PremiumDateTime aria-label="Tanggal pengeluaran" type="date" min="2020-01-01" max={today} value={day}
            onChange={e => pilihTanggal(e.target.value)}
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-2 text-sm text-foreground" /></div>
      </label>
      <label className="text-xs text-muted-foreground">Jenis pengeluaran
        <div className="relative mt-1"><Filter size={15} className="pointer-events-none absolute left-3 top-3 text-gold" />
          <PremiumSelect aria-label="Jenis pengeluaran" value={category} onChange={e => setCategory(e.target.value)}
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-2 text-sm text-foreground">
            <option value="">Semua jenis</option>{categories.map(value=><option key={value} value={value}>{value}</option>)}
          </PremiumSelect></div>
      </label>
      <label className="text-xs text-muted-foreground">Metode pembayaran
        <PremiumSelect aria-label="Metode pengeluaran" value={method} onChange={e => setMethod(e.target.value)}
          className="mt-1 h-10 w-full rounded-lg border border-gold/20 bg-background/65 px-2 text-sm text-foreground">
          <option value="">Semua metode</option><option value="CASH">Cash</option><option value="QRIS">QRIS</option><option value="TRANSFER">Transfer</option>
        </PremiumSelect>
      </label>
      <label className="text-xs text-muted-foreground sm:col-span-2 xl:col-span-4">Cari pengeluaran
        <div className="relative mt-1"><Search size={16} className="pointer-events-none absolute left-3 top-3 text-gold"/>
          <input value={search} onChange={e => setSearch(e.target.value)} type="search"
            placeholder="Cari nomor pengeluaran, jenis, atau keperluan…"
            className="h-10 w-full rounded-lg border border-gold/20 bg-background/65 pl-9 pr-3 text-sm text-foreground" /></div>
      </label>
    </div>

    <section className="kf-expense-day-nav my-4 rounded-xl border p-3 sm:p-4" aria-label="Navigasi riwayat pengeluaran per hari">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="kf-expense-day-icon flex size-10 shrink-0 items-center justify-center rounded-xl"><CalendarDays size={21} aria-hidden="true"/></span>
          <div className="min-w-0">
            <h3 className="font-sans text-lg font-semibold leading-tight">{financeExpenseDayLabel(day)}</h3>
            <p className="mt-1 text-sm">
              <strong className="tabular-nums">{isTraining || error ? '—' : isPending ? 'Memuat…' : filtered.length}</strong> transaksi{hasFilter ? ' sesuai filter' : ''}
            </p>
          </div>
        </div>
        <nav className="flex flex-wrap items-center gap-2" aria-label="Tanggal riwayat pengeluaran">
          <Button type="button" size="sm" variant="outline" className="kf-expense-day-button"
            disabled={!previousDay} onClick={() => { if (previousDay) pilihTanggal(previousDay); }}>
            <ChevronLeft size={16} aria-hidden="true"/> Sebelumnya
          </Button>
          <Button type="button" size="sm" variant="outline" className="kf-expense-day-button"
            disabled={!nextDay} onClick={() => { if (nextDay) pilihTanggal(nextDay); }}>
            Berikutnya <ChevronRight size={16} aria-hidden="true"/>
          </Button>
          <Button type="button" size="sm" className="kf-expense-day-today"
            disabled={day === today} onClick={() => pilihTanggal(today)}>Hari Ini</Button>
        </nav>
      </div>
    </section>
    {isTraining && <p role="alert" className="rounded-lg border border-gold/30 p-4 text-sm">Riwayat pengeluaran operasional tidak tersedia selama Training.</p>}
    {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-900/20 p-4 text-sm text-red-200">
      Riwayat pengeluaran gagal dimuat. Nominal belum dapat diverifikasi: {error instanceof Error ? error.message : 'periksa akses keuangan'}.
    </p>}
    {isPending && !isTraining && <p role="status" className="py-5 text-sm text-muted-foreground">Memuat riwayat pengeluaran dari database…</p>}
    {!isPending && !error && !isTraining && <>
      <div className="kf-expense-warm-table overflow-x-auto rounded-xl border border-[#dac49d]">
        <table className="w-full min-w-[1200px] font-sans text-left text-sm">
          <thead className="kf-expense-ledger-head uppercase">
            <tr><th scope="col" className="px-3 py-3 text-center">No.</th><th className="px-3 py-3">Waktu</th><th className="px-3 py-3">ID Pengeluaran</th><th className="px-3 py-3">Jenis</th>
              <th className="px-3 py-3">Keperluan</th><th className="px-3 py-3">Catatan</th><th className="px-3 py-3">Sesi Kas</th>
              <th className="px-3 py-3 text-right">Nominal</th>
              <th className="px-3 py-3 text-center">Aksi</th></tr>
          </thead>
          <tbody>{visible.map((row,index)=><tr key={row.id}>
            <td className="kf-expense-ledger-number whitespace-nowrap px-3 py-3 text-center tabular-nums">{index + 1}</td>
            <td className="kf-expense-ledger-time whitespace-nowrap px-3 py-3">{new Date(row.created_at).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})} WIB</td>
            <td className="kf-expense-ledger-id px-3 py-3 font-sans">
              <button type="button" className="kf-expense-id-button inline-flex items-center justify-center"
                aria-label={`Lihat detail pengeluaran ${row.expense_number || 'tanpa nomor'}`}
                onClick={() => setSelected(row)}>{row.expense_number || 'Tanpa nomor'}</button>
            </td>
            <td className="kf-expense-ledger-kind px-3 py-3 font-bold">{displayCategory(row.category)}</td>
            <td className="kf-expense-purpose max-w-[300px] break-words px-3 py-3">{displayPurpose(row.note)}</td>
            <td className="kf-expense-note max-w-[180px] break-words px-3 py-3">{splitExpenseNote(row.note).catatan}</td>
            <td className="kf-expense-ledger-session max-w-[180px] break-words px-3 py-3">{sessionEmployee(row.session_id)}</td>
            <td className="kf-expense-ledger-amount whitespace-nowrap px-3 py-3 text-right tabular-nums">{rupiah(row.amount)}</td>
            <td className="kf-expense-ledger-actions px-2 py-3 text-center">
              <div className="kf-expense-ledger-actions-inner">
                <Button type="button" size="sm" variant="outline" disabled={!allowedToMutate(row)}
                  title={allowedToMutate(row) ? 'Edit pengeluaran' : 'Hanya pengeluaran pada sesi OPEN tanpa riwayat setoran yang dapat dikoreksi'}
                  aria-label={`Edit pengeluaran ${row.expense_number || 'tanpa nomor'}`}
                  onClick={() => openMutation(row, 'EDIT')}><Pencil size={14}/>Edit</Button>
                <Button type="button" size="sm" variant="outline" data-delete="true" disabled={!allowedToMutate(row)}
                  title={allowedToMutate(row) ? 'Hapus pengeluaran' : 'Sesi ditutup atau sudah memiliki riwayat setoran'}
                  aria-label={`Hapus pengeluaran ${row.expense_number || 'tanpa nomor'}`}
                  onClick={() => openMutation(row, 'DELETE')}><Trash2 size={14}/>Hapus</Button>
              </div>
            </td>
          </tr>)}{visible.length===0 && <tr><td colSpan={9} className="p-6 text-center">{totalRows > 0 && hasFilter ? 'Tidak ada pengeluaran yang sesuai filter pada ' : 'Belum ada riwayat pengeluaran pada '}{financeExpenseDayLabel(day)}.</td></tr>}</tbody>
          <tfoot className="kf-expense-ledger-footer">
            <tr>
              <th scope="row" colSpan={8} className="px-3 py-3 text-right">{hasFilter ? 'Total sesuai filter' : 'Total pengeluaran'}</th>
              <td className="kf-expense-ledger-total px-3 py-3 text-right font-bold tabular-nums">{rupiah(sum)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>}

    {!isTraining && <FinanceExpenseChangeDaily
      day={day}
      changes={auditHistory.data}
      loading={mutationCapability.isFetching || (mutationCapability.data === true && auditHistory.isPending)}
      unavailable={mutationCapability.data !== true && !mutationCapability.isFetching}
      error={auditHistory.error instanceof Error ? auditHistory.error.message : auditHistory.isError ? 'Server audit belum dapat diakses.' : null}
      employeeName={operator}
      categoryName={displayCategory}
      purposeName={displayPurpose}
    />}

    {auditOpen && <div className="expense-mutation-overlay" role="presentation">
      <section className="expense-mutation-dialog w-full max-w-xl" role="dialog" aria-modal="true"
        aria-labelledby="expense-audit-title">
        <div className="expense-mutation-heading">
          <div><p>AUDIT KEUANGAN</p><h2 id="expense-audit-title"><History size={20}/>Riwayat Koreksi Pengeluaran</h2></div>
          
        </div>
        {auditHistory.isLoading && <p className="py-4 text-sm">Memuat riwayat koreksi…</p>}
        {auditHistory.error && <p role="alert" className="expense-mutation-error">{auditHistory.error instanceof Error ? auditHistory.error.message : 'Riwayat audit tidak tersedia'}</p>}
        {auditHistory.data && <div className="mt-3 max-h-[55dvh] space-y-2 overflow-y-auto">
          {auditHistory.data.map(event => <article key={event.id} className="rounded-xl border border-gold/30 p-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2 font-bold">
              <span>{event.expense_number} · {event.operation === 'DELETE' ? 'Dihapus' : 'Diedit'}</span>
              <time className="text-xs font-normal">{tanggalWib(event.recorded_at)}</time>
            </div>
            <p className="mt-1 text-xs">{event.reason}</p>
            <p className="mt-1 text-xs">Oleh: {operator(event.actor_id)}</p>
            <p className="mt-1 text-xs">Sebelum: {rupiah(Number(event.before_snapshot.amount))}{event.after_snapshot
              ? ` · Sesudah: ${rupiah(Number(event.after_snapshot.amount))}`
              : ' · Pengeluaran dihapus'}</p>
          </article>)}
          {auditHistory.data.length === 0 && <p className="py-4 text-center text-sm">Belum ada koreksi pengeluaran.</p>}
        </div>}
        <div className="expense-mutation-footer"><Button variant="outline" onClick={() => setAuditOpen(false)}>Selesai</Button></div>
      </section>
    </div>}

    {mutation && <ExpenseMutationDialog
      key={mutation.expense.id + mutation.action}
      selected={mutation}
      categoryChoices={optionRows.filter(row => row.kind === 'jenis').map(row => row.name)}
      purposeChoices={optionRows.filter(row => row.kind === 'keperluan').map(row => row.name)}
      onCancel={() => setMutation(null)}
      onSaved={saveMutation}
    />}
    {mutationSuccess && <PopupBerhasil
      title={mutationSuccess.action === 'EDIT' ? 'Edit Pengeluaran Berhasil!' : 'Hapus Pengeluaran Berhasil!'}
      subtitle={mutationSuccess.action === 'EDIT'
        ? 'Perubahan pengeluaran sudah disimpan dan dicatat dalam audit.'
        : 'Pengeluaran dihapus dari sesi kas OPEN dan riwayat penghapusan tetap disimpan.'}
      number={mutationSuccess.expenseNumber}
      onClose={() => setMutationSuccess(null)}>
      <div className="cib-actions cib-actions-single">
        <Button type="button" className="cib-digital" onClick={() => setMutationSuccess(null)}>Selesai</Button>
      </div>
    </PopupBerhasil>}

    {selected && <div className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 backdrop-blur-md" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <section role="dialog" aria-modal="true" aria-labelledby="expense-detail-title" className="kf-expense-detail-dialog w-full max-w-lg rounded-2xl border border-gold/50 bg-[#151310] p-5 text-[#fff8e8] shadow-[0_25px_70px_rgba(0,0,0,.5)]">
        <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-2 text-gold-light"><Wallet size={21}/><h3 id="expense-detail-title" className="font-serif text-xl">Detail Pengeluaran</h3></div>
          </div>
        <p className="mt-2 font-mono text-xs text-gold-light">{selected.expense_number ?? 'Nomor tidak tersedia'}</p>
        <dl className="mt-4 space-y-3 text-sm">{([
          ['Tanggal / Waktu',tanggalWib(selected.created_at)], ['Kategori',displayCategory(selected.category)],
          ['Keperluan',displayPurpose(selected.note)],['Catatan',splitExpenseNote(selected.note).catatan],['Metode',selected.method],['Sesi Kas',sessionEmployee(selected.session_id)],
          ['Dicatat oleh',operator(selected.recorded_by)],['Nominal',rupiah(selected.amount)],
        ] as const).map(([label,value])=><div key={label} className="grid grid-cols-[125px_1fr] gap-3 border-b border-gold/15 pb-2"><dt className="text-[#cfb581]">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl>
        <div className="mt-4 flex justify-end"><Button type="button" variant="outline" onClick={()=>setSelected(null)}>Tutup</Button></div>
      </section>
    </div>}
  </section>;
}
