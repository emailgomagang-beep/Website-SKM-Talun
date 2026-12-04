/**
 * gas/Code.gs — backend Google Apps Script untuk dashboard IKM aktual.
 *
 * Berkas ini TIDAK memuat ID spreadsheet, URL deployment, atau kunci apa pun.
 * Semua nilai sensitif dibaca dari Script Properties:
 *
 *   SPREADSHEET_ID      : ID spreadsheet sumber (wajib).
 *   DERIVED_SHEET_NAME  : nama lembar turunan (default "DataResponden").
 *   PUBLIC_RELEASE      : "true" hanya bila hasil agregat boleh diakses publik.
 *
 * Lembar turunan WAJIB memiliki header persis:
 *   bulan, jenis_pelayanan, jenis_kelamin, U1..U9
 * Satu baris = satu responden. Tidak ada nama/kontak/ID/usia/pekerjaan/
 * pendidikan/tanggal lengkap/teks bebas.
 *
 * Perhitungan memakai SKM_CORE (gas/Core.gs, hasil scripts/build-gas.js).
 * Browser hanya menerima JSON agregat; tidak ada baris mentah yang dikirim.
 */

var SKM_PROP = PropertiesService.getScriptProperties();

function skmProp_(key, fallback) {
  var nilai = SKM_PROP.getProperty(key);
  return nilai === null || nilai === "" ? fallback : nilai;
}

function skmPublicRelease_() {
  return String(skmProp_("PUBLIC_RELEASE", "false")).toLowerCase() === "true";
}

function skmJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function skmError_(pesan) {
  return skmJson_({ ok: false, error: pesan });
}

/**
 * Membaca lembar turunan, memvalidasi, dan menjalankan analisis agregat.
 * @param {Object} params hanya bulan, jenis_pelayanan, jenis_kelamin, k.
 * @return {Object} JSON agregat atau {ok:false,error}.
 */
function skmBuildDashboard_(params) {
  var ssId = skmProp_("SPREADSHEET_ID", "");
  if (!ssId) {
    return {
      ok: false,
      error: "SPREADSHEET_ID belum diatur pada Script Properties.",
    };
  }

  var namaLembar = skmProp_("DERIVED_SHEET_NAME", "DataResponden");
  var ss;
  try {
    ss = SpreadsheetApp.openById(ssId);
  } catch (err) {
    return { ok: false, error: "Spreadsheet tidak dapat dibuka." };
  }

  // Wajib lembar turunan; tidak ada fallback ke sheet pertama.
  var sheet = ss.getSheetByName(namaLembar);
  if (!sheet) {
    return {
      ok: false,
      error: "Lembar turunan '" + namaLembar + "' tidak ditemukan.",
    };
  }

  var matrix = sheet.getDataRange().getValues();
  var parsed = SKM_CORE.parseTable(matrix);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  var options = SKM_CORE.buildOptions(parsed.rows);
  var hasil = SKM_CORE.runAnalysis(parsed.rows, params || {}, options, {
    sumber: "aktual",
    generatedAt: new Date().toISOString(),
    nExcluded: parsed.excluded,
  });
  if (!hasil.ok) return { ok: false, error: hasil.error };

  var valid = SKM_CORE.validateAggregate(hasil.data);
  if (!valid.ok) return { ok: false, error: valid.error };

  return hasil.data;
}

/**
 * Dipanggil dari halaman HtmlService tertutup lewat google.script.run.
 * Parameter objek divalidasi ketat oleh SKM_CORE (whitelist).
 */
function getDashboardData(params) {
  return skmBuildDashboard_(params || {});
}

/**
 * doGet:
 *   - ?action=dashboard -> JSON agregat, hanya bila PUBLIC_RELEASE = true.
 *   - tanpa action       -> halaman dashboard HtmlService (akses terbatas).
 */
function doGet(e) {
  var p = (e && e.parameter) || {};

  if (p.action === "dashboard") {
    if (!skmPublicRelease_()) {
      return skmError_(
        "Akses data aktual belum dibuka untuk publik. Gunakan halaman tertutup."
      );
    }

    var diizinkan = ["action", "bulan", "jenis_pelayanan", "jenis_kelamin", "k"];
    var kunci = Object.keys(p);
    for (var i = 0; i < kunci.length; i++) {
      if (diizinkan.indexOf(kunci[i]) === -1) {
        return skmError_("Parameter tidak diizinkan: " + kunci[i] + ".");
      }
    }

    var hasil = skmBuildDashboard_({
      bulan: p.bulan || "",
      jenis_pelayanan: p.jenis_pelayanan || "",
      jenis_kelamin: p.jenis_kelamin || "",
      k: p.k || "",
    });
    return skmJson_(hasil);
  }

  return HtmlService.createHtmlOutputFromFile("Index")
    .setTitle("Dashboard Monitoring IKM — Kecamatan Talun")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}
