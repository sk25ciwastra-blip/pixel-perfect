import { B25Email, EmailButton, SUPPORT_EMAIL } from './b25-layout';

export const AUTH_COPY = {
  signup: { title: 'Verifikasi Alamat Email', category: 'VERIFIKASI AKUN', body: 'Terima kasih telah mendaftarkan alamat email Anda. Konfirmasi alamat email untuk melanjutkan. Hak akses karyawan tetap memerlukan persetujuan manajemen.', button: 'Verifikasi Email' },
  invite: { title: 'Undangan Bergabung', category: 'UNDANGAN AKUN', body: 'Anda menerima undangan untuk menyiapkan akun Baturaden 25 Management. Akses operasional mengikuti hak yang diberikan manajemen.', button: 'Terima Undangan' },
  magiclink: { title: 'Tautan Masuk Akun', category: 'AUTENTIKASI AKUN', body: 'Kami menerima permintaan masuk ke akun Anda. Gunakan tautan ini hanya jika Anda sendiri yang mengajukan permintaan.', button: 'Masuk ke Akun' },
  recovery: { title: 'Atur Ulang Password', category: 'PEMULIHAN AKUN', body: 'Kami menerima permintaan pengaturan ulang password akun Anda. Gunakan tautan resmi berikut untuk membuat password baru.', button: 'Atur Ulang Password' },
  email_change: { title: 'Konfirmasi Perubahan Email', category: 'KEAMANAN AKUN', body: 'Kami menerima permintaan perubahan alamat email akun Anda. Konfirmasikan hanya jika perubahan ini Anda ajukan sendiri. Jika diminta, selesaikan verifikasi di kedua alamat email.', button: 'Konfirmasi Perubahan' },
} as const;
export type LinkAction = keyof typeof AUTH_COPY;

// The signed provider supplies the original URL. Do not reconstruct tokens,
// rewrite redirect_to, or accept arbitrary links from a browser.
export function AuthLinkEmail({ action, url }: { action: LinkAction; url: string }) {
  const copy = AUTH_COPY[action];
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Invalid provider confirmation URL');
  return <B25Email title={copy.title} category={copy.category}><p>Yth. Rekan Baturaden 25 Homestay,</p><p>{copy.body}</p><EmailButton href={url}>{copy.button}</EmailButton><p style={{ backgroundColor: '#F2F5F8', padding: 12, borderLeft: '3px solid #018EFD', fontSize: 13 }}>Jika bukan Anda yang mengajukan permintaan ini, abaikan pesan ini dan hubungi {SUPPORT_EMAIL} apabila membutuhkan bantuan. Tautan memiliki masa berlaku sesuai kebijakan autentikasi.</p></B25Email>;
}
export function ReauthenticationEmail({ token }: { token: string }) {
  if (!/^\d{6,10}$/.test(token)) throw new Error('Invalid provider verification code');
  return <B25Email title="Kode Verifikasi Akun" category="KEAMANAN AKUN"><p>Gunakan kode berikut untuk mengonfirmasi identitas Anda pada aplikasi resmi.</p><p style={{ textAlign: 'center', fontSize: 26, letterSpacing: 5, fontWeight: 700 }}>{token}</p><p>Jangan bagikan kode ini. Abaikan apabila bukan Anda yang meminta.</p></B25Email>;
}
