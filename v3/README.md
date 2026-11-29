# Generasi Sunnah V3 — Pengurus Batch (STAGING)

Kod dalam folder ini **tidak digunakan oleh portal check-in GS26 live** dan tidak dideploy. Seni bina: [docs/GS_V3_ARCHITECTURE_2026-11-29.md](../docs/GS_V3_ARCHITECTURE_2026-11-29.md). Pengerasan keselamatan, pengasingan, langkah OWNER dan pintu pelepasan: [docs/GS_V3_RELEASE_GATE_2026-11-29.md](../docs/GS_V3_RELEASE_GATE_2026-11-29.md).

- `gas/` — backend untuk projek Apps Script V3 **terikat pada spreadsheet V3 staging** (skop `spreadsheets.currentonly`). Tampal `gas/dist/GsV3Bundle.gs` (jana semula: `node v3/gas/build-bundle.js`). Jangan tampal ke projek GAS GS26.
- `admin/` — UI Pengurus Batch. `admin/?demo=1` (data rekaan, Google dipalsukan) hanya berfungsi pada `localhost`; `&qa=1` menambah batch `[QA]` untuk probe serentak demo.
- Ujian: `node tests/v3/run-all.js`.
