#!/usr/bin/env node
/*
 * scripts/build-gas.js
 * Menyalin modul inti ke gas/Core.gs dan menyusun gas/Index.html dari
 * dashboard.html + dashboard.css + modul JS. Tanpa dependensi.
 *
 * Jalankan: node scripts/build-gas.js
 */
"use strict";

var fs = require("fs");
var path = require("path");

var ROOT = path.join(__dirname, "..");
var GAS = path.join(ROOT, "gas");

function baca(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function tulis(rel, isi) {
  var target = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, isi, "utf8");
  console.log("ditulis: " + rel + " (" + Buffer.byteLength(isi, "utf8") + " byte)");
}

function amanScript(js) {
  return js.replace(/<\/script/gi, "<\\/script");
}

function amanStyle(css) {
  return css.replace(/<\/style/gi, "<\\/style");
}

var core = baca("core/ikm_kmeans.js");
var synthetic = baca("synthetic/synthetic-data.js");
var dashboardJs = baca("dashboard.js");
var css = baca("dashboard.css");
var html = baca("dashboard.html");

// 1. gas/Core.gs — modul inti murni untuk sisi server.
tulis(
  "gas/Core.gs",
  "/* DIBANGKITKAN oleh scripts/build-gas.js. Jangan sunting manual.\n" +
    "   Sumber: core/ikm_kmeans.js */\n" +
    core +
    "\n"
);

// 2. gas/Index.html — halaman HtmlService tertutup (satu berkas).
html = html.replace(
  /<link rel="stylesheet" href="dashboard\.css" \/>/,
  "<style>\n" + amanStyle(css) + "\n</style>"
);

[
  '<script src="config.example.js"></script>',
  '<script src="config.js"></script>',
  '<script src="core/ikm_kmeans.js"></script>',
  '<script src="synthetic/synthetic-data.js"></script>',
  '<script src="dashboard.js"></script>',
].forEach(function (tag) {
  html = html.replace(tag, "");
});

var konfigurasi =
  '<script>window.SKM_CONFIG={source:"gasRun",demo:false,publicRelease:false,' +
  'dashboardEndpoint:"",surveyEndpoint:"",surveyUrl:""};</script>';

var sisipan =
  konfigurasi +
  "\n<script>\n" +
  amanScript(core) +
  "\n</script>\n<script>\n" +
  amanScript(synthetic) +
  "\n</script>\n<script>\n" +
  amanScript(dashboardJs) +
  "\n</script>\n";

html = html.replace("</body>", sisipan + "</body>");

tulis("gas/Index.html", html);
console.log("Selesai. Unggah isi folder gas/ ke project Apps Script.");
