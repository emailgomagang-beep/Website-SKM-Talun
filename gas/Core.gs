/* DIBANGKITKAN oleh scripts/build-gas.js. Jangan sunting manual.
   Sumber: core/ikm_kmeans.js */
/*!
 * core/ikm_kmeans.js
 * Modul inti perhitungan Indeks Kepuasan Masyarakat (IKM) dan K-Means.
 *
 * Modul ini murni: tidak mengakses DOM, jaringan, localStorage, atau
 * Google Apps Script. Dipakai oleh:
 *   - browser (dashboard demo sintetis),
 *   - Node.js (tests/run-tests.js),
 *   - Google Apps Script (salinan gas/Core.gs hasil scripts/build-gas.js).
 *
 * Referensi:
 *   - PermenPANRB No. 14 Tahun 2017 (IKM, 9 unsur, skala 1-4).
 *   - K-Means++ (Arthur & Vassilvitskii, 2007) + Lloyd (1957).
 *   - Silhouette (Rousseeuw, 1987); interpretasi Kaufman & Rousseeuw (1990).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SKM_CORE = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var UNSUR = [
    { kode: "U1", nama: "Persyaratan" },
    { kode: "U2", nama: "Sistem, mekanisme, dan prosedur" },
    { kode: "U3", nama: "Waktu penyelesaian" },
    { kode: "U4", nama: "Biaya/tarif" },
    { kode: "U5", nama: "Produk spesifikasi jenis pelayanan" },
    { kode: "U6", nama: "Kompetensi pelaksana" },
    { kode: "U7", nama: "Perilaku pelaksana" },
    { kode: "U8", nama: "Penanganan pengaduan, saran, dan masukan" },
    { kode: "U9", nama: "Sarana dan prasarana" },
  ];

  var U_CODES = UNSUR.map(function (u) {
    return u.kode;
  });
  var KOLOM_IDENTITAS = ["bulan", "jenis_pelayanan", "jenis_kelamin"];
  var KOLOM_WAJIB = KOLOM_IDENTITAS.concat(U_CODES);
  var MIN_IKM = 5;
  var MIN_KMEANS = 10;
  var KMAKS_GLOBAL = 6;
  var MAKS_ITERASI = 100;
  var RESTART = 10;
  var SEED_BAWAAN = 20261030;
  var AMBANG_ELBOW = 10;

  var LABEL_MUTU = {
    A: "Sangat baik",
    B: "Baik",
    C: "Kurang baik",
    D: "Tidak baik",
  };

  // -------------------------------------------------------------------------
  // Utilitas umum
  // -------------------------------------------------------------------------

  function round(v, digit) {
    var f = Math.pow(10, digit == null ? 2 : digit);
    return Math.round((v + Number.EPSILON) * f) / f;
  }

  function mean(arr) {
    if (!arr || !arr.length) return 0;
    var total = 0;
    for (var i = 0; i < arr.length; i++) total += arr[i];
    return total / arr.length;
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function isBlank(v) {
    return v === null || v === undefined || String(v).trim() === "";
  }

  function cleanText(v) {
    return String(v == null ? "" : v)
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeHeader(v) {
    var s = cleanText(v).toLowerCase().replace(/\s+/g, "_");
    if (/^u[1-9]$/.test(s)) return s.toUpperCase();
    return s;
  }

  function uniqueSorted(arr) {
    var seen = {};
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var v = arr[i];
      if (v !== "" && !seen[v]) {
        seen[v] = true;
        out.push(v);
      }
    }
    out.sort(function (a, b) {
      return a.localeCompare(b, "id");
    });
    return out;
  }

  function indexOf(arr, v) {
    for (var i = 0; i < arr.length; i++) if (arr[i] === v) return i;
    return -1;
  }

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

  function dist2(a, b) {
    var s = 0;
    for (var i = 0; i < a.length; i++) {
      var d = a[i] - b[i];
      s += d * d;
    }
    return s;
  }

  function dist(a, b) {
    return Math.sqrt(dist2(a, b));
  }

  // -------------------------------------------------------------------------
  // Pembacaan tabel (lembar turunan)
  // -------------------------------------------------------------------------

  function parseScore(v) {
    if (typeof v === "number") {
      return Number.isInteger(v) && v >= 1 && v <= 4 ? v : null;
    }
    if (typeof v === "string") {
      var s = v.trim();
      if (!/^[1-4](\.0+)?$/.test(s)) return null;
      return parseInt(s, 10);
    }
    return null;
  }

  function parseMonth(v) {
    if (Object.prototype.toString.call(v) === "[object Date]") {
      if (isNaN(v.getTime())) return "";
      return v.getFullYear() + "-" + pad2(v.getMonth() + 1);
    }
    var s = cleanText(v);
    var m = s.match(/^(\d{4})-(\d{1,2})$/);
    if (!m) return "";
    var bulan = parseInt(m[2], 10);
    if (bulan < 1 || bulan > 12) return "";
    return m[1] + "-" + pad2(bulan);
  }

  /**
   * Mengubah matriks sheet (baris pertama header) menjadi baris tervalidasi.
   * Baris dengan U1..U9 tidak lengkap / bukan bilangan bulat 1..4 dikeluarkan.
   *
   * @param {Array<Array>} matrix
   * @param {{strictHeaders?: boolean}} [opts]
   * @returns {{ok:true, rows:Array, excluded:number, headers:string[]}
   *          |{ok:false, error:string}}
   */
  function parseTable(matrix, opts) {
    opts = opts || {};
    if (!Array.isArray(matrix) || !matrix.length) {
      return { ok: false, error: "Lembar data kosong." };
    }

    var headerRow = matrix[0] || [];
    var headers = [];
    var index = {};
    var used = [];
    var i;
    var r;

    for (i = 0; i < headerRow.length; i++) {
      var h = normalizeHeader(headerRow[i]);
      headers.push(h);
      if (h) {
        if (index[h] !== undefined) {
          return { ok: false, error: "Kolom ganda pada header: " + h + "." };
        }
        index[h] = i;
      }
    }

    // Kolom dianggap terpakai hanya bila ada isinya. Kolom tambahan yang
    // kosong (termasuk yang punya header) diabaikan; kolom tambahan berisi
    // data ditolak oleh pemeriksaan strictHeaders di bawah.
    for (i = 0; i < headerRow.length; i++) {
      for (r = 1; r < matrix.length; r++) {
        if (!isBlank((matrix[r] || [])[i])) {
          used.push(i);
          break;
        }
      }
    }

    if (opts.strictHeaders !== false) {
      for (i = 0; i < used.length; i++) {
        var kolom = headers[used[i]];
        if (!kolom) {
          return {
            ok: false,
            error: "Ada kolom tanpa nama yang berisi data. Lembar turunan harus memakai kolom persis.",
          };
        }
        if (indexOf(KOLOM_WAJIB, kolom) === -1) {
          return {
            ok: false,
            error:
              "Kolom di luar skema lembar turunan: " +
              kolom +
              ". Hanya bulan, jenis_pelayanan, jenis_kelamin, dan U1..U9.",
          };
        }
      }
    }

    var missing = [];
    for (i = 0; i < KOLOM_WAJIB.length; i++) {
      if (index[KOLOM_WAJIB[i]] === undefined) missing.push(KOLOM_WAJIB[i]);
    }
    if (missing.length) {
      return {
        ok: false,
        error: "Kolom wajib tidak ditemukan: " + missing.join(", ") + ".",
      };
    }

    var rows = [];
    var excluded = 0;

    for (r = 1; r < matrix.length; r++) {
      var raw = matrix[r] || [];
      var adaIsi = false;
      for (i = 0; i < used.length; i++) {
        if (!isBlank(raw[used[i]])) {
          adaIsi = true;
          break;
        }
      }
      if (!adaIsi) continue;

      var row = {};
      var valid = true;
      for (i = 0; i < KOLOM_IDENTITAS.length; i++) {
        var key = KOLOM_IDENTITAS[i];
        var nilai = cleanText(raw[index[key]]);
        if (key === "bulan") nilai = parseMonth(raw[index[key]]);
        row[key] = nilai;
      }
      if (!row.jenis_pelayanan) row.jenis_pelayanan = "Tidak disebutkan";
      if (!row.jenis_kelamin) row.jenis_kelamin = "Tidak disebutkan";

      for (i = 0; i < U_CODES.length; i++) {
        var skor = parseScore(raw[index[U_CODES[i]]]);
        if (skor === null) {
          valid = false;
          break;
        }
        row[U_CODES[i]] = skor;
      }

      if (!valid) {
        excluded++;
        continue;
      }
      rows.push(row);
    }

    return { ok: true, rows: rows, excluded: excluded, headers: headers };
  }

  function buildOptions(rows) {
    var bulan = [];
    var layanan = [];
    var gender = [];
    for (var i = 0; i < rows.length; i++) {
      bulan.push(rows[i].bulan);
      layanan.push(rows[i].jenis_pelayanan);
      gender.push(rows[i].jenis_kelamin);
    }
    return {
      bulan: uniqueSorted(bulan),
      jenis_pelayanan: uniqueSorted(layanan),
      jenis_kelamin: uniqueSorted(gender),
    };
  }

  function validateQuery(params, options) {
    params = params || {};
    options = options || { bulan: [], jenis_pelayanan: [], jenis_kelamin: [] };
    var allowed = ["bulan", "jenis_pelayanan", "jenis_kelamin", "k"];
    var keys = Object.keys(params);
    for (var i = 0; i < keys.length; i++) {
      if (indexOf(allowed, keys[i]) === -1) {
        return {
          ok: false,
          error: "Parameter tidak diizinkan: " + keys[i] + ".",
        };
      }
    }

    var query = {
      bulan: cleanText(params.bulan),
      jenis_pelayanan: cleanText(params.jenis_pelayanan),
      jenis_kelamin: cleanText(params.jenis_kelamin),
      k: "",
    };

    if (query.bulan && indexOf(options.bulan, query.bulan) === -1) {
      return { ok: false, error: "Nilai filter bulan tidak dikenal." };
    }
    if (
      query.jenis_pelayanan &&
      indexOf(options.jenis_pelayanan, query.jenis_pelayanan) === -1
    ) {
      return { ok: false, error: "Nilai filter jenis pelayanan tidak dikenal." };
    }
    if (
      query.jenis_kelamin &&
      indexOf(options.jenis_kelamin, query.jenis_kelamin) === -1
    ) {
      return { ok: false, error: "Nilai filter jenis kelamin tidak dikenal." };
    }

    var kRaw = params.k;
    if (!isBlank(kRaw)) {
      var kStr = cleanText(kRaw);
      if (!/^\d+$/.test(kStr)) {
        return { ok: false, error: "Parameter k harus bilangan bulat." };
      }
      var k = parseInt(kStr, 10);
      if (k < 2) {
        return { ok: false, error: "Parameter k minimal 2." };
      }
      query.k = k;
    }

    return { ok: true, query: query };
  }

  function filterRows(rows, query, abaikan) {
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (abaikan !== "bulan" && query.bulan && r.bulan !== query.bulan) continue;
      if (
        abaikan !== "jenis_pelayanan" &&
        query.jenis_pelayanan &&
        r.jenis_pelayanan !== query.jenis_pelayanan
      ) {
        continue;
      }
      if (
        abaikan !== "jenis_kelamin" &&
        query.jenis_kelamin &&
        r.jenis_kelamin !== query.jenis_kelamin
      ) {
        continue;
      }
      out.push(r);
    }
    return out;
  }

  function prepareQuery(rows, params, options) {
    var v = validateQuery(params, options);
    if (!v.ok) return v;
    var filtered = filterRows(rows, v.query);
    var kmax = Math.min(KMAKS_GLOBAL, Math.floor(filtered.length / 5));
    if (v.query.k !== "" && (v.query.k > kmax || kmax < 2)) {
      return {
        ok: false,
        error:
          kmax < 2
            ? "Parameter k tidak tersedia karena jumlah data belum mencukupi."
            : "Parameter k di luar rentang 2.." + kmax + ".",
      };
    }
    return {
      ok: true,
      query: v.query,
      rows: filtered,
      kmax: kmax,
    };
  }

  // -------------------------------------------------------------------------
  // IKM (PermenPANRB 14/2017)
  // -------------------------------------------------------------------------

  function computeNRR(rows) {
    var nrr = [];
    for (var i = 0; i < U_CODES.length; i++) {
      var total = 0;
      for (var j = 0; j < rows.length; j++) total += rows[j][U_CODES[i]];
      nrr.push(rows.length ? total / rows.length : 0);
    }
    return nrr;
  }

  /** IKM = (jumlah NRR_i x 1/9) x 25, tanpa pembulatan antara. */
  function computeIKMFromNRR(nrr) {
    var total = 0;
    for (var i = 0; i < nrr.length; i++) total += nrr[i] / 9;
    return total * 25;
  }

  /** Mutu dipetakan dari nilai yang SUDAH dibulatkan 2 desimal. */
  function mutuFromIKM(value) {
    var v = round(value, 2);
    if (v >= 88.31) return { mutu: "A", kinerja: LABEL_MUTU.A };
    if (v >= 76.61) return { mutu: "B", kinerja: LABEL_MUTU.B };
    if (v >= 65.0) return { mutu: "C", kinerja: LABEL_MUTU.C };
    if (v >= 25.0) return { mutu: "D", kinerja: LABEL_MUTU.D };
    return { mutu: "D", kinerja: LABEL_MUTU.D };
  }

  function interpretSilhouette(s) {
    if (s === null || s === undefined || isNaN(s)) return null;
    if (s >= 0.71) return "kuat";
    if (s >= 0.51) return "wajar (cukup baik)";
    if (s >= 0.26) return "lemah";
    return "tidak ada struktur klaster substansial";
  }

  function labelForRank(pos, total) {
    if (pos === 0) return "penilaian relatif lebih tinggi";
    if (pos === total - 1) return "penilaian relatif lebih rendah";
    return "menengah";
  }

  // -------------------------------------------------------------------------
  // K-Means++ dan Lloyd
  // -------------------------------------------------------------------------

  function kmeansPlusPlus(points, k, rng) {
    var n = points.length;
    var centroids = [points[Math.floor(rng() * n)].slice()];
    var jarak = new Array(n);
    var i;
    for (i = 0; i < n; i++) jarak[i] = dist2(points[i], centroids[0]);

    while (centroids.length < k) {
      var total = 0;
      for (i = 0; i < n; i++) total += jarak[i];
      var idx = 0;
      if (total <= 0) {
        // Semua titik identik: pilih indeks yang belum menjadi centroid.
        var dipakai = {};
        for (i = 0; i < centroids.length; i++) {
          for (var j = 0; j < n; j++) {
            if (dist2(points[j], centroids[i]) === 0) dipakai[j] = true;
          }
        }
        idx = 0;
        while (idx < n && dipakai[idx]) idx++;
        if (idx >= n) idx = centroids.length % n;
      } else {
        var target = rng() * total;
        var kumulatif = 0;
        for (i = 0; i < n; i++) {
          kumulatif += jarak[i];
          if (kumulatif >= target) {
            idx = i;
            break;
          }
        }
      }
      var baru = points[idx].slice();
      centroids.push(baru);
      for (i = 0; i < n; i++) {
        var d = dist2(points[i], baru);
        if (d < jarak[i]) jarak[i] = d;
      }
    }
    return centroids;
  }

  function assignAll(points, centroids) {
    var assign = new Array(points.length);
    for (var i = 0; i < points.length; i++) {
      var best = 0;
      var bestD = Infinity;
      for (var c = 0; c < centroids.length; c++) {
        var d = dist2(points[i], centroids[c]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      assign[i] = best;
    }
    return assign;
  }

  function clusterSizes(assign, k) {
    var sizes = new Array(k);
    for (var c = 0; c < k; c++) sizes[c] = 0;
    for (var i = 0; i < assign.length; i++) sizes[assign[i]]++;
    return sizes;
  }

  function updateCentroids(points, assign, k, previous) {
    var sums = new Array(k);
    var counts = new Array(k);
    var i;
    var c;
    for (c = 0; c < k; c++) {
      sums[c] = new Array(points[0].length);
      for (i = 0; i < points[0].length; i++) sums[c][i] = 0;
      counts[c] = 0;
    }
    for (i = 0; i < points.length; i++) {
      c = assign[i];
      counts[c]++;
      for (var d = 0; d < points[i].length; d++) sums[c][d] += points[i][d];
    }
    var out = new Array(k);
    for (c = 0; c < k; c++) {
      if (!counts[c]) {
        out[c] = previous && previous[c] ? previous[c].slice() : points[0].slice();
      } else {
        out[c] = sums[c].map(function (v) {
          return v / counts[c];
        });
      }
    }
    return out;
  }

  /**
   * Reinisialisasi centroid kosong ke titik terjauh dari centroid terdekat.
   * Titik yang masih menjadi anggota tunggal klaster lain dihindari bila ada.
   */
  function reinitEmpty(points, assign, centroids, kosong) {
    var i;
    var c;
    for (var e = 0; e < kosong.length; e++) {
      c = kosong[e];
      var sizes = clusterSizes(assign, centroids.length);
      var bestIdx = -1;
      var bestD = -1;
      for (i = 0; i < points.length; i++) {
        if (sizes[assign[i]] <= 1) continue;
        var minD = Infinity;
        for (var j = 0; j < centroids.length; j++) {
          if (j === c) continue;
          var d = dist2(points[i], centroids[j]);
          if (d < minD) minD = d;
        }
        if (minD > bestD) {
          bestD = minD;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) {
        // Semua klaster lain beranggota tunggal; pilih titik terjauh apa pun.
        for (i = 0; i < points.length; i++) {
          var minAll = Infinity;
          for (var j2 = 0; j2 < centroids.length; j2++) {
            if (j2 === c) continue;
            var dd = dist2(points[i], centroids[j2]);
            if (dd < minAll) minAll = dd;
          }
          if (minAll > bestD) {
            bestD = minAll;
            bestIdx = i;
          }
        }
      }
      if (bestIdx >= 0) centroids[c] = points[bestIdx].slice();
    }
  }

  function wcssOf(points, assign, centroids) {
    var total = 0;
    for (var i = 0; i < points.length; i++) {
      total += dist2(points[i], centroids[assign[i]]);
    }
    return total;
  }

  function runKMeans(points, k, seed) {
    var n = points.length;
    if (!n || k < 1 || k > n) return null;
    var rng = mulberry32((seed == null ? SEED_BAWAAN : seed) >>> 0);
    var centroids = kmeansPlusPlus(points, k, rng);
    var assign = new Array(n);
    for (var i = 0; i < n; i++) assign[i] = -1;
    var iterasi = 0;
    var berubah = true;

    while (iterasi < MAKS_ITERASI && berubah) {
      iterasi++;
      var baru = assignAll(points, centroids);
      var kosong = [];
      var sizes = clusterSizes(baru, k);
      for (var c = 0; c < k; c++) if (sizes[c] === 0) kosong.push(c);
      if (kosong.length) {
        reinitEmpty(points, baru, centroids, kosong);
        baru = assignAll(points, centroids);
        sizes = clusterSizes(baru, k);
      }
      berubah = false;
      for (i = 0; i < n; i++) {
        if (baru[i] !== assign[i]) {
          berubah = true;
          break;
        }
      }
      assign = baru;
      centroids = updateCentroids(points, assign, k, centroids);
    }

    // Pastikan centroid akhir benar-benar rata-rata anggota.
    centroids = updateCentroids(points, assign, k, centroids);
    var finalSizes = clusterSizes(assign, k);
    var empty = [];
    for (var c2 = 0; c2 < k; c2++) if (finalSizes[c2] === 0) empty.push(c2);

    return {
      k: k,
      assignments: assign,
      sizes: finalSizes,
      centroids: centroids,
      wcss: wcssOf(points, assign, centroids),
      iterations: iterasi,
      emptyClusters: empty,
      singleton: finalSizes.some(function (s) {
        return s === 1;
      }),
    };
  }

  function runKMeansBest(points, k, seed, restarts) {
    var jumlah = restarts || RESTART;
    var best = null;
    for (var r = 0; r < jumlah; r++) {
      var s = ((seed == null ? SEED_BAWAAN : seed) + r * 7919) >>> 0;
      var hasil = runKMeans(points, k, s);
      if (!hasil) continue;
      if (!best || hasil.wcss < best.wcss) best = hasil;
    }
    return best;
  }

  function silhouetteScore(points, assignments) {
    var n = points.length;
    if (n < 2) return null;
    var k = 0;
    for (var i = 0; i < n; i++) if (assignments[i] + 1 > k) k = assignments[i] + 1;
    if (k < 2) return null;
    var sizes = clusterSizes(assignments, k);
    var semuaSingleton = true;
    for (var c = 0; c < k; c++) if (sizes[c] > 1) semuaSingleton = false;
    if (semuaSingleton) return null;

    var total = 0;
    for (i = 0; i < n; i++) {
      var ci = assignments[i];
      var a = 0;
      if (sizes[ci] <= 1) {
        total += 0;
        continue;
      }
      for (var j = 0; j < n; j++) {
        if (j !== i && assignments[j] === ci) a += dist(points[i], points[j]);
      }
      a = a / (sizes[ci] - 1);

      var b = Infinity;
      for (c = 0; c < k; c++) {
        if (c === ci || !sizes[c]) continue;
        var sum = 0;
        for (j = 0; j < n; j++) {
          if (assignments[j] === c) sum += dist(points[i], points[j]);
        }
        var rata = sum / sizes[c];
        if (rata < b) b = rata;
      }
      var denom = Math.max(a, b);
      total += denom > 0 ? (b - a) / denom : 0;
    }
    return total / n;
  }

  // -------------------------------------------------------------------------
  // Analisis agregat
  // -------------------------------------------------------------------------

  function ikmDariBaris(rows) {
    if (rows.length < MIN_IKM) return null;
    return round(computeIKMFromNRR(computeNRR(rows)), 2);
  }

  function buildTrend(validRows, options, query) {
    var dasar = filterRows(validRows, query, "bulan");
    return options.bulan.map(function (b) {
      var subset = [];
      for (var i = 0; i < dasar.length; i++) {
        if (dasar[i].bulan === b) subset.push(dasar[i]);
      }
      var nilai = ikmDariBaris(subset);
      return nilai === null
        ? { bulan: b, ikm: null, suppressed: true }
        : { bulan: b, ikm: nilai, suppressed: false };
    });
  }

  function buildPerLayanan(validRows, options, query) {
    var dasar = filterRows(validRows, query, "jenis_pelayanan");
    return options.jenis_pelayanan.map(function (layanan) {
      var subset = [];
      for (var i = 0; i < dasar.length; i++) {
        if (dasar[i].jenis_pelayanan === layanan) subset.push(dasar[i]);
      }
      var nilai = ikmDariBaris(subset);
      return nilai === null
        ? { layanan: layanan, ikm: null, suppressed: true }
        : { layanan: layanan, ikm: nilai, suppressed: false };
    });
  }

  function elbowK(entries, threshold) {
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].pk !== null && entries[i].pk < threshold) {
        return entries[i].k;
      }
    }
    return entries.length ? entries[entries.length - 1].k : 0;
  }

  function emptyKmeans(status) {
    return {
      status: status,
      k: null,
      silhouette: null,
      interpretasiSilhouette: null,
      struktur: "tidak_substansial",
      elbow: [],
      silhouetteByK: [],
      sensitivitas: {},
      klaster: [],
    };
  }

  function buildKmeans(points, kmax, seed, kManual, rawNrr, pesan) {
    var runs = {};
    var k;
    for (k = 2; k <= kmax + 1; k++) {
      runs[k] = runKMeansBest(points, k, seed + k * 1000003, RESTART);
    }

    var elbow = [];
    for (k = 2; k <= kmax; k++) {
      var wcss = runs[k] ? runs[k].wcss : 0;
      var wcssNext = runs[k + 1] ? runs[k + 1].wcss : 0;
      var pk = wcss > 0 ? ((wcss - wcssNext) / wcss) * 100 : 0;
      elbow.push({ k: k, wcss: round(wcss, 4), pk: round(pk, 2) });
    }

    var silhouetteByK = [];
    var silMap = {};
    for (k = 2; k <= kmax; k++) {
      var s = runs[k] ? silhouetteScore(points, runs[k].assignments) : null;
      silMap[k] = s;
      silhouetteByK.push({
        k: k,
        silhouette: s === null ? null : round(s, 4),
        interpretasi: interpretSilhouette(s),
      });
    }

    function silScore(kk) {
      return silMap[kk] === null || silMap[kk] === undefined
        ? -Infinity
        : silMap[kk];
    }

    function kandidatBermasalah(kk) {
      var run = runs[kk];
      if (!run) return true;
      return run.emptyClusters.length > 0 || run.singleton;
    }

    var kElbow = elbowK(elbow, AMBANG_ELBOW);
    var sensitivitas = {
      "5": elbowK(elbow, 5),
      "10": elbowK(elbow, AMBANG_ELBOW),
      "15": elbowK(elbow, 15),
    };

    var kFinal;
    if (kManual) {
      kFinal = kManual;
      if (kandidatBermasalah(kFinal)) {
        pesan.push(
          "Kandidat k = " +
            kFinal +
            " perlu dievaluasi karena menghasilkan klaster kosong atau beranggota tunggal."
        );
      }
      pesan.push("Jumlah klaster memakai pilihan manual k = " + kFinal + ".");
    } else {
      var kandidat = [kElbow - 1, kElbow, kElbow + 1].filter(function (kk) {
        return kk >= 2 && kk <= kmax;
      });
      if (!kandidat.length) kandidat = [clamp(kElbow, 2, kmax)];

      var layak = kandidat.filter(function (kk) {
        return !kandidatBermasalah(kk);
      });
      if (!layak.length) {
        layak = kandidat.slice();
        pesan.push(
          "Semua kandidat k pada sekitar titik siku menghasilkan klaster kosong atau beranggota tunggal; hasil perlu dievaluasi."
        );
      }

      kFinal = layak[0];
      var skorTerbaik = silScore(kFinal);
      for (var i = 1; i < layak.length; i++) {
        var kk = layak[i];
        var skor = silScore(kk);
        if (
          skor > skorTerbaik + 1e-12 ||
          (Math.abs(skor - skorTerbaik) <= 1e-12 &&
            Math.abs(kk - kElbow) < Math.abs(kFinal - kElbow))
        ) {
          kFinal = kk;
          skorTerbaik = skor;
        }
      }
    }

    var run = runs[kFinal];
    var order = [];
    for (k = 0; k < kFinal; k++) order.push(k);
    order.sort(function (a, b) {
      var beda = mean(run.centroids[b]) - mean(run.centroids[a]);
      return Math.abs(beda) < 1e-12 ? a - b : beda;
    });

    var toSorted = {};
    for (i = 0; i < order.length; i++) toSorted[order[i]] = i;

    var overallMean = mean(rawNrr);
    var adaTersembunyi = false;

    var klaster = order.map(function (rawIdx, pos) {
      var ukuran = run.sizes[rawIdx];
      var tampil = ukuran >= MIN_IKM;
      if (!tampil) adaTersembunyi = true;
      var centroid = run.centroids[rawIdx];
      var rata = mean(centroid);
      var perlu = tampil && rata < overallMean;
      var prioritas = null;
      if (perlu) {
        var selisihMaks = -Infinity;
        var idxMaks = 0;
        for (var d = 0; d < rawNrr.length; d++) {
          var selisih = rawNrr[d] - centroid[d];
          if (selisih > selisihMaks) {
            selisihMaks = selisih;
            idxMaks = d;
          }
        }
        prioritas = {
          kode: UNSUR[idxMaks].kode,
          unsur: UNSUR[idxMaks].nama,
          selisih: round(rawNrr[idxMaks] - centroid[idxMaks], 4),
        };
      }
      return {
        id: "K" + (pos + 1),
        label: tampil ? labelForRank(pos, order.length) : "kurang dari 5 responden",
        ukuran: tampil ? ukuran : "<5",
        rataGabungan: tampil ? round(rata, 4) : null,
        centroid: tampil
          ? centroid.map(function (v) {
              return round(v, 4);
            })
          : null,
        perluPerhatian: perlu,
        unsurPrioritas: prioritas,
      };
    });

    if (adaTersembunyi) {
      pesan.push(
        "Satu atau lebih klaster disembunyikan karena beranggota kurang dari 5 responden."
      );
    }

    var silFinal = silMap[kFinal];
    var silRound = silFinal === null ? null : round(silFinal, 4);
    var struktur = silRound !== null && silRound > 0.25 ? "ok" : "tidak_substansial";
    if (struktur === "tidak_substansial") {
      pesan.push(
        "Pemisahan klaster belum menunjukkan struktur substansial (Silhouette <= 0,25). Hindari interpretasi berlebihan."
      );
    }

    return {
      kmeans: {
        status: "ok",
        k: kFinal,
        silhouette: silRound,
        interpretasiSilhouette: interpretSilhouette(silFinal),
        struktur: struktur,
        elbow: elbow,
        silhouetteByK: silhouetteByK,
        sensitivitas: sensitivitas,
        klaster: klaster,
      },
      internal: {
        points: points,
        assignments: run.assignments,
        sizes: run.sizes,
        centroids: run.centroids,
        toSorted: toSorted,
        exposed: order.map(function (rawIdx) {
          return run.sizes[rawIdx] >= MIN_IKM;
        }),
      },
    };
  }

  /**
   * Menjalankan seluruh analisis agregat untuk data tersaring.
   *
   * @param {Array} validRows baris valid hasil parseTable
   * @param {Object} params parameter filter mentah
   * @param {Object} options daftar nilai filter dari seluruh data
   * @param {{sumber?:string, generatedAt?:string, nExcluded?:number, seed?:number}} meta
   */
  function runAnalysis(validRows, params, options, meta) {
    meta = meta || {};
    var prep = prepareQuery(validRows, params, options);
    if (!prep.ok) return { ok: false, error: prep.error };

    var query = prep.query;
    var rows = prep.rows;
    var n = rows.length;
    var pesan = [];

    var rawNrr = n > 0 ? computeNRR(rows) : null;
    var ikm = null;
    var nrrKeluar = null;
    if (n >= MIN_IKM) {
      var nilai = round(computeIKMFromNRR(rawNrr), 2);
      var mutu = mutuFromIKM(nilai);
      ikm = { value: nilai, mutu: mutu.mutu, kinerja: mutu.kinerja };
      nrrKeluar = rawNrr.map(function (v) {
        return round(v, 4);
      });
    } else {
      rawNrr = null;
      pesan.push(
        "Data tidak cukup (kurang dari 5 responden setelah filter). Hasil IKM tidak ditampilkan."
      );
    }

    var tren = buildTrend(validRows, options, query);
    var perLayanan = buildPerLayanan(validRows, options, query);
    var adaTersembunyi = false;
    for (var i = 0; i < tren.length; i++) if (tren[i].suppressed) adaTersembunyi = true;
    for (i = 0; i < perLayanan.length; i++) {
      if (perLayanan[i].suppressed) adaTersembunyi = true;
    }
    if (adaTersembunyi) {
      pesan.push(
        "Titik tren atau batang layanan yang beranggota kurang dari 5 responden tidak ditampilkan rinciannya."
      );
    }

    var kmeans;
    var internal = null;
    if (n < MIN_IKM) {
      kmeans = emptyKmeans("tidak_tersedia");
    } else if (n < MIN_KMEANS) {
      kmeans = emptyKmeans("data_belum_cukup");
      pesan.push(
        "Jumlah data belum mencukupi untuk pengelompokan K-Means (minimal 10 responden)."
      );
    } else {
      var points = rows.map(function (r) {
        return U_CODES.map(function (kode) {
          return r[kode];
        });
      });
      var hasil = buildKmeans(
        points,
        prep.kmax,
        meta.seed == null ? SEED_BAWAAN : meta.seed,
        query.k === "" ? null : query.k,
        rawNrr,
        pesan
      );
      kmeans = hasil.kmeans;
      internal = hasil.internal;
    }

    var data = {
      ok: true,
      generatedAt: meta.generatedAt || new Date().toISOString(),
      sumber: meta.sumber || "sintetis",
      filter: {
        bulan: query.bulan,
        jenis_pelayanan: query.jenis_pelayanan,
        jenis_kelamin: query.jenis_kelamin,
      },
      options: options,
      n_valid: n,
      n_excluded: meta.nExcluded || 0,
      ikm: ikm,
      nrr: nrrKeluar,
      trenBulanan: tren,
      perLayanan: perLayanan,
      kmeans: kmeans,
      pesan: pesan,
    };

    return { ok: true, data: data, internal: internal };
  }

  // -------------------------------------------------------------------------
  // Validasi bentuk JSON agregat
  // -------------------------------------------------------------------------

  var KUNCI_TERLARANG = [
    "rows",
    "row",
    "respondents",
    "respondent",
    "responden",
    "nama",
    "tanggal",
    "saran",
    "usia",
    "pekerjaan",
    "pendidikan",
    "data",
  ];

  function cariKunciTerlarang(obj, depth) {
    if (!obj || typeof obj !== "object" || depth > 8) return null;
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i].toLowerCase();
      if (indexOf(KUNCI_TERLARANG, k) !== -1 || /^u[1-9]$/.test(k)) {
        return keys[i];
      }
      var anak = cariKunciTerlarang(obj[keys[i]], depth + 1);
      if (anak) return anak;
    }
    return null;
  }

  function validateAggregate(data) {
    if (!data || typeof data !== "object") {
      return { ok: false, error: "Data tidak tersedia." };
    }
    if (data.ok !== true) return { ok: false, error: "Data tidak tersedia." };
    if (data.sumber !== "sintetis" && data.sumber !== "aktual") {
      return { ok: false, error: "Sumber data tidak dikenali." };
    }
    if (typeof data.n_valid !== "number" || data.n_valid < 0) {
      return { ok: false, error: "Jumlah responden valid tidak valid." };
    }
    if (data.n_excluded === null || data.n_excluded === undefined) {
      return { ok: false, error: "Jumlah baris dikeluarkan tidak valid." };
    }
    if (
      !data.options ||
      !Array.isArray(data.options.bulan) ||
      !Array.isArray(data.options.jenis_pelayanan) ||
      !Array.isArray(data.options.jenis_kelamin)
    ) {
      return { ok: false, error: "Daftar opsi filter tidak valid." };
    }
    if (!Array.isArray(data.trenBulanan) || !Array.isArray(data.perLayanan)) {
      return { ok: false, error: "Data tren/layanan tidak valid." };
    }
    if (!data.kmeans || typeof data.kmeans !== "object") {
      return { ok: false, error: "Data K-Means tidak valid." };
    }
    if (
      indexOf(["ok", "data_belum_cukup", "tidak_tersedia"], data.kmeans.status) ===
      -1
    ) {
      return { ok: false, error: "Status K-Means tidak valid." };
    }
    if (!Array.isArray(data.kmeans.elbow) || !Array.isArray(data.kmeans.klaster)) {
      return { ok: false, error: "Struktur K-Means tidak lengkap." };
    }
    if (data.sumber === "aktual" && data.titikSintetis) {
      return {
        ok: false,
        error: "Data aktual tidak boleh memuat titik responden sintetis.",
      };
    }
    var terlarang = cariKunciTerlarang(data, 0);
    if (terlarang) {
      return {
        ok: false,
        error: "Data memuat field per responden: " + terlarang + ".",
      };
    }
    return { ok: true };
  }

  return {
    UNSUR: UNSUR,
    U_CODES: U_CODES,
    MIN_IKM: MIN_IKM,
    MIN_KMEANS: MIN_KMEANS,
    KMAKS_GLOBAL: KMAKS_GLOBAL,
    SEED_BAWAAN: SEED_BAWAAN,
    RESTART: RESTART,
    LABEL_MUTU: LABEL_MUTU,
    round: round,
    mean: mean,
    mulberry32: mulberry32,
    parseTable: parseTable,
    buildOptions: buildOptions,
    validateQuery: validateQuery,
    filterRows: filterRows,
    prepareQuery: prepareQuery,
    computeNRR: computeNRR,
    computeIKMFromNRR: computeIKMFromNRR,
    mutuFromIKM: mutuFromIKM,
    interpretSilhouette: interpretSilhouette,
    runKMeans: runKMeans,
    runKMeansBest: runKMeansBest,
    silhouetteScore: silhouetteScore,
    runAnalysis: runAnalysis,
    validateAggregate: validateAggregate,
    elbowK: elbowK,
  };
});

