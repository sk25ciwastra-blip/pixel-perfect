import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { meta } from '@/lib/meta';
import { safePasswordUpdateError } from '@/lib/own-password';
import { hasRecoveryCallback, hasRecoveryLinkError, validateRecoveryPassword } from '@/lib/password-recovery';

export const Route = createFileRoute('/reset-password')({
  head: () => meta('Atur Ulang Kata Sandi', 'Perbarui kata sandi akun Baturaden 25 Homestay.'),
  component: ResetPassword,
});

type Stage = 'checking' | 'ready' | 'invalid' | 'success';
function ResetPassword() {
  const [stage, setStage] = useState<Stage>('checking');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    let recoveryEvent = false;
    const url = { search: window.location.search, hash: window.location.hash };
    const expected = hasRecoveryCallback(url);
    const invalidUrl = hasRecoveryLinkError(url);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (alive && !invalidUrl && event === 'PASSWORD_RECOVERY' && session?.user) {
        recoveryEvent = true;
        setStage('ready');
        setMessage('');
      }
    });
    if (invalidUrl) {
      setStage('invalid');
      setMessage('Tautan tidak berlaku atau sudah kedaluwarsa. Minta tautan baru dari halaman login.');
    } else {
      void (async () => {
        try {
          // Waits for Supabase to process the hash / PKCE code, when present.
          const { data: { user }, error } = await supabase.auth.getUser();
          if (!alive) return;
          if (error || !user || !(expected || recoveryEvent)) {
            setStage('invalid');
            setMessage('Tautan belum terverifikasi atau sesi sudah berakhir. Minta tautan baru.');
          } else {
            setStage('ready');
          }
        } catch {
          if (!alive) return;
          setStage('invalid');
          setMessage('Tidak dapat memverifikasi tautan. Periksa koneksi lalu minta tautan baru.');
        }
      })();
    }
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stage !== 'ready' || busy) return;
    const invalid = validateRecoveryPassword(password, confirmation);
    if (invalid) { setMessage(invalid); return; }
    setBusy(true);
    setMessage('');
    try {
      const { data: { user }, error: verificationError } = await supabase.auth.getUser();
      if (verificationError || !user) {
        setStage('invalid');
        setMessage('Sesi pemulihan sudah berakhir. Minta tautan baru.');
        return;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) { setMessage(safePasswordUpdateError(error)); return; }
      setPassword('');
      setConfirmation('');
      setStage('success');
      setMessage('Password berhasil diperbarui. Silakan masuk menggunakan password baru.');
      try { await supabase.auth.signOut(); } catch { /* password update already succeeded */ }
    } catch {
      setMessage('Tidak dapat terhubung ke layanan akun. Coba kembali.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8 text-foreground">
    <section className="w-full max-w-md rounded-3xl border border-gold/50 bg-card p-6 shadow-xl sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-gold/10 text-gold"><KeyRound aria-hidden="true" /></span>
        <div><h1 className="text-xl font-bold">Atur ulang password</h1><p className="text-sm text-muted-foreground">Baturaden 25 Homestay · Manajemen</p></div>
      </div>
      {stage === 'checking' && <p role="status">Memverifikasi tautan pemulihan akun…</p>}
      {stage === 'invalid' && <div className="space-y-4"><p role="alert" className="rounded-lg border p-3 text-sm">{message}</p><Link to="/auth" className="font-semibold text-gold underline">Kembali ke login dan pilih Lupa password</Link></div>}
      {stage === 'success' && <div className="space-y-4"><p role="status" className="rounded-lg border border-gold/30 p-3">{message}</p><Link to="/auth" className="font-semibold text-gold underline">Masuk dengan password baru</Link></div>}
      {stage === 'ready' && <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <p className="text-sm text-muted-foreground">Tautan terverifikasi. Masukkan password baru untuk akun Anda sendiri.</p>
        <label className="block text-sm font-semibold">Password baru
          <span className="relative mt-2 block">
            <input required minLength={8} autoComplete="new-password" type={show ? 'text' : 'password'} value={password} disabled={busy} onChange={event => setPassword(event.target.value)} className="h-12 w-full rounded-xl border border-input bg-background px-3 pr-12" />
            <button type="button" aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'} onClick={() => setShow(value => !value)} className="absolute right-3 top-3 text-gold">{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
          </span>
        </label>
        <label className="block text-sm font-semibold">Konfirmasi password baru
          <input required minLength={8} autoComplete="new-password" type="password" value={confirmation} disabled={busy} onChange={event => setConfirmation(event.target.value)} className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-3" />
        </label>
        <p className="text-xs text-muted-foreground">Minimal 8 karakter. Jangan bagikan password kepada siapa pun.</p>
        {message && <p role="alert" className="rounded-lg border p-3 text-sm">{message}</p>}
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'Menyimpan…' : 'Simpan Password Baru'}</Button>
      </form>}
    </section>
  </main>;
}
