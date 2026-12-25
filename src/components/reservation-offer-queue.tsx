import '@/components/check-in-reference.css';
import { useEffect, useRef, useState } from 'react';
import { CheckCheck, ChevronRight, Copy, CreditCard, Download, FileText, Image as ImageIcon, MessageCircle, XCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { rupiah } from '@/lib/data-contoh';
import { supabase } from '@/integrations/supabase/client';
import { offerQueryKey, offerStatus, offerWib, readOffer, readOffers, type Offer, type OfferDetail } from '@/lib/reservation-offers';
import { makeReservationCardJpg, reservationCardFilename } from '@/lib/reservation-card';
import { ReservationWhatsAppMessage } from '@/components/reservation-whatsapp-message';
import { whatsAppReservationRecipient, whatsAppReservationWebUrl, openWhatsApp } from '@/lib/whatsapp';

function Slot({ offer }: { offer: Offer }) {
  return <span>{offerWib.format(new Date(offer.scheduled_check_in))} – {offerWib.format(new Date(offer.scheduled_check_out))} WIB</span>;
}

function PageActions({ page, count, setPage }: { page: number; count: number; setPage: (page: number) => void }) {
  if (!page && count <= 15) return null;
  return <div className="flex gap-2">
    <Button type="button" size="sm" variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
    <Button type="button" size="sm" variant="outline" disabled={(page + 1) * 15 >= count} onClick={() => setPage(page + 1)}>Berikutnya</Button>
  </div>;
}

export function OfferHistory({ guest }: { guest: string }) {
  const [page, setPage] = useState(0);
  const history = useQuery({ queryKey: [...offerQueryKey, guest, page], queryFn: () => readOffers(page, guest) });
  if (history.isPending) return <p role="status">Memuat riwayat reservasi…</p>;
  if (history.isError) return <p role="alert">Riwayat reservasi gagal dimuat.</p>;
  return <div className="space-y-3 py-3 text-sm">
    <p>{history.data.count} reservasi · {history.data.failed_count ?? 0} gagal karena kamar tidak tersedia</p>
    {!history.data.rows.length && <p>Belum ada riwayat reservasi pada halaman ini.</p>}
    <ul className="divide-y divide-border">
      {history.data.rows.map(item => <li key={item.id} className="space-y-1 py-2">
        <p><strong>{offerStatus[item.status]}</strong> · {offerWib.format(new Date(item.created_at))} WIB</p>
        <p>Kamar {item.room_number} · {item.room_type} · {item.package_name}</p>
        <p><Slot offer={item} /></p>
        {item.reason && <p>{item.reason}</p>}
        {item.transaction_number && <p>Booking {item.transaction_number}</p>}
      </li>)}
    </ul>
    <PageActions page={page} count={history.data.count} setPage={setPage} />
  </div>;
}

export function OfferQueue({ selected, select, owner, conversionAllowed, convert, compact = false }: {
  selected: string | null;
  select: (id: string | null) => void;
  owner: boolean;
  conversionAllowed: boolean;
  convert: (offer: OfferDetail) => void;
  compact?: boolean;
}) {
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const verifyLock = useRef(false);
  const list = useQuery({
    queryKey: [...offerQueryKey, 'queue', page],
    queryFn: () => readOffers(page),
    refetchInterval: 5000,
  });
  useEffect(() => {
    const refresh = () => void client.invalidateQueries({ queryKey: offerQueryKey });
    const channel = supabase.channel('dashboard-reservation-offers')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms' }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [client]);

  async function verifyPayment(id: string) {
    if (!conversionAllowed || verifyLock.current) return;
    verifyLock.current = true;
    setVerifyingId(id);
    try {
      // Refresh the saved reservation before opening the existing verification form.
      // This reads only; no payment, booking, or TRX is created by this action.
      const current = await readOffer(id);
      if (!current || (current.status !== 'DRAFT' && current.status !== 'SENT')) {
        toast.error('Reservasi tidak lagi aktif. Periksa riwayat atau bukti pembayaran sebelum melanjutkan.');
        void client.invalidateQueries({ queryKey: offerQueryKey });
        return;
      }
      setListOpen(false);
      convert(current);
    } catch {
      toast.error('Reservasi belum dapat diperiksa. Coba lagi sebelum mencatat pembayaran.');
      void client.invalidateQueries({ queryKey: offerQueryKey });
    } finally {
      verifyLock.current = false;
      setVerifyingId(null);
    }
  }

  function openList() {
    setPage(0);
    setShowAll(false);
    setListOpen(true);
  }

  const visibleRows = list.isSuccess ? (showAll ? list.data.rows : list.data.rows.slice(0, 5)) : [];
  const detailAction = (item: Offer) => <div className="flex min-w-0 flex-col gap-1.5">
    {conversionAllowed && <Button type="button" size="sm" disabled={verifyingId !== null} className="min-h-9 h-auto whitespace-normal bg-[#155b40] px-2 py-2 text-white hover:bg-[#104a33]" onClick={() => void verifyPayment(item.id)}>{verifyingId === item.id ? 'Memeriksa…' : 'Telah Dibayar'}</Button>}
    <Button type="button" variant="outline" size="sm" disabled={verifyingId !== null} className="min-h-9 h-auto whitespace-normal px-2 py-2" onClick={() => { setListOpen(false); select(item.id); }}>Detail</Button>
  </div>;
  const statusLabel = (item: Offer) => <span className={`inline-block break-words rounded-md border px-2 py-1 text-[11px] font-semibold ${item.status === 'SENT' ? 'border-[#accdb9] bg-[#e9f6ed] text-[#27654c]' : 'border-[#e2c58e] bg-[#fff1d4] text-[#84632c]'}`}>{offerStatus[item.status]}</span>;

  return <>
    <button
      type="button"
      className={`${compact ? "db-compact-reservation " : ""}panel-mewah group relative flex min-w-0 flex-row items-center gap-2.5 overflow-hidden px-3.5 py-4 text-left transition hover:-translate-y-0.5 hover:border-gold/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold`}
      aria-haspopup="dialog"
      aria-label="Buka Antrean Reservasi Menunggu Pembayaran"
      onClick={openList}
    >
      <span aria-hidden="true" className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full bg-gold/[0.07] blur-2xl" />
      <span className="db-reservation-icon grid size-12 shrink-0 place-items-center rounded-xl border border-gold/25 bg-gold/10 text-gold"><FileText className="size-6" strokeWidth={1.5} aria-hidden="true" /></span>
      <span className="db-reservation-text min-w-0 flex-1">
        <span className="db-reservation-title block text-[0.8rem] font-medium leading-tight text-foreground/85">Reservasi Menunggu</span>
        <span className="db-reservation-count mt-1.5 block truncate text-[1.6rem] font-bold leading-none tabular-nums text-foreground">{list.isSuccess ? list.data.count : '—'}</span>
        <span className="db-reservation-caption mt-1.5 block text-[11px] leading-snug text-gold-light">{list.isError ? 'Gagal memuat · klik untuk mencoba lagi' : 'perlu tindak lanjut'}</span>
      </span>
      <ChevronRight aria-hidden="true" className="db-reservation-arrow size-4 shrink-0 text-gold" />
    </button>

    <Dialog open={listOpen && !selected} onOpenChange={open => { if (!open && !verifyLock.current) setListOpen(false); }}>
      <DialogContent hideCloseButton className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.25rem)] max-w-6xl overflow-y-auto rounded-[22px] border border-[#deca9f] bg-[#fffaf0] text-[#2c251b] shadow-[0_22px_60px_rgba(22,17,12,.26)]">
        <div className="rounded-xl bg-[#292119] px-4 py-4 text-[#fff5e5]"><p className="mb-1 text-[10px] font-semibold uppercase tracking-[.16em] text-[#dabc7e]">Baturaden 25 Homestay · Operasional</p><DialogTitle className="font-serif text-xl">Reservasi Menunggu</DialogTitle></div>
        <DialogDescription className="text-[var(--premium-ink)]">Reservasi belum mengunci kamar. Ketersediaan dan pembayaran diperiksa kembali sebelum Booking resmi serta nomor TRX diterbitkan.</DialogDescription>
        {list.isPending && <p role="status" className="py-6 text-sm">Memuat reservasi…</p>}
        {list.isError && <p role="alert" className="py-3 text-sm">Daftar reservasi gagal dimuat. <button type="button" className="font-semibold underline" onClick={() => void list.refetch()}>Coba lagi</button></p>}
        {list.isSuccess && <>
          <p className="text-xs">{list.data.count} reservasi menunggu pembayaran</p>
          {!list.data.rows.length && <p className="rounded-xl border border-[var(--premium-line)] p-5 text-center text-sm">Tidak ada reservasi yang menunggu pembayaran.</p>}
          {list.data.rows.length > 0 && <>
            <div className="space-y-3 lg:hidden" aria-label="Daftar reservasi mobile">
              {visibleRows.map((item, index) => <article key={item.id} className="min-w-0 rounded-xl border border-[#e4d1af] bg-[#fffdf8] p-3 shadow-sm">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="min-w-0"><p className="text-[11px] font-medium text-[#685640]">No. {page * 15 + index + 1} · WA ••••{item.phone_last4}</p><h3 className="mt-1 break-words text-sm font-bold">{item.guest_name}</h3></div>
                  <span className="shrink-0 rounded-lg bg-[#30251b] px-2.5 py-2 text-sm font-bold text-[#f6db9e]">{item.room_number}</span>
                </div>
                <p className="mt-2 break-words text-xs text-[#57483a]">{item.room_type} · {item.package_name}</p>
                <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 rounded-lg bg-[#f7f1e5] p-2 text-xs tabular-nums">
                  <div className="min-w-0"><p className="text-[#685640]">Check-in</p><p className="break-words font-semibold">{offerWib.format(new Date(item.scheduled_check_in))} WIB</p></div>
                  <div className="min-w-0"><p className="text-[#685640]">Check-out</p><p className="break-words font-semibold">{offerWib.format(new Date(item.scheduled_check_out))} WIB</p></div>
                  <div className="min-w-0"><p className="text-[#685640]">Total Tagihan</p><p className="break-words font-bold">{rupiah(item.total)}</p></div>
                  <div className="min-w-0"><p className="text-[#685640]">Minimum DP</p><p className="break-words font-bold">{rupiah(item.minimum_dp)}</p></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">{statusLabel(item)}<span className="text-[11px] text-[#685640]">TRX belum terbit</span></div>
                <div className="mt-3 border-t border-[#e4d1af] pt-3">{detailAction(item)}</div>
              </article>)}
            </div>
            <div className="hidden min-w-0 rounded-xl border border-[var(--premium-line)] lg:block">
              <table className="w-full table-fixed border-collapse text-left text-xs" aria-label="Daftar reservasi menunggu pembayaran">
                <thead className="bg-[#302619] text-[#fff4d5]"><tr>
                  <th scope="col" className="w-[5%] px-2 py-3">No.</th>
                  <th scope="col" className="w-[17%] px-2 py-3">Nama / WA</th>
                  <th scope="col" className="w-[16%] px-2 py-3">Kamar / Tipe</th>
                  <th scope="col" className="w-[22%] px-2 py-3">Jadwal Check-in / Check-out</th>
                  <th scope="col" className="w-[15%] px-2 py-3">Tagihan / DP</th>
                  <th scope="col" className="w-[12%] px-2 py-3">Status</th>
                  <th scope="col" className="w-[13%] px-2 py-3">Aksi</th>
                </tr></thead>
                <tbody className="divide-y divide-[#d8cab1]">
                  {visibleRows.map((item, index) => <tr key={item.id} className="bg-[#fffdf8] text-[#28231c] transition-colors hover:bg-[#f5ebd9]">
                    <td className="px-2 py-3 tabular-nums">{page * 15 + index + 1}</td>
                    <td className="break-words px-2 py-3"><strong>{item.guest_name}</strong><p className="mt-1 text-[#685640] tabular-nums">••••{item.phone_last4}</p></td>
                    <td className="break-words px-2 py-3"><span className="inline-block min-w-8 rounded-md bg-[#30251b] px-2 py-1 text-center font-bold tabular-nums text-[#f6db9e]">{item.room_number}</span><p className="mt-1 text-[#57483a]">{item.room_type} · {item.package_name}</p></td>
                    <td className="break-words px-2 py-3 tabular-nums"><p className="text-[11px] text-[#685640]">Check-in</p><p className="font-medium">{offerWib.format(new Date(item.scheduled_check_in))} WIB</p><p className="mt-1 text-[11px] text-[#685640]">Check-out</p><p className="font-medium">{offerWib.format(new Date(item.scheduled_check_out))} WIB</p></td>
                    <td className="break-words px-2 py-3 tabular-nums"><p className="font-bold">{rupiah(item.total)}</p><p className="mt-1 text-[11px] text-[#685640]">Min. DP</p><p className="font-semibold">{rupiah(item.minimum_dp)}</p></td>
                    <td className="break-words px-2 py-3">{statusLabel(item)}<p className="mt-1 text-[11px] text-[#685640]">TRX belum terbit</p></td>
                    <td className="px-2 py-3">{detailAction(item)}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </>}
          {showAll && <PageActions page={page} count={list.data.count} setPage={setPage} />}
        </>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-[#d8cab1] pt-4">
          <Button type="button" variant="outline" disabled={verifyingId !== null} onClick={() => setListOpen(false)}>Tutup</Button>
          {list.isSuccess && list.data.count > 5 && <Button type="button" disabled={verifyingId !== null} onClick={() => { setShowAll(true); setPage(0); }}>Lihat Semua Reservasi</Button>}
        </div>
      </DialogContent>
    </Dialog>

    {selected && <OfferDialog key={selected} id={selected} owner={owner} canConvert={conversionAllowed} close={() => select(null)} convert={convert} />}
  </>;
}

function OfferDialog({ id, owner, canConvert, close, convert }: {
  id: string; owner: boolean; canConvert: boolean; close: () => void; convert: (offer: OfferDetail) => void;
}) {
  const client = useQueryClient();
  const detail = useQuery({ queryKey: [...offerQueryKey, 'detail', id], queryFn: () => readOffer(id), refetchInterval: 5000 });
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const item = detail.isSuccess ? detail.data : null;
  // Verified in Owner's Edge: recipient-only /send?phone=... opens the intended chat.
  // Longer WhatsApp links with caption/redirects returned ERR_BLOCKED_BY_RESPONSE.
  const webChatUrl = item ? whatsAppReservationWebUrl(item.phone) : undefined;
  const recipient = item ? whatsAppReservationRecipient(item.phone) : undefined;
  const [card, setCard] = useState<{ url: string; error: string } | null>(null);
  const [cardRetry, setCardRetry] = useState(0);
  // One immutable JPG per detail popup. Polling status never changes the image or its QRIS.
  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setCard(null);
    void makeReservationCardJpg(item).then(blob => {
      if (cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      setCard({ url: objectUrl, error: '' });
    }).catch(error => {
      if (!cancelled) setCard({ url: '', error: error instanceof Error ? error.message : 'Kartu reservasi gagal dibuat.' });
    });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
    // The reservation snapshot remains constant within the current detail popup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, cardRetry]);
  async function transition(action: 'sent' | 'cancel') {
    if (busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('transition_reservation_offer', { _id: id, _action: action });
      if (error || !data) throw new Error(error?.message ?? 'Status reservasi belum dapat dikonfirmasi.');
      const result = data as unknown as Offer;
      if (action === 'sent' && result.status === 'SENT') toast.success('Ditandai sudah dikirim oleh petugas.');
      else if (action === 'cancel' && result.status === 'CANCELLED') { toast.success('Reservasi dibatalkan.'); close(); }
      else { toast.error(result.reason ?? 'Reservasi tidak lagi aktif.'); close(); }
      void client.invalidateQueries({ queryKey: offerQueryKey });
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'Gagal memperbarui reservasi.');
    } finally { setBusy(false); }
  }
  async function copyWhatsAppValue(value: string, description: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      toast.success(`${description} berhasil disalin.`);
    } catch {
      toast.error('Penyalinan diblokir browser. Pilih dan salin teks yang ditampilkan secara manual.');
    }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent hideCloseButton onInteractOutside={event => event.preventDefault()} onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.25rem)] max-w-5xl checkin-reference ci-uppercase reservation-detail-reference overflow-y-auto rounded-[22px] border border-[#deca9f] bg-[#fffaf0] text-[#2c251b] shadow-[0_22px_60px_rgba(22,17,12,.26)]">
      <div className="ci-header"><p>OPERASIONAL / RESERVASI</p><div className="ci-header-title"><DialogTitle>Detail Reservasi</DialogTitle></div></div><div className="ci-form">
      <DialogDescription className="text-[var(--premium-ink)]">Permintaan ini belum mengunci kamar. Kirim rincian harga dan instruksi pembayaran melalui WhatsApp sebelum menandai terkirim.</DialogDescription>
      {detail.isPending && <p role="status">Memuat reservasi…</p>}
      {detail.isError && <p role="alert">Detail reservasi gagal dimuat. <button type="button" className="underline" onClick={() => void detail.refetch()}>Coba lagi</button></p>}
      {detail.isSuccess && !item && <p>Reservasi tidak lagi aktif. Lihat Riwayat Reservasi di Detail Tamu.</p>}
      {item && <>
        <div className="ci-grid"><div className="min-w-0 space-y-3"><div className="ci-pane space-y-3 rounded-xl border border-[#e4d1af] bg-[#fffdf8] p-4 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="font-serif text-lg">{item.guest_name}</strong><span className="rounded-full border border-[#dfc48d] bg-[#fff2d5] px-2 py-1 text-[11px] font-semibold">{offerStatus[item.status]}</span></div><p className="text-[#514131]"><span className="mr-2 inline-block rounded-md bg-[#30251b] px-2 py-1 font-bold text-[#f6db9e]">{item.room_number}</span>{item.room_type} · {item.package_name}</p><p className="text-xs text-[#685640]"><Slot offer={item} /></p><div className="border-t border-[#e9d9bb] pt-2"><p className="text-xs text-[#826c50]">Permintaan Tamu</p><p className="whitespace-pre-wrap break-words">{item.guest_request || "—"}</p></div><div className="grid grid-cols-2 gap-2 border-t border-[#e9d9bb] pt-3"><p><span className="block text-xs text-[#826c50]">Total Tagihan</span><strong>{rupiah(item.total)}</strong></p><p><span className="block text-xs text-[#826c50]">Minimum DP</span><strong>{rupiah(item.minimum_dp)}</strong></p></div></div>
        <ReservationWhatsAppMessage offer={item} cardReady={Boolean(card?.url)} /></div>
        <section aria-label="Preview Kartu Reservasi QRIS" className="ci-pane space-y-2">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#6f5738]"><ImageIcon aria-hidden="true" className="size-4" /> Kartu Reservasi & Pembayaran</p>
          {card?.error && <div role="alert" className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
            <p>{card.error} Kartu belum siap dikirim ke tamu.</p>
            <Button type="button" variant="outline" size="sm" className="border-red-400 bg-white text-red-800 hover:bg-red-100" onClick={() => setCardRetry(value => value + 1)}>Coba Buat Ulang Kartu</Button>
          </div>}
          {!card && <p role="status" className="rounded-xl border border-[#e3cda8] bg-[#fffdf8] p-8 text-center text-sm">Membuat kartu reservasi dengan QRIS resmi…</p>}
          {card?.url && <img src={card.url} alt={`Kartu reservasi ${item.guest_name}, kamar ${item.room_number}, QRIS Baturaden 25 Homestay`} className="mx-auto max-h-[38vh] w-auto max-w-full rounded-xl border border-[#d9b573] object-contain shadow-[0_8px_25px_rgba(23,17,8,0.18)]" />}
          <p className="text-xs leading-relaxed text-[#765c3a]">Kartu ini belum menjadi bukti Booking resmi. Data diambil dari reservasi yang tersimpan; pembayaran masih harus diverifikasi.</p>
        </section></div>
        <div className="space-y-2 border-t border-[#e3d0af] pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#6f5738]">Kirim kartu reservasi & QRIS</p>
          <div className="flex flex-wrap gap-2">
            {card?.url && <Button asChild variant="outline" className="min-h-10 border-[#bf933e] bg-[#f3d590] px-4 text-[#332411] hover:bg-[#e9c270] hover:text-[#332411]"><a href={card.url} download={reservationCardFilename(item)}><Download aria-hidden="true" />Unduh Kartu JPG</a></Button>}
            {card?.url && webChatUrl && <Button type="button" variant="outline" className="min-h-10 border-[#188347] bg-[#168844] px-4 text-white hover:border-[#126938] hover:bg-[#126938] hover:text-white" onClick={() => openWhatsApp(item.phone)}><MessageCircle aria-hidden="true" />Buka WhatsApp</Button>}
            {card?.url && webChatUrl && <Button type="button" variant="outline" className="min-h-10 border-[#c0a46b] bg-[#fffdf8] px-4 text-[#4b391d] hover:bg-[#f7edd6]" onClick={() => void copyWhatsAppValue(webChatUrl, 'Link chat WhatsApp')}><Copy aria-hidden="true" />Salin Link Chat</Button>}
            {card?.url && recipient && <Button type="button" variant="outline" className="min-h-10 border-[#c0a46b] bg-[#fffdf8] px-4 text-[#4b391d] hover:bg-[#f7edd6]" onClick={() => void copyWhatsAppValue(recipient, 'Nomor WhatsApp')}><Copy aria-hidden="true" />Salin Nomor</Button>}
            {item.status === 'DRAFT' && <Button type="button" variant="outline" className="min-h-10 border-[#bd8c39] bg-[#e6b75f] px-4 text-[#30200c] hover:bg-[#d6a246] hover:text-[#30200c]" disabled={busy || !card?.url} onClick={() => void transition('sent')}><CheckCheck aria-hidden="true" />Sudah Dikirim</Button>}
          </div>
          {card?.url && !webChatUrl && <p role="alert" className="text-xs text-red-800">Nomor WhatsApp tujuan belum valid. Periksa nomor tamu sebelum mengirim kartu.</p>}
          {card?.url && recipient && <details className="rounded-lg border border-[#e1cb9f] bg-[#fffdf8] p-3 text-xs text-[#6a5031]">
            <summary className="cursor-pointer font-semibold">Jika WhatsApp gagal membuka nomor tujuan</summary>
            <p className="mt-2">Jika tombol hanya membuka beranda WhatsApp, gunakan Salin Nomor untuk mencari chat tamu, atau pilih Salin Link Chat dan tempel di tab baru Edge (Ctrl+T, Ctrl+V, Enter). Setelah chat terbuka, tempel pesan resmi dari bagian template di atas.</p>
            {webChatUrl && <p className="mt-2 break-all select-all font-mono text-[11px] text-[#322715]">{webChatUrl}</p>}
            <p className="mt-2 select-all font-mono text-sm font-semibold text-[#322715]">{recipient}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => void copyWhatsAppValue(recipient, 'Nomor WhatsApp')}><Copy aria-hidden="true" className="mr-1 size-4" />Salin Nomor</Button>
              {webChatUrl && <Button type="button" size="sm" variant="outline" onClick={() => void copyWhatsAppValue(webChatUrl, 'Link chat WhatsApp')}><Copy aria-hidden="true" className="mr-1 size-4" />Salin Link Chat</Button>}
            </div>
            <p className="mt-2 text-[#493721]">Salin isi template resmi pada panel di atas. Lampirkan kartu JPG secara manual.</p>
          </details>}
          <p className="text-xs leading-relaxed text-[#7c6545]"><strong>Urutan kirim:</strong> periksa template resmi, unduh JPG, salin pesan dan nomor tujuan, buka chat tamu di WhatsApp Desktop/Web, tempel pesan, lampirkan JPG, kirim manual, kemudian tandai <strong>Sudah Dikirim</strong>. Tidak ada pesan atau gambar yang terkirim otomatis.</p>
          {(canConvert || owner) && <div className="flex flex-wrap items-center gap-2 border-t border-[#e3d0af] pt-3">
            {canConvert && <Button type="button" variant="outline" className="min-h-10 border-[#54422c] bg-[#30271d] px-4 text-[#f8deb0] hover:bg-[#483521] hover:text-[#fff1d5]" disabled={busy} onClick={() => convert(item)}><CreditCard aria-hidden="true" />Telah Dibayar · Verifikasi</Button>}
            {owner && <Button type="button" variant="outline" className={confirmCancel ? 'min-h-10 border-[#a92e28] bg-[#ac302b] px-4 text-white hover:bg-[#8e251f] hover:text-white' : 'min-h-10 border-[#d9b9ae] bg-[#fff9f4] px-4 text-[#973b2d] hover:bg-[#fce9e4] hover:text-[#872d22]'} disabled={busy} onClick={() => {
              if (confirmCancel) void transition('cancel'); else setConfirmCancel(true);
            }}><XCircle aria-hidden="true" />{confirmCancel ? 'Ya, batalkan reservasi' : 'Batalkan'}</Button>}
          </div>}
        </div>
      </>}
      <div className="flex justify-end border-t border-[#e3d0af] pt-3"><Button type="button" variant="outline" disabled={busy} onClick={close}>Tutup</Button></div></div>
    </DialogContent>
  </Dialog>;
}
