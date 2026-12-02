import { createFileRoute } from "@tanstack/react-router";
import { SubPengaturan } from '@/components/pengaturan-sub';
import { useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { Kerangka } from '@/components/kerangka';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogFooter } from '@/components/ui/alert-dialog';
import { supabase } from '@/integrations/supabase/client';
import { rpc, useTable } from '@/lib/data-live';
import { meta } from '@/lib/meta';
import { usePeran } from '@/lib/peran';

export const Route = createFileRoute("/daftar-pengeluaran")({
  head: () => meta("Daftar Pengeluaran", "Kelola jenis pengeluaran dan keperluan Baturaden 25 Homestay."),
  component: Halaman,
});

type Opsi = { id: string; kind: string; name: string; active: boolean };
type DialogState =
  | { mode: 'edit' | 'delete'; item: Opsi }
  | { mode: 'success'; action: 'add' | 'edit' | 'delete'; name: string };
// The generated Supabase typings have not yet included finance_expense_options.
// Live table is protected by owner-only INSERT, UPDATE, and DELETE RLS policies.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tabel = () => (supabase as any).from('finance_expense_options');

function Halaman() {
  const { posisiKode } = usePeran();
  const opsi = useTable('finance_expense_options', posisiKode === 'owner');
  if (posisiKode !== 'owner') {
    return <Kerangka judul="Daftar Pengeluaran"><SubPengaturan><p className="text-sm text-muted-foreground">Halaman ini khusus Owner.</p></SubPengaturan></Kerangka>;
  }
  return (
    <Kerangka judul="Daftar Pengeluaran" keterangan="Pilihan untuk Form Pengeluaran"><SubPengaturan>
      {opsi.error ? (
        <p className="rounded-2xl border border-gold/25 bg-card px-4 py-6 text-sm text-muted-foreground">
          Daftar pilihan belum dapat dimuat. Periksa kembali koneksi dan hak akses Owner.
        </p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Kelompok judul="Jenis Pengeluaran" kind="jenis" rows={opsi.rows as Opsi[]} refresh={opsi.refresh} />
          <Kelompok judul="Keperluan untuk Siapa" kind="keperluan" rows={opsi.rows as Opsi[]} refresh={opsi.refresh} />
        </div>
      )}
    </SubPengaturan></Kerangka>
  );
}

function Kelompok({ judul, kind, rows, refresh }: {
  judul: string; kind: 'jenis' | 'keperluan'; rows: Opsi[]; refresh: () => Promise<void>;
}) {
  const [nama, setNama] = useState('');
  const [pesan, setPesan] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [refreshWarning, setRefreshWarning] = useState('');
  const [editName, setEditName] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [busy, setBusy] = useState(false);
  const actionInFlight = useRef(false);
  const daftar = rows.filter(row => row.kind === kind);

  const duplicate = (value: string, ignoreId?: string) =>
    daftar.some(item => item.id !== ignoreId &&
      item.name.trim().toLocaleLowerCase('id-ID') === value.toLocaleLowerCase('id-ID'));

  const closeDialog = () => {
    if (actionInFlight.current) return;
    setDialog(null);
    setDialogError('');
    setRefreshWarning('');
  };

  const openDialog = (mode: 'edit' | 'delete', item: Opsi) => {
    if (actionInFlight.current) return;
    setEditName(item.name);
    setDialogError('');
    setRefreshWarning('');
    setDialog({ mode, item });
  };

  async function finishSuccess(action: 'add' | 'edit' | 'delete', name: string) {
    setDialog({ mode: 'success', action, name });
    setDialogError('');
    try {
      await refresh();
    } catch {
      setRefreshWarning('Perubahan tersimpan, tetapi daftar belum diperbarui. Muat ulang halaman untuk melihat hasilnya.');
    }
  }

  async function tambah(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (actionInFlight.current) return;
    const name = nama.trim();
    if (name.length < 1 || name.length > 60) { setPesan('Nama pilihan harus 1–60 karakter.'); return; }
    if (duplicate(name)) { setPesan('Pilihan dengan nama ini sudah tersedia.'); return; }

    actionInFlight.current = true;
    setBusy(true);
    setPesan('');
    try {
      const { data, error } = await tabel().insert({ kind, name }).select('id');
      if (error) { setPesan(error.message); return; }
      if (!Array.isArray(data) || data.length !== 1) {
        setPesan('Pilihan belum dapat diverifikasi. Muat ulang daftar terlebih dahulu.');
        return;
      }
      setNama('');
      await finishSuccess('add', name);
    } catch (error) {
      setPesan(error instanceof Error ? error.message : 'Gagal menambahkan pilihan.');
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  }

  async function simpanDialog() {
    const current = dialog;
    if (!current || current.mode === 'success' || actionInFlight.current) return;
    const name = editName.trim();
    if (current.mode === 'edit') {
      if (name.length < 1 || name.length > 60) {
        setDialogError('Nama pilihan harus 1–60 karakter.');
        return;
      }
      if (duplicate(name, current.item.id)) {
        setDialogError('Pilihan dengan nama ini sudah tersedia.');
        return;
      }
      if (name === current.item.name.trim()) {
        setDialogError('Tidak ada perubahan nama untuk disimpan.');
        return;
      }
    }

    actionInFlight.current = true;
    setBusy(true);
    setDialogError('');
    try {
      if (current.mode === 'edit') {
        // Renaming is one server transaction: option name + immutable alias
        // for historical Expense rows. Never rewrite finance_expenses.
        const { data, error } = await rpc('rename_finance_expense_option', {
          _id: current.item.id, _kind: kind, _new_name: name,
        });
        if (error) { setDialogError(error.message); return; }
        if (data !== name) {
          setDialogError('Nama terbaru belum dapat dikonfirmasi oleh database.');
          return;
        }
        await finishSuccess('edit', name);
      } else {
        const { data, error } = await tabel().delete().eq('id', current.item.id).eq('kind', kind).select('id');
        if (error) { setDialogError(error.message); return; }
        if (!Array.isArray(data) || data.length !== 1) {
          setDialogError('Pilihan tidak lagi ditemukan atau penghapusan tidak diizinkan.');
          return;
        }
        await finishSuccess('delete', current.item.name);
      }
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : 'Perubahan pilihan gagal diproses.');
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="panel-mewah rounded-2xl p-4">
      <h2 className="font-serif text-lg font-semibold text-[#2b241b]">{judul}</h2>
      <form onSubmit={tambah} className="mt-3 flex gap-2">
        <input value={nama} maxLength={60} disabled={busy} onChange={event => { setNama(event.target.value); setPesan(''); }}
          aria-label={'Tambah '+judul} placeholder="Tambah pilihan"
          className="h-10 w-full rounded-xl border border-[#dbc9a6] bg-[#fffdf8] px-3 text-sm text-[#28231b] outline-none focus:border-[#b58d47]" />
        <Button type="submit" disabled={busy || !nama.trim()}>{busy ? 'Menyimpan…' : 'Tambah'}</Button>
      </form>
      {pesan && <p role="alert" className="mt-2 text-sm font-medium text-red-700">{pesan}</p>}
      <ul className="mt-3 divide-y divide-[#e5d8c2]">
        {daftar.length === 0 && <li className="py-3 text-sm text-[#665a49]">Belum ada pilihan.</li>}
        {daftar.map(item => (
          <li key={item.id} className="flex min-h-14 items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 break-words font-medium text-[#2d271f]">{item.name}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" disabled={busy}
                className="min-h-9 gap-1.5 border-[#cbb189] bg-[#fffbf2] px-3 font-semibold text-[#4a3419] hover:bg-[#f3e4c6] hover:text-[#33230e]"
                aria-label={'Edit '+item.name} onClick={() => openDialog('edit', item)}>
                <Pencil size={14} aria-hidden="true" />Edit
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={busy}
                className="min-h-9 gap-1.5 border-[#d9bbad] bg-[#fffaf5] px-3 font-semibold text-[#8d3a2c] hover:bg-[#f9e4dc] hover:text-[#742e25]"
                aria-label={'Hapus '+item.name} onClick={() => openDialog('delete', item)}>
                <Trash2 size={14} aria-hidden="true" />Hapus
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <AlertDialog open={dialog !== null} onOpenChange={open => { if (!open) closeDialog(); }}>
        <AlertDialogContent data-expense-option-dialog
          className="max-h-[min(90dvh,640px)] w-[calc(100vw-1.5rem)] max-w-[490px] overflow-y-auto rounded-[24px] border border-[#d0ab67]/65 bg-gradient-to-br from-[#393126] via-[#191816] to-[#0e0f10] p-0 text-[#f8ecd7] shadow-[inset_0_1px_0_rgba(255,245,202,.25),0_25px_70px_rgba(0,0,0,.7)]"
          onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
          onPointerDownOutside={event => event.preventDefault()}>
          {dialog && <>
            <div className="border-b border-[#c6a066]/30 px-5 pb-4 pt-6 sm:px-7">
              <div className="flex items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-[#dbb56f]/60 bg-gradient-to-br from-[#6b4b26] to-[#231d15] text-[#f9d78c] shadow-[inset_0_1px_0_rgba(255,241,187,.35),0_6px_13px_rgba(0,0,0,.4)]">
                  {dialog.mode === 'edit' ? <Pencil size={22} aria-hidden="true" /> :
                   dialog.mode === 'delete' ? <AlertTriangle size={22} aria-hidden="true" /> :
                   <CheckCircle2 size={23} aria-hidden="true" />}
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#d9b56e]">Baturaden 25 Homestay · Pengaturan</p>
                  <AlertDialogTitle className="mt-1 font-serif text-[26px] font-semibold leading-tight text-[#fff0d5]">
                    {dialog.mode === 'edit' ? 'Edit Pilihan' : dialog.mode === 'delete' ? 'Konfirmasi Hapus' : 'Berhasil'}
                  </AlertDialogTitle>
                </div>
              </div>
              <AlertDialogDescription className="mt-3 text-[13px] leading-relaxed text-[#d9c8ac]">
                {dialog.mode === 'edit' ? 'Perbarui nama pilihan yang digunakan pada Form Pengeluaran.' :
                 dialog.mode === 'delete' ? 'Periksa pilihan yang akan dihapus sebelum melanjutkan.' :
                 'Perubahan pilihan Pengeluaran telah berhasil disimpan.'}
              </AlertDialogDescription>
            </div>

            <div className="px-5 pb-6 pt-4 sm:px-7">
              {dialog.mode === 'edit' && <>
                <p className="mb-2 text-xs font-semibold text-[#e3d0ac]">{judul}</p>
                <form onSubmit={event => { event.preventDefault(); void simpanDialog(); }}>
                  <label htmlFor={'edit-expense-option-'+kind} className="block text-sm font-semibold text-[#f9e3ba]">Nama Pilihan</label>
                  <input id={'edit-expense-option-'+kind} autoFocus maxLength={60} disabled={busy}
                    value={editName} onChange={event => { setEditName(event.target.value); setDialogError(''); }}
                    className="mt-2 h-12 w-full rounded-xl border border-[#b08b4c]/65 bg-[#141312] px-4 text-base font-medium text-[#fff0d7] outline-none focus:border-[#f4d18b] focus:ring-2 focus:ring-[#ca9c4d]/30" />
                  {dialogError && <p role="alert" className="mt-3 text-xs text-[#ffc7bd]">{dialogError}</p>}
                  <AlertDialogFooter className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:space-x-0">
                    <Button type="button" disabled={busy} variant="outline" onClick={closeDialog}
                      className="min-h-11 border-[#8a7049] bg-[#28241e] px-5 text-[#f4e2c0] hover:bg-[#383022] hover:text-[#fff3dc]">Batal</Button>
                    <Button type="submit" disabled={busy || !editName.trim()}
                      className="min-h-11 bg-gradient-to-b from-[#ffe4a7] via-[#e5bb70] to-[#b6853c] px-5 font-bold text-[#281b0b] hover:brightness-110">{busy ? 'Menyimpan…' : 'Simpan Perubahan'}</Button>
                  </AlertDialogFooter>
                </form>
              </>}

              {dialog.mode === 'delete' && <>
                <div className="rounded-xl border border-[#be985c]/40 bg-[#2b241c]/90 p-4 text-center">
                  <p className="text-xs font-medium text-[#d6b786]">{judul}</p>
                  <p className="mt-2 break-words font-serif text-2xl font-semibold text-[#ffe6af]">{dialog.item.name}</p>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-[#f3e4ca]">Apakah Anda yakin ingin menghapus pilihan ini? Pilihan yang dihapus tidak akan tersedia lagi untuk pengeluaran baru.</p>
                {dialogError && <p role="alert" className="mt-3 text-xs text-[#ffc7bd]">{dialogError}</p>}
                <AlertDialogFooter className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:space-x-0">
                  <Button type="button" disabled={busy} variant="outline" onClick={closeDialog}
                    className="min-h-11 border-[#8a7049] bg-[#28241e] px-5 text-[#f4e2c0] hover:bg-[#383022] hover:text-[#fff3dc]">Batal</Button>
                  <Button type="button" disabled={busy} onClick={() => void simpanDialog()}
                    className="min-h-11 border border-[#dc9884] bg-gradient-to-b from-[#c75b42] to-[#963b2e] px-5 font-bold text-[#fff5eb] hover:brightness-110">{busy ? 'Menghapus…' : 'Ya, Hapus Pilihan'}</Button>
                </AlertDialogFooter>
              </>}

              {dialog.mode === 'success' && <>
                <div className="rounded-2xl border border-[#d7b678]/40 bg-gradient-to-br from-[#4a3720]/75 to-[#1a1916] px-4 py-5 text-center shadow-[inset_0_1px_0_rgba(255,235,169,.17)]">
                  <CheckCircle2 size={35} className="mx-auto text-[#eaca85]" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-[#fce6b9]">
                    {dialog.action === 'delete' ? 'Pilihan berhasil dihapus' :
                      dialog.action === 'edit' ? 'Perubahan berhasil disimpan' : 'Pilihan berhasil ditambahkan'}
                  </p>
                  <p className="mt-2 break-words font-serif text-xl text-[#fff0d4]">{dialog.name}</p>
                </div>
                {refreshWarning && <p role="status" className="mt-3 text-xs text-[#efcc92]">{refreshWarning}</p>}
                <Button type="button" className="mt-5 min-h-11 w-full bg-gradient-to-b from-[#ffe5ae] via-[#e4bd76] to-[#b68844] font-bold text-[#211707] hover:brightness-110"
                  disabled={busy} onClick={closeDialog}>Selesai</Button>
              </>}
            </div>
          </>}
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
