# Generasi Sunnah V3 — Pengurus Batch (STAGING)

Kod dalam folder ini **tidak digunakan oleh portal check-in GS26 live** dan tidak dideploy. Seni bina penuh, status "dilaksana vs direka" dan keperluan Google Cloud: [docs/GS_V3_ARCHITECTURE_2026-11-29.md](../docs/GS_V3_ARCHITECTURE_2026-11-29.md).

- `gas/` — backend untuk projek Apps Script V3 **staging berasingan**. Jangan tampal ke projek GAS GS26.
- `admin/` — UI Pengurus Batch. Buka `admin/?demo=1` untuk mod demo (data rekaan dalam pelayar, Google dipalsukan).
- Ujian: `node tests/v3/run-all.js`.
