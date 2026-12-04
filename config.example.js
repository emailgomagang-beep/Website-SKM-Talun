/*
 * config.example.js — konfigurasi contoh yang AMAN di-commit.
 *
 * Salin menjadi config.js (masuk .gitignore) lalu isi hanya di mesin lokal /
 * server pengelola. Jangan pernah menaruh ID Google Sheet, URL deploy GAS,
 * atau kunci akses apa pun di berkas ini.
 *
 * source:
 *   "auto"      -> deteksi otomatis (lihat dashboard.js)
 *   "synthetic" -> paksa demo data sintetis
 *   "gasRun"    -> paksa google.script.run (halaman HtmlService tertutup)
 *   "gasFetch"  -> paksa fetch JSON publik (hanya bila publicRelease true)
 *
 * publicRelease HANYA boleh true setelah:
 *   1) persetujuan tertulis kecamatan atas publikasi hasil agregat, DAN
 *   2) pengujian KU-09 s.d. KU-13 lulus.
 */
window.SKM_CONFIG = {
  source: "auto",
  demo: false,
  publicRelease: false,
  dashboardEndpoint: "",
  surveyEndpoint: "",
  surveyUrl: "index.html",
};
