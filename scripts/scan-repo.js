#!/usr/bin/env node
/*
 * scripts/scan-repo.js
 * Pemindai kebocoran sederhana tanpa dependensi.
 *
 * Mendeteksi:
 *   - URL deploy Google Apps Script (script.google.com/macros/s/...).
 *   - URL/ID Google Sheet.
 *   - dugaan kunci API (Google, OpenAI, GitHub, AWS).
 *   - berkas data responden mentah/turunan (csv/xlsx/xls/tsv) dan folder data.
 *
 * Jalankan: node scripts/scan-repo.js
 * Keluar dengan kode 1 bila ada temuan.
 */
"use strict";

var fs = require("fs");
var path = require("path");

var ROOT = path.join(__dirname, "..");
var LEWATI_DIR = [".git", "node_modules", ".vscode", ".idea", "tmp"];
var LEWATI_FILE = ["scripts/scan-repo.js"];

var POLA = [
  {
    nama: "URL deploy Google Apps Script",
    re: /script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}/g,
  },
  {
    nama: "URL Google Sheet",
    re: /docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/g,
  },
  {
    nama: "ID Google Sheet (spreadsheets/d/...)",
    re: /spreadsheets\/d\/[A-Za-z0-9_-]{20,}/g,
  },
  {
    nama: "dugaan kunci Google API",
    re: /AIza[0-9A-Za-z_-]{35}/g,
  },
  {
    nama: "dugaan kunci OpenAI",
    re: /\bsk-[A-Za-z0-9]{20,}\b/g,
  },
  {
    nama: "dugaan token GitHub",
    re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  },
  {
    nama: "dugaan access key AWS",
    re: /\bAKIA[0-9A-Z]{16}\b/g,
  },
];

var EKSTENSI_DATA = [".csv", ".tsv", ".xlsx", ".xls"];
var temuan = [];

function rel(p) {
  return path.relative(ROOT, p).replace(/\\/g, "/");
}

function lewati(relPath) {
  return LEWATI_FILE.indexOf(relPath) !== -1;
}

function periksaTeks(relPath, teks) {
  POLA.forEach(function (pola) {
    var m = teks.match(pola.re);
    if (!m) return;
    var unik = {};
    m.forEach(function (x) {
      if (unik[x]) return;
      unik[x] = true;
      temuan.push({ berkas: relPath, jenis: pola.nama, cuplikan: x });
    });
  });
}

function jalan(dir) {
  var entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.forEach(function (entry) {
    var full = path.join(dir, entry.name);
    var relPath = rel(full);
    if (entry.isDirectory()) {
      if (LEWATI_DIR.indexOf(entry.name) !== -1) return;
      if (/^data(?:-|_|$)/i.test(entry.name)) {
        temuan.push({
          berkas: relPath + "/",
          jenis: "folder data responden",
          cuplikan: "folder bernama data*",
        });
      }
      jalan(full);
      return;
    }
    if (!entry.isFile() || lewati(relPath)) return;

    var ekst = path.extname(entry.name).toLowerCase();
    if (EKSTENSI_DATA.indexOf(ekst) !== -1) {
      temuan.push({
        berkas: relPath,
        jenis: "berkas data responden",
        cuplikan: "ekstensi " + ekst,
      });
      return;
    }

    // Hanya berkas teks yang masuk akal untuk dipindai isinya.
    if (
      [".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2", ".ttf"].indexOf(
        ekst
      ) !== -1
    ) {
      return;
    }

    var stat = fs.statSync(full);
    if (stat.size > 2 * 1024 * 1024) {
      temuan.push({
        berkas: relPath,
        jenis: "berkas besar mencurigakan",
        cuplikan: Math.round(stat.size / 1024) + " KB",
      });
      return;
    }

    var teks;
    try {
      teks = fs.readFileSync(full, "utf8");
    } catch (err) {
      return;
    }
    periksaTeks(relPath, teks);
  });
}

jalan(ROOT);

if (!temuan.length) {
  console.log("Aman: tidak ada URL deploy GAS, ID Sheet, kunci API, atau berkas data responden.");
  process.exit(0);
}

console.log("Ditemukan " + temuan.length + " temuan yang perlu diperiksa:");
temuan.forEach(function (t) {
  console.log("  - [" + t.jenis + "] " + t.berkas + " -> " + t.cuplikan);
});
process.exit(1);
