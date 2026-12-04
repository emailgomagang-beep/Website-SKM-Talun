#!/usr/bin/env node
/*!
 * tests/run-tests.js
 * Pengujian otomatis tanpa dependensi: node tests/run-tests.js
 *
 * Cakupan: KU-01 s.d. KU-08, KU-11 (otomatis sebagian), KU-12, KU-14,
 * determinisme, dan pemeriksaan JSON tanpa data per responden.
 */
"use strict";

var path = require("path");
var CORE = require(path.join(__dirname, "..", "core", "ikm_kmeans.js"));
var SYNTH = require(path.join(__dirname, "..", "synthetic", "synthetic-data.js"));

var lulus = 0;
var gagal = 0;
var peringatan = [];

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

function test(nama, fn) {
  try {
    fn();
    lulus++;
    console.log("PASS  " + nama);
  } catch (err) {
    gagal++;
    console.log("FAIL  " + nama);
    console.log("      " + (err && err.message ? err.message : err));
  }
}

function assert(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}

function approx(aktual, harapan, toleransi, label) {
  var tol = toleransi == null ? 0.01 : toleransi;
  if (Math.abs(aktual - harapan) > tol) {
    throw new Error(
      (label || "nilai") +
        ": aktual " +
        aktual +
        ", harapan " +
        harapan +
        " (toleransi " +
        tol +
        ")"
    );
  }
}

function approxArray(aktual, harapan, toleransi, label) {
  assert(
    Array.isArray(aktual) && aktual.length === harapan.length,
    (label || "array") + ": panjang tidak sama"
  );
  for (var i = 0; i < harapan.length; i++) {
    approx(aktual[i], harapan[i], toleransi, (label || "array") + "[" + i + "]");
  }
}

function row(bulan, layanan, gender, skor) {
  return [bulan, layanan, gender].concat(skor);
}

function matrix(rows) {
  return [HEADER.slice()].concat(rows);
}

function parse(rows) {
  var hasil = CORE.parseTable(matrix(rows));
  assert(hasil.ok, "parseTable gagal: " + hasil.error);
  return hasil;
}

function analisis(rows, query, meta) {
  var opsi = CORE.buildOptions(rows);
  var dasar = {
    sumber: "sintetis",
    generatedAt: "2026-01-01T00:00:00.000Z",
    nExcluded: 0,
  };
  if (meta) {
    for (var k in meta) if (Object.prototype.hasOwnProperty.call(meta, k)) dasar[k] = meta[k];
  }
  return CORE.runAnalysis(rows, query || {}, opsi, dasar);
}

function scores(v) {
  return [v, v, v, v, v, v, v, v, v];
}

// ---------------------------------------------------------------------------
// KU-01
// ---------------------------------------------------------------------------
test("KU-01 lima responden terbaca", function () {
  var rows = [];
  for (var i = 0; i < 5; i++) {
    rows.push(row("2026-02", "Surat Pengantar", "Laki-laki", scores(3)));
  }
  var hasil = parse(rows);
  assert(hasil.rows.length === 5, "jumlah responden harus 5");
  assert(hasil.excluded === 0, "tidak ada baris dikeluarkan");
});

// ---------------------------------------------------------------------------
// KU-02
// ---------------------------------------------------------------------------
test("KU-02 NRR, NRRT, IKM, dan mutu sesuai Tabel 3.3", function () {
  var rows = [
    row("2026-02", "A", "Laki-laki", [4, 4, 3, 4, 3, 4, 4, 3, 3]),
    row("2026-02", "A", "Laki-laki", [3, 3, 3, 4, 3, 3, 3, 2, 3]),
    row("2026-02", "A", "Perempuan", [4, 3, 4, 4, 4, 4, 4, 3, 4]),
    row("2026-02", "A", "Perempuan", [2, 3, 2, 3, 3, 3, 3, 2, 2]),
    row("2026-02", "A", "Laki-laki", [3, 4, 3, 4, 3, 3, 4, 3, 3]),
  ];
  var parsed = parse(rows);
  var nrr = CORE.computeNRR(parsed.rows);
  approxArray(
    nrr,
    [3.2, 3.4, 3.0, 3.8, 3.2, 3.4, 3.6, 2.6, 3.0],
    0.001,
    "NRR"
  );
  var nrrt = CORE.computeIKMFromNRR(nrr) / 25;
  approx(nrrt, 3.2444, 0.0001, "jumlah NRRT");

  var hasil = analisis(parsed.rows, {}, { nExcluded: parsed.excluded });
  assert(hasil.ok, hasil.error);
  approx(hasil.data.ikm.value, 81.11, 0.01, "IKM");
  assert(hasil.data.ikm.mutu === "B", "mutu harus B");
  assert(hasil.data.ikm.kinerja === "Baik", "kinerja harus Baik");
});

// ---------------------------------------------------------------------------
// KU-03
// ---------------------------------------------------------------------------
test("KU-03 skor tidak valid dikeluarkan, 1 dan 4 diterima, tanpa deduplikasi", function () {
  var rows = [
    row("2026-02", "A", "Laki-laki", [0, 2, 2, 2, 2, 2, 2, 2, 2]),
    row("2026-02", "A", "Laki-laki", [5, 2, 2, 2, 2, 2, 2, 2, 2]),
    row("2026-02", "A", "Laki-laki", [2, 2, 2, 2, "", 2, 2, 2, 2]),
    row("2026-02", "A", "Laki-laki", [2, 2, 2, 2, 2, 2, "teks", 2, 2]),
    row("2026-02", "A", "Laki-laki", scores(1)),
    row("2026-02", "A", "Laki-laki", scores(1)),
    row("2026-02", "A", "Laki-laki", scores(4)),
    row("2026-02", "A", "Laki-laki", scores(2)),
    row("2026-02", "A", "Laki-laki", scores(3)),
  ];
  var parsed = parse(rows);
  assert(parsed.rows.length === 5, "harus ada 5 baris valid");
  assert(parsed.excluded === 4, "harus ada 4 baris dikeluarkan");
  assert(
    parsed.rows.filter(function (r) {
      return r.U1 === 1;
    }).length === 2,
    "dua baris identik tidak boleh dideduplikasi"
  );
});

// ---------------------------------------------------------------------------
// KU-04
// ---------------------------------------------------------------------------
test("KU-04 batas mutu A-D dari nilai yang sudah dibulatkan", function () {
  var kasus = [
    [64.99, "D"],
    [65.0, "C"],
    [76.6, "C"],
    [76.61, "B"],
    [88.3, "B"],
    [88.31, "A"],
  ];
  kasus.forEach(function (k) {
    var mutu = CORE.mutuFromIKM(k[0]);
    assert(
      mutu.mutu === k[1],
      "IKM " + k[0] + " harus " + k[1] + ", bukan " + mutu.mutu
    );
  });
  assert(CORE.mutuFromIKM(65).kinerja === "Kurang baik", "istilah C harus Kurang baik");
  assert(CORE.mutuFromIKM(64.99).kinerja === "Tidak baik", "istilah D harus Tidak baik");
});

// ---------------------------------------------------------------------------
// KU-05
// ---------------------------------------------------------------------------
test("KU-05 filter menghitung ulang jumlah, IKM, NRR, dan klaster", function () {
  var rows = [];
  var i;
  for (i = 0; i < 12; i++) {
    var bulan = i < 6 ? "2026-02" : "2026-03";
    var layanan = i < 6 ? "Surat Pengantar" : "Legalisir Dokumen";
    var gender = i % 3 === 0 ? "Perempuan" : "Laki-laki";
    var dasar = i < 6 ? 4 : 2;
    rows.push(row(bulan, layanan, gender, scores(dasar)));
  }
  var parsed = parse(rows);
  var semua = analisis(parsed.rows, {});
  assert(semua.ok, semua.error);
  assert(semua.data.n_valid === 12, "tanpa filter harus 12");

  var perBulan = analisis(parsed.rows, { bulan: "2026-03" });
  assert(perBulan.data.n_valid === 6, "filter bulan harus 6");
  approx(perBulan.data.ikm.value, 50, 0.01, "IKM bulan 2026-03");
  assert(
    perBulan.data.ikm.value !== semua.data.ikm.value,
    "IKM harus berubah setelah filter"
  );

  var perLayanan = analisis(parsed.rows, { jenis_pelayanan: "Surat Pengantar" });
  assert(perLayanan.data.n_valid === 6, "filter layanan harus 6");
  assert(perLayanan.data.nrr[0] !== semua.data.nrr[0], "NRR harus dihitung ulang");

  var perGender = analisis(parsed.rows, { jenis_kelamin: "Perempuan" });
  assert(perGender.data.n_valid === 4, "filter gender harus 4");
  assert(perGender.data.ikm === null, "n < 5 tidak boleh menampilkan IKM");
  assert(
    perGender.data.pesan.join(" ").indexOf("Data tidak cukup") !== -1,
    "pesan data tidak cukup harus muncul"
  );

  var sempit = analisis(parsed.rows, {
    bulan: "2026-03",
    jenis_pelayanan: "Legalisir Dokumen",
    jenis_kelamin: "Perempuan",
  });
  assert(sempit.data.n_valid < 5, "kombinasi filter harus kurang dari 5");
  assert(sempit.data.ikm === null, "kombinasi < 5 tidak boleh menampilkan IKM");
  assert(sempit.data.kmeans.status === "tidak_tersedia", "K-Means tidak jalan");
});

// ---------------------------------------------------------------------------
// KU-06
// ---------------------------------------------------------------------------
test("KU-06 penambahan satu baris menambah jumlah dan menghitung ulang", function () {
  var rows = [];
  for (var i = 0; i < 10; i++) {
    rows.push(row("2026-02", "A", "Laki-laki", scores(2 + (i % 2))));
  }
  var sebelum = analisis(parse(rows).rows, {});
  assert(sebelum.data.n_valid === 10, "awal harus 10");

  rows.push(row("2026-02", "A", "Laki-laki", scores(4)));
  var sesudah = analisis(parse(rows).rows, {});
  assert(sesudah.data.n_valid === 11, "setelah tambah harus 11");
  assert(
    sesudah.data.ikm.value !== sebelum.data.ikm.value,
    "IKM harus dihitung ulang"
  );
});

// ---------------------------------------------------------------------------
// KU-07
// ---------------------------------------------------------------------------
test("KU-07 sepuluh responden menghasilkan k=2 dan pemisahan klaster", function () {
  var baris = [
    [4, 4, 4, 4, 3, 4, 4, 3, 3],
    [4, 4, 4, 4, 4, 4, 4, 3, 3],
    [4, 4, 4, 4, 3, 4, 4, 3, 3],
    [4, 4, 4, 4, 4, 4, 4, 3, 3],
    [4, 4, 3, 4, 3, 4, 4, 3, 3],
    [2, 2, 1, 2, 2, 2, 1, 2, 2],
    [2, 1, 2, 2, 1, 2, 2, 2, 1],
    [1, 2, 2, 1, 2, 2, 2, 1, 2],
    [2, 2, 2, 2, 1, 1, 2, 2, 2],
    [1, 1, 2, 2, 2, 2, 1, 2, 1],
  ];
  var rows = baris.map(function (s) {
    return row("2026-02", "A", "Laki-laki", s);
  });
  var parsed = parse(rows);
  var opsi = CORE.buildOptions(parsed.rows);
  var hasil = CORE.runAnalysis(parsed.rows, {}, opsi, {
    sumber: "sintetis",
    generatedAt: "2026-01-01T00:00:00.000Z",
  });
  assert(hasil.ok, hasil.error);
  assert(hasil.data.kmeans.status === "ok", "status K-Means harus ok");
  assert(hasil.data.kmeans.k === 2, "k harus 2 karena n/5 = 2");

  var points = baris;
  var run = CORE.runKMeansBest(points, 2, CORE.SEED_BAWAAN, CORE.RESTART);
  assert(run, "runKMeansBest harus mengembalikan hasil");
  var klasterA = run.assignments[0];
  var klasterB = run.assignments[5];
  assert(
    run.assignments.slice(0, 5).every(function (a) {
      return a === klasterA;
    }),
    "R1-R5 harus satu klaster"
  );
  assert(
    run.assignments.slice(5).every(function (a) {
      return a === klasterB;
    }),
    "R6-R10 harus satu klaster"
  );
  assert(klasterA !== klasterB, "dua klaster harus berbeda");

  var harapanA = [3.6, 3.6, 3.8, 3.8, 3.6, 3.8, 3.8, 3.6, 3.6];
  var harapanB = [1.6, 1.6, 1.8, 1.8, 1.6, 1.8, 1.6, 1.8, 1.6];
  var centA = run.centroids[klasterA];
  var centB = run.centroids[klasterB];

  // Pastikan pemetaan klaster A/B tidak tertukar.
  var cocokLangsung = 0;
  var cocokTukar = 0;
  for (var i = 0; i < 9; i++) {
    cocokLangsung += Math.abs(centA[i] - harapanA[i]) + Math.abs(centB[i] - harapanB[i]);
    cocokTukar += Math.abs(centA[i] - harapanB[i]) + Math.abs(centB[i] - harapanA[i]);
  }
  if (cocokTukar < cocokLangsung) {
    var tukar = centA;
    centA = centB;
    centB = tukar;
  }

  approxArray(centB, harapanB, 0.01, "centroid B");

  var selisih = [];
  for (i = 0; i < 9; i++) {
    if (Math.abs(centA[i] - harapanA[i]) > 0.01) {
      selisih.push("U" + (i + 1) + " aktual " + centA[i].toFixed(2) + " vs harapan " + harapanA[i].toFixed(2));
    }
  }
  var sil = CORE.silhouetteScore(points, run.assignments);
  if (selisih.length) {
    peringatan.push(
      "KU-07 centroid A berbeda dari proposal: " + selisih.join("; ")
    );
  }
  if (Math.abs(run.wcss - 18.4) > 0.01) {
    peringatan.push(
      "KU-07 WCSS aktual " +
        run.wcss.toFixed(2) +
        " vs harapan proposal 18,40 (data uji tidak konsisten dengan nilai harapan)."
    );
  }
  if (sil === null || Math.abs(sil - 0.66) > 0.01) {
    peringatan.push(
      "KU-07 Silhouette aktual " +
        (sil === null ? "null" : sil.toFixed(4)) +
        " vs harapan proposal 0,66 (data uji tidak konsisten dengan nilai harapan)."
    );
  }
  console.log(
    "      INFO KU-07: centroid A=[" +
      centA
        .map(function (v) {
          return v.toFixed(2);
        })
        .join("; ") +
      "], WCSS=" +
      run.wcss.toFixed(2) +
      ", Silhouette=" +
      (sil === null ? "null" : sil.toFixed(4))
  );
});

// ---------------------------------------------------------------------------
// KU-08
// ---------------------------------------------------------------------------
test("KU-08 k di luar rentang ditolak dan data tidak valid ditandai", function () {
  var rows = [];
  for (var i = 0; i < 10; i++) {
    rows.push(row("2026-02", "A", "Laki-laki", scores(2 + (i % 2))));
  }
  var parsed = parse(rows);
  var opsi = CORE.buildOptions(parsed.rows);

  var k1 = CORE.runAnalysis(parsed.rows, { k: "1" }, opsi, {});
  assert(!k1.ok, "k=1 harus ditolak");
  assert(k1.error.indexOf("minimal 2") !== -1, "pesan k=1 harus jelas");

  var k3 = CORE.runAnalysis(parsed.rows, { k: "3" }, opsi, {});
  assert(!k3.ok, "k=3 harus ditolak karena kmax=2");
  assert(k3.error.indexOf("2..2") !== -1, "pesan rentang k harus muncul");

  var k2 = CORE.runAnalysis(parsed.rows, { k: "2" }, opsi, {});
  assert(k2.ok, "k=2 harus diterima");

  assert(!CORE.validateAggregate(null).ok, "null harus dianggap data tidak tersedia");
  assert(
    !CORE.validateAggregate({ ok: false, error: "x" }).ok,
    "ok:false harus dianggap data tidak tersedia"
  );
  assert(
    !CORE.validateAggregate({ ok: true, sumber: "asing" }).ok,
    "sumber asing harus ditolak"
  );
});

// ---------------------------------------------------------------------------
// KU-12
// ---------------------------------------------------------------------------
test("KU-12 whitelist parameter dan nilai filter ditegakkan", function () {
  var rows = [];
  for (var i = 0; i < 10; i++) {
    rows.push(row("2026-02", "A", "Laki-laki", scores(3)));
  }
  var parsed = parse(rows);
  var opsi = CORE.buildOptions(parsed.rows);

  assert(!CORE.validateQuery({ sheet: "data" }, opsi).ok, "nama sheet harus ditolak");
  assert(!CORE.validateQuery({ range: "A1:J9" }, opsi).ok, "rentang sel harus ditolak");
  assert(
    !CORE.validateQuery({ bulan: "2099-01" }, opsi).ok,
    "bulan tak dikenal harus ditolak"
  );
  assert(
    !CORE.validateQuery({ jenis_pelayanan: "Palsu" }, opsi).ok,
    "layanan tak dikenal harus ditolak"
  );
  assert(
    !CORE.validateQuery({ jenis_kelamin: "X" }, opsi).ok,
    "gender tak dikenal harus ditolak"
  );
  assert(!CORE.validateQuery({ k: "abc" }, opsi).ok, "k bukan angka harus ditolak");

  var ok = CORE.validateQuery(
    { bulan: "2026-02", jenis_pelayanan: "A", jenis_kelamin: "Laki-laki", k: "2" },
    opsi
  );
  assert(ok.ok, "parameter yang diizinkan harus diterima");
  assert(ok.query.k === 2, "k harus dikonversi menjadi angka");
});

// ---------------------------------------------------------------------------
// KU-13 (bagian otomatis)
// ---------------------------------------------------------------------------
test("KU-13 skema lembar turunan ketat; kolom tambahan berisi data ditolak", function () {
  var dasar = [
    row("2026-02", "A", "Laki-laki", scores(3)),
    row("2026-02", "A", "Perempuan", scores(4)),
  ];

  var kosong = matrix(dasar);
  kosong[0] = kosong[0].concat(["catatan"]);
  kosong[1] = kosong[1].concat([""]);
  kosong[2] = kosong[2].concat([""]);
  var okKosong = CORE.parseTable(kosong);
  assert(okKosong.ok, "kolom tambahan kosong harus diabaikan: " + okKosong.error);

  var berisi = JSON.parse(JSON.stringify(kosong));
  berisi[1][berisi[1].length - 1] = "teks bebas";
  var tolak = CORE.parseTable(berisi);
  assert(!tolak.ok, "kolom tambahan berisi data harus ditolak");
  assert(tolak.error.indexOf("di luar skema") !== -1, "pesan skema harus muncul");

  var tanpaNama = matrix(dasar);
  tanpaNama[0] = tanpaNama[0].concat([""]);
  tanpaNama[1] = tanpaNama[1].concat(["isi"]);
  tanpaNama[2] = tanpaNama[2].concat([""]);
  var tolakTanpaNama = CORE.parseTable(tanpaNama);
  assert(!tolakTanpaNama.ok, "kolom tanpa nama berisi data harus ditolak");

  var kurang = matrix(dasar);
  kurang[0] = kurang[0].slice(0, kurang[0].length - 1);
  kurang[1] = kurang[1].slice(0, kurang[1].length - 1);
  kurang[2] = kurang[2].slice(0, kurang[2].length - 1);
  var tolakKurang = CORE.parseTable(kurang);
  assert(!tolakKurang.ok, "kolom wajib yang hilang harus ditolak");
  assert(tolakKurang.error.indexOf("wajib") !== -1, "pesan kolom wajib harus muncul");
});

// ---------------------------------------------------------------------------
// KU-14
// ---------------------------------------------------------------------------
test("KU-14 ambang n untuk IKM, K-Means, dan klaster kecil", function () {
  function buat(n, nilai) {
    var rows = [];
    for (var i = 0; i < n; i++) {
      rows.push(row("2026-02", "A", "Laki-laki", scores(nilai)));
    }
    return parse(rows).rows;
  }

  var n9 = analisis(buat(9, 3), {});
  assert(n9.ok, n9.error);
  assert(n9.data.ikm !== null, "n=9 masih boleh menampilkan IKM");
  assert(n9.data.kmeans.status === "data_belum_cukup", "n=9 belum boleh K-Means");
  assert(
    n9.data.pesan.join(" ").indexOf("belum mencukupi") !== -1,
    "pesan belum mencukupi harus ada"
  );

  var n10 = analisis(buat(10, 3), {});
  assert(n10.data.kmeans.status === "ok", "n=10 harus menjalankan K-Means");
  assert(n10.data.kmeans.k === 2, "n=10 harus k=2");

  var rowsCampur = [];
  for (var i = 0; i < 4; i++) {
    rowsCampur.push(row("2026-02", "A", "Laki-laki", scores(1)));
  }
  for (i = 0; i < 6; i++) {
    rowsCampur.push(row("2026-02", "A", "Laki-laki", scores(4)));
  }
  var kecil = analisis(parse(rowsCampur).rows, {});
  var klasterKecil = kecil.data.kmeans.klaster.filter(function (k) {
    return k.ukuran === "<5";
  });
  assert(klasterKecil.length === 1, "klaster 4 anggota harus dilaporkan '<5'");
  assert(klasterKecil[0].centroid === null, "centroid klaster kecil tidak boleh tampil");
  assert(
    klasterKecil[0].rataGabungan === null,
    "rata-rata klaster kecil tidak boleh tampil"
  );

  var n4 = analisis(buat(4, 3), {});
  assert(n4.data.ikm === null, "n=4 tidak boleh menampilkan IKM");
  assert(n4.data.nrr === null, "n=4 tidak boleh menampilkan NRR");
  assert(n4.data.kmeans.status === "tidak_tersedia", "n=4 tidak ada K-Means");
  assert(
    n4.data.pesan.join(" ").indexOf("Data tidak cukup") !== -1,
    "pesan data tidak cukup harus ada"
  );
});

// ---------------------------------------------------------------------------
// KU-11 (otomatis sebagian)
// ---------------------------------------------------------------------------
test("KU-11 semua kombinasi filter sintetis tidak membocorkan kelompok kecil", function () {
  var parsed = CORE.parseTable(SYNTH.generateMatrix());
  assert(parsed.ok, parsed.error);
  assert(parsed.rows.length === 126, "data sintetis harus 126 baris valid");
  assert(parsed.excluded === 3, "data sintetis harus 3 baris dikeluarkan");
  var opsi = CORE.buildOptions(parsed.rows);
  assert(opsi.bulan.length === 10, "harus ada 10 bulan");
  assert(opsi.jenis_pelayanan.length === 5, "harus ada 5 jenis layanan");
  assert(opsi.jenis_kelamin.length === 2, "harus ada 2 jenis kelamin");

  var bulanOpsi = [""].concat(opsi.bulan);
  var layananOpsi = [""].concat(opsi.jenis_pelayanan);
  var genderOpsi = [""].concat(opsi.jenis_kelamin);
  var kombinasi = 0;

  bulanOpsi.forEach(function (b) {
    layananOpsi.forEach(function (l) {
      genderOpsi.forEach(function (g) {
        kombinasi++;
        var res = CORE.runAnalysis(
          parsed.rows,
          { bulan: b, jenis_pelayanan: l, jenis_kelamin: g },
          opsi,
          {
            sumber: "sintetis",
            generatedAt: "2026-01-01T00:00:00.000Z",
            nExcluded: parsed.excluded,
          }
        );
        assert(res.ok, "kombinasi " + b + "/" + l + "/" + g + ": " + res.error);
        var valid = CORE.validateAggregate(res.data);
        assert(valid.ok, "kombinasi filter: " + valid.error);

        res.data.kmeans.klaster.forEach(function (k) {
          if (typeof k.ukuran === "number") {
            assert(k.ukuran >= 5, "klaster dengan n>=5 wajib >=5");
          } else {
            assert(k.ukuran === "<5", "ukuran klaster kecil harus '<5'");
            assert(k.centroid === null, "centroid klaster kecil bocor");
            assert(k.rataGabungan === null, "rata-rata klaster kecil bocor");
          }
        });

        res.data.trenBulanan.forEach(function (t) {
          if (t.suppressed) {
            assert(t.ikm === null, "titik tren tersembunyi tidak boleh berisi IKM");
            assert(!("n" in t), "titik tren tidak boleh membocorkan n");
          }
        });
        res.data.perLayanan.forEach(function (t) {
          if (t.suppressed) {
            assert(t.ikm === null, "batang layanan tersembunyi tidak boleh berisi IKM");
            assert(!("n" in t), "batang layanan tidak boleh membocorkan n");
          }
        });
      });
    });
  });

  assert(kombinasi === 11 * 6 * 3, "harus menguji 198 kombinasi filter");
});

// ---------------------------------------------------------------------------
// Determinisme dan bentuk JSON
// ---------------------------------------------------------------------------
test("Dua kali run dengan seed sama menghasilkan keluaran identik", function () {
  var a1 = SYNTH.generateMatrix();
  var a2 = SYNTH.generateMatrix();
  assert(JSON.stringify(a1) === JSON.stringify(a2), "generator sintetis harus deterministik");

  var parsed = CORE.parseTable(a1);
  var opsi = CORE.buildOptions(parsed.rows);
  var meta = {
    sumber: "sintetis",
    generatedAt: "2026-01-01T00:00:00.000Z",
    nExcluded: parsed.excluded,
  };
  var r1 = CORE.runAnalysis(parsed.rows, { bulan: "2026-05" }, opsi, meta);
  var r2 = CORE.runAnalysis(parsed.rows, { bulan: "2026-05" }, opsi, meta);
  assert(r1.ok && r2.ok, "analisis harus berhasil");
  assert(
    JSON.stringify(r1.data) === JSON.stringify(r2.data),
    "hasil K-Means harus deterministik"
  );
});

test("JSON mode aktual tidak memuat field per responden", function () {
  var parsed = CORE.parseTable(SYNTH.generateMatrix());
  var opsi = CORE.buildOptions(parsed.rows);
  var res = CORE.runAnalysis(parsed.rows, {}, opsi, {
    sumber: "sintetis",
    generatedAt: "2026-01-01T00:00:00.000Z",
    nExcluded: parsed.excluded,
  });
  assert(res.ok, res.error);
  var teks = JSON.stringify(res.data);
  assert(teks.indexOf('"U1"') === -1, "kunci U1 tidak boleh ada di JSON");
  assert(teks.indexOf('"rows"') === -1, "kunci rows tidak boleh ada di JSON");
  assert(teks.indexOf('"responden"') === -1, "kunci responden tidak boleh ada di JSON");

  var aktual = JSON.parse(teks);
  aktual.sumber = "aktual";
  delete aktual.titikSintetis;
  assert(CORE.validateAggregate(aktual).ok, "JSON aktual valid harus diterima");

  var bocor = JSON.parse(teks);
  bocor.sumber = "aktual";
  bocor.titikSintetis = { titik: [] };
  assert(!CORE.validateAggregate(bocor).ok, "titik sintetis pada data aktual harus ditolak");
});

// ---------------------------------------------------------------------------
// Ringkasan
// ---------------------------------------------------------------------------
console.log("");
if (peringatan.length) {
  console.log("PERINGATAN / SELISIH:");
  peringatan.forEach(function (p) {
    console.log("  - " + p);
  });
  console.log("");
}
console.log(
  "Ringkasan: " + lulus + " lulus, " + gagal + " gagal, " + peringatan.length + " peringatan."
);
process.exit(gagal ? 1 : 0);
