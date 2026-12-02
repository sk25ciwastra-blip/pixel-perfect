import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, BellRing, CheckCheck, Clock3, Info, ShieldCheck, Settings2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { usePeran } from '@/lib/peran';
import { fetchNotificationSources } from '@/lib/notifikasi-operasional-source';
import { locallyEnrolledForPush, registerWebPushForCurrentUser } from '@/lib/notifikasi-web-push';
import { projectOperationalNotices, type OperationalNotice } from '@/lib/notifikasi-operasional-events';
import './notifikasi-operasional.css';

type State = {
  notices: OperationalNotice[];
  read: Set<string>;
  markRead: (id: string) => void;
  markAllRead: () => void;
  error: string;
  loading: boolean;
};
const EmptyContext: State = {
  notices: [], read: new Set(), markRead: () => {}, markAllRead: () => {}, error: '', loading: false,
};
const NoticeContext = createContext<State>(EmptyContext);
const readKey = (uid: string) => 'b25-v1-notices-read:' + uid;
const deliveredKey = (uid: string) => 'b25-v1-notices-device-delivered:' + uid;
const takeStored = (key: string): Set<string> => {
  try {
    const result = JSON.parse(window.localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(result) ? result.filter((x): x is string => typeof x === 'string').slice(-350) : []);
  } catch { return new Set(); }
};
const store = (key: string, ids: Iterable<string>) => {
  try { window.localStorage.setItem(key, JSON.stringify([...ids].slice(-350))); }
  catch { /* Restricted/private browsing: notifications stay in-memory. */ }
};
async function notifyOnThisDevice(notice: OperationalNotice) {
  if (!window.isSecureContext || !('Notification' in window) || Notification.permission !== 'granted'
    || !('serviceWorker' in navigator)) return;
  try {
    const ready = await navigator.serviceWorker.ready;
    await ready.showNotification(notice.title, {
      // Avoid payment amounts / guest personal data on the device lock screen.
      body: 'Aktivitas Baturaden 25 Homestay. Buka aplikasi untuk melihat rincian.',
      icon: '/pwa/icon-192.png',
      badge: '/pwa/icon-192.png',
      tag: notice.id,
      data: { url: notice.url },
    });
  } catch {
    // Browser permission and PWA support vary; in-app inbox remains usable.
  }
}

export function OperationalNotificationProvider({ children }: { children: ReactNode }) {
  const { masuk, siap, posisiKode, training } = usePeran();
  const [uid, setUid] = useState<string | null>(null);
  const [notices, setNotices] = useState<OperationalNotice[]>([]);
  const [read, setRead] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const deliveredRef = useRef(new Set<string>());
  const identityRef = useRef<string | null>(null);

  useEffect(() => {
    if (!siap || !masuk) { setUid(null); return; }
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (alive) setUid(data.user?.id || null);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_type, session) => {
      if (alive) setUid(session?.user?.id || null);
    });
    return () => { alive = false; authListener.subscription.unsubscribe(); };
  }, [siap, masuk]);

  useEffect(() => {
    if (!uid || !posisiKode || !masuk || training.is_training) {
      setNotices([]);
      setRead(new Set());
      setError('');
      setLoading(false);
      deliveredRef.current = new Set();
      identityRef.current = null;
      return;
    }
    let disposed = false;
    let inFlight = false;
    // Only the single provider polls. Two header bell components share it.
    const sameUser = identityRef.current === uid;
    const oldRead = sameUser ? read : takeStored(readKey(uid));
    if (!sameUser) setRead(oldRead);
    deliveredRef.current = sameUser ? deliveredRef.current : takeStored(deliveredKey(uid));
    identityRef.current = uid;
    let bootstrapped = false;
    try { bootstrapped = window.localStorage.getItem(deliveredKey(uid)) !== null; }
    catch { /* Private browsing may deny storage. */ }
    const refresh = async () => {
      if (disposed || inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      setLoading(true);
      try {
        const loaded = await fetchNotificationSources(posisiKode, uid);
        if (disposed) return;
        const result = projectOperationalNotices(loaded.sources, Date.now(), posisiKode, uid);
        setNotices(result);
        setError(loaded.problems.length ? 'Sebagian sumber notifikasi belum dapat diakses. Silakan periksa izin akun atau coba lagi.' : '');
        // On the first launch do not blast the phone with old events.
        if (!bootstrapped) {
          const previous = new Set(result.map(x => x.id));
          deliveredRef.current = previous;
          store(deliveredKey(uid), previous);
          bootstrapped = true;
        } else {
          const freshlyVisible = result.filter(x => !deliveredRef.current.has(x.id));
          for (const event of freshlyVisible.slice(-5)) {
            // Only notify for recent events, never for old records suddenly
            // returned by pagination or restored connectivity.
            if (Date.now() - Date.parse(event.time) < 90_000
              && !locallyEnrolledForPush(uid)) {
              await notifyOnThisDevice(event);
            }
          }
          for (const event of result) deliveredRef.current.add(event.id);
          store(deliveredKey(uid), deliveredRef.current);
        }
      } catch {
        if (!disposed) setError('Belum dapat mengambil notifikasi. Periksa koneksi aplikasi.');
      } finally {
        if (!disposed) setLoading(false);
        inFlight = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 20_000);
    const foreground = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', foreground);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', foreground);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, posisiKode, masuk, training.is_training]);

  const markRead = (id: string) => {
    if (!uid) return;
    setRead(current => {
      const next = new Set(current);
      next.add(id);
      store(readKey(uid), next);
      return next;
    });
  };
  const markAllRead = () => {
    if (!uid) return;
    setRead(current => {
      const next = new Set(current);
      notices.forEach(x => next.add(x.id));
      store(readKey(uid), next);
      return next;
    });
  };
  const depositModal = notices.find(notice => !read.has(notice.id) && ((posisiKode !== 'owner' && (notice.id.startsWith('deposit-confirmed:') || notice.id.startsWith('deposit-not-received:'))) || (posisiKode === 'owner' && notice.id.startsWith('deposit:'))) && Date.parse(notice.time) >= Date.parse('2026-12-02T09:00:00+07:00'));
  return <NoticeContext.Provider value={{ notices, read, markRead, markAllRead, error, loading }}>
    {children}
    <Dialog open={Boolean(depositModal)} onOpenChange={open => { if (!open && depositModal) markRead(depositModal.id); }}>
      <DialogContent className="max-w-md rounded-xl border border-[#d6ba7a]/60 bg-[#171714] p-6 text-[#f6efe0]">
        <DialogTitle className="font-serif text-xl">{depositModal?.id.startsWith('deposit-confirmed:') ? 'Pengajuan Setoran Disetujui' : depositModal?.id.startsWith('deposit-not-received:') ? 'Pengajuan Setoran Perlu Ditindaklanjuti' : 'Pengajuan Setoran Baru'}</DialogTitle>
        <DialogDescription className="text-[#decba7]">{depositModal?.body}</DialogDescription>
        <Button className="mt-3 w-full" onClick={() => { if (depositModal) markRead(depositModal.id); }}>Mengerti</Button>
      </DialogContent>
    </Dialog>
  </NoticeContext.Provider>;
}

const displayWib = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
});
export function LoncengNotifikasi() {
  const { masuk, training } = usePeran();
  const { notices, read, markRead, markAllRead, error, loading } = useContext(NoticeContext);
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState<string>('default');
  const [permissionMessage, setPermissionMessage] = useState('');
  const unread = notices.filter(x => !read.has(x.id)).length;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    setPermission('Notification' in window ? Notification.permission : 'unsupported');
  }, [open]);
  if (!masuk || training.is_training) return null;

  async function enableDeviceNotifications() {
    if (!('Notification' in window) || !window.isSecureContext) {
      setPermissionMessage('Browser atau koneksi ini belum mendukung notifikasi sistem.');
      return;
    }
    try {
      // Must be a direct user gesture, not a mount effect.
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        const enrolled = await registerWebPushForCurrentUser();
        setPermissionMessage(enrolled.active
          ? 'Izin perangkat aktif dan Web Push berhasil didaftarkan.'
          : enrolled.message + ' Pemberitahuan saat aplikasi berjalan tetap aktif.');
        await notifyOnThisDevice({
          id: 'b25-test-notification',
          title: 'Notifikasi Baturaden 25 Aktif',
          body: '', time: new Date().toISOString(), category: 'transaction', url: '/',
        });
      } else setPermissionMessage('Izin belum diberikan. Lonceng di aplikasi tetap dapat digunakan.');
    } catch { setPermissionMessage('Izin notifikasi tidak dapat diproses di perangkat ini.'); }
  }

  async function retryPushEnrollment() {
    const enrolled = await registerWebPushForCurrentUser();
    setPermissionMessage(enrolled.message);
  }

  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`Pusat notifikasi, ${unread} belum dibaca`}
      className="b25-notice-bell relative grid size-10 shrink-0 place-items-center rounded-full border border-gold/30 bg-background/60 text-gold-light shadow-[0_4px_16px_rgba(0,0,0,.2)] transition hover:border-gold/70 focus-visible:outline-2 focus-visible:outline-gold">
      {unread ? <BellRing className="size-5" /> : <Bell className="size-5" />}
      {unread > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-extrabold leading-5 text-white">{unread > 99 ? '99+' : unread}</span>}
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="b25-notice-dialog max-h-[90dvh] w-[calc(100%-1rem)] max-w-lg overflow-y-auto rounded-[22px] border border-[#d6ba7a]/60 bg-[#171714] p-0 text-[#f6efe0] shadow-[0_25px_80px_rgba(0,0,0,.75)]">
        <div className="bg-gradient-to-br from-[#39301f] via-[#201c16] to-[#151512] px-5 pb-4 pt-5">
          <div className="flex items-center gap-2 text-[#e7be78]"><BellRing className="size-5" /><span className="text-[10px] font-semibold tracking-[.18em]">BATURADEN 25 HOMESTAY</span></div>
          <DialogTitle className="mt-2 font-serif text-2xl">Pusat Notifikasi</DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[#d9caaa]">Aktivitas operasional, keuangan, Closing, dan pengingat kamar.</DialogDescription>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#f0d39c]">{unread} belum dibaca {loading ? '· Memperbarui…' : ''}</span>
            <button type="button" onClick={markAllRead} className="flex items-center gap-1 text-[#edcb88] underline underline-offset-4" disabled={!unread}><CheckCheck className="size-3.5" /> Tandai semua dibaca</button>
          </div>
        </div>
        <div className="max-h-[48dvh] space-y-2 overflow-y-auto px-4 py-2">
          {error && <p role="alert" className="rounded-lg border border-amber-400/35 bg-amber-800/20 p-3 text-xs text-amber-200">{error}</p>}
          {!notices.length && <div className="py-8 text-center text-sm text-[#cdbfa5]"><Bell className="mx-auto mb-2 size-7 text-[#c5a36b]"/>Belum ada aktivitas yang dapat ditampilkan.</div>}
          {notices.map(x => <a href={x.url} key={x.id} onClick={() => markRead(x.id)}
            className={`block rounded-xl border p-3 transition hover:border-[#d1ac6e] ${read.has(x.id) ? 'border-[#494234] bg-[#201e19]' : 'border-[#b38a4a]/70 bg-[#3a3022]'}`}>
            <div className="flex items-start justify-between gap-2">
              <strong className="text-sm text-[#f7e8c9]">{x.title}</strong>
              {!read.has(x.id) && <span className="mt-1 size-2 shrink-0 rounded-full bg-[#d8ac65]" aria-label="Belum dibaca"/>}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#ddcfb6]">{x.body}</p>
            <p className="mt-2 flex items-center gap-1 text-[10px] text-[#bfa985]"><Clock3 className="size-3" />{displayWib.format(new Date(x.time))} WIB</p>
          </a>)}
        </div>
        <div className="border-t border-[#665134]/50 px-5 pb-5 pt-3">
          <p className="flex items-center gap-2 text-xs font-semibold text-[#f1d18e]"><Settings2 className="size-4"/> Notifikasi HP & Desktop</p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#bfb19a]">Izinkan notifikasi sistem untuk menerima pemberitahuan saat aplikasi terbuka. Jika Push Server sudah diaktifkan, perangkat juga akan didaftarkan untuk menerima notifikasi saat PWA tertutup.</p>
          {permissionMessage && <p role="status" className="mt-2 text-xs text-[#d7bf90]">{permissionMessage}</p>}
          {permission === 'granted'
            ? <div className="mt-2 space-y-2">
                <p className="flex items-center gap-1 text-xs text-[#a1d9af]"><ShieldCheck className="size-4"/> Izin perangkat aktif</p>
                <Button type="button" size="sm" variant="outline" className="border-[#be9b61] text-[#f4e2c3]" onClick={() => void retryPushEnrollment()}>Daftarkan Web Push</Button>
              </div>
            : <Button type="button" size="sm" variant="outline" className="mt-3 border-[#be9b61] text-[#f4e2c3]" onClick={() => void enableDeviceNotifications()}><Info className="mr-1 size-4" /> Aktifkan Notifikasi Perangkat</Button>}
          <p className="mt-2 text-[10px] text-[#a99a82]">Status dibaca hanya tersimpan pada perangkat ini. Tidak ada WhatsApp atau biaya otomatis.</p>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
