# Mode Pagi dan Malam — 31 Desember 2026

Keputusan Owner: versi hemat; Pagi biru/cyan, Malam hitam–emas existing. Seluruh halaman operasional, pemilih manual hanya Pengaturan. Otomatis ditunda; login dilewati. Foto panorama Dashboard dan Gedung Sate existing diedit menjadi ilustrasi pagi; foto header fitur lama diberi nuansa biru. Struktur dan ukuran logo HP tidak berubah.

Implementasi: `src/components/mode-tampilan.tsx`, `mode-tampilan.css`, provider di root, pemilih Pengaturan, sumber foto kondisional Dashboard/Kerangka, dua pointer aset pagi. Preferensi visual lokal perangkat, bukan sumber identitas/hak akses/data bisnis. Login/recovery dan QR tamu tetap tema lama. Aturan lintas PR ditambahkan ke AGENTS.md: mulai dari main tersinkron dan pertahankan tampilan yang disetujui.

Verifikasi: build OK; browser Owner 1280×1800 dan 390×844, pemilih kedua mode, gambar, navigasi dan reload PASS; HP tanpa luapan horizontal. Data operasional masih tampak memuat pada tangkapan layar; tidak menyatakan validasi data atau UAT transaksi. Tidak mengubah SQL, transaksi, tarif, printer atau Publish. Publikasi dan persetujuan visual Owner belum dilakukan. Commit pekerjaan tersimpan pada riwayat Git; jangan menganggap sudah merged/published dari dokumen ini saja.

## Revisi Owner berikutnya — foto natural dan Ganti Mode

Owner meminta panorama Dashboard lebih nyata, sebelas foto header fitur diedit menjadi pagi (menggantikan lapisan biru saja), dan alur Pengaturan → Ganti Mode → Mode Malam / Mode Pagi. Foto pagi baru tetap ilustrasi hasil penyuntingan, bukan dokumentasi bangunan nyata. Foto malam, susunan halaman, logo HP, login, izin dan data tetap.

Panorama memakai pointer `panorama-kota-pagi-natural.webp.asset.json`; sebelas pointer `header-*-pagi.webp.asset.json` dipilih oleh `LatarHeader` hanya saat Mode Pagi. Cahaya biru buatan pada foto dan halo Dashboard pagi dihapus. Kartu Ganti Mode serta kedua pilihan memakai gaya kartu Pengaturan existing, tanpa rute atau hak akses baru.

Seluruh gambar hasil edit ditinjau; pemeriksaan build setelah perubahan OK. Pemeriksaan browser akun aktif pada revisi ini BLOCKED: sesi alat pemeriksaan dipulihkan tetapi aplikasi kembali ke `/auth`; tidak mengubah akun atau izin untuk melewatinya. Hasil PASS pada bagian sebelumnya bukan bukti revisi ini sudah diuji ulang. Tidak mengubah Cloud, SQL, transaksi, printer, atau Publish; UAT visual Owner masih diperlukan.

## Revisi panorama cerah dan kontras hitam

Panorama Dashboard Mode Pagi memakai `panorama-kota-pagi-cerah.webp.asset.json`: langit biru dengan awan putih, cahaya pagi alami. Judul Dashboard putih bersih; lapisan gelap atas dihapus hanya untuk Mode Pagi. Panel/sidebar menjadi hitam netral, garis biru lebih tipis dan pendar tombol lebih lembut. Mode Malam, logo HP, login dan data tetap.

Build OK; foto termuat dan warna judul diperiksa pada pratinjau terpisah komputer/HP. Dashboard akun aktif belum terverifikasi: sesi kembali ke login setelah pemuatan. Tidak membuat akun/izin untuk melewatinya; UAT visual Owner masih diperlukan. Foto hasil edit ilustratif, tidak Publish.
