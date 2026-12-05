# Generasi Sunnah V3 — Pengurus Batch (STAGING)

Kod dalam folder ini **tidak digunakan oleh portal check-in GS26 live** dan tidak dideploy. Seni bina: [docs/GS_V3_ARCHITECTURE_2026-11-29.md](../docs/GS_V3_ARCHITECTURE_2026-11-29.md). Pengerasan keselamatan, pengasingan, langkah OWNER dan pintu pelepasan: [docs/GS_V3_RELEASE_GATE_2026-11-29.md](../docs/GS_V3_RELEASE_GATE_2026-11-29.md).

- `gas/` — backend untuk projek Apps Script V3 **terikat pada spreadsheet V3 staging** (skop `spreadsheets.currentonly`). Tampal `gas/dist/GsV3Bundle.gs` (jana semula: `node v3/gas/build-bundle.js`). Jangan tampal ke projek GAS GS26.
- `admin/` — UI Pengurus Batch. `admin/?demo=1` (data rekaan, Google dipalsukan) hanya berfungsi pada `localhost`; `&qa=1` menambah batch `[QA]` untuk probe serentak demo.
- Ujian: `node tests/v3/run-all.js`.

## r3 (5 Dis 2026): pendaftaran ibu bapa & semak bayaran

- `daftar/` — portal ibu bapa langkah 1–10. Laman awam: dikunci ("belum dibuka"). `daftar/?demo=1` pada localhost: backend V3 dalam pelayar + data rekaan (identiti demo `ibu` dan `ibuRekod`). QA sebenar: `localStorage.gsv3QaEndpoint` (localhost sahaja) → deployment staging dengan `GSV3_ENV=staging` + `GSV3_PARENT_PORTAL=qa`.
- `admin/` — butang **Semak bayaran** (ADMIN) pada kad batch V3 (staging/demo).
- Skop Apps Script baharu: `drive.file` sahaja (slip peribadi melalui Drive REST v3). Production: portal ibu bapa MATI dalam kod.
- Ujian baharu: `tests/v3/parent-payment.test.js`, `parent-ui.test.js`, `admin-payment-ui.test.js`, `concurrency-multiprocess.test.js`.
- Dokumen: [docs/GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md](../docs/GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md).
