# Checklist Pengujian

Pengujian otomatis dijalankan dengan:

```powershell
node tests/run-tests.js
node scripts/scan-repo.js
```

Isi kolom **Hasil** dan **Status** saat pengujian manual. Status yang dipakai:
`Lulus`, `Gagal`, atau `Belum diuji`.

## Ringkasan pengujian otomatis

| ID | Cakupan | Status otomatis |
| --- | --- | --- |
| KU-01 | Lima responden terbaca | Lulus (`run-tests.js`) |
| KU-02 | NRR, NRRT, IKM, mutu sesuai Tabel 3.3 | Lulus |
| KU-03 | Skor tidak valid dikeluarkan; 1 dan 4 diterima; tanpa dedup | Lulus |
| KU-04 | Batas mutu A–D dari nilai terbulatkan | Lulus |
| KU-05 | Filter menghitung ulang jumlah/IKM/NRR/klaster | Lulus |
| KU-06 | Penambahan satu baris menghitung ulang | Lulus |
| KU-07 | k=2 dan pemisahan klaster | Lulus dengan catatan selisih fixture (lihat README) |
| KU-08 | k di luar rentang ditolak; data tidak valid ditandai | Lulus |
| KU-11 | Semua kombinasi filter sintetis tidak membocorkan kelompok kecil | Lulus (otomatis), verifikasi visual manual di bawah |
| KU-12 | Whitelist parameter dan nilai filter | Lulus |
| KU-14 | Ambang n untuk IKM, K-Means, dan klaster kecil | Lulus |

## Pengujian manual

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil | Status |
| --- | --- | --- | --- | --- | --- |
| KU-09 | Integrasi halaman GAS tertutup dengan data aktual | 1) Isi Script Properties `SPREADSHEET_ID`, `DERIVED_SHEET_NAME`, `PUBLIC_RELEASE=false`. 2) Deploy `gas/` sebagai Web app, Execute as: Me, akses terbatas. 3) Buka URL `/exec`. 4) Pastikan badge berbunyi “Akses terbatas — data aktual”. 5) Ubah satu baris di lembar turunan, tekan Muat Ulang. | Dashboard menampilkan agregat dari lembar turunan; tidak ada tabel per responden; diagram sebar tidak muncul; perubahan data terlihat setelah Muat Ulang; tidak ada error konsol terkait data mentah. | | |
| KU-10 | Mode demo sintetis | 1) Buka `dashboard.html` dari GitHub Pages atau server statis. 2) Buka juga `dashboard.html?demo=1`. 3) Periksa badge dan banner. | Badge “DATA SINTETIS (DEMO)”; banner menjelaskan data bukan responden aktual; diagram sebar tampil dengan label demo; KPI/grafik terisi; tombol Muat Ulang bekerja. | | |
| KU-11 | Penyembunyian kelompok < 5 (verifikasi visual) | 1) Pada mode sintetis, pilih beberapa kombinasi bulan/layanan/gender. 2) Periksa klaster, tren, dan grafik layanan. 3) Coba filter yang menyisakan sedikit responden. | Kelompok < 5 tampil sebagai “kurang dari 5 responden” atau disembunyikan; tidak ada `n` persis untuk kelompok kecil; tidak ada centroid/rata-rata kelompok kecil; bila total < 5 muncul “Data tidak cukup”. | | |
| KU-12 | Penolakan parameter dan nilai filter tak sah | 1) Buka endpoint `?action=dashboard` (bila publik) atau panggil `getDashboardData` lewat konsol. 2) Kirim parameter `sheet`, `range`, atau `foo`. 3) Kirim `bulan=2099-01`, `jenis_pelayanan=Palsu`, `jenis_kelamin=X`, `k=abc`. 4) Kirim `k=1` dan `k` melebihi `kmax`. | Server membalas `{ok:false,error:"..."}` untuk semua kasus; tidak ada data yang dikembalikan; pesan menyebut parameter/nilai yang tidak diizinkan. | | |
| KU-13 | Data tidak tersedia / skema salah | 1) Kosongkan `SPREADSHEET_ID` lalu muat dashboard. 2) Ganti `DERIVED_SHEET_NAME` ke nama yang tidak ada. 3) Tambahkan kolom berisi data di luar skema (mis. `nama`). 4) Kosongkan seluruh baris data. | Muncul “Data tidak tersedia.” dengan keterangan yang jelas; tidak ada hasil setengah jadi; dashboard tidak memakai sheet pertama sebagai fallback; tidak ada data mentah yang tampil. | | |
| KU-14 | Ambang n (verifikasi manual tambahan) | 1) Siapkan lembar turunan dengan 4, 9, dan 10 baris valid. 2) Muat dashboard untuk masing-masing. | n=4: IKM/NRR kosong, “Data tidak cukup”. n=9: IKM tampil, K-Means “belum mencukupi”. n=10: K-Means berjalan dengan k=2. | | |

## Pengujian responsif dan aksesibilitas (pendukung)

| Aspek | Langkah | Hasil yang diharapkan | Hasil | Status |
| --- | --- | --- | --- | --- |
| Responsif | Buka dashboard pada lebar 360 px, 768 px, dan 1280 px. | Tidak ada scroll horizontal yang tidak perlu; filter dan grafik tetap terbaca; tabel dapat digulir di dalam wadahnya. | | |
| Keyboard | Tab melalui header, filter, tabel, dan tombol. | Fokus terlihat; semua kontrol dapat dioperasikan dengan keyboard; tautan “Langsung ke isi dashboard” berfungsi. | | |
| Pembaca layar | Periksa `aria-label`, `aria-live`, dan teks alternatif grafik. | Status pemuatan dan pesan error diumumkan; grafik memiliki label; tabel memiliki caption. | | |
| Tanpa JavaScript | Nonaktifkan JavaScript lalu muat dashboard. | Pesan `noscript` tampil dan menjelaskan bahwa JavaScript diperlukan. | | |

## Pemindaian kebocoran

| Langkah | Hasil yang diharapkan | Hasil | Status |
| --- | --- | --- | --- |
| Jalankan `node scripts/scan-repo.js`. | Tidak ada URL deploy GAS, ID Sheet, kunci API, atau berkas data responden. | | |
| Periksa `git status` dan `git diff` sebelum commit. | `config.js` tidak ikut ter-commit; tidak ada berkas data mentah. | | |
| Periksa riwayat Git untuk URL deployment lama. | Deployment lama sudah dirotasi/dihentikan; URL baru tidak ditulis ke repositori. | | |
