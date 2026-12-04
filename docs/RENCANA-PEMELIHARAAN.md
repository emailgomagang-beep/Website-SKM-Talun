# Rencana Pemeliharaan

Dokumen ini mengatur perawatan dashboard setelah penelitian/seminar selesai.
Prinsip utama: **data responden tidak boleh masuk repositori**, akses diminimalkan,
dan hasil agregat dapat dipertanggungjawabkan.

## 1. Pemeriksaan berkala pengumpulan data

| Frekuensi | Kegiatan | Penanggung jawab |
| --- | --- | --- |
| Harian (selama masa pengumpulan) | Pastikan formulir survei dapat diakses; cek jumlah respons baru; pastikan tidak ada error pengiriman. | Operator survei |
| Mingguan | Periksa kelengkapan `bulan`, `jenis_pelayanan`, `jenis_kelamin`, dan U1–U9 pada lembar turunan; catat jumlah baris tidak valid (`n_excluded`). | Operator data |
| Bulanan | Bandingkan jumlah responden dengan target; periksa sebaran layanan/gender; jalankan `node tests/run-tests.js` dan `node scripts/scan-repo.js`. | Pengelola dashboard |
| Akhir periode | Bekukan data, hitung hasil akhir, dan simpan salinan agregat untuk laporan. | Peneliti |

Pemeriksaan data mencakup:

- Tidak ada nilai di luar 1–4, sel kosong, atau teks pada U1–U9.
- Format `bulan` konsisten `YYYY-MM`.
- Tidak ada kolom identitas/teks bebas pada lembar turunan.
- Jumlah baris tidak valid wajar; lonjakan besar perlu diselidiki.

## 2. Perbaikan dan perubahan

1. Setiap bug/permintaan perubahan dicatat sebagai issue (atau catatan tertulis)
   dengan langkah reproduksi.
2. Perbaikan dilakukan di branch terpisah, diuji dengan `node tests/run-tests.js`
   dan `node scripts/scan-repo.js`, lalu digabung setelah tinjauan.
3. Perubahan pada `core/ikm_kmeans.js` wajib diikuti `node scripts/build-gas.js`
   agar `gas/Core.gs` dan `gas/Index.html` sinkron.
4. Perubahan metode (mis. ambang Elbow, batas `kmax`, ambang privasi) harus
   didokumentasikan di README bagian **Asumsi/Keterbatasan** dan diuji ulang.
5. Jangan menaikkan versi Chart.js tanpa mencatat versi baru di README.

## 3. Backup data

- Lakukan **unduhan berkala** lembar turunan (CSV/XLSX) **per kecamatan**
  melalui akun resmi, bukan melalui repositori.
- Simpan backup di penyimpanan institusi yang aksesnya terbatas (bukan folder
  yang di-commit ke Git, bukan GitHub Pages).
- Beri nama backup dengan tanggal, mis. `turunan-talun-2026-11-30.csv`.
- Uji pemulihan: impor satu backup ke spreadsheet uji dan pastikan dashboard
  dapat membacanya.
- Retensi disesuaikan kebijakan instansi; hapus salinan yang tidak lagi
  diperlukan.

**Larangan:** jangan pernah menaruh `*.csv`, `*.xlsx`, `*.xls`, `*.tsv`, atau
dump data responden di repositori. `.gitignore` sudah menutup ekstensi tersebut,
tetapi tetap periksa `git status` sebelum commit.

## 4. Repositori Git

- Repositori hanya berisi kode, dokumentasi, data sintetis, dan fixture uji.
- `config.js` tidak di-commit (sudah masuk `.gitignore`).
- Jangan menulis ID spreadsheet, URL deploy, atau kunci API di kode, README,
  issue, maupun pesan commit.
- Sebelum setiap rilis: jalankan pengujian, pemindai kebocoran, dan tinjau diff.
- Gunakan branch `main` yang dilindungi; gabungkan lewat pull request bila
  memungkinkan.
- Tag rilis (mis. `v1.0.0`) untuk menandai versi yang dipakai dalam laporan.

## 5. Deployment dan kredensial

- Deployment Google Apps Script dipisahkan antara **halaman tertutup** (akses
  terbatas) dan **endpoint publik** (hanya bila `publicRelease` disetujui).
- `PUBLIC_RELEASE` tetap `"false"` sampai ada persetujuan tertulis dan
  KU-09..KU-13 lulus.
- Jika URL deployment pernah bocor atau tersimpan di riwayat Git, **rotasi
  deployment**: hentikan versi lama, buat deployment baru, dan perbarui
  `config.js` di server (bukan di repositori).
- Tinjau akses Script Properties dan akun pemilik project secara berkala.

## 6. Pencabutan akses setelah penelitian

Setelah penelitian/seminar selesai:

1. Cabut akses penulis/mahasiswa ke spreadsheet, project Apps Script, dan
   penyimpanan backup.
2. Pindahkan kepemilikan deployment ke akun resmi kecamatan.
3. Nonaktifkan atau hapus endpoint publik bila tidak lagi diperlukan.
4. Simpan dokumentasi dan hasil agregat final; hapus data mentah yang tidak
   lagi diperlukan sesuai kebijakan retensi.
5. Catat tanggal pencabutan akses dan kepemilikan baru pada berita acara
   serah terima.

## 7. Jadwal tinjauan

| Waktu | Tinjauan |
| --- | --- |
| Setiap awal bulan | Kualitas data, jumlah responden, jalankan tes + pemindai. |
| Setiap akhir semester | Tinjauan metode, versi pustaka, dan dokumentasi. |
| Setiap pergantian pengelola | Serah terima akses, backup, dan kredensial. |
| Akhir penelitian | Pencabutan akses penulis dan pengalihan kepemilikan. |
