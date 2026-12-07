# Generasi Sunnah V3 — Pengurus Batch, pendaftaran ibu bapa, kehadiran, sijil

## Pengesahan live terkini — 7 Disember 2026

**Login ibu bapa → Rekod Anak Saya PASS.** Pembaikan format tarikh Sheets telah diterbitkan di GitHub Pages (commit `e032c02`); **6/6 ujian regresi lulus**. Burn login semula: Anak Ujian Dummy, umur 10 tahun, status Disahkan serta butang Slip daftar, Resit dan Sijil dipaparkan.

**Satu e-mel sijil dummy diterima dan lampiran PDF dibuka**, disahkan melalui screenshot Burn. GAS kekal **Version 9** (rollback Version 8). Isu respons penghantaran UI “status tindakan tidak pasti” masih terbuka; ledger SENT disahkan dan tiada retry. Ujian duplicate/pukal/konkurensi sebenar belum disahkan.

[Bukti, punca, pembaikan dan batas semakan](../docs/GS_V3_R4_MILESTONE_2026-12-06.md#checkpoint-disahkan-live--login-ibu-bapa--e-mel-sijil-7-dis-2026). Checkpoint ini mengatasi kenyataan “penerimaan/lampiran belum disahkan” dalam rekod terdahulu di bawah.

**QA e-mel 7 Dis:** satu sijil dummy dihantar dengan GO owner; ledger SENT + audit CERT_MAIL disahkan. UI memaparkan status tidak pasti; **tiada retry**. [Butiran dan isu susulan](../docs/GS_V3_R4_MILESTONE_2026-12-06.md#qa-satu-e-mel-sijil--7-dis-2026-2121-myt).

**Status 7 Dis 2026:** LIVE di production (**GAS V3 Version 9**, r7 e-mel sijil, 7 Dis 21:09 MYT; rollback Version 8). Deployment dan panel Admin disahkan; **satu e-mel dummy disahkan SENT dalam ledger pada 21:21:07 MYT; penerimaan/lampiran belum disahkan**. Bukti: [milestone §9](../docs/GS_V3_R4_MILESTONE_2026-12-06.md#9-pengesahan-deployment-r7--7-disember-2026). Check-in GS26 Batch 1/2 di halaman Utama tidak berubah. Senarai tugasan terkini: [docs/GS_V3_R4_MILESTONE_2026-12-06.md](../docs/GS_V3_R4_MILESTONE_2026-12-06.md) §4. Seni bina: [docs/GS_V3_ARCHITECTURE_2026-11-29.md](../docs/GS_V3_ARCHITECTURE_2026-11-29.md). Pengerasan keselamatan, pengasingan, langkah OWNER dan pintu pelepasan: [docs/GS_V3_RELEASE_GATE_2026-11-29.md](../docs/GS_V3_RELEASE_GATE_2026-11-29.md).

- `gas/` — backend untuk projek Apps Script V3 **terikat pada spreadsheet V3 staging** (skop `spreadsheets.currentonly`). Tampal `gas/dist/GsV3Bundle.gs` (jana semula: `node v3/gas/build-bundle.js`). Jangan tampal ke projek GAS GS26.
- `admin/` — UI Pengurus Batch. `admin/?demo=1` (data rekaan, Google dipalsukan) hanya berfungsi pada `localhost`; `&qa=1` menambah batch `[QA]` untuk probe serentak demo.
- Ujian: `node tests/v3/run-all.js`.

## r3 (5 Dis 2026): pendaftaran ibu bapa & semak bayaran

- `daftar/` — portal ibu bapa langkah 1–10. Laman awam: dikunci ("belum dibuka"). `daftar/?demo=1` pada localhost: backend V3 dalam pelayar + data rekaan (identiti demo `ibu` dan `ibuRekod`). QA sebenar: `localStorage.gsv3QaEndpoint` (localhost sahaja) → deployment staging dengan `GSV3_ENV=staging` + `GSV3_PARENT_PORTAL=qa`.
- `admin/` — butang **Semak bayaran** (ADMIN) pada kad batch V3 (staging/demo).
- Skop Apps Script baharu: `drive.file` sahaja (slip peribadi melalui Drive REST v3). Production: portal ibu bapa MATI dalam kod.
- Ujian baharu: `tests/v3/parent-payment.test.js`, `parent-ui.test.js`, `admin-payment-ui.test.js`, `concurrency-multiprocess.test.js`.
- Dokumen: [docs/GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md](../docs/GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md).

## r4–r7 (6–7 Dis 2026): live

- `daftar/` — portal ibu bapa LIVE (suis Buka/Tutup di Pentadbir). Rekod Anak Saya: muat turun slip daftar, resit, sijil.
- `checkin/` — check-in kendiri V3: No. Daftar + 4 digit telefon penjaga, tarikh disemak di pelayan, peserta Disahkan sahaja.
- `admin/` — Semak bayaran, Bantu daftar (tunai), Templat dokumen (latar GS26), Kehadiran & sijil (kaunter, Terbit sijil pukal, Hantar sijil ke e-mel).
- `gas/` — skop: `spreadsheets.currentonly`, `script.external_request`, `drive.file`, `script.send_mail` (r7; e-mel hidup hanya jika Script Property `GSV3_CERT_EMAIL=on`).
- Sheet V3 menulis tab `DAFTAR V3` dan `DAFTAR GS (V3)` (lajur asal Daftar GS, untuk IMPORTRANGE).
- Ujian baharu: `docs-daftar`, `doc-template`, `attendance`, `checkin-ui`, `cert-mail`.
