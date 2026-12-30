import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ActionResultDialog, type ActionResultState } from '@/components/action-result-dialog';
import { Kerangka } from '@/components/kerangka';
import { SubPengaturan } from '@/components/pengaturan-sub';
import { Button } from '@/components/ui/button';
import { usePeran } from '@/lib/peran';
import { supabase } from '@/integrations/supabase/client';
import { rpc } from '@/lib/data-live';
import {
  WHATSAPP_TEMPLATE_FIELDS, validateWhatsAppTemplate,
  type WhatsAppTemplateKind,
} from '@/lib/whatsapp-template-core';
import { meta } from '@/lib/meta';
import { OWNER_APPROVED_QUOTE_TEMPLATE } from '@/lib/whatsapp-template-approved';
import { OWNER_APPROVED_BOOKING_CONFIRMATION, OWNER_APPROVED_PAYMENT_CONFIRMATION } from '@/lib/whatsapp-template-confirmations-approved';
import { OWNER_APPROVED_BOOKING_30_MIN_REMINDER, OWNER_APPROVED_STAY_END_REMINDER } from '@/lib/whatsapp-template-reminders-approved';
import { OWNER_REVISED_UNPAID_RESERVATION_DRAFT } from '@/lib/whatsapp-template-reservation-draft';
import { OWNER_OVERTIME_NOTIFICATION_DRAFT } from '@/lib/whatsapp-template-overtime-draft';
import { SMART_BOOKING, SMART_GRACE, SMART_OVERTIME, SMART_THANK_YOU } from '@/lib/whatsapp-smart-templates';

export const Route = createFileRoute('/pengaturan-template-whatsapp')({
  head: () => meta('Template WhatsApp', 'Pengaturan template pesan khusus Owner Baturaden 25 Homestay.'),
  component: PengaturanTemplateWhatsApp,
});

type Version = {
  id: string; kind: WhatsAppTemplateKind; revision: number; body: string;
  status: string; created_at: string;
};
const kinds: { key: WhatsAppTemplateKind; title: string; description: string }[] = [
  { key: 'PENAWARAN_RESERVASI', title: 'Konfirmasi Reservasi', description: 'Rincian permintaan sebelum pembayaran: belum ada TRX, kamar belum terkunci, dan belum menjadi Booking resmi.' },
  { key: 'KONFIRMASI_BOOKING', title: 'Konfirmasi Booking', description: 'Setelah Booking berhasil, Cetak Struk dan Unduh PDF, tombol Selesai membuka draf WhatsApp.' },
  { key: 'PENGINGAT_WAKTU_HABIS', title: 'Pengingat Waktu Habis', description: 'Tampil ketika batas Check-out tiba; sampaikan toleransi 15 menit, tanpa otomatis menagih overtime.' },
  { key: 'PEMBERITAHUAN_OVERTIME', title: 'Pemberitahuan Overtime', description: 'Setelah toleransi 15 menit, hubungi admin untuk konfirmasi tarif overtime yang berlaku atau perpanjangan. Tidak membuat charge otomatis.' },
  { key: 'UCAPAN_TERIMA_KASIH', title: 'Ucapan Terima Kasih', description: 'Draf otomatis setelah Check-out berhasil. Pengiriman tetap manual.' },
];
const initialApprovedDraft: Record<WhatsAppTemplateKind, string> = {
  PENAWARAN_RESERVASI: OWNER_APPROVED_QUOTE_TEMPLATE,
  KONFIRMASI_BOOKING: OWNER_APPROVED_BOOKING_CONFIRMATION,
  // Legacy kind is intentionally not in the official selection.
  KONFIRMASI_PEMBAYARAN: OWNER_APPROVED_PAYMENT_CONFIRMATION,
  PENGINGAT_BOOKING_30_MENIT: OWNER_APPROVED_BOOKING_30_MIN_REMINDER,
  PENGINGAT_WAKTU_HABIS: OWNER_APPROVED_STAY_END_REMINDER,
  PEMBERITAHUAN_OVERTIME: OWNER_OVERTIME_NOTIFICATION_DRAFT,
  UCAPAN_TERIMA_KASIH: SMART_THANK_YOU,
};
const smartDrafts: Partial<Record<WhatsAppTemplateKind,string>> = {KONFIRMASI_BOOKING:SMART_BOOKING,PENGINGAT_WAKTU_HABIS:SMART_GRACE,PEMBERITAHUAN_OVERTIME:SMART_OVERTIME,UCAPAN_TERIMA_KASIH:SMART_THANK_YOU};
const formatDate = (value: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) + ' WIB';

function PengaturanTemplateWhatsApp() {
  const { siap, masuk, posisiKode, training } = usePeran();
  const owner = siap && masuk && posisiKode === 'owner' && !training.is_training;
  const [kind, setKind] = useState<WhatsAppTemplateKind>('PENAWARAN_RESERVASI');
  const [versions, setVersions] = useState<Version[]>([]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [backendReady, setBackendReady] = useState(false);
  const [error, setError] = useState('');
  const [actionResult, setActionResult] = useState<ActionResultState | null>(null);
  const readGeneration = useRef(0);

  async function reload(selectedKind: WhatsAppTemplateKind) {
    if (!owner) return false;
    const request = ++readGeneration.current;
    setLoading(true); setError(''); setBackendReady(false);
    try {
      if (selectedKind === 'PEMBERITAHUAN_OVERTIME' || selectedKind === 'UCAPAN_TERIMA_KASIH') {
        // The Cloud's existing reminder RPC cannot read this kind yet.
        // Gate editing through its real authorization/allowlist, not a
        // frontend flag or an optimistic empty list from the table.
        const { error: capabilityError } = await rpc(
          'read_active_whatsapp_reminder_template', { _kind: selectedKind },
        );
        if (request !== readGeneration.current) return false;
        if (capabilityError) {
          setVersions([]);
          setBody(smartDrafts[selectedKind] ?? OWNER_OVERTIME_NOTIFICATION_DRAFT);
          setError('Jenis template ini belum aktif di Cloud. Teks hanya pratinjau dan tidak dapat disimpan hingga backend resmi disetujui.');
          return false;
        }
      }
      const { data, error: readError } = await supabase.from('whatsapp_template_versions')
        .select('id,kind,revision,body,status,created_at')
        .eq('kind', selectedKind).order('revision', { ascending: false });
      if (readError) throw readError;
      if (request !== readGeneration.current) return false;
      const list = (data ?? []) as Version[];
      setVersions(list);
      setBody(list.find(item => item.status === 'ACTIVE')?.body ?? initialApprovedDraft[selectedKind]);
      setBackendReady(true);
      return true;
    } catch {
      if (request !== readGeneration.current) return false;
      setVersions([]); setBody('');
      setError('Template WhatsApp gagal dimuat atau akses ditolak. Tidak ada data yang diubah.');
      return false;
    } finally { if (request === readGeneration.current) setLoading(false); }
  }

  useEffect(() => {
    if (owner) void reload(kind);
    else { ++readGeneration.current; setVersions([]); setBody(''); setBackendReady(false); }
  }, [owner, kind]);
  const validation = validateWhatsAppTemplate(kind, body);
  const active = versions.find(item => item.status === 'ACTIVE');
  const unchanged = body === (active?.body ?? '');
  const draftSuggestion = backendReady && !active && Boolean(initialApprovedDraft[kind]);
  const selectedTemplate = kinds.find(item => item.key === kind)!;

  async function save() {
    if (!owner || !backendReady || busy || unchanged || validation.length) return;
    setBusy(true); setError(''); setActionResult(null);
    // Keep the exact kind/title tied to the submit action even if UI state changes.
    const savingKind = kind;
    const savingTitle = selectedTemplate.title;
    let writeAcknowledged = false;
    try {
      const reminderKind = savingKind === 'PENGINGAT_BOOKING_30_MENIT' || savingKind === 'PENGINGAT_WAKTU_HABIS' || savingKind === 'PEMBERITAHUAN_OVERTIME' || savingKind === 'UCAPAN_TERIMA_KASIH';
      const { error: saveError } = await rpc(
        reminderKind ? 'owner_save_whatsapp_reminder_template' : 'owner_save_whatsapp_template',
        { _kind: savingKind, _body: body },
      );
      if (saveError) throw saveError;
      writeAcknowledged = true;
      const refreshed = await reload(savingKind);
      if (refreshed) {
        setActionResult({
          kind: 'success',
          title: `Template ${savingTitle} berhasil disimpan`,
          description: 'Versi aktif berhasil disimpan melalui sistem dan daftar versi terbaru berhasil dimuat ulang. Pengiriman WhatsApp tetap dilakukan secara manual.',
        });
      } else {
        setActionResult({
          kind: 'error',
          title: `Periksa status Template ${savingTitle}`,
          description: 'Penyimpanan sudah diterima sistem, tetapi daftar versi aktif belum berhasil diperiksa. Muat ulang dan verifikasi versi sebelum menggunakan atau menyimpan lagi.',
        });
      }
    } catch {
      const detail = writeAcknowledged
        ? 'Penyimpanan sudah diterima sistem, tetapi hasil terbaru belum dapat diperiksa. Muat ulang dan periksa versi sebelum mencoba lagi.'
        : 'Hasil penyimpanan belum dapat dipastikan. Periksa izin Owner, status backend, dan versi aktif sebelum mencoba kembali.';
      setError(detail);
      setActionResult({
        kind: 'error',
        title: `Periksa penyimpanan Template ${savingTitle}`,
        description: detail,
      });
    } finally { setBusy(false); }
  }

  return <Kerangka judul="Template WhatsApp" keterangan="Atur pesan resmi per fitur. Hanya Owner yang boleh mengubah.">
    <SubPengaturan>
      {!siap ? <p className="panel-mewah p-5">Memeriksa akses…</p>
        : !owner ? <p className="panel-mewah p-5">Halaman ini khusus Owner.</p>
        : <div className="space-y-5">
          <section className="panel-mewah p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl">5 Template WhatsApp Resmi</h2>
                <p className="mt-1 text-sm text-muted-foreground">Konfirmasi Reservasi, Booking, toleransi, overtime, dan ucapan terima kasih. Pengiriman tetap manual.</p>
              </div>
              <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-semibold text-gold-light">Khusus Owner</span>
            </div>
            <div role="group" aria-label="Pilih template WhatsApp resmi" className="mt-3 flex flex-wrap gap-2">
              {kinds.map(item => <Button key={item.key} type="button" variant={kind === item.key ? 'default' : 'outline'}
                aria-pressed={kind === item.key} disabled={busy} onClick={() => { if (kind === item.key) return; ++readGeneration.current; setBackendReady(false); setKind(item.key); }}>{item.title}</Button>)}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-gold/25 bg-background/40 px-3 py-2.5">
              <span className="text-sm font-semibold">{selectedTemplate.title}</span>
              <span role="status" className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${backendReady && active ? 'border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300' : 'border-gold/30 bg-gold/10 text-muted-foreground'}`}>
                {loading ? 'Memeriksa versi…' : (kind === 'PEMBERITAHUAN_OVERTIME' || kind === 'UCAPAN_TERIMA_KASIH') && !backendReady ? 'MENUNGGU BACKEND' : !backendReady ? 'Belum terverifikasi' : active ? `AKTIF · Versi ${active.revision}` : 'BELUM AKTIF'}
              </span>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{selectedTemplate.description}</p>
          </section>
          <section className="panel-mewah space-y-3 p-5">
            <h2 className="font-serif text-xl">Isi Pesan</h2>
            {draftSuggestion && <p role="status" className="rounded-lg border border-gold/30 p-3 text-sm">Teks contoh telah disiapkan, tetapi belum menjadi versi ACTIVE. Owner harus meninjau dan menyimpannya melalui proses resmi.</p>}
            {kind === 'PENAWARAN_RESERVASI' && <div className="rounded-lg border border-gold/30 bg-background/40 p-3">
              <p className="mb-2 text-sm">Draf revisi Konfirmasi Reservasi mengikuti rincian permintaan sebelum pembayaran. Versi ACTIVE lama tidak akan berubah sampai Owner memilih draf dan menyimpannya.</p>
              <Button type="button" size="sm" variant="outline"
                disabled={!backendReady || busy || loading || body === OWNER_REVISED_UNPAID_RESERVATION_DRAFT}
                onClick={() => setBody(OWNER_REVISED_UNPAID_RESERVATION_DRAFT)}>
                Gunakan Draf Revisi (Belum Disimpan)
              </Button>
            </div>}
            {smartDrafts[kind] && <div className="rounded-lg border border-gold/30 p-3 text-sm"><p className="mb-2">Draf Smart WhatsApp yang disetujui Owner. Versi aktif lama tetap berlaku sampai disimpan melalui sistem resmi.</p><Button type="button" variant="outline" size="sm" disabled={!backendReady || busy || loading || body === smartDrafts[kind]} onClick={() => setBody(smartDrafts[kind]!)}>Gunakan Draf Smart WhatsApp</Button></div>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {loading ? <p>Memuat template…</p> : <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="wa-template-body" className="text-sm font-medium">Teks WhatsApp</label>
                <span className="text-xs text-muted-foreground">{body.length.toLocaleString('id-ID')} / 4.000 karakter</span>
              </div>
              <textarea id="wa-template-body" className="min-h-60 w-full rounded-lg border border-input bg-background p-3 text-sm"
                value={body} onChange={event => setBody(event.target.value)}
                maxLength={4000} disabled={!backendReady || busy} />
              <p className="text-xs text-muted-foreground">Variabel yang diizinkan:</p>
              <div className="flex flex-wrap gap-2">
                {WHATSAPP_TEMPLATE_FIELDS[kind].map(token =>
                  <code key={token} className="rounded bg-secondary px-2 py-1 text-xs">[{token}]</code>)}
              </div>
              {backendReady && validation.length > 0 && body.trim() && <p role="alert" className="text-sm text-destructive">{validation.join(' ')}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={!backendReady || busy || unchanged || validation.length > 0}
                  onClick={() => void save()}>{busy ? 'Menyimpan…' : 'Simpan Versi Baru'}</Button>
                <Button type="button" variant="outline" disabled={busy || loading} onClick={() => void reload(kind)}>Muat Ulang</Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Mengubah template tidak mengirim WhatsApp, mengunci kamar, membuat Booking, ataupun menagih overtime. Pesan baru diterapkan setelah Owner menyimpan versi aktif.
              </p>
            </>}
          </section>
          <section className="panel-mewah p-5">
            <h2 className="font-serif text-xl">Riwayat Versi</h2>
            {loading ? <p className="mt-2 text-sm text-muted-foreground">Memuat riwayat versi…</p>
              : !backendReady ? <p className="mt-2 text-sm text-muted-foreground">Riwayat belum dapat diverifikasi. Muat ulang ketika koneksi tersedia.</p>
              : !versions.length ? <p className="mt-2 text-sm text-muted-foreground">Belum ada versi tersimpan. Draf belum aktif untuk petugas.</p>
              : <ul className="mt-3 space-y-2 text-sm">
                {versions.map(version => <li key={version.id} className="rounded-lg bg-secondary p-3">
                  Versi {version.revision} · {version.status === 'ACTIVE' ? 'Aktif' : 'Riwayat'}
                  {' · '}{formatDate(version.created_at)}
                </li>)}
              </ul>}
          </section>
        </div>}
      <ActionResultDialog result={actionResult} onClose={() => setActionResult(null)} />
    </SubPengaturan>
  </Kerangka>;
}
