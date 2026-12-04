/*!
 * dashboard.js — Dashboard Monitoring IKM Kecamatan Talun.
 *
 * Satu lapisan adapter sumber data:
 *   - synthetic : demo GitHub Pages, dihitung di browser dari data sintetis.
 *   - gasRun    : halaman HtmlService tertutup, memakai google.script.run.
 *   - gasFetch  : fetch JSON agregat publik (hanya bila publicRelease true).
 *
 * Tidak ada polling/realtime. Data dimuat saat halaman dibuka atau saat
 * tombol "Muat Ulang" ditekan.
 */
(function () {
  "use strict";

  var CORE = window.SKM_CORE;
  var SYNTH = window.SKM_SYNTHETIC;
  var CFG = Object.assign(
    {
      source: "auto",
      demo: false,
      publicRelease: false,
      dashboardEndpoint: "",
      surveyEndpoint: "",
      surveyUrl: "index.html",
    },
    window.SKM_CONFIG || {}
  );

  var PALETTE = ["#004e92", "#1b7f4b", "#f4a300", "#c0392b", "#2f9e8f", "#7d3c98"];
  var NAMA_BULAN = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];

  var state = {
    source: "",
    data: null,
    query: { bulan: "", jenis_pelayanan: "", jenis_kelamin: "", k: "" },
    charts: {},
    loading: false,
    syntheticCache: null,
    retryK: false,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(n, digit) {
    if (n === null || n === undefined || isNaN(n)) return "—";
    return Number(n).toLocaleString("id-ID", {
      minimumFractionDigits: digit,
      maximumFractionDigits: digit,
    });
  }

  function fmt2(n) {
    return fmt(n, 2);
  }

  function fmt3(n) {
    return fmt(n, 3);
  }

  function monthLabel(key) {
    var m = String(key || "").match(/^(\d{4})-(\d{2})$/);
    if (!m) return key || "";
    var idx = parseInt(m[2], 10) - 1;
    return (NAMA_BULAN[idx] || m[2]) + " " + m[1];
  }

  function dateTimeLabel(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function setStatus(text) {
    var el = $("statusLive");
    if (el) el.textContent = text;
  }

  function hasGasRun() {
    return (
      typeof google !== "undefined" &&
      google.script &&
      google.script.run &&
      typeof google.script.run.getDashboardData === "function"
    );
  }

  function chooseSource() {
    var p = new URLSearchParams(window.location.search);
    if (p.get("demo") === "1" || CFG.demo === true) return "synthetic";
    var forced = String(CFG.source || "auto");
    if (forced === "synthetic") return "synthetic";
    if (forced === "gasRun") return "gasRun";
    if (forced === "gasFetch") {
      return CFG.publicRelease && CFG.dashboardEndpoint ? "gasFetch" : "synthetic";
    }
    if (hasGasRun()) return "gasRun";
    if (CFG.publicRelease && CFG.dashboardEndpoint) return "gasFetch";
    return "synthetic";
  }

  // -------------------------------------------------------------------------
  // Adapter sumber data
  // -------------------------------------------------------------------------

  function parseSynthetic() {
    if (!SYNTH) throw new Error("Modul data sintetis tidak termuat.");
    if (!state.syntheticCache) {
      var parsed = CORE.parseTable(SYNTH.generateMatrix());
      if (!parsed.ok) throw new Error(parsed.error);
      state.syntheticCache = parsed;
    }
    return state.syntheticCache;
  }

  function buildScatter(internal) {
    if (!internal) return null;
    var titik = [];
    var centroid = [];
    var rawOfPos = [];
    var raw;
    var pos;
    for (raw in internal.toSorted) {
      if (Object.prototype.hasOwnProperty.call(internal.toSorted, raw)) {
        rawOfPos[internal.toSorted[raw]] = parseInt(raw, 10);
      }
    }
    for (var i = 0; i < internal.points.length; i++) {
      pos = internal.toSorted[internal.assignments[i]];
      if (!internal.exposed[pos]) continue;
      titik.push({
        x: internal.points[i][0],
        y: internal.points[i][4],
        klaster: pos + 1,
      });
    }
    for (pos = 0; pos < rawOfPos.length; pos++) {
      if (!internal.exposed[pos]) continue;
      raw = rawOfPos[pos];
      centroid.push({
        x: internal.centroids[raw][0],
        y: internal.centroids[raw][4],
        klaster: pos + 1,
      });
    }
    return {
      sumbuX: "U1 — Persyaratan",
      sumbuY: "U5 — Produk spesifikasi jenis pelayanan",
      titik: titik,
      centroid: centroid,
    };
  }

  function loadSynthetic(query) {
    try {
      var parsed = parseSynthetic();
      var options = CORE.buildOptions(parsed.rows);
      var hasil = CORE.runAnalysis(parsed.rows, query, options, {
        sumber: "sintetis",
        generatedAt: new Date().toISOString(),
        nExcluded: parsed.excluded,
        seed: SYNTH.SEED,
      });
      if (!hasil.ok) return Promise.reject(new Error(hasil.error));
      hasil.data.titikSintetis = buildScatter(hasil.internal);
      return Promise.resolve(hasil.data);
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function loadGasRun(query) {
    return new Promise(function (resolve, reject) {
      if (!hasGasRun()) {
        reject(new Error("google.script.run tidak tersedia pada halaman ini."));
        return;
      }
      google.script.run
        .withSuccessHandler(function (res) {
          if (!res || res.ok !== true) {
            reject(new Error((res && res.error) || "Data tidak tersedia."));
            return;
          }
          resolve(res);
        })
        .withFailureHandler(function (err) {
          reject(new Error((err && err.message) || "Data tidak tersedia."));
        })
        .getDashboardData(query);
    });
  }

  function loadGasFetch(query) {
    if (!CFG.publicRelease || !CFG.dashboardEndpoint) {
      return Promise.reject(new Error("Endpoint publik belum diaktifkan."));
    }
    var params = ["action=dashboard"];
    if (query.bulan) params.push("bulan=" + encodeURIComponent(query.bulan));
    if (query.jenis_pelayanan) {
      params.push("jenis_pelayanan=" + encodeURIComponent(query.jenis_pelayanan));
    }
    if (query.jenis_kelamin) {
      params.push("jenis_kelamin=" + encodeURIComponent(query.jenis_kelamin));
    }
    if (query.k) params.push("k=" + encodeURIComponent(query.k));
    var base = CFG.dashboardEndpoint;
    var url = base + (base.indexOf("?") === -1 ? "?" : "&") + params.join("&");

    return fetch(url, { cache: "no-store", credentials: "omit" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || data.ok !== true) {
          throw new Error((data && data.error) || "Data tidak tersedia.");
        }
        if (data.sumber !== "aktual") {
          throw new Error("Sumber data publik tidak valid.");
        }
        return data;
      });
  }

  function loadSource(query) {
    if (state.source === "gasRun") return loadGasRun(query);
    if (state.source === "gasFetch") return loadGasFetch(query);
    return loadSynthetic(query);
  }

  // -------------------------------------------------------------------------
  // Pemuatan dan status
  // -------------------------------------------------------------------------

  function setBusy(busy) {
    var btn = $("refreshBtn");
    if (btn) {
      btn.disabled = busy;
      btn.textContent = busy ? "Memuat…" : "Muat Ulang";
    }
    if (busy) {
      var badge = $("sourceBadge");
      if (badge) {
        badge.textContent = "Memuat data…";
        badge.className = "source-badge loading";
      }
      setStatus("Memuat data dashboard.");
    }
  }

  function showError(err) {
    var panel = $("errorPanel");
    var detail = $("errorDetail");
    if (panel) panel.hidden = false;
    if (detail) detail.textContent = " " + ((err && err.message) || "Silakan coba lagi.");
    var badge = $("sourceBadge");
    if (badge) {
      badge.textContent = "Data tidak tersedia";
      badge.className = "source-badge error";
    }
    setStatus("Data tidak tersedia.");
  }

  function hideError() {
    var panel = $("errorPanel");
    if (panel) panel.hidden = true;
    if ($("errorDetail")) $("errorDetail").textContent = "";
  }

  function load() {
    if (state.loading) return;
    state.loading = true;
    setBusy(true);
    hideError();

    loadSource(state.query)
      .then(function (data) {
        var valid = CORE.validateAggregate(data);
        if (!valid.ok) throw new Error(valid.error);

        state.retryK = false;
        state.data = data;
        render(data);
        setStatus(
          "Data " +
            (data.sumber === "sintetis" ? "sintetis" : "aktual") +
            " diperbarui " +
            dateTimeLabel(data.generatedAt) +
            "."
        );
      })
      .catch(function (err) {
        var pesan = (err && err.message) || "";
        // Bila k manual menjadi tidak sah setelah filter berubah, kembali ke
        // mode otomatis satu kali lalu muat ulang.
        if (
          state.query.k &&
          !state.retryK &&
          /parameter k|rentang|k di luar|k tidak tersedia|minimal 2/i.test(pesan)
        ) {
          state.retryK = true;
          state.query.k = "";
          window.setTimeout(load, 0);
          return;
        }
        showError(err);
      })
      .then(function () {
        state.loading = false;
        setBusy(false);
      });
  }

  // -------------------------------------------------------------------------
  // Filter dan banner
  // -------------------------------------------------------------------------

  function fillSelect(el, values, semuaLabel, labelFn) {
    var html = '<option value="">' + esc(semuaLabel) + "</option>";
    values.forEach(function (v) {
      html +=
        '<option value="' +
        esc(v) +
        '">' +
        esc(labelFn ? labelFn(v) : v) +
        "</option>";
    });
    el.innerHTML = html;
  }

  function renderFilters(data) {
    var bulan = data.options.bulan || [];
    var layanan = data.options.jenis_pelayanan || [];
    var gender = data.options.jenis_kelamin || [];

    fillSelect($("filterMonth"), bulan, "Semua bulan", monthLabel);
    fillSelect($("filterService"), layanan, "Semua layanan", null);
    fillSelect($("filterGender"), gender, "Semua", null);

    function pasang(id, nilai, daftar) {
      var el = $(id);
      if (daftar.indexOf(nilai) === -1) {
        el.value = "";
        return "";
      }
      el.value = nilai;
      return nilai;
    }

    state.query.bulan = pasang("filterMonth", state.query.bulan, bulan);
    state.query.jenis_pelayanan = pasang(
      "filterService",
      state.query.jenis_pelayanan,
      layanan
    );
    state.query.jenis_kelamin = pasang("filterGender", state.query.jenis_kelamin, gender);

    var ks = data.kmeans.elbow.map(function (e) {
      return e.k;
    });
    var kEl = $("filterK");
    var kHtml = '<option value="">Otomatis (Elbow + Silhouette)</option>';
    ks.forEach(function (k) {
      kHtml += '<option value="' + k + '">k = ' + k + "</option>";
    });
    kEl.innerHTML = kHtml;
    kEl.disabled = ks.length === 0;
    if (state.query.k && ks.indexOf(parseInt(state.query.k, 10)) === -1) {
      state.query.k = "";
    }
    kEl.value = state.query.k;
  }

  function renderBanner(data) {
    var banner = $("sourceBanner");
    var badge = $("sourceBadge");
    if (!banner || !badge) return;
    var waktu = dateTimeLabel(data.generatedAt);
    if (data.sumber === "sintetis") {
      banner.className = "source-banner demo";
      banner.textContent =
        "DATA SINTETIS (DEMO) — bukan data responden aktual. Diagram sebar titik hanya untuk demonstrasi. Diperbarui " +
        waktu +
        ".";
      badge.textContent = "DATA SINTETIS (DEMO)";
      badge.className = "source-badge demo";
    } else if (CFG.publicRelease) {
      banner.className = "source-banner public";
      banner.textContent =
        "Data aktual (agregat). Diperbarui " +
        waktu +
        ". Data dimuat saat halaman dibuka atau Muat Ulang ditekan.";
      badge.textContent = "Data aktual";
      badge.className = "source-badge actual";
    } else {
      banner.className = "source-banner limited";
      banner.textContent =
        "Akses terbatas — data aktual. Halaman ini mengikuti pengaturan akses deploy Google Apps Script. Diperbarui " +
        waktu +
        ".";
      badge.textContent = "Akses terbatas — data aktual";
      badge.className = "source-badge actual";
    }
  }

  function renderFilterStatus(data) {
    var bagian = [];
    if (data.filter.bulan) bagian.push("Bulan " + monthLabel(data.filter.bulan));
    if (data.filter.jenis_pelayanan) {
      bagian.push("Layanan " + data.filter.jenis_pelayanan);
    }
    if (data.filter.jenis_kelamin) {
      bagian.push("Jenis kelamin " + data.filter.jenis_kelamin);
    }
    var el = $("filterStatus");
    el.textContent =
      (bagian.length ? bagian.join(" · ") : "Menampilkan seluruh data") +
      ". " +
      data.n_valid +
      " responden valid pada filter ini.";
  }

  // -------------------------------------------------------------------------
  // KPI dan pesan
  // -------------------------------------------------------------------------

  function renderKpis(data) {
    $("kpiValid").textContent = data.n_valid;
    $("kpiExcluded").textContent = data.n_excluded;

    var ikmEl = $("kpiIkm");
    var mutuEl = $("kpiIkmMutu");
    var kinerjaEl = $("kpiIkmKinerja");
    if (data.ikm) {
      ikmEl.textContent = fmt2(data.ikm.value);
      mutuEl.textContent = "Mutu " + data.ikm.mutu;
      mutuEl.className = "kpi-cat tone-" + data.ikm.mutu.toLowerCase();
      kinerjaEl.textContent = " · " + data.ikm.kinerja;
    } else {
      ikmEl.textContent = "—";
      mutuEl.textContent = "Data tidak cukup";
      mutuEl.className = "kpi-cat tone-c";
      kinerjaEl.textContent = "";
    }

    var km = data.kmeans;
    $("kpiK").textContent = km.status === "ok" && km.k ? km.k : "—";
    var silEl = $("kpiSilhouette");
    if (km.status === "ok" && km.silhouette !== null) {
      silEl.textContent =
        "Silhouette " +
        fmt3(km.silhouette) +
        " (" +
        (km.interpretasiSilhouette || "—") +
        ")";
    } else if (km.status === "data_belum_cukup") {
      silEl.textContent = "Belum cukup untuk pengelompokan";
    } else if (km.status === "tidak_tersedia") {
      silEl.textContent = "Tidak tersedia";
    } else {
      silEl.textContent = "—";
    }

    var atensi = (km.klaster || []).filter(function (k) {
      return k.perluPerhatian;
    });
    var atensiEl = $("kpiAttention");
    var atensiSub = $("kpiAttentionSub");
    if (atensi.length) {
      atensiEl.textContent = atensi
        .map(function (k) {
          return k.id + " (" + k.ukuran + ")";
        })
        .join(", ");
      atensiEl.className = "kpi-value text";
      atensiSub.textContent = "rata-rata gabungan di bawah NRR keseluruhan";
    } else if (km.status === "ok") {
      atensiEl.textContent = "Tidak ada";
      atensiEl.className = "kpi-value";
      atensiSub.textContent = "tidak ada klaster berukuran \u2265 5 di bawah rata-rata";
    } else {
      atensiEl.textContent = "—";
      atensiEl.className = "kpi-value";
      atensiSub.textContent = "belum ada hasil klaster";
    }
  }

  function renderMessages(data) {
    var ul = $("dataMessages");
    ul.innerHTML = "";
    (data.pesan || []).forEach(function (pesan) {
      var li = document.createElement("li");
      if (/substansial|perlu dievaluasi|tidak cukup|dikeluarkan/i.test(pesan)) {
        li.className = "warn";
      }
      li.textContent = pesan;
      ul.appendChild(li);
    });
    if (!ul.children.length) ul.hidden = true;
    else ul.hidden = false;
  }

  function render(data) {
    renderBanner(data);
    renderFilters(data);
    renderFilterStatus(data);
    renderKpis(data);
    renderMessages(data);
    renderCharts(data);
    renderClusters(data);
    renderScatter(data);
    renderDetail(data);
  }

  // -------------------------------------------------------------------------
  // Grafik
  // -------------------------------------------------------------------------

  function showCanvas(id) {
    var canvas = $(id);
    if (!canvas) return;
    canvas.hidden = false;
    var kosong = canvas.parentNode.querySelector(".chart-empty");
    if (kosong) kosong.remove();
  }

  function destroyChart(id) {
    if (state.charts[id]) {
      state.charts[id].destroy();
      delete state.charts[id];
    }
  }

  function emptyChart(id, teks) {
    var canvas = $(id);
    if (!canvas) return;
    destroyChart(id);
    canvas.hidden = true;
    var host = canvas.parentNode;
    var kosong = host.querySelector(".chart-empty");
    if (!kosong) {
      kosong = document.createElement("p");
      kosong.className = "chart-empty";
      host.appendChild(kosong);
    }
    kosong.textContent = teks;
  }

  function makeChart(id, config) {
    var canvas = $(id);
    if (!canvas) return;
    if (typeof Chart === "undefined") {
      emptyChart(id, "Pustaka grafik tidak dapat dimuat. Nilai tetap tersedia pada tabel di bawah.");
      return;
    }
    showCanvas(id);
    destroyChart(id);
    state.charts[id] = new Chart(canvas.getContext("2d"), config);
  }

  function sumbuY(min, max, judul) {
    return {
      min: min,
      max: max,
      title: { display: !!judul, text: judul || "" },
      ticks: { precision: 0 },
      grid: { color: "rgba(82, 96, 109, 0.12)" },
    };
  }

  function renderCharts(data) {
    // NRR per unsur
    if (!data.nrr) {
      emptyChart(
        "nrrChart",
        "NRR belum tersedia pada filter ini (kurang dari 5 responden)."
      );
    } else {
      var labels = CORE.UNSUR.map(function (u) {
        return u.kode + " — " + u.nama;
      });
      makeChart("nrrChart", {
        type: "bar",
        data: {
          labels: labels,
          datasets: [
            {
              label: "NRR",
              data: data.nrr,
              backgroundColor: data.nrr.map(function (v) {
                if (v < 2.5) return "#c0392b";
                if (v < 3) return "#f4a300";
                return "#1b7f4b";
              }),
              borderRadius: 6,
              maxBarThickness: 42,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  return "NRR " + fmt2(ctx.raw);
                },
              },
            },
          },
          scales: {
            y: sumbuY(1, 4, "Skala 1–4"),
            x: {
              ticks: { autoSkip: false, maxRotation: 55, minRotation: 0 },
              grid: { display: false },
            },
          },
        },
      });
    }

    // Tren bulanan
    var bulanLabels = data.trenBulanan.map(function (t) {
      return monthLabel(t.bulan);
    });
    var trenNilai = data.trenBulanan.map(function (t) {
      return t.ikm;
    });
    makeChart("trendChart", {
      type: "line",
      data: {
        labels: bulanLabels,
        datasets: [
          {
            label: "IKM",
            data: trenNilai,
            borderColor: "#004e92",
            backgroundColor: "rgba(0, 78, 146, 0.12)",
            fill: true,
            spanGaps: false,
            tension: 0.25,
            pointRadius: 4,
            pointHoverRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return ctx.raw == null ? "Data tidak cukup" : "IKM " + fmt2(ctx.raw);
              },
            },
          },
        },
        scales: {
          y: sumbuY(25, 100, "IKM"),
          x: { grid: { display: false } },
        },
      },
    });

    // IKM per layanan
    var tampil = data.perLayanan.filter(function (x) {
      return !x.suppressed && x.ikm !== null;
    });
    if (!tampil.length) {
      emptyChart(
        "serviceChart",
        "Belum ada jenis layanan dengan minimal 5 responden pada filter ini."
      );
    } else {
      makeChart("serviceChart", {
        type: "bar",
        data: {
          labels: tampil.map(function (x) {
            return x.layanan;
          }),
          datasets: [
            {
              label: "IKM",
              data: tampil.map(function (x) {
                return x.ikm;
              }),
              backgroundColor: "#004e92",
              borderRadius: 6,
              maxBarThickness: 46,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  return "IKM " + fmt2(ctx.raw);
                },
              },
            },
          },
          scales: {
            y: sumbuY(0, 100, "IKM"),
            x: {
              ticks: { maxRotation: 35 },
              grid: { display: false },
            },
          },
        },
      });
    }

    renderClusterChart(data);
  }

  function renderClusterChart(data) {
    var klaster = (data.kmeans.klaster || []).filter(function (k) {
      return k.centroid;
    });
    if (!klaster.length) {
      emptyChart(
        "clusterChart",
        data.kmeans.status === "ok"
          ? "Tidak ada klaster berukuran minimal 5 responden untuk ditampilkan."
          : "Pengelompokan K-Means belum tersedia pada filter ini."
      );
      return;
    }
    var datasets = klaster.map(function (k, i) {
      var warna = PALETTE[i % PALETTE.length];
      return {
        label: k.id + " — " + k.label,
        data: k.centroid,
        backgroundColor: warna + "cc",
        borderColor: warna,
        borderWidth: 1,
        borderRadius: 4,
      };
    });
    makeChart("clusterChart", {
      type: "bar",
      data: { labels: CORE.UNSUR.map(function (u) { return u.kode; }), datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            callbacks: {
              title: function (items) {
                var i = items[0].dataIndex;
                return CORE.UNSUR[i].kode + " — " + CORE.UNSUR[i].nama;
              },
              label: function (ctx) {
                return ctx.dataset.label + ": " + fmt2(ctx.raw);
              },
            },
          },
        },
        scales: {
          y: sumbuY(1, 4, "Rata-rata skor (1–4)"),
          x: { grid: { display: false } },
        },
      },
    });
  }

  // -------------------------------------------------------------------------
  // Tabel klaster
  // -------------------------------------------------------------------------

  function renderClusters(data) {
    var body = $("clusterTableBody");
    var centroidBody = $("centroidTableBody");
    var alert = $("clusterAlert");
    var km = data.kmeans;

    if (km.status !== "ok" || !km.klaster.length) {
      var teks =
        km.status === "data_belum_cukup"
          ? "Jumlah data belum mencukupi untuk pengelompokan K-Means (minimal 10 responden)."
          : "Hasil pengelompokan tidak tersedia pada filter ini.";
      body.innerHTML = '<tr><td colspan="6" class="muted">' + esc(teks) + "</td></tr>";
      centroidBody.innerHTML =
        '<tr><td colspan="10" class="muted">' + esc(teks) + "</td></tr>";
      alert.hidden = true;
      return;
    }

    body.innerHTML = km.klaster
      .map(function (k) {
        var prioritas = k.unsurPrioritas
          ? esc(k.unsurPrioritas.kode) +
            " — " +
            esc(k.unsurPrioritas.unsur) +
            " (selisih " +
            fmt2(k.unsurPrioritas.selisih) +
            ")"
          : "—";
        return (
          "<tr>" +
          "<td><strong>" +
          esc(k.id) +
          "</strong></td>" +
          "<td>" +
          esc(k.label) +
          "</td>" +
          '<td class="num">' +
          (k.ukuran === "<5" ? "kurang dari 5" : k.ukuran) +
          "</td>" +
          '<td class="num">' +
          (k.rataGabungan === null ? "—" : fmt2(k.rataGabungan)) +
          "</td>" +
          "<td>" +
          (k.perluPerhatian
            ? '<span class="pill warn">Ya</span>'
            : k.ukuran === "<5"
              ? '<span class="pill">Tidak dirinci</span>'
              : '<span class="pill ok">Tidak</span>') +
          "</td>" +
          "<td>" +
          prioritas +
          "</td>" +
          "</tr>"
        );
      })
      .join("");

    centroidBody.innerHTML = km.klaster
      .map(function (k) {
        var sel;
        if (k.centroid) {
          sel = k.centroid
            .map(function (v) {
              return '<td class="num">' + fmt2(v) + "</td>";
            })
            .join("");
        } else {
          sel =
            '<td colspan="9" class="muted">kurang dari 5 responden — rincian tidak ditampilkan</td>';
        }
        return (
          "<tr><td><strong>" + esc(k.id) + "</strong></td>" + sel + "</tr>"
        );
      })
      .join("");

    if (km.struktur !== "ok") {
      alert.hidden = false;
      alert.textContent =
        "Peringatan: Silhouette " +
        (km.silhouette === null ? "tidak tersedia" : fmt3(km.silhouette)) +
        " menunjukkan pemisahan klaster belum substansial. Hasil klaster tidak boleh ditafsirkan berlebihan.";
    } else {
      alert.hidden = true;
      alert.textContent = "";
    }
  }

  // -------------------------------------------------------------------------
  // Diagram sebar (khusus sintetis)
  // -------------------------------------------------------------------------

  function renderScatter(data) {
    var panel = $("scatterPanel");
    var legend = $("scatterLegend");
    if (!panel) return;

    if (data.sumber !== "sintetis" || !data.titikSintetis) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;

    var titik = data.titikSintetis.titik || [];
    var centroid = data.titikSintetis.centroid || [];
    if (!titik.length) {
      emptyChart(
        "scatterChart",
        "Tidak ada titik yang dapat ditampilkan karena semua klaster beranggota kurang dari 5 responden."
      );
      legend.innerHTML = "";
      return;
    }

    var grup = {};
    titik.forEach(function (t) {
      if (!grup[t.klaster]) grup[t.klaster] = [];
      grup[t.klaster].push({ x: t.x, y: t.y });
    });

    var datasets = [];
    var nomor = Object.keys(grup)
      .map(function (n) {
        return parseInt(n, 10);
      })
      .sort(function (a, b) {
        return a - b;
      });

    nomor.forEach(function (n) {
      var warna = PALETTE[(n - 1) % PALETTE.length];
      datasets.push({
        label: "Titik K" + n,
        data: grup[n],
        backgroundColor: warna + "99",
        borderColor: warna,
        borderWidth: 0,
        pointRadius: 3,
        pointHoverRadius: 5,
      });
    });
    centroid.forEach(function (c) {
      var warna = PALETTE[(c.klaster - 1) % PALETTE.length];
      datasets.push({
        label: "Centroid K" + c.klaster,
        data: [{ x: c.x, y: c.y }],
        backgroundColor: warna,
        borderColor: "#fff",
        borderWidth: 2,
        pointStyle: "rectRot",
        pointRadius: 8,
        pointHoverRadius: 10,
        showLine: false,
      });
    });

    makeChart("scatterChart", {
      type: "scatter",
      data: { datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return (
                  ctx.dataset.label +
                  ": (" +
                  fmt2(ctx.parsed.x) +
                  "; " +
                  fmt2(ctx.parsed.y) +
                  ")"
                );
              },
            },
          },
        },
        scales: {
          x: {
            min: 0.5,
            max: 4.5,
            ticks: { stepSize: 1 },
            title: { display: true, text: data.titikSintetis.sumbuX },
          },
          y: {
            min: 0.5,
            max: 4.5,
            ticks: { stepSize: 1 },
            title: { display: true, text: data.titikSintetis.sumbuY },
          },
        },
      },
    });

    legend.innerHTML = (data.kmeans.klaster || [])
      .map(function (k, i) {
        return (
          '<span class="legend-item"><span class="dot" style="background:' +
          PALETTE[i % PALETTE.length] +
          '"></span>' +
          esc(k.id) +
          " — " +
          esc(k.label) +
          "</span>"
        );
      })
      .join("");
  }

  // -------------------------------------------------------------------------
  // Detail evaluasi klaster
  // -------------------------------------------------------------------------

  function renderDetail(data) {
    var km = data.kmeans;
    var elbowBody = $("elbowTableBody");
    var silBody = $("silhouetteTableBody");
    var sensBody = $("sensitivityTableBody");

    if (!km.elbow || !km.elbow.length) {
      elbowBody.innerHTML = '<tr><td colspan="3" class="muted">Tidak ada data evaluasi.</td></tr>';
      silBody.innerHTML = '<tr><td colspan="3" class="muted">Tidak ada data evaluasi.</td></tr>';
      sensBody.innerHTML = '<tr><td colspan="2" class="muted">Tidak ada data evaluasi.</td></tr>';
      emptyChart("elbowChart", "Pengelompokan belum tersedia.");
      return;
    }

    elbowBody.innerHTML = km.elbow
      .map(function (e) {
        return (
          "<tr><td class=\"num\">" + e.k +
          "</td><td class=\"num\">" + fmt2(e.wcss) +
          "</td><td class=\"num\">" + (e.pk === null ? "—" : fmt2(e.pk) + "%") +
          "</td></tr>"
        );
      })
      .join("");

    silBody.innerHTML = (km.silhouetteByK || [])
      .map(function (s) {
        return (
          "<tr><td class=\"num\">" + s.k +
          "</td><td class=\"num\">" + (s.silhouette === null ? "—" : fmt3(s.silhouette)) +
          "</td><td>" + esc(s.interpretasi || "—") + "</td></tr>"
        );
      })
      .join("");

    var sens = km.sensitivitas || {};
    sensBody.innerHTML = ["5", "10", "15"]
      .map(function (t) {
        return (
          "<tr><td>" + t + "%</td><td class=\"num\">" +
          (sens[t] ? "k = " + sens[t] : "—") +
          "</td></tr>"
        );
      })
      .join("");

    // Elbow chart
    var kLabels = km.elbow.map(function (e) { return "k=" + e.k; });
    var wcssData = km.elbow.map(function (e) { return e.wcss; });
    // Include kmax+1 point if we can infer it from pk (pk = (wcss_k - wcss_{k+1})/wcss_k * 100)
    // We can compute wcss_{k+1} for the last entry.
    var last = km.elbow[km.elbow.length - 1];
    if (last && last.pk !== null && last.wcss > 0) {
      var wcssNext = last.wcss - (last.pk / 100) * last.wcss;
      kLabels.push("k=" + (last.k + 1));
      wcssData.push(CORE.round(wcssNext, 4));
    }

    makeChart("elbowChart", {
      type: "line",
      data: {
        labels: kLabels,
        datasets: [
          {
            label: "WCSS",
            data: wcssData,
            borderColor: "#004e92",
            backgroundColor: "rgba(0,78,146,0.1)",
            fill: false,
            tension: 0.2,
            pointRadius: 4,
            pointHoverRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { title: { display: true, text: "WCSS" }, grid: { color: "rgba(82,96,109,0.12)" } },
          x: { grid: { display: false } },
        },
      },
    });
  }

  // -------------------------------------------------------------------------
  // Event binding & init
  // -------------------------------------------------------------------------

  function bindEvents() {
    $("filterMonth").addEventListener("change", function (e) {
      state.query.bulan = e.target.value;
      load();
    });
    $("filterService").addEventListener("change", function (e) {
      state.query.jenis_pelayanan = e.target.value;
      load();
    });
    $("filterGender").addEventListener("change", function (e) {
      state.query.jenis_kelamin = e.target.value;
      load();
    });
    $("filterK").addEventListener("change", function (e) {
      state.query.k = e.target.value;
      load();
    });
    $("resetFilter").addEventListener("click", function () {
      state.query = { bulan: "", jenis_pelayanan: "", jenis_kelamin: "", k: "" };
      load();
    });
    $("refreshBtn").addEventListener("click", function () {
      load();
    });
  }

  function init() {
    if (!CORE) {
      showError(new Error("Modul inti tidak termuat. Periksa berkas core/ikm_kmeans.js."));
      return;
    }
    var surveyLink = $("surveyLink");
    var footerLink = $("footerSurveyLink");
    var sUrl = CFG.surveyUrl == null ? "index.html" : String(CFG.surveyUrl);
    if (sUrl) {
      if (surveyLink) surveyLink.href = sUrl;
      if (footerLink) footerLink.href = sUrl;
    } else {
      if (surveyLink) surveyLink.hidden = true;
      if (footerLink) footerLink.hidden = true;
    }

    bindEvents();
    state.source = chooseSource();
    load();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
