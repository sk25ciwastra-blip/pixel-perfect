import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { configureRememberMeLogin, supabase } from '@/integrations/supabase/client';
import { getRememberMePreference } from '@/lib/remember-me-auth-storage';
import { Button } from '@/components/ui/button';
import { Eye, EyeOff, Mail, Lock, LogIn, Building2, Check } from 'lucide-react';
import { meta } from '@/lib/meta';
// Panorama unggahan sebelumnya dipilih kembali oleh Owner; lokasi belum terverifikasi.
import panorama from '@/assets/panorama-kota-malam.png.asset.json';
import logoBaturaden from '@/assets/logo-baturaden-25.png.asset.json';
import { FooterCopyright } from '@/components/footer-copyright';

export const Route = createFileRoute('/auth')({ head: () => meta('Masuk', 'Masuk ke Baturaden 25 Homestay.'), component: Auth });

function Auth() {
  const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState(''); const [mode, setMode] = useState<'masuk'|'lupa'|'daftar'>('masuk'); const [busy, setBusy] = useState(false); const [lihat, setLihat] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  // Keep server/browser hydration consistent, then restore only the device's
  // remember preference (no username, password or token is read into the form).
  useEffect(() => { setRememberMe(getRememberMePreference()); }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    if (mode === 'lupa') { const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password?flow=recovery` }); setError(error?.message ?? 'Jika alamat terdaftar, tautan pengaturan ulang sudah dikirim.'); }
    else if (mode === 'daftar') { const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } }); setError(error?.message ?? 'Periksa email untuk mengonfirmasi akun. Pemilik perlu memberi akses sebelum Anda dapat masuk.'); }
    else {
      try {
        // Select persistent or tab-only token storage BEFORE Supabase saves
        // the authenticated session; never store the entered password.
        await configureRememberMeLogin(rememberMe);
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) setError('Alamat email atau kata sandi tidak sesuai.');
        else if(data.user){
          const {data:role,error:roleError}=await supabase.from('user_roles').select('role').eq('user_id',data.user.id).maybeSingle();
          if(roleError||role?.role!=='owner'){
            const {data:employee,error:employeeError}=await supabase.from('employees').select('active,deleted_at').eq('user_id',data.user.id).maybeSingle();
            if(roleError||employeeError||role?.role!=='employee'||!employee?.active||employee.deleted_at){await supabase.auth.signOut({scope:'local'});setPassword('');setError('Akun tidak aktif atau akses belum tersedia. Silakan hubungi manajemen.');setBusy(false);return;}
          }
          setPassword(''); await navigate({ to: '/' });
        }
      } catch {
        setError('Sesi login belum dapat disiapkan. Periksa penyimpanan browser lalu coba lagi.');
      }
    }
    setBusy(false);
  }
  const input = 'h-10 w-full rounded-xl border border-gold/70 bg-gradient-to-b from-background/90 to-navy-deep/80 pl-12 pr-4 text-[14px] text-foreground placeholder:text-foreground/70 shadow-[inset_0_2px_6px_color-mix(in_oklch,var(--background)_80%,transparent)] outline-none transition focus:border-gold focus:ring-4 focus:ring-gold/20';
  const lupa = mode === 'lupa';
  return (
    <main className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <img src={panorama.url} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/45 via-transparent to-background/50" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,color-mix(in_oklch,var(--background)_55%,transparent))]" />

      <div className="relative flex min-h-svh flex-col items-center justify-center px-4 py-4">
        <div aria-label="Baturaden 25 Homestay" className="mb-2 text-center">
          <img src={logoBaturaden.url} alt="Baturaden 25 Homestay" width={900} height={287} className="mx-auto block h-auto w-[170px] drop-shadow-[0_4px_14px_color-mix(in_oklch,var(--background)_90%,transparent)]" />
          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="h-px w-6 bg-gold/80" />
            <span className="text-[0.62rem] font-bold tracking-[0.32em] text-gold">MANAJEMEN</span>
            <span className="h-px w-6 bg-gold/80" />
          </div>
        </div>

        <div className="relative w-full max-w-[540px]">
          {/* Bingkai emas melengkung */}
          <div className="rounded-[2.5rem] bg-gradient-to-b from-gold-light via-gold-dark to-gold p-[3px] shadow-[0_0_45px_-8px_color-mix(in_oklch,var(--gold)_60%,transparent),0_35px_70px_-20px_color-mix(in_oklch,var(--background)_100%,transparent)]">
            <div className="relative rounded-[2.35rem] bg-gradient-to-b from-navy-deep via-background to-background px-5 pb-5 pt-6 shadow-[inset_0_1px_0_color-mix(in_oklch,var(--gold-light)_40%,transparent),inset_0_0_40px_color-mix(in_oklch,var(--gold)_8%,transparent)] sm:px-9 sm:pt-6">
              <div className="pointer-events-none absolute left-1/2 top-0 h-24 w-3/4 -translate-x-1/2 rounded-full bg-gold/10 blur-3xl" />
              <div className="flex items-center gap-3">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/80" />
                <p className="shrink-0 text-center text-[13px] font-semibold italic text-gold sm:text-[15px]">Guest Smiles Start with the Right System</p>
                <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/80" />
              </div>
              <h1 className="mt-3 whitespace-nowrap text-center text-[clamp(14px,5.4vw,26px)] font-extrabold leading-tight tracking-tight text-foreground sm:text-[30px]">Welcome Back, Crew!</h1>
              <p className={lupa ? "mt-1 text-center text-[15px] text-foreground/90 sm:text-base" : "mt-0.5 text-center text-sm text-foreground/90 sm:text-[15px]"}>{lupa ? 'Atur ulang password akun Anda' : 'Sign in to start your shift.'}</p>

              <form onSubmit={submit} className="mt-4 space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="login-email" className="text-[15px] font-bold text-foreground">Email</label>
                    {!lupa && <span id="petunjuk-email" className="text-right text-xs font-medium text-gold">Registered Account</span>}
                  </div>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gold" />
                    <input id="login-email" required type="email" autoComplete="username" placeholder="nama@email.com" aria-describedby="petunjuk-email" value={email} onChange={e => setEmail(e.target.value)} className={input} />
                  </div>
                  {lupa && <p id="petunjuk-email" className="mt-1.5 pl-6 text-[13px] text-foreground/85">Gunakan email yang terdaftar pada akun karyawan.</p>}
                </div>
                {!lupa && (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="login-password" className="text-[15px] font-bold text-foreground">Password</label>
                      <button type="button" onClick={() => { setMode('lupa'); setError(''); }} className="text-right text-xs font-medium text-gold hover:underline">Lupa password?</button>
                    </div>
                    <div className="relative mt-1.5">
                      <Lock className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gold" />
                      <input id="login-password" required minLength={8} type={lihat ? 'text' : 'password'} autoComplete="current-password" placeholder="Masukkan password" value={password} onChange={e => setPassword(e.target.value)} className={`${input} pr-12`} />
                      <button type="button" onClick={() => setLihat(v => !v)} aria-label={lihat ? 'Sembunyikan password' : 'Tampilkan password'} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-gold hover:bg-gold/10">
                        {lihat ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                  </div>
                )}
                {lupa && <div className="flex justify-end">
                  <button type="button" onClick={() => { setMode('masuk'); setError(''); }} className="text-[14px] font-bold text-gold hover:underline">Kembali ke Masuk</button>
                </div>}
                {mode === 'masuk' && (
                  <label htmlFor="login-remember-me" className="flex cursor-pointer items-start gap-3">
                    <span className="relative mt-0.5 grid h-5 w-5 shrink-0 place-items-center">
                      <input id="login-remember-me" type="checkbox" checked={rememberMe}
                        disabled={busy} onChange={event=>setRememberMe(event.target.checked)}
                        aria-describedby="login-remember-help"
                        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
                      <span aria-hidden="true" className={`grid h-5 w-5 place-items-center rounded border border-gold/80 shadow-[inset_0_1px_0_#fff7,0_2px_4px_#0007] transition peer-focus-visible:ring-4 peer-focus-visible:ring-gold/40 ${rememberMe ? 'bg-gold text-background' : 'bg-navy-deep text-transparent'}`}>
                        {rememberMe && <Check className="h-4 w-4" strokeWidth={3} />}
                      </span>
                    </span>
                    <span>
                      <span className="block text-[15px] font-bold text-foreground">Ingat saya</span>
                      <span id="login-remember-help" className="block text-[13px] leading-relaxed text-foreground/85">
                        {rememberMe ? 'Tetap masuk pada perangkat ini.' : 'Sesi hanya tersimpan selama tab ini terbuka.'}
                      </span>
                    </span>
                  </label>
                )}
                {error && <p role="status" className="rounded-lg border border-gold/30 bg-gold/5 px-3 py-2 text-sm text-gold-light">{error}</p>}
                <button disabled={busy} className="flex h-12 w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-b from-gold-light via-gold to-gold-dark text-lg font-extrabold text-background shadow-[inset_0_1px_0_color-mix(in_oklch,var(--foreground)_50%,transparent),0_8px_24px_-8px_color-mix(in_oklch,var(--gold)_70%,transparent)] transition hover:brightness-110 disabled:opacity-70">
                  <LogIn className="h-6 w-6" />{busy ? 'Memproses…' : lupa ? 'Kirim Tautan' : 'Masuk'}
                </button>
              </form>

              <div className="mt-4 flex items-center gap-3">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/70" />
                <p className="flex items-center gap-2 text-[15px] font-bold text-foreground"><Building2 className="h-5 w-5 shrink-0 text-gold" /><span className="whitespace-nowrap"><span className="text-gold">BTRD25</span> Management</span></p>
                <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/70" />
              </div>
              <p className="mt-2 text-center text-[13px] text-foreground/85">Restricted Access: Staff &amp; Crew Only.</p>
            </div>
          </div>
        </div>
      </div>
      <FooterCopyright className="relative" />
    </main>
  );
}
