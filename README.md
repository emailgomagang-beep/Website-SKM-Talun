# Website SKM Kecamatan Talun

Situs statis Survei Kepuasan Masyarakat (SKM) dan Dashboard Monitoring Indeks
dengan pengelompokan K-Means untuk Kecamatan Talun, Kabupaten Pekalongan.

## Halaman

- `index.html` - formulir survei (halaman utama)
- `dashboard.html` - dashboard monitoring indeks dan K-Means
- `style.css`, `script.js` - tampilan dan logika survei
- `dashboard.css`, `dashboard.js` - tampilan dan logika dashboard
- `apps-script/dashboard-api.gs` - fungsi `doGet` untuk data live dashboard

## Hosting di GitHub Pages

Situs ini berupa file statis, jadi seluruh tampilan survei dan dashboard dapat
dihosting gratis di GitHub Pages. Backend data tetap di Google Apps Script.

1. Buat repository baru di GitHub.
2. Upload **isi folder `Website-SKM-Talun-main`** (bukan folder induknya) ke
   **root repository**. Pastikan `index.html` dan `.nojekyll` berada tepat di
   root, bukan di dalam subfolder.
3. Buka **Settings** > **Pages**.
4. Pada **Source**, pilih **Deploy from a branch**.
5. Pilih branch **main** dan folder **/ (root)**, lalu **Save**.
6. Tunggu 1-2 menit. Situs tersedia di:
   `https://<username>.github.io/<nama-repo>/`

Halaman survei otomatis menjadi halaman awal. Dashboard dapat dibuka dari link
di footer survei atau langsung ke `dashboard.html`.

Contoh lewat terminal:

```bash
cd "C:\Users\Windows\Downloads\Website-SKM-Talun-main\Website-SKM-Talun-main"
git init
git add .
git commit -m "Website SKM Talun"
git branch -M main
git remote add origin https://github.com/<username>/<nama-repo>.git
git push -u origin main
```

Setelah itu, jalankan deployment Apps Script seperti pada bagian berikut agar
dashboard membaca spreadsheet.

## Data dashboard dari spreadsheet

Dashboard **selalu membaca data asli dari spreadsheet** melalui Web App Apps
Script. Tidak ada lagi data contoh, sehingga seluruh angka yang tampil berasal
dari jawaban survei yang masuk.

1. Buka spreadsheet SKM, lalu **Extensions** > **Apps Script**.
2. Pastikan project sudah memiliki `doPost` untuk menyimpan jawaban survei.
3. Tambahkan fungsi `doGet` dari `apps-script/dashboard-api.gs` ke project
   tersebut. Jangan hapus `doPost`.
4. Klik **Deploy** > **New deployment** > **Web app**.
5. Atur **Execute as: Me** dan **Who has access: Anyone**, lalu **Deploy**.
   Jika Web App sudah pernah dideploy, buka **Manage deployments**, edit
   deployment yang ada, pilih **New version**, lalu **Deploy**.
6. Salin URL Web App yang berakhiran `/exec`, lalu sesuaikan `ENDPOINT` di
   `dashboard.js` (dan `script.js` untuk formulir survei).
7. Upload ulang file ke GitHub.

Dashboard membaca **seluruh baris pada sheet pertama** spreadsheet. Spreadsheet
harus memiliki header kolom jawaban `q1` sampai `q9`, ditambah kolom identitas
seperti `tanggal`, `jenis_kelamin`, `usia`, dan `jenis_layanan`.

Jika spreadsheet masih kosong, dashboard menampilkan status
**“Menunggu data survei”**. Begitu ada pengisian baru, data akan otomatis muncul
tanpa perlu memuat ulang halaman.

## Pembaruan data realtime

Dashboard memeriksa data baru secara otomatis setiap **15 detik** selama tab
dibuka. Fitur ini tidak memerlukan server tambahan:

- Data live diambil ulang di latar belakang tanpa menampilkan layar pemuatan.
- Filter, pilihan K, dan posisi halaman tetap dipertahankan saat data diperbarui.
- Jika ada responden baru, ringkasan KPI ditandai dan jumlah responden baru
  ditampilkan pada bilah status di bawah header.
- Jika spreadsheet kosong, dashboard menampilkan status menunggu data dan terus
  memeriksa pengisian baru. Data contoh tidak digunakan sama sekali.
- Jika koneksi gagal, data terakhir tetap ditampilkan dan dashboard mencoba
  menyambung ulang dengan jeda bertahap (hingga 2 menit).
- Pembaruan otomatis dijeda saat tab tidak aktif, lalu langsung menyegarkan data
  ketika tab dibuka kembali.
- Tombol **Realtime** di header dapat dipakai untuk menghentikan atau
  mengaktifkan kembali pembaruan otomatis. Pilihan ini tersimpan di peramban.
- Tombol **Muat Ulang** tetap tersedia untuk pembaruan manual.

Catatan: Google Apps Script boleh sedikit menunda respons (beberapa detik) dan
hasil `doGet` dapat di-cache. Dashboard sudah menambahkan penanda waktu pada
setiap permintaan agar data yang diambil selalu yang terbaru.

## Jika data tidak muncul

- **Muncul pesan “Fungsi skrip tidak ditemukan: doGet”** saat membuka URL
  `/exec?action=dashboard`: fungsi `doGet` belum ada atau deployment belum
  diperbarui. Tambahkan fungsi dari `apps-script/dashboard-api.gs`, lalu
  **Manage deployments** > edit deployment > **New version** > **Deploy**.
- **Spreadsheet kosong**: dashboard menampilkan “Menunggu data survei”. Dashboard
  akan otomatis menampilkan data setelah ada pengisian baru.
- **Data tidak terbaca**: pastikan header kolom `q1` sampai `q9` ada dan sheet
  yang dibaca benar. Jika data berada di sheet lain, isi `SHEET_NAME` pada
  `apps-script/dashboard-api.gs`.
- **Web App tidak bisa diakses publik**: pada deployment, pilih
  **Execute as: Me** dan **Who has access: Anyone**.

## Catatan

- Semua aset memakai path relatif sehingga aman di GitHub Pages.
- Pengiriman survei memakai `mode: "no-cors"` agar tidak gagal karena CORS saat
  situs dihosting di domain lain (misalnya GitHub Pages).
- File `.nojekyll` disertakan agar GitHub Pages tidak memproses situs dengan
  Jekyll.
