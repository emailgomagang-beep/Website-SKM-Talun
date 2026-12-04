/*!
 * synthetic/synthetic-data.js
 * Generator data sintetis deterministik untuk demo GitHub Pages dan pengujian.
 *
 * Data TIDAK mewakili responden nyata. Dibangkitkan dengan PRNG ber-seed tetap
 * sehingga hasil selalu sama. Jumlah baris valid 126 (10 bulan x 12-13 baris)
 * ditambah 3 baris tidak valid untuk mendemonstrasikan penyaringan.
 *
 * Struktur kolom sama persis dengan lembar turunan:
 *   bulan, jenis_pelayanan, jenis_kelamin, U1..U9
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SKM_SYNTHETIC = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SEED = 20260211;
  var BULAN = [
    "2026-02",
    "2026-03",
    "2026-04",
    "2026-05",
    "2026-06",
    "2026-07",
    "2026-08",
    "2026-09",
    "2026-10",
    "2026-11",
  ];
  var LAYANAN = [
    "Surat Pengantar",
    "Legalisir Dokumen",
    "Kartu Keluarga",
    "Akta Kelahiran",
    "Izin Usaha Mikro",
  ];
  var GENDER = ["Laki-laki", "Perempuan"];
  var HEADER = ["bulan", "jenis_pelayanan", "jenis_kelamin"].concat([
    "U1",
    "U2",
    "U3",
    "U4",
    "U5",
    "U6",
    "U7",
    "U8",
    "U9",
  ]);

  var DASAR_LAYANAN = {
    "Surat Pengantar": 3.1,
    "Legalisir Dokumen": 3.5,
    "Kartu Keluarga": 3.0,
    "Akta Kelahiran": 2.9,
    "Izin Usaha Mikro": 2.5,
  };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clampSkor(v) {
    return Math.max(1, Math.min(4, Math.round(v)));
  }

  function profil(i) {
    // Empat karakter penilaian yang berbeda; dipakai untuk membentuk klaster.
    var karakter = [0.45, 0.12, -0.35, -0.72];
    return karakter[i % karakter.length];
  }

  function barisValid(i, rng) {
    var bulanIdx = Math.floor((i * BULAN.length) / 126);
    var bulan = BULAN[Math.min(BULAN.length - 1, bulanIdx)];
    var layanan = LAYANAN[(i * 3 + bulanIdx) % LAYANAN.length];
    var gender = GENDER[(i + bulanIdx) % GENDER.length];
    var dasar = DASAR_LAYANAN[layanan];
    var tren = bulanIdx * 0.015;
    var offset = profil(i) + (gender === "Perempuan" ? 0.04 : 0);
    var kritikal = i % 4 === 3;

    var skor = [];
    for (var d = 0; d < 9; d++) {
      var noise = (rng() - 0.5) * 0.55;
      var nilai = dasar + tren + offset + noise;
      if (kritikal && (d === 2 || d === 7)) nilai -= 0.55;
      skor.push(clampSkor(nilai));
    }

    // Sebagian responden memberi nilai seragam untuk variasi klaster.
    if (i % 19 === 0) {
      var seragam = clampSkor(dasar + tren + offset);
      for (var s = 0; s < skor.length; s++) skor[s] = seragam;
    }

    return [bulan, layanan, gender].concat(skor);
  }

  function generateMatrix() {
    var rng = mulberry32(SEED);
    var matrix = [HEADER.slice()];
    for (var i = 0; i < 126; i++) matrix.push(barisValid(i, rng));

    // Baris tidak valid: skor 0, kosong, dan teks. Harus dikeluarkan tanpa
    // imputasi; jumlahnya dilaporkan sebagai n_excluded.
    matrix.push(["2026-04", "Surat Pengantar", "Laki-laki", 0, 3, 3, 3, 3, 3, 3, 3, 3]);
    matrix.push(["2026-07", "Kartu Keluarga", "Perempuan", 3, 3, 3, 3, "", 3, 3, 3, 3]);
    matrix.push([
      "2026-09",
      "Akta Kelahiran",
      "Laki-laki",
      3,
      3,
      3,
      3,
      3,
      3,
      "teks",
      3,
      3,
    ]);

    return matrix;
  }

  return {
    SEED: SEED,
    BULAN: BULAN.slice(),
    LAYANAN: LAYANAN.slice(),
    GENDER: GENDER.slice(),
    HEADER: HEADER.slice(),
    generateMatrix: generateMatrix,
  };
});
