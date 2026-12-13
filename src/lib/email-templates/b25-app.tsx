import { APP_LOGIN, B25Email, EmailButton } from './b25-layout';
export function WelcomeEmail() {
  return <B25Email title="Selamat Bergabung!" category="AKUN KARYAWAN"><p>Yth. Rekan Baturaden 25 Homestay,</p><p>Akun karyawan Anda telah diaktifkan oleh manajemen. Selamat bergabung bersama tim kami.</p><p>Silakan masuk ke aplikasi resmi menggunakan kredensial Anda sendiri. Gunakan fitur Lupa password apabila diperlukan.</p><EmailButton href={APP_LOGIN}>Buka Aplikasi</EmailButton><p>Hak akses dan tugas mengikuti pengaturan manajemen.</p></B25Email>;
}
export function PasswordChangedEmail() {
  return <B25Email title="Password Berhasil Diubah" category="KEAMANAN AKUN"><p>Password akun Anda telah diperbarui.</p><p>Jika bukan Anda yang melakukan perubahan, segera hubungi manajemen dan lakukan pemulihan akun melalui aplikasi resmi.</p><EmailButton href={APP_LOGIN}>Buka Aplikasi Resmi</EmailButton></B25Email>;
}
export function EmailChangedEmail() {
  return <B25Email title="Alamat Email Akun Berubah" category="KEAMANAN AKUN"><p>Perubahan alamat email akun Anda telah berhasil diproses.</p><p>Jika bukan Anda yang melakukan perubahan, segera hubungi manajemen melalui alamat bantuan di bawah.</p></B25Email>;
}
export function AccountSecurityEmail() {
  return <B25Email title="Pemberitahuan Keamanan Akun" category="KEAMANAN AKUN"><p>Manajemen mendeteksi perubahan pengaturan keamanan akun Anda. Jika Anda tidak mengenali perubahan tersebut, segera hubungi manajemen.</p><EmailButton href={APP_LOGIN}>Buka Aplikasi Resmi</EmailButton></B25Email>;
}
