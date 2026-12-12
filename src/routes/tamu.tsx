import { usePremiumConfirmation } from '@/components/premium-confirmation';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Eye, Search, Plus, ArrowDownUp, UserRound, NotebookPen, CalendarDays, Users, BedDouble, FileText, X, Clock, Layers, CircleCheck, Info, ReceiptText, Save, Star, TriangleAlert, Pin, Check, PenLine } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { Kerangka } from '@/components/kerangka';
import { Button } from '@/components/ui/button';
import { rpc, useTable, useTransaksiOperasional, type Guest } from '@/lib/data-live';
import { supabase } from '@/integrations/supabase/client';
import { meta } from '@/lib/meta';
import { usePeran } from '@/lib/peran';
import { guestDetailPermissions } from '@/lib/guest-detail-access';
import { OfferHistory } from '@/components/reservation-offer-queue';
import { canPreviewBookingQuote } from '@/lib/booking-quote';
import { openWhatsApp, whatsAppReservationRecipient } from '@/lib/whatsapp';
import { DetailTransaksi } from '@/components/detail-transaksi';
import '@/components/tamu.css';
import '@/components/detail-tamu.css';
import { empatDigitWA, kunjunganTamu, urutTamu } from '@/lib/tamu-tampilan';
import { formatGuestName, formatGuestAddress, formatGuestWhatsAppInput, guestWhatsAppCanonical, isValidGuestWhatsApp } from '@/lib/guest-entry-format';
import { changedGuestProfileFields, untouchedGuestEdit, type GuestEditField, type GuestEditTouched } from '@/lib/guest-profile-edit';
import { guestAverageGroupSize, guestHistoryLabels, guestNoteCategories, guestNoteType, guestVisitOnly, guestVisitStatus, type GuestNoteCategory } from '@/lib/guest-detail-derived';
import { guestHistoryDate, guestHistoryDateHeading, guestHistoryEmptyText, guestHistoryInAt, guestHistoryInHeading, guestHistoryLoadError, guestHistoryOutAt, guestHistoryOutHeading, type GuestHistoryTab } from '@/lib/guest-history-view';
import { capitalizeLiveText } from '@/lib/live-auto-capitalization';
import { KelurahanAddressInput } from '@/components/kelurahan-address-input';

export const Route = createFileRoute('/tamu')({
  head: () => meta('Daftar Tamu', 'Data tamu dan pencarian nama atau nomor HP Baturaden 25 Homestay.'),
  component: HalamanTamu,
});
function normalisasiNomor(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('62') ? '0' + digits.slice(2) : digits;
}
function tanggalPendekWib(value: string) {
  return new Date(value).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric' });
}
function jamWib(value: string) {
  return new Date(value).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false });
}
function rupiah(nilai: number) {
  return 'Rp' + nilai.toLocaleString('id-ID');
}
function terbanyak(items: string[]) {
  const hitung = new Map<string, number>();
  for (const item of items) if (item !== '—') hitung.set(item, (hitung.get(item) ?? 0) + 1);
  return [...hitung.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id-ID')).at(0)?.[0] ?? '—';
}
const statusTransaksi: Record<string, string> = { booking: 'BOOKING', check_in: 'CHECK-IN', check_out: 'SELESAI', cancelled: 'DIBATALKAN' };
function pembuatCatatan(role: string | null, name: string | null) {
  const jabatan: Record<string, string> = { owner: 'Owner', own: 'Owner', pemilik: 'Owner', supervisor: 'SPV', spv: 'SPV', receptionist: 'RCP', resepsionis: 'RCP', rcp: 'RCP', housekeeping: 'HK', hk: 'HK' };
  const label = jabatan[role?.trim().toLowerCase() ?? ''];
  const nama = name?.trim();
  const hanyaLabelOwner = label === 'Owner' && (!nama || ['pemilik', 'owner', 'own'].includes(nama.toLowerCase()));
  if (hanyaLabelOwner) return 'Owner · Nama tidak tersedia';
  if (!nama) return 'Tidak diketahui';
  return label ? `${label} · ${nama}` : nama;
}
function waktuCatatanWib(value: string) {
  const date = new Date(value);
  const tanggal = date.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric' });
  const jam = date.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '.');
  return `${tanggal} · ${jam} WIB`;
}

function IkonWhatsApp({ className = "size-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true"><path d="M20.52 3.48A11.9 11.9 0 0 0 12.05 0C5.46 0 .1 5.36.1 11.95c0 2.1.55 4.16 1.6 5.98L0 24l6.23-1.63a11.96 11.96 0 0 0 5.82 1.49h.01c6.58 0 11.94-5.36 11.94-11.95 0-3.2-1.24-6.2-3.48-8.43ZM12.05 21.85a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.61-.24-.37a9.87 9.87 0 0 1-1.51-5.3c0-5.48 4.46-9.94 9.94-9.94a9.87 9.87 0 0 1 7.03 2.91 9.87 9.87 0 0 1 2.91 7.03c0 5.48-4.46 9.94-9.94 9.94Zm5.45-7.44c-.3-.15-1.77-.87-2.04-.97-.28-.1-.48-.15-.68.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.48-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.08 4.49.71.31 1.27.5 1.7.64.71.22 1.36.19 1.87.12.57-.09 1.77-.73 2.02-1.43.25-.7.25-1.3.17-1.43-.07-.12-.27-.2-.57-.35Z" /></svg>;
}

function HalamanTamu() {
  const askConfirmation = usePremiumConfirmation();
  const { posisiKode, masuk } = usePeran();
  const access = guestDetailPermissions(posisiKode, masuk);
  const canReadOffers = access.canView && canPreviewBookingQuote('booking', posisiKode, masuk);
  const readOnly = !access.canWrite;
  const { rows, loading, error, refresh } = useTable('guests');
  const transactions = useTransaksiOperasional();
  const notes = useTable('guest_notes');
  const rooms = useTable('rooms');
  const roomTypes = useTable('room_types');
  const packages = useTable('packages');
  const [cari, setCari] = useState('');
  const [urutan, setUrutan] = useState<'nama' | 'terbanyak' | 'tersedikit'>('nama');
  const [open, setOpen] = useState(false);
  const [catatanSaja, setCatatanSaja] = useState(false);
  const [editing, setEditing] = useState<Guest | null>(null);
  const [nama, setNama] = useState('');
  const [alamat, setAlamat] = useState('');
  const [telepon, setTelepon] = useState('');
  const [email, setEmail] = useState('');
  const [editedFields, setEditedFields] = useState<GuestEditTouched>({...untouchedGuestEdit});
  const markGuestFieldEdited = (field: GuestEditField) => setEditedFields(prev => ({...prev, [field]: true}));
  const [catatan, setCatatan] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [detailTamu, setDetailTamu] = useState<Guest | null>(null);
  const history = useTable('guest_profile_history', Boolean(detailTamu), {
    column: 'guest_id', value: detailTamu?.id ?? '',
  });
  const [noteType, setNoteType] = useState<GuestNoteCategory>('umum');
  const [noteSavedGuestId, setNoteSavedGuestId] = useState<string | null>(null);
  const [detailTransactionId, setDetailTransactionId] = useState<string | null>(null);
  const [tabDetail, setTabDetail] = useState<'kunjungan' | 'transaksi' | 'booking' | 'catatan' | 'penawaran' | 'perubahan'>('kunjungan');
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    setTabDetail('kunjungan');
  }, [detailTamu?.id]);
  const queryText = cari.trim().toLocaleLowerCase('id-ID');
  const queryDigits = normalisasiNomor(cari);
  const hasil = urutTamu(rows.filter(t => t.full_name.toLocaleLowerCase('id-ID').includes(queryText) || (queryDigits.length > 0 && normalisasiNomor(t.phone).includes(queryDigits))), transactions.rows, urutan);
  const transaksiTamu = (id: string) => transactions.rows.filter(t => t.guest_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  const jumlahKunjungan = (id: string) => kunjunganTamu(transactions.rows, id).length;
  const detail = rows.find(t => t.id === detailTamu?.id) ?? detailTamu;
  const riwayat = detail ? transaksiTamu(detail.id) : [];
  const terakhir = detail ? kunjunganTamu(transactions.rows, detail.id).map(t => t.started_at).filter((time): time is string => !!time).sort().at(-1) : undefined;
  const catatanTamu = detail ? notes.rows.filter(n => n.guest_id === detail.id).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '') || b.id.localeCompare(a.id)) : [];
  const daftarCatatan = catatanTamu.length ? catatanTamu : detail?.notes.trim() ? [{ id: 'legacy', body: detail.notes, author_role: null, author_name: null, created_at: null, note_type: 'umum' }] : [];
  const preferensiTerbaru = catatanTamu.find(note => guestNoteType(note) === 'preferensi');
  const peringatanTerbaru = catatanTamu.find(note => guestNoteType(note) === 'perhatian');
  const daftarPerubahan = [...history.rows].sort((a, b) =>
    String(b.changed_at).localeCompare(String(a.changed_at)) || String(b.id).localeCompare(String(a.id)));
  const nomorKamar = (id: string) => rooms.rows.find(r => r.id === id)?.room_number ?? '—';
  const tipeKamar = (id: string) => { const kamar = rooms.rows.find(r => r.id === id); return roomTypes.rows.find(t => t.id === kamar?.room_type_id)?.name ?? '—'; };
  const namaPaket = (id: string | null) => packages.rows.find(p => p.id === id)?.name ?? '—';
  const kunjunganList = detail ? kunjunganTamu(transactions.rows, detail.id).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)) : [];
  const bookingList = riwayat.filter(t => Boolean(t.scheduled_check_in));
  const barisRiwayat = tabDetail === 'booking' ? bookingList : tabDetail === 'transaksi' ? riwayat : kunjunganList;
  const tipeRiwayat: GuestHistoryTab = tabDetail === 'booking' || tabDetail === 'transaksi' ? tabDetail : 'kunjungan';
  const totalTransaksi = riwayat.length;
  const tipeFavorit = terbanyak(guestVisitOnly(riwayat).map(t => tipeKamar(t.room_id)));
  const paketFavorit = terbanyak(guestVisitOnly(riwayat).map(t => namaPaket(t.package_id)));
  const tamuUmum = guestAverageGroupSize(riwayat);
  const catatanTerakhir = daftarCatatan[0]?.body ?? 'Belum ada catatan';
  const catatanPreferensi = preferensiTerbaru?.body ?? 'Belum dicatat';
  const statusTamu = guestVisitStatus(riwayat);
  const kunjunganTerakhir = kunjunganList[0];
  const kamarTerakhirLabel = kunjunganTerakhir ? `${nomorKamar(kunjunganTerakhir.room_id)} – ${tipeKamar(kunjunganTerakhir.room_id)}` : '—';

  function edit(t?: Guest, hanyaCatatan = false) {
    if (!access.canWrite) return;
    setCatatanSaja(hanyaCatatan); setNoteType('umum'); setNoteSavedGuestId(null); setEditedFields({...untouchedGuestEdit});
    setEditing(t ?? null); setNama((t?.full_name ?? '').toLocaleUpperCase('id-ID')); setAlamat(t?.address ?? ''); setTelepon(formatGuestWhatsAppInput(t?.phone ?? '')); setEmail(t?.email ?? '');
    setCatatan(''); setMessage(''); setOpen(true);
  }
  function tutup() { setDetailTamu(null); setOpen(false); setEditing(null); setMessage(''); setNoteSavedGuestId(null); }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !access.canWrite) return;
    const cleanName = formatGuestName(nama);
    const cleanAddress = formatGuestAddress(alamat);
    const cleanPhone = formatGuestWhatsAppInput(telepon);
    const cleanEmail = email.trim();
    const match = !catatanSaja && rows.find(t =>
      t.id !== editing?.id && guestWhatsAppCanonical(t.phone) === guestWhatsAppCanonical(cleanPhone));
    if (!catatanSaja && match) { setMessage(`Nomor sudah tercatat atas nama ${match.full_name}. Gunakan data tamu tersebut.`); return; }
    if (!catatanSaja && (!cleanName || !cleanAddress)) { setMessage('Nama dan alamat tamu wajib diisi.'); return; }
    if (!catatanSaja && !isValidGuestWhatsApp(cleanPhone)) { setMessage('Nomor WhatsApp harus diawali 08 atau +62 dengan jumlah digit yang valid.'); return; }
    if (!catatanSaja && cleanEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254)) {
      setMessage('Format email belum valid.'); return;
    }
    if (editing && !catatanSaja && (history.loading || history.error)) {
      setMessage('Histori perubahan belum dapat diakses. Perbarui diblokir agar perubahan tidak terjadi tanpa audit.'); return;
    }
    if (catatanSaja && !catatan.trim()) { setMessage('Catatan tidak boleh kosong.'); return; }
    if (catatanSaja && notes.loading) { setMessage('Riwayat catatan sedang dimuat. Simpan setelah pemuatan selesai.'); return; }
    if (catatanSaja && notes.error) { setMessage('Riwayat catatan belum dapat dibaca. Catatan tidak dikirim agar tidak terjadi duplikasi.'); return; }
    if (!catatanSaja && catatan.trim() && (notes.loading || notes.error)) { setMessage('Riwayat catatan belum dapat diakses. Kosongkan catatan baru untuk menyimpan data tamu saja.'); return; }
    setSaving(true); setMessage('');
    try {
      if (catatanSaja && editing) {
        const inserted = await rpc('b25_add_guest_categorized_note', {
          p_guest_id: editing.id, p_body: catatan.trim(), p_note_type: noteType,
        });
        if (inserted.error) throw new Error(inserted.error.message);
        setNoteSavedGuestId(editing.id);
        setOpen(false); setEditing(null); setTabDetail('catatan');
        // A successful insert is authoritative. A later read failure must
        // never imply that the note was not saved (or invite duplicate retry).
        await notes.refresh();
        return;
      }
      const normalizedProfile = {
        full_name: cleanName, address: cleanAddress, phone: cleanPhone, email: cleanEmail || null,
      };
      const payload = { ...normalizedProfile, ...(!editing ? { notes: catatan.trim() } : {}) };
      // Only explicitly edited fields may be sent during a profile update.
      // Otherwise, opening an existing record (e.g. 62... or a legacy
      // mixed-case address) and changing Email could rewrite unrelated
      // information and create a misleading audit entry.
      const updatePatch = editing
        ? changedGuestProfileFields(editing, normalizedProfile, editedFields)
        : {};
      if (editing && Object.keys(updatePatch).length === 0) {
        setMessage('Tidak ada perubahan profil untuk disimpan.'); return;
      }
      // Optimistic lock prevents overwriting a concurrent edit from another
      // Receptionist/Owner. The database trigger writes old/new values atomically.
      const result = editing
        ? await supabase.from('guests').update(updatePatch).eq('id', editing.id)
            .eq('updated_at', editing.updated_at).select().maybeSingle()
        : await supabase.from('guests').insert(payload).select().single();
      if (result.error) { setMessage(result.error.code === '23505' ? 'Nomor HP sudah tercatat. Gunakan data tamu tersebut.' : result.error.message); return; }
      if (!result.data) { setMessage('Profil sudah berubah di sesi lain. Muat ulang data sebelum mengulangi.'); return; }
      if (detailTamu) setDetailTamu(result.data);
      setOpen(false); setEditing(null);
      if (editing) setTabDetail('perubahan');
      await Promise.all([refresh(), notes.refresh(), history.refresh()]);
    } catch {
      setMessage(catatanSaja
        ? 'Catatan belum tersimpan. Periksa hak akses atau koneksi, lalu coba lagi jika belum tercatat di riwayat.'
        : 'Perubahan belum dapat dikonfirmasi. Periksa akses dan kesiapan modul histori, lalu muat ulang sebelum mencoba lagi.');
    } finally { setSaving(false); }
  }

  return (
    <Kerangka judul="Daftar Tamu" keterangan={`${rows.length} tamu tercatat`} aksi={!readOnly && <Button className="h-11 shrink-0 gap-2 rounded-xl px-5 text-base" onClick={() => edit()}><Plus className="size-4" /><span className="leading-none">Tambah Tamu</span></Button>}>
      <div className="min-w-0">
      <form onSubmit={e => e.preventDefault()} className="tamu-cari grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-full border border-gold/25 bg-navy-deep/70 py-1.5 pl-4 pr-1.5 backdrop-blur-md sm:max-w-md">
        <Search className="size-5 shrink-0 text-foreground/90" aria-hidden="true" />
        <input aria-label="Pencarian tamu" placeholder="Cari Nama atau Nomor Whatsapp...." value={cari} onChange={e => setCari(e.target.value)} className="h-8 w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-gold/50" />
        <Button type="submit" size="sm" className="shrink-0 rounded-full px-4 text-base"><Search className="size-4" />Cari</Button>
      </form>
      </div>
      {loading && <p className="mt-4 text-base">Memuat tamu…</p>}
      {error && <p role="alert" className="mt-4 text-base text-destructive">{error}</p>}
      <div className="tabel-tamu-premium mt-6 w-full min-w-0 overflow-hidden rounded-lg border border-[var(--premium-line)] bg-[var(--premium-paper)] p-2 text-[var(--premium-ink)] shadow-lembut [--muted-foreground:var(--premium-muted)] [--gold:var(--gold-krem)] [--gold-light:var(--gold-krem)] [--siap-foreground:var(--premium-success)] [--border:var(--premium-line)] [--accent:var(--premium-highlight)] [--accent-foreground:var(--premium-ink)] sm:p-3">
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[1050px] table-fixed border-separate border-spacing-0 text-center text-base [&_th]:text-[13px]">
            <colgroup><col className="w-[5%]" /><col className="w-[19%]" /><col className="w-[22%]" /><col className="w-[16%]" /><col className="w-[11%]" /><col className="w-[13%]" /><col className="w-[14%]" /></colgroup>
            <thead className="whitespace-nowrap bg-[var(--premium-highlight)] text-[13px] font-semibold text-gold"><tr>
              <th className="border-b border-gold/20 px-3 py-3 normal-case">No.</th>
              <th className="pemisah-kolom border-b border-gold/20 px-4 py-3"><Button variant="ghost" size="sm" className="h-9 px-3 text-[13px] text-gold" onClick={() => setUrutan('nama')}>NAMA TAMU</Button></th>
              <th className="pemisah-kolom border-b border-gold/20 px-3 py-3">ALAMAT</th>
              <th className="pemisah-kolom border-b border-gold/20 px-3 py-3">WHATSAPP</th>
              <th aria-sort={urutan === 'nama' ? 'none' : urutan === 'terbanyak' ? 'descending' : 'ascending'} className="pemisah-kolom border-b border-gold/20 px-4 py-3"><Button variant="ghost" size="sm" className="h-9 gap-1.5 px-2 text-[13px] text-gold" onClick={() => setUrutan(urutan === 'terbanyak' ? 'tersedikit' : 'terbanyak')}>KUNJUNGAN<ArrowDownUp className="size-4 shrink-0" /></Button></th>
              <th className="pemisah-kolom border-b border-gold/20 px-5 py-3">STATUS</th>
              <th className="border-b border-gold/20 px-5 py-3">AKSI</th>
            </tr></thead>
            <tbody>{hasil.map((t, index) => <tr key={t.id} className="h-14 transition-colors hover:bg-gold/[0.04]">
              <td className="border-b border-border/60 px-2 py-3 text-sm tabular-nums text-muted-foreground">{index + 1}</td>
              <td className="pemisah-kolom border-b border-border/60 px-4 py-3 text-center font-semibold"><span className="block truncate text-center" title={t.full_name}>{t.full_name}</span></td>
              <td className="pemisah-kolom border-b border-border/60 px-3 py-3 text-center font-medium"><span className="block truncate text-center" title={t.address || 'Alamat belum tercatat'}>{t.address?.trim() || '—'}</span></td>
              <td className="pemisah-kolom whitespace-nowrap border-b border-border/60 px-3 py-3 font-mono text-sm font-medium tabular-nums">xxxx{empatDigitWA(t.phone)}</td>
              <td className="pemisah-kolom border-b border-border/60 px-4 py-3 font-semibold tabular-nums">{transactions.loading ? '—' : jumlahKunjungan(t.id)}</td>
              <td className="pemisah-kolom border-b border-border/60 px-2 py-3"><span className="tamu-status-pill text-xs text-muted-foreground" title="Status dihitung dari riwayat Booking dan Check-in/Check-out">{transactions.loading ? 'Memuat…' : transactions.error ? 'Belum dapat dimuat' : guestVisitStatus(transactions.rows.filter(tr => tr.guest_id === t.id))}</span></td>
              <td className="border-b border-border/60 px-2 py-2"><div className="tamu-aksi flex justify-center gap-0">
                <Button size="icon" variant="ghost" className="size-10 text-gold-light" title={`Lihat detail ${t.full_name}`} aria-label={`Lihat detail ${t.full_name}`} onClick={event => { detailTrigger.current = event.currentTarget; setOpen(false); setDetailTamu(t); }}><Eye className="size-[21px]!" /></Button>
                {!readOnly && <Button size="icon" variant="ghost" className="size-10 text-siap-foreground" title={`WhatsApp ${t.full_name}`} aria-label={`WhatsApp ${t.full_name}`} disabled={!whatsAppReservationRecipient(t.phone)} onClick={() => openWhatsApp(t.phone)}><IkonWhatsApp className="size-[21px]!" /></Button>}
                 {!readOnly && <Button size="icon" variant="ghost" className="size-10 text-gold-light" title={`Tambah catatan ${t.full_name}`} aria-label={`Tambah catatan ${t.full_name}`} onClick={event => { detailTrigger.current = event.currentTarget; setDetailTamu(t); edit(t, true); }}><NotebookPen className="size-[21px]!" /></Button>}
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>
        {!loading && !hasil.length && <p className="px-4 py-10 text-center text-base text-muted-foreground">Tamu tidak ditemukan.</p>}
      </div>
      <Dialog.Root open={(!!detail || open) && !detailTransactionId} onOpenChange={value => { if (!value && !saving && !detailTransactionId) tutup(); }}>
        <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-navy-deep/75 backdrop-blur-sm" />
          <Dialog.Content aria-describedby={undefined} onInteractOutside={event => { if (open || saving) event.preventDefault(); }} onEscapeKeyDown={event => { if (open || saving) event.preventDefault(); }} onCloseAutoFocus={event => { if (detailTransactionId) { event.preventDefault(); return; } if (detailTrigger.current?.isConnected) { event.preventDefault(); detailTrigger.current.focus(); } }} className={open && catatanSaja ? "catatan-tamu-popup fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[800px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto text-base" : open ? "fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[720px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-gold/30 bg-background text-base shadow-lembut" : "detail-tamu-popup fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[1000px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto text-base"}>
            {open && catatanSaja ? <header className="ct-header">
              <span className="ct-ikon-header" aria-hidden="true"><NotebookPen /></span>
              <div className="ct-judul"><Dialog.Title asChild><h2>Catatan Tamu</h2></Dialog.Title><p>Catat informasi penting terkait tamu ini.</p></div>
              {(readOnly || !detail) && <Dialog.Close asChild><button type="button" disabled={saving} className="ct-silang" aria-label="Tutup catatan tamu"><X /></button></Dialog.Close>}
            </header> : open ? <header className="relative isolate overflow-hidden border-b border-gold/20 bg-navy-deep px-5 py-4 sm:px-7 sm:py-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0"><p className="text-[10px] font-semibold text-gold">BATURADEN 25 HOMESTAY</p>
                <Dialog.Title className="mt-1.5 font-serif text-3xl leading-tight text-foreground sm:text-4xl">{catatanSaja ? 'Tambah Catatan' : editing ? 'Perbarui Data' : 'Tambah Tamu'}</Dialog.Title></div>
              </div>
            </header> : <header className="dt-header">
              <div className="dt-judul"><BedDouble aria-hidden="true" /><Dialog.Title asChild><h2>Detail Tamu</h2></Dialog.Title></div>
              
            </header>}
            {open && catatanSaja && !readOnly && detail ? <form onSubmit={save}>
              <div className="ct-tamu">
                <span className="ct-avatar" aria-hidden="true"><UserRound /></span>
                <div className="ct-identitas">
                  <h3>{detail.full_name.toUpperCase()} · {empatDigitWA(detail.phone)}</h3>
                  <p className="ct-telepon"><IkonWhatsApp className="size-4" />{detail.phone}</p>
                </div>
                <div className="ct-ringkasan">
                  <div className="ct-ringkasan-kartu"><span className="ct-ringkasan-ikon"><BedDouble aria-hidden="true" /></span><div><p>Kamar Terakhir</p><strong>{kamarTerakhirLabel}</strong></div></div>
                  <div className="ct-ringkasan-kartu"><span className="ct-ringkasan-ikon"><CalendarDays aria-hidden="true" /></span><div><p>Kunjungan</p><strong>{transactions.loading ? '…' : `${jumlahKunjungan(detail.id)} Kali`}</strong></div></div>
                </div>
              </div>
              <div className="ct-isian">
                <label htmlFor="catatan-tamu-baru">Tambah Catatan</label>
                <div className="ct-textarea-wrap">
                  <textarea id="catatan-tamu-baru" required autoFocus maxLength={500} value={catatan} onChange={e => setCatatan(e.target.value)} placeholder="Tulis catatan di sini..." />
                  <span className="ct-hitung" aria-live="polite">{catatan.length} / 500</span>
                </div>
                {notes.loading && <p role="status" className="ct-peringatan">Memuat riwayat catatan sebelum menyimpan…</p>}
                {notes.error && <p role="alert" className="ct-peringatan">Riwayat catatan belum dapat dibaca. Penyimpanan ditunda untuk mencegah catatan ganda.</p>}
                {message && <p role="alert" className="ct-peringatan">{message}</p>}
              </div>
              <div className="ct-jenis">
                <p id="ct-jenis-label">Jenis Catatan</p>
                <div className="ct-jenis-pills" role="group" aria-labelledby="ct-jenis-label">
                  {([['umum', 'Umum', PenLine], ['preferensi', 'Preferensi', Star], ['perhatian', 'Perhatian', TriangleAlert], ['lainnya', 'Lainnya', Pin]] as const).map(([kode, label, Ikon]) => <button key={kode} type="button" data-aktif={noteType === kode} aria-pressed={noteType === kode} className="ct-pill" onClick={() => setNoteType(kode)}><Ikon aria-hidden="true" />{label}{noteType === kode && <Check aria-hidden="true" />}</button>)}
                </div>
              </div>
              <section className="ct-riwayat">
                <h3><Clock aria-hidden="true" />Riwayat Catatan</h3>
                {notes.loading ? <p role="status" className="ct-kosong">Memuat riwayat catatan…</p>
                  : notes.error ? <p role="alert" className="ct-kosong">Riwayat catatan belum dapat dimuat. Coba buka kembali Detail Tamu.</p>
                  : daftarCatatan.length ? <ul>{daftarCatatan.map(note => <li key={note.id}>
                  <NotebookPen className="ct-ikon-catatan" aria-hidden="true" />
                  <div className="ct-kartu-isi">
                    <p className="ct-isi-catatan"><strong>{guestNoteCategories.find(item => item.id === guestNoteType(note))?.title ?? 'Umum'}:</strong> {note.body}</p>
                    <p className="ct-meta"><Clock aria-hidden="true" />{note.created_at ? waktuCatatanWib(note.created_at) : 'Waktu tidak diketahui'} · {pembuatCatatan(note.author_role, note.author_name)}</p>
                  </div>
                </li>)}</ul> : <p className="ct-kosong">Belum ada catatan tamu.</p>}
              </section>
              <footer className="ct-footer">
                <Button type="button" variant="outline" className="ct-batal" disabled={saving} onClick={async () => { if (catatan.trim() && (await askConfirmation({ title: "Catatan Belum Disimpan", description: "Catatan belum disimpan. Yakin ingin membatalkan?", cancelLabel: "Lanjutkan Mengisi", confirmLabel: "Ya, Keluar", danger: true })) === null) return; setOpen(false); setEditing(null); }}>Batal</Button>
                <Button type="submit" className="ct-simpan" disabled={saving || notes.loading || Boolean(notes.error) || !catatan.trim()}><Save />{saving ? 'Menyimpan…' : 'Simpan Catatan'}</Button>
              </footer>
            </form> : open && !readOnly ? <form onSubmit={save}>
              <div className="space-y-5 p-5 sm:p-7">
                {!catatanSaja && <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block min-w-0 text-base" htmlFor="tamu-nama"><span className="font-medium text-gold-light">Nama lengkap</span><input id="tamu-nama" required autoComplete="name" value={nama} onChange={e => { setNama(e.target.value.toLocaleUpperCase('id-ID')); markGuestFieldEdited('full_name'); }} onBlur={() => setNama(formatGuestName(nama))} className="mt-2 h-12 w-full rounded-lg border border-input bg-navy-deep/50 px-3 text-base outline-none focus-visible:ring-1 focus-visible:ring-gold/50" /></label>
                  <label className="block min-w-0 text-base" htmlFor="tamu-whatsapp"><span className="font-medium text-gold-light">Nomor HP/WhatsApp</span><input id="tamu-whatsapp" required type="tel" inputMode="tel" autoComplete="tel" value={telepon} onChange={e => { setTelepon(formatGuestWhatsAppInput(e.target.value)); markGuestFieldEdited('phone'); }} onBlur={() => setTelepon(formatGuestWhatsAppInput(telepon))} placeholder="08... atau +62..." className="mt-2 h-12 w-full rounded-lg border border-input bg-navy-deep/50 px-3 text-base outline-none focus-visible:ring-1 focus-visible:ring-gold/50" /></label>
                  <label className="block min-w-0 text-base sm:col-span-2" htmlFor="tamu-email"><span className="font-medium text-gold-light">Email (opsional)</span><input id="tamu-email" type="email" autoCapitalize="none" autoComplete="email" maxLength={254} value={email} onChange={e => { setEmail(e.target.value); markGuestFieldEdited('email'); }} placeholder="nama@email.com" className="mt-2 h-12 w-full rounded-lg border border-input bg-navy-deep/50 px-3 text-base outline-none focus-visible:ring-1 focus-visible:ring-gold/50" /></label>
                  <div className="guest-address-field min-w-0 text-base sm:col-span-2">
                    <label className="block font-medium text-gold-light" htmlFor="tamu-alamat">Alamat</label>
                    <KelurahanAddressInput inputId="tamu-alamat" value={alamat} readOnly={saving}
                      onChange={next => { setAlamat(capitalizeLiveText(next, 'words')); markGuestFieldEdited('address'); }}
                      onBlurValue={next => { if (editedFields.address) setAlamat(next); }}
                      className="mt-2 h-12 w-full rounded-lg border border-input bg-navy-deep/50 px-3 text-base outline-none focus-visible:ring-1 focus-visible:ring-gold/50" />
                  </div>
                </div>}
                {!editing && <label className="block text-base"><span className="font-medium text-gold-light">Catatan Awal (Opsional)</span><textarea maxLength={500} value={catatan} onChange={e => setCatatan(e.target.value)} className="mt-2 min-h-28 w-full rounded-lg border border-input bg-navy-deep/50 px-3 py-3 text-base outline-none focus-visible:ring-1 focus-visible:ring-gold/50" /></label>}
                {editing && <p className="text-sm text-gold-light">Perubahan nama, alamat, nomor WhatsApp, dan email dicatat otomatis beserta waktu serta petugas dalam Riwayat Perubahan. Untuk menambah catatan gunakan tombol Tambah Catatan pada Detail Tamu.</p>}
                {notes.error && <p className="text-sm text-muted-foreground">Riwayat catatan belum tersedia. Data lama tetap dipertahankan.</p>}
                {message && <p role="alert" className="text-base text-destructive">{message}</p>}
              </div>
              <footer className="flex flex-wrap justify-end gap-3 border-t border-gold/20 bg-navy-deep/50 px-5 py-4 sm:px-7"><Button type="button" variant="outline" className="h-11 text-base" disabled={saving} onClick={() => { setOpen(false); setEditing(null); if (!detail) tutup(); }}>Batal</Button><Button type="submit" className="h-11 text-base" disabled={saving}>{saving ? 'Menyimpan…' : catatanSaja ? 'Simpan Catatan' : 'Simpan'}</Button></footer>
            </form> : detail && <>
              <div className="dt-tamu">
                <span className="dt-avatar"><UserRound aria-hidden="true" /></span>
                <div className="dt-identitas">
                  <h3>{detail.full_name.toUpperCase()} · {empatDigitWA(detail.phone)}</h3>
                  <button type="button" className="dt-telepon" disabled={readOnly || !whatsAppReservationRecipient(detail.phone)} onClick={() => openWhatsApp(detail.phone)} aria-label={`Hubungi ${detail.full_name} melalui WhatsApp`} title="Buka WhatsApp tamu"><IkonWhatsApp className="size-[19px]" />{detail.phone}</button>
                  <span className="dt-pill-status" title="Dihitung dari Booking dan Check-in/Check-out yang tercatat">{transactions.loading ? 'Memuat status…' : transactions.error ? 'Status belum dapat dimuat' : statusTamu}</span>
                </div>
                <div className="dt-statistik">
                  <div className="dt-stat"><span className="dt-stat-ikon"><BedDouble aria-hidden="true" /></span><div><p>Total Kunjungan</p><strong>{transactions.loading ? '…' : transactions.error ? '—' : `${jumlahKunjungan(detail.id)} Kali`}</strong></div></div>
                  <div className="dt-stat"><span className="dt-stat-ikon"><FileText aria-hidden="true" /></span><div><p>Total Transaksi</p><strong>{transactions.loading ? '…' : transactions.error ? '—' : `${totalTransaksi} Transaksi`}</strong></div></div>
                  <div className="dt-stat"><span className="dt-stat-ikon"><CalendarDays aria-hidden="true" /></span><div><p>Kunjungan Terakhir</p><strong>{transactions.loading ? '…' : transactions.error ? 'Belum dapat dimuat' : terakhir ? tanggalPendekWib(terakhir) : 'Belum ada kunjungan'}</strong></div></div>
                </div>
              </div>
              <section className="dt-bagian">
                <h3 className="dt-bagian-judul"><Info aria-hidden="true" />Informasi Tamu</h3>
                <dl className="dt-info-grid">
                  <div><dt>Nama Lengkap</dt><dd>{detail.full_name.toUpperCase()}</dd></div>
                  <div><dt>No. HP / WhatsApp</dt><dd><button type="button" className="dt-telepon-inline" disabled={readOnly || !whatsAppReservationRecipient(detail.phone)} onClick={() => openWhatsApp(detail.phone)} aria-label={`Kirim WhatsApp ke ${detail.full_name}`} title="Buka WhatsApp"><IkonWhatsApp className="size-[17px]" />{detail.phone}</button></dd></div>
                  <div><dt>Tercatat Sejak</dt><dd>{tanggalPendekWib(detail.created_at)}</dd></div>
                  <div><dt>Pembaruan Terakhir</dt><dd>{tanggalPendekWib(detail.updated_at)}</dd></div>
                  <div><dt>Email</dt><dd>{detail.email ? <a href={`mailto:${detail.email}`} className="underline underline-offset-2">{detail.email}</a> : 'Belum dicatat'}</dd></div>
                  <div><dt>Alamat</dt><dd>{detail.address || '—'}</dd></div>
                  <div><dt>Catatan Terakhir</dt><dd>{notes.error ? 'Belum dapat dimuat' : catatanTerakhir}</dd></div>
                  <div><dt>Catatan Perhatian</dt><dd>{notes.error ? 'Belum dapat dimuat' : peringatanTerbaru?.body ?? 'Belum dicatat'}</dd></div>
                </dl>
              </section>
              <section className="dt-bagian">
                <h3 className="dt-bagian-judul"><Layers aria-hidden="true" />Preferensi &amp; Riwayat Umum</h3>
                <div className="dt-pref">
                  <div className="dt-pref-item"><span className="dt-pref-ikon"><BedDouble aria-hidden="true" /></span><div><p>Tipe Favorit</p><strong>{transactions.error ? 'Belum dapat dimuat' : tipeFavorit === '—' ? 'Belum ada kunjungan' : tipeFavorit}</strong></div></div>
                  <div className="dt-pref-item"><span className="dt-pref-ikon"><Layers aria-hidden="true" /></span><div><p>Paket Favorit</p><strong>{transactions.error ? 'Belum dapat dimuat' : paketFavorit === '—' ? 'Belum ada kunjungan' : paketFavorit}</strong></div></div>
                  <div className="dt-pref-item"><span className="dt-pref-ikon"><Users aria-hidden="true" /></span><div><p>Rata-rata Jumlah Tamu</p><strong>{tamuUmum ? `${tamuUmum} Orang` : 'Belum ada kunjungan'}</strong></div></div>
                  <div className="dt-pref-item"><span className="dt-pref-ikon"><NotebookPen aria-hidden="true" /></span><div><p>Catatan Preferensi</p><strong>{notes.error ? 'Belum dapat dimuat' : catatanPreferensi}</strong></div></div>
                </div>
              </section>
              {noteSavedGuestId === detail.id && <p role="status" className="dt-note-success">Catatan berhasil disimpan dan ditambahkan ke riwayat tamu.</p>}
              <div className="dt-tab-bar" role="tablist" aria-label="Riwayat tamu">
                <button type="button" role="tab" aria-selected={tabDetail === 'kunjungan'} data-aktif={tabDetail === 'kunjungan'} className="dt-tab" onClick={() => setTabDetail('kunjungan')}><Clock aria-hidden="true" />Riwayat Kunjungan ({kunjunganList.length})</button>
                <button type="button" role="tab" aria-selected={tabDetail === 'transaksi'} data-aktif={tabDetail === 'transaksi'} className="dt-tab" onClick={() => setTabDetail('transaksi')}><Layers aria-hidden="true" />Riwayat Transaksi</button>
                <button type="button" role="tab" aria-selected={tabDetail === 'booking'} data-aktif={tabDetail === 'booking'} className="dt-tab" onClick={() => setTabDetail('booking')}><CalendarDays aria-hidden="true" />Riwayat Booking</button>
                {canReadOffers && <button type="button" role="tab" aria-selected={tabDetail === 'penawaran'} data-aktif={tabDetail === 'penawaran'} className="dt-tab" onClick={() => setTabDetail('penawaran')}><CalendarDays aria-hidden="true" />Riwayat Reservasi</button>}
                <button type="button" role="tab" aria-selected={tabDetail === 'catatan'} data-aktif={tabDetail === 'catatan'} className="dt-tab" onClick={() => setTabDetail('catatan')}><NotebookPen aria-hidden="true" />Catatan ({daftarCatatan.length})</button>
                <button type="button" role="tab" aria-selected={tabDetail === 'perubahan'} data-aktif={tabDetail === 'perubahan'} className="dt-tab" onClick={() => setTabDetail('perubahan')}><Clock aria-hidden="true" />Riwayat Perubahan ({history.error ? '—' : daftarPerubahan.length})</button>
              </div>
              {tabDetail === 'perubahan' ? <section className="dt-perubahan" aria-label="Riwayat Perubahan Profil">
                {history.loading ? <p className="dt-kosong">Memuat riwayat perubahan…</p>
                : history.error ? <p role="alert" className="dt-kosong">Riwayat perubahan belum tersedia. Fitur Perbarui dinonaktifkan sampai audit database diaktifkan.</p>
                : daftarPerubahan.length ? <ol className="dt-perubahan-list">{daftarPerubahan.map(row => <li key={row.id}>
                    <div className="dt-perubahan-kepala"><strong>{guestHistoryLabels[row.field_name] ?? row.field_name}</strong><time dateTime={row.changed_at}>{waktuCatatanWib(row.changed_at)}</time></div>
                    <p><span>Sebelum:</span> {row.old_value || '—'}</p>
                    <p><span>Sesudah:</span> {row.new_value || '—'}</p>
                    <small>Diubah oleh: {row.actor_name || 'Sistem'}{row.actor_role ? ` · ${row.actor_role}` : ''}</small>
                  </li>)}</ol> : <p className="dt-kosong">Belum ada perubahan profil sejak histori diaktifkan.</p>}
              </section> : tabDetail === 'penawaran' && canReadOffers ? <OfferHistory key={detail.id} guest={detail.id} /> : tabDetail === 'catatan' ? <>
                {notes.loading && <p role="status" className="dt-kosong">Memuat riwayat catatan…</p>}
                {notes.error && <p role="alert" className="dt-kosong">Riwayat catatan belum dapat dimuat. Coba buka kembali Detail Tamu.</p>}
                {!notes.loading && !notes.error && daftarCatatan.length ? <ul className="dt-catatan-list">{daftarCatatan.map(note => <li key={note.id} className="dt-catatan-item"><p><strong>{guestNoteCategories.find(item => item.id === guestNoteType(note))?.title ?? 'Umum'}:</strong> {note.body}</p><p className="dt-catatan-meta">{pembuatCatatan(note.author_role, note.author_name)} · {note.created_at ? waktuCatatanWib(note.created_at) : 'Waktu tidak diketahui'}</p></li>)}</ul> : !notes.loading && !notes.error && <p className="dt-kosong">Belum ada catatan tamu</p>}
              </> : <>
                {transactions.loading && <p role="status" className="dt-kosong">Memuat {tipeRiwayat === 'booking' ? 'riwayat booking' : tipeRiwayat === 'transaksi' ? 'riwayat transaksi' : 'riwayat kunjungan'}…</p>}
                {transactions.error && <p role="alert" className="dt-kosong">{guestHistoryLoadError(tipeRiwayat)}</p>}
                {!transactions.loading && !transactions.error && barisRiwayat.length ? <div className="dt-tabel-wrap"><table className="dt-tabel">
                  <colgroup><col className="w-[3%]" /><col className="w-[10%]" /><col className="w-[15%]" /><col className="w-[6%]" /><col className="w-[9%]" /><col className="w-[10%]" /><col className="w-[7%]" /><col className="w-[7%]" /><col className="w-[11%]" /><col className="w-[17%]" /><col className="w-[5%]" /></colgroup>
                  <thead><tr><th>No.</th><th>{guestHistoryDateHeading(tipeRiwayat)}</th><th>No. Transaksi</th><th>Kamar</th><th>Tipe</th><th>Paket</th><th>{guestHistoryInHeading(tipeRiwayat)}</th><th>{guestHistoryOutHeading(tipeRiwayat)}</th><th>Total</th><th>Status</th><th aria-label="Detail transaksi" /></tr></thead>
                  <tbody>{barisRiwayat.map((tr, index) => <tr key={tr.id}>
                    <td className="dt-nomor">{index + 1}</td>
                    <td>{guestHistoryDate(tipeRiwayat, tr) ? tanggalPendekWib(guestHistoryDate(tipeRiwayat, tr) as string) : '—'}</td>
                    <td className="dt-mono">{tr.transaction_number}</td>
                    <td><span className="dt-kamar-pill">{nomorKamar(tr.room_id)}</span></td>
                    <td>{tipeKamar(tr.room_id)}</td>
                    <td>{namaPaket(tr.package_id)}</td>
                    <td>{guestHistoryInAt(tipeRiwayat, tr) ? jamWib(guestHistoryInAt(tipeRiwayat, tr) as string) : '—'}</td>
                    <td>{guestHistoryOutAt(tipeRiwayat, tr) ? jamWib(guestHistoryOutAt(tipeRiwayat, tr) as string) : '—'}</td>
                    <td>{rupiah(tr.price_snapshot ?? tr.base_price_snapshot ?? 0)}</td>
                    <td><span className="dt-status" data-state={tr.status}>{tr.status === 'check_out' && <CircleCheck aria-hidden="true" />}{statusTransaksi[tr.status] ?? tr.status}</span></td>
                    <td><button type="button" className="dt-struk" aria-label={`Detail transaksi ${tr.transaction_number}`} onClick={() => setDetailTransactionId(tr.id)}><ReceiptText aria-hidden="true" /></button></td>
                  </tr>)}</tbody>
                </table></div> : !transactions.loading && !transactions.error && <p className="dt-kosong">{guestHistoryEmptyText(tipeRiwayat)}</p>}
              </>}
              <footer className="dt-footer">
                {!readOnly && <>
                  <Button type="button" className="dt-tombol" onClick={() => edit(detail, true)}><NotebookPen className="size-4" />Tambah Catatan</Button>
                  <Button type="button" className="dt-tombol" disabled={saving || history.loading || !!history.error} onClick={() => edit(detail)} title={history.error ? 'Audit belum aktif: Perbarui dinonaktifkan untuk mencegah perubahan tanpa histori' : 'Edit nama, alamat, atau WhatsApp dan simpan histori'}>
                    <PenLine className="size-4" />Perbarui
                  </Button>
                </>}
                <Button type="button" className="dt-tutup" onClick={tutup}>Tutup</Button>
              </footer>
            </>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {detailTransactionId && access.canView && <DetailTransaksi transactionId={detailTransactionId} mode={access.transactionMode} onClose={() => setDetailTransactionId(null)} />}
    </Kerangka>
  );
}
