# Mode Pagi dan Malam — 31 Desember 2026

Keputusan Owner: versi hemat; Pagi biru/cyan, Malam hitam–emas existing. Seluruh halaman operasional, pemilih manual hanya Pengaturan. Otomatis ditunda; login dilewati. Foto panorama Dashboard dan Gedung Sate existing diedit menjadi ilustrasi pagi; foto header fitur lama diberi nuansa biru. Struktur dan ukuran logo HP tidak berubah.

Implementasi: `src/components/mode-tampilan.tsx`, `mode-tampilan.css`, provider di root, pemilih Pengaturan, sumber foto kondisional Dashboard/Kerangka, dua pointer aset pagi. Preferensi visual lokal perangkat, bukan sumber identitas/hak akses/data bisnis. Login/recovery dan QR tamu tetap tema lama. Aturan lintas PR ditambahkan ke AGENTS.md: mulai dari main tersinkron dan pertahankan tampilan yang disetujui.

Verifikasi: build OK; browser Owner 1280×1800 dan 390×844, pemilih kedua mode, gambar, navigasi dan reload PASS; HP tanpa luapan horizontal. Data operasional masih tampak memuat pada tangkapan layar; tidak menyatakan validasi data atau UAT transaksi. Tidak mengubah SQL, transaksi, tarif, printer atau Publish. Publikasi dan persetujuan visual Owner belum dilakukan. Commit pekerjaan tersimpan pada riwayat Git; jangan menganggap sudah merged/published dari dokumen ini saja.
