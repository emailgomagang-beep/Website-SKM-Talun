# Dashboard Monitoring IKM Berbasis Web — Kecamatan Talun

Dashboard **Indeks Kepuasan Masyarakat (IKM)** dengan pengelompokan **K-Means**
untuk Kecamatan Talun, Kabupaten Pekalongan. Dibangun dengan HTML/CSS/JavaScript
tanpa framework, modul inti yang dipakai bersama oleh browser, Node.js, dan
Google Apps Script, serta metode Waterfall sebagai alur pengembangan.

Halaman survei `index.html` **tidak diubah** dan tetap menjadi formulir survei.
Repositori ini berfokus pada halaman dashboard dan backend analisisnya.

## Dua mode data

| Mode | Kapan aktif | Sumber data |
| --- | --- | --- |
| **DATA SINTETIS (DEMO)** | GitHub Pages, `?demo=1`, atau `config.source = "synthetic"` | Generator ber-seed tetap di `synthetic/`, dihitung di browser |
| **Akses terbatas — data aktual** | Halaman HtmlService tertutup Google Apps Script (`google.script.run`) | Lembar turunan spreadsheet, dihitung di server GAS |
| **Publik (opsional)** | `config.publicRelease = true` dan `config.dashboardEndpoint` diisi | Endpoint JSON `?action=dashboard` |

Data aktual **tidak pernah** dikirim sebagai baris mentah ke browser. Browser
hanya menerima JSON agregat. Diagram sebar titik responden hanya tersedia pada
mode sintetis.

## Struktur proyek

```
.
├─ index.html                 # formulir survei (tidak diubah)
├─ dashboard.html             # halaman dashboard statis (GitHub Pages / demo)
├─ dashboard.css              # gaya visual dashboard
├─ dashboard.js               # UI + lapisan adapter sumber data
├─ config.example.js          # contoh konfigurasi aman (di-commit)
├─ config.js                  # konfigurasi lokal (di-.gitignore)
├─ core/
│  └─ ikm_kmeans.js           # modul inti murni (IKM, K-Means, validasi)
├─ synthetic/
│  └─ synthetic-data.js       # generator data sintetis deterministik
├─ gas/
│  ├─ Code.gs                 # doGet + getDashboardData (server GAS)
│  ├─ appsscript.json         # manifes project Apps Script
│  ├─ Core.gs                 # DIBANGKITKAN dari core/ (jangan disunting)
│  └─ Index.html              # DIBANGKITKAN halaman HtmlService tertutup
├─ scripts/
│  ├─ build-gas.js            # sinkronisasi core -> gas/Core.gs + gas/Index.html
│  └─ scan-repo.js            # pemindai kebocoran rahasia/data responden
├─ tests/
│  └─ run-tests.js            # pengujian otomatis tanpa dependensi
└─ docs/
   ├─ CHECKLIST-PENGUJIAN.md  # pengujian manual KU-09..KU-13
   └─ RENCANA-PEMELIHARAAN.md
```

## Skema lembar turunan (wajib)

Backend GAS **hanya** membaca satu lembar turunan. Satu baris = satu responden.
Header harus persis, berurutan bebas:

| Kolom | Keterangan |
| --- | --- |
| `bulan` | `YYYY-MM` |
| `jenis_pelayanan` | teks nama layanan |
| `jenis_kelamin` | teks `Laki-laki` / `Perempuan` |
| `U1` … `U9` | bilangan bulat 1–4 |

Tidak boleh ada kolom lain yang berisi data (nama, kontak, ID, usia, pekerjaan,
pendidikan, tanggal lengkap, teks bebas, dan sebagainya). Kolom tambahan yang
kosong diabaikan; kolom tambahan yang berisi data **ditolak** agar dashboard
tidak tanpa sengaja membaca lembar survei asli. Tidak ada fallback ke sheet
pertama: bila lembar turunan tidak ada, dashboard menampilkan error.

Baris dengan U1–U9 tidak lengkap, bukan bilangan bulat, atau di luar 1–4
**dikeluarkan tanpa imputasi** dan jumlahnya dilaporkan sebagai `n_excluded`.
Tidak ada deduplikasi.

## Menjalankan demo lokal

```powershell
# dari root repositori
php -S 127.0.0.1:8000
```

Buka `http://127.0.0.1:8000/dashboard.html` (demo sintetis) atau
`http://127.0.0.1:8000/dashboard.html?demo=1`. `index.html` tetap berfungsi
sebagai formulir survei, tetapi pengiriman survei memerlukan `config.js` berisi
`surveyEndpoint` (lihat di bawah).

## Perintah pengujian, build, dan pemindaian

```powershell
node tests/run-tests.js     # KU-01..KU-08, KU-11, KU-12, KU-14, determinisme
node scripts/build-gas.js   # sinkronkan core -> gas/Core.gs, gas/Index.html
node scripts/scan-repo.js   # deteksi URL GAS, ID Sheet, kunci API, data mentah
```

Pengujian manual KU-09..KU-13 dijelaskan pada `docs/CHECKLIST-PENGUJIAN.md`.

## Konfigurasi

Salin `config.example.js` menjadi `config.js` (sudah masuk `.gitignore`) lalu
isi hanya di mesin/server pengelola:

```js
window.SKM_CONFIG = {
  source: "auto",          // "auto" | "synthetic" | "gasRun" | "gasFetch"
  demo: false,             // true memaksa data sintetis
  publicRelease: false,    // JANGAN true tanpa persetujuan + KU-09..KU-13 lulus
  dashboardEndpoint: "",   // URL deploy /exec, hanya bila publicRelease true
  surveyEndpoint: "",      // URL deployment formulir survei (doPost)
  surveyUrl: "index.html",
};
```

`config.js` **tidak boleh** di-commit dan tidak boleh memuat ID spreadsheet,
URL deploy, atau kunci akses. `config.example.js` sengaja hanya berisi nilai
kosong/aman.

## Integrasi Google Apps Script (halaman tertutup)

1. Buat spreadsheet, lalu buat **lembar turunan** dengan skema di atas. Jangan
   memakai lembar survei mentah sebagai sumber dashboard.
2. Buat project Apps Script terpisah (atau gunakan project formulir), lalu
   salin isi folder `gas/` (`Code.gs`, `appsscript.json`, `Core.gs`,
   `Index.html`). Jalankan `node scripts/build-gas.js` lebih dulu.
3. Buka **Project Settings > Script Properties**, isi:
   - `SPREADSHEET_ID` — ID spreadsheet (jangan ditulis di kode/README),
   - `DERIVED_SHEET_NAME` — nama lembar turunan, misalnya `DataResponden`,
   - `PUBLIC_RELEASE` — `"false"` (default).
4. **Deploy > New deployment > Web app**. Pilih **Execute as: Me**. Untuk
   halaman tertutup, pilih akses yang sesuai (mis. `MYSELF` atau domain
   institusi). **Jangan** memilih `Anyone` bila data aktual belum boleh publik.
5. Buka URL `/exec`. Halaman dashboard tertutup memanggil
   `google.script.run.getDashboardData(...)` dan hanya menerima JSON agregat.
6. Bila deployment diperbarui, gunakan **Manage deployments > Edit > New
   version > Deploy**, lalu salin URL `/exec` terbaru.

`gas/appsscript.json` memakai akses `MYSELF` sebagai default aman. Ubah sesuai
kebijakan instansi. Halaman publik dengan `fetch` lintas domain dapat dibatasi
oleh mekanisme Apps Script; mode `gasFetch` disediakan untuk kasus tersebut dan
hanya boleh dipakai setelah `publicRelease` disetujui.

### Kapan `publicRelease` boleh `true`

Hanya bila **keduanya** terpenuhi:

1. Ada persetujuan tertulis dari kecamatan/instansi untuk mempublikasikan hasil
   **agregat**; dan
2. Seluruh pengujian KU-09..KU-13 pada `docs/CHECKLIST-PENGUJIAN.md` lulus.

`publicRelease` tetap `false` secara default, termasuk pada `config.example.js`.

## Format JSON agregat

```jsonc
{
  "ok": true,
  "generatedAt": "2026-11-30T10:00:00.000Z",
  "sumber": "sintetis" | "aktual",
  "filter": { "bulan": "", "jenis_pelayanan": "", "jenis_kelamin": "" },
  "options": { "bulan": [], "jenis_pelayanan": [], "jenis_kelamin": [] },
  "n_valid": 126,
  "n_excluded": 3,
  "ikm": { "value": 81.11, "mutu": "B", "kinerja": "Baik" } | null,
  "nrr": [3.2, 3.4, 3.0, 3.8, 3.2, 3.4, 3.6, 2.6, 3.0] | null,
  "trenBulanan": [{ "bulan": "2026-02", "ikm": 80.1, "suppressed": false }],
  "perLayanan": [{ "layanan": "Surat Pengantar", "ikm": 78.4, "suppressed": false }],
  "kmeans": { "status": "ok" | "data_belum_cukup" | "tidak_tersedia", "...": "..." },
  "pesan": ["..."]
}
```

Kesalahan selalu berbentuk `{ "ok": false, "error": "..." }`. Data sintetis
boleh menambahkan `titikSintetis`; data aktual tidak boleh memuatnya.
`validateAggregate` menolak field per responden dan `titikSintetis` pada data
aktual.

Filter yang diizinkan server hanya `bulan`, `jenis_pelayanan`,
`jenis_kelamin`, dan `k`. Parameter lain ditolak.

## Metode IKM (PermenPANRB 14/2017)

- Sembilan unsur tetap U1–U9, bobot sama.
- `NRR_i` = rata-rata skor unsur ke-i pada data tersaring.
- `NRRT_i = NRR_i × 1/9`.
- `IKM = (Σ NRRT_i) × 25`, tanpa pembulatan antara.
- Nilai IKM dibulatkan 2 desimal untuk tampilan; mutu dipetakan dari nilai yang
  **sudah dibulatkan**:
  - A 88,31–100,00 — Sangat baik
  - B 76,61–88,30 — Baik
  - C 65,00–76,60 — Kurang baik
  - D 25,00–64,99 — Tidak baik

## Metode K-Means

- Unit analisis: responden. Fitur: U1–U9 saja, tanpa normalisasi.
- Jarak Euclidean; inisialisasi **K-Means++**; iterasi **Lloyd** berhenti saat
  keanggotaan stabil atau 100 iterasi.
- **10 restart** dengan PRNG `mulberry32` ber-seed tetap; dipilih WCSS terendah.
- Klaster kosong diinisialisasi ulang ke titik terjauh.
- Kandidat `k = 2..kmax`, `kmax = min(6, floor(n/5))`. WCSS dihitung sampai
  `kmax + 1` untuk memperoleh `P_k = (WCSS_k − WCSS_{k+1}) / WCSS_k × 100`.
- Titik siku: `k` terkecil dengan `P_k < 10%`; bila tidak ada, `kmax`.
  **Ambang 10% adalah kriteria peneliti, bukan ketentuan baku Elbow.**
- Uji sensitivitas ambang 5%, 10%, dan 15%.
- Silhouette (Rousseeuw) dihitung pada seluruh data tersaring setelah klaster
  akhir terbentuk. Klaster beranggota tunggal diberi `s = 0`; bila hanya ada
  satu klaster atau semua singleton, Silhouette tidak tersedia.
- `k` akhir dipilih dari `{elbow−1, elbow, elbow+1} ∩ [2, kmax]`, membuang
  kandidat berklaster kosong/singleton, lalu memilih Silhouette tertinggi.
  Pengguna juga boleh memilih `k` manual selama berada di `2..kmax`.

Interpretasi Silhouette: 0,71–1,00 kuat; 0,51–0,70 wajar (cukup baik);
0,26–0,50 lemah; ≤0,25 tidak ada struktur substansial. Bila ≤0,25 dashboard
menampilkan peringatan agar hasil tidak ditafsirkan berlebihan.

Interpretasi klaster diurutkan dari rata-rata gabungan: tertinggi
“penilaian relatif lebih tinggi”, terendah “penilaian relatif lebih rendah”,
lainnya “menengah”. Klaster perlu perhatian bila rata-rata gabungannya di bawah
rata-rata NRR keseluruhan; prioritas evaluasi adalah unsur dengan selisih
terbesar. Label ini **relatif antar klaster**, bukan kategori resmi IKM.

## Privasi dan ambang tampilan

- Tidak ada tabel per responden dan tidak ada diagram sebar untuk data aktual.
- Kelompok dengan anggota **kurang dari 5** disembunyikan (“kurang dari 5
  responden”).
- `n < 5`: hasil IKM tidak ditampilkan (“Data tidak cukup”).
- `5 ≤ n < 10`: K-Means tidak dijalankan (“Jumlah data belum mencukupi untuk
  pengelompokan”).
- Batang layanan/titik tren dengan `n < 5` disembunyikan tanpa menyebut `n`
  persis.
- Filter periode hanya per bulan; opsi filter dibangun di server.
- Ambang 5 adalah ketentuan pragmatis, **bukan jaminan anonimitas mutlak**.

## Asumsi

- Data yang dianalisis adalah **lembar turunan** yang sudah dibersihkan, bukan
  lembar survei mentah.
- Tren bulanan mengabaikan filter bulan (memakai filter layanan dan jenis
  kelamin); grafik per layanan mengabaikan filter layanan (memakai filter bulan
  dan jenis kelamin). Hal ini agar perbandingan tetap bermakna.
- Skor 1–4 diperlakukan sebagai skala ordinal yang dianalisis secara numerik.
- Bulan di luar format `YYYY-MM` dianggap kosong dan baris tetap dihitung bila
  U1–U9 valid.
- Seed K-Means tetap agar hasil deterministik untuk data yang sama.

## Keterbatasan

- K-Means memakai jarak Euclidean pada skala ordinal; selisih skor tidak selalu
  bermakna secara psikometrik.
- Label klaster relatif dan bergantung pada data/filter; tidak boleh digeneralisasi
  ke seluruh populasi.
- Elbow dengan ambang 10% adalah pilihan peneliti; sensitivitas ditampilkan agar
  pembaca dapat menilai kestabilannya.
- Silhouette rendah dapat berarti data tidak memiliki struktur klaster yang
  jelas, bukan semata kesalahan algoritme.
- Ambang `n < 5` mengurangi risiko disclosure tetapi tidak menjamin anonimitas.
- Apps Script dapat membatasi akses lintas domain dan memiliki kuota eksekusi.
- **Catatan KU-07:** data uji pada proposal tidak konsisten dengan centroid A,
  WCSS 18,40, dan Silhouette 0,66 yang dicantumkan. Implementasi tidak
  di-hardcode; hasil aktual (centroid A yang berbeda, WCSS 11,20, Silhouette
  0,7603) dilaporkan apa adanya oleh `node tests/run-tests.js`, sedangkan
  centroid B dan pemisahan R1–R5 / R6–R10 terpenuhi.
- **Keamanan riwayat Git:** URL deployment GAS lama pernah tersimpan pada commit
  awal repositori. URL tersebut sudah dihapus dari berkas kerja, tetapi masih
  ada di riwayat. **Rotasi/hentikan deployment lama** sebelum publikasi; jangan
  menulis URL baru ke repositori.

## Pustaka pihak ketiga

| Pustaka | Versi | Lisensi | Penggunaan |
| --- | --- | --- | --- |
| Chart.js | 4.4.1 (CDN jsDelivr) | MIT | Grafik dashboard |

Tidak ada pustaka analitik/ML. IKM dan K-Means diimplementasikan manual di
`core/ikm_kmeans.js`. Google Apps Script dan Google Sheets adalah layanan
platform, bukan pustaka yang di-vendor di repositori.
