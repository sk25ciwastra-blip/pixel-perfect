import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { Kerangka } from '@/components/kerangka';
import { SubPengaturan } from '@/components/pengaturan-sub';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { changeOwnPassword } from '@/lib/own-password';
import { meta } from '@/lib/meta';
import { usePeran } from '@/lib/peran';
import { rpc } from '@/lib/data-live';

export const Route = createFileRoute('/pengaturan-keamanan')({
  head: () => meta('Keamanan Akun', 'Ganti password akun sendiri di Baturaden 25 Homestay.'),
  component: KeamananAkun,
});

const inputClass = 'mt-1.5 h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm text-foreground outline-none focus-visible:border-gold focus-visible:ring-2 focus-visible:ring-gold/30';

function KeamananAkun() {
  const { peran, masuk, posisiKode } = usePeran();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await changeOwnPassword(supabase.auth, {
        currentPassword, newPassword, confirmPassword,
      });
      setNotice(result);
      // Jangan mempertahankan password lama setelah percobaan verifikasi.
      setCurrentPassword('');
      if (result.ok) {
        setNewPassword('');
        setConfirmPassword('');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Kerangka judul="Pengaturan" keterangan="Keamanan akun pribadi Baturaden 25 Homestay.">
      <SubPengaturan>
        <section className="panel-mewah mx-auto max-w-2xl p-5 sm:p-7" aria-labelledby="judul-keamanan">
          <div className="mb-5 flex items-start gap-3">
            <span className="ikon-bulat flex size-11 shrink-0 items-center justify-center text-gold">
              <KeyRound size={22} aria-hidden="true" />
            </span>
            <div>
              <h1 id="judul-keamanan" className="font-serif text-xl font-bold">Ubah Password</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Hanya password akun yang sedang Anda gunakan yang dapat diubah.
              </p>
            </div>
          </div>

          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <label htmlFor="password-saat-ini" className="block text-sm font-semibold">
              Password saat ini
              <input
                id="password-saat-ini"
                name="current-password"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                disabled={busy}
                onChange={(event) => setCurrentPassword(event.target.value)}
                className={inputClass}
              />
            </label>
            <label htmlFor="password-baru" className="block text-sm font-semibold">
              Password baru
              <input
                id="password-baru"
                name="new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={newPassword}
                disabled={busy}
                onChange={(event) => setNewPassword(event.target.value)}
                className={inputClass}
              />
            </label>
            <label htmlFor="konfirmasi-password" className="block text-sm font-semibold">
              Konfirmasi password baru
              <input
                id="konfirmasi-password"
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                disabled={busy}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className={inputClass}
              />
            </label>

            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />
              Gunakan minimal 8 karakter. Password saat ini diverifikasi terlebih dahulu.
              Jangan memberikan password kepada Owner maupun karyawan lain.
            </p>
            {notice && (
              <p role={notice.ok ? 'status' : 'alert'}
                className="rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
                {notice.message}
              </p>
            )}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Memverifikasi…' : 'Simpan Password Baru'}
            </Button>
          </form>
        </section>
        {masuk && peran === 'owner' && posisiKode === 'owner' && <OwnerCheckoutPinSettings />}
      </SubPengaturan>
    </Kerangka>
  );
}

function OwnerCheckoutPinSettings() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let live = true;
    void rpc('owner_checkout_pin_status', {}).then(({ data, error }) => {
      if (!live) return;
      if (error || typeof data?.configured !== 'boolean') setNotice('Fitur PIN Owner belum diaktifkan.');
      else setConfigured(data.configured);
    }).catch(() => { if (live) setNotice('Status PIN belum dapat dimuat.'); });
    return () => { live = false; };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || configured === null) return;
    if (!/^\d{6}$/.test(next) || next !== confirm) { setNotice('PIN baru harus enam digit dan konfirmasinya sama.'); return; }
    setBusy(true); setNotice('');
    try {
      const { data, error } = await rpc('owner_checkout_pin_set', { _current_pin: configured ? current : null, _new_pin: next });
      if (!error && data?.ok === true) { setConfigured(true); setNext(''); setConfirm(''); setNotice('PIN Owner berhasil disimpan.'); }
      else {
        const messages: Record<string, string> = { PIN_INVALID: 'PIN saat ini salah.', PIN_LOCKED: 'PIN terkunci 15 menit.', PIN_WEAK: 'Hindari PIN berulang atau urutan angka umum.', PIN_ALREADY_SET: 'PIN sudah dibuat. Muat ulang halaman.' };
        setNotice(messages[data?.code] ?? 'PIN belum dapat disimpan.');
      }
    } catch { setNotice('Penyimpanan PIN belum dapat dipastikan. Muat ulang halaman.'); }
    finally { setCurrent(''); setBusy(false); }
  }
  function digits(value: string) { return value.replace(/[^0-9]/g, '').slice(0,6); }
  return <section className="panel-mewah mx-auto mt-5 max-w-2xl p-5 sm:p-7" aria-labelledby="owner-pin-title">
    <div className="mb-5 flex items-start gap-3"><span className="ikon-bulat flex size-11 shrink-0 items-center justify-center text-gold"><ShieldCheck size={22}/></span>
      <div><h2 id="owner-pin-title" className="font-serif text-xl font-bold">PIN Owner</h2><p className="mt-1 text-sm text-muted-foreground">Khusus persetujuan Check-out tanpa tagihan Overtime tambahan. PIN tidak dapat ditampilkan kembali.</p></div>
    </div>
    {configured !== null && <form onSubmit={event => void submit(event)} className="space-y-4">
      {configured && <label className="block text-sm font-semibold">PIN saat ini<input className={inputClass} type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required disabled={busy} value={current} onChange={e => setCurrent(digits(e.target.value))}/></label>}
      <label className="block text-sm font-semibold">PIN baru<input className={inputClass} type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required disabled={busy} value={next} onChange={e => setNext(digits(e.target.value))}/></label>
      <label className="block text-sm font-semibold">Konfirmasi PIN baru<input className={inputClass} type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required disabled={busy} value={confirm} onChange={e => setConfirm(digits(e.target.value))}/></label>
      <p className="text-xs text-muted-foreground">Enam digit, tanpa PIN bawaan. Lima percobaan salah mengunci PIN selama 15 menit. Simpan PIN di tempat aman.</p>
      <Button className="w-full" disabled={busy} type="submit">{busy ? 'Memverifikasi…' : configured ? 'Ubah PIN Owner' : 'Buat PIN Owner'}</Button>
    </form>}
    {notice && <p role="status" className="mt-3 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">{notice}</p>}
  </section>;
}
