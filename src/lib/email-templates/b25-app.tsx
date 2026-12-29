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

export type EmployeeStatusEmailData = { name:string; employeeCode:string; position:string; changedAt:string };
function EmployeeStatusEmail({active,name,employeeCode,position,changedAt}:EmployeeStatusEmailData&{active:boolean}) {
 const status=active?'AKTIF':'NONAKTIF';
 const when=new Date(changedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'long',timeStyle:'short'})+' WIB';
 return <B25Email title={active?'Pemberitahuan Pengaktifan Kembali Akun':'Pemberitahuan Penonaktifan Akun'} category="AKUN KARYAWAN"><p>Yth. {name},</p><p>Kami informasikan bahwa akun Anda pada sistem Baturaden 25 Management telah {active?'diaktifkan kembali':'dinonaktifkan'}.</p><p><strong>Informasi akun</strong></p><p>ID Karyawan: {employeeCode}<br/>Nama: {name}<br/>Jabatan: {position.charAt(0).toUpperCase()+position.slice(1)}<br/>Status Akun: <strong>{status}</strong><br/>Waktu perubahan: {when}</p><p>{active?'Anda dapat kembali mengakses aplikasi sesuai hak akses Anda.':'Akses Anda terhadap sistem Baturaden 25 Management tidak lagi tersedia.'}</p>{active&&<EmailButton href={APP_LOGIN}>Buka Aplikasi</EmailButton>}<p>Untuk informasi lebih lanjut, silakan menghubungi pihak manajemen Baturaden 25 Homestay.</p><p>Terima kasih.</p></B25Email>;
}
export function EmployeeDeactivatedEmail(props:EmployeeStatusEmailData){return <EmployeeStatusEmail {...props} active={false}/>;}
export function EmployeeReactivatedEmail(props:EmployeeStatusEmailData){return <EmployeeStatusEmail {...props} active={true}/>;}
