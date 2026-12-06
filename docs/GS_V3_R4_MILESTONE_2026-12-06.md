# Generasi Sunnah V3 — MILESTONE r4 LIVE (6 Dis 2026)

Status: **LIVE di production**. Portal ibu bapa hidup; pendaftaran baharu dikawal suis **Buka/Tutup** di Pentadbir (lalai TUTUP).
Diuji oleh Burn pada batch `BATCH 3 TESTING` (GS2026-B03) dengan data dummy.

## 1. Apa yang live

| Perkara | Butiran |
|---|---|
| GAS V3 | **Version 4** (6 Dis, 21:44 MYT), /exec sama. Bundle `v3/gas/dist/GsV3Bundle.gs` @ `4f37947`. Rollback = **Version 3**. |
| Skema | `gsv3MigrateSchemaR4` dijalankan; `V3_META` SCHEMA_VERSION = `gsv3-schema-2026-12-06-r4` (lajur `assistedBy`). |
| Projek Google Cloud | Skrip V3 kini guna projek **754338451375** (`gs-v3-staging`), **Drive API enabled**. **Jangan tukar kembali ke projek lalai:** fail slip `drive.file` terikat pada projek Cloud; slip lama tidak boleh dibaca lagi. |
| Skop | `spreadsheets.currentonly`, `script.external_request`, `drive.file` (tiada skop Drive penuh). |
| Portal ibu bapa | `/v3/daftar/`: Google sign-in, 10 langkah, slip ke Drive peribadi, Rekod Anak Saya dengan butang PDF. |
| Tab DAFTAR V3 | Dalam sheet V3, sehala, ditulis semula selepas setiap daftar/lulus/tolak/sijil/bantu daftar. Termasuk alahan/kesihatan. Butang "Kemas kini tab DAFTAR V3" (ADMIN). |
| PDF | Slip daftar, Resit, Sijil dijana atas permintaan dalam GAS (HTML→PDF), tidak disimpan, tiada e-mel. |
| Bantu daftar | Urusetia/ADMIN daftar bagi pihak ibu bapa (pemilik rekod = e-mel Google ibu bapa, `assistedBy` direkod, slip atau TUNAI). Hanya ADMIN lulus bayaran. |
| UI | Pemutar + bar muat pada setiap butang (PR #37); nota No. rujukan "online banking/CDM, atau CASH DI TANGAN" (PR #38); butang PDF papar status + pautan "Buka" (PR #39); Semak bayaran/Bantu daftar dipapar di production (PR #36). |

PR berkaitan: #35 (r4), #36, #37, #38, #39.

## 2. Ujian sebenar (Burn, 6 Dis malam)

| Ujian | Keputusan |
|---|---|
| Login Pentadbir (ADMIN) | LULUS |
| Google sign-in ibu bapa | LULUS |
| Daftar dummy + slip ke Drive | LULUS: **GS26-B03-D001**, dashboard 1/100 |
| Semak bayaran → Lulus | LULUS: No. Resit dijana |
| PDF Slip daftar + Resit | LULUS |
| Sijil PDF | Belum diuji |
| Tab DAFTAR V3 selepas lulus | Belum disahkan visual |
| Bantu daftar (urusetia), tunai | Belum diuji |
| Konkurensi GAS sebenar | Belum diuji (hanya ujian Node berbilang proses) |

Insiden diselesaikan: (1) "Pendaftaran belum dibuka" = GAS masih Version 3, kemudian suis Buka ditolak oleh V3 lama → selesai selepas Version 4 + tekan Buka semula. (2) `STORAGE_FORBIDDEN` semasa hantar = Drive API belum enabled → enable di projek 754338451375 (`cekDrive` = 200). (3) Butang PDF senyap = toast tersorok di belakang dialog → PR #39.

## 3. Sijil: cara kerja sekarang

- **Di mana dikeluarkan:** Pentadbir → **Semak bayaran** → pilih peserta → bahagian "Dokumen & sijil" → **Keluarkan sijil** (jika ada kehadiran) atau **Beri sijil (pengecualian)** dengan sebab wajib (ADMIN sahaja). Nombor S001… per batch.
- **Ibu bapa:** butang **Sijil (PDF)** muncul di Rekod Anak Saya selepas sijil dikeluarkan. Tiada e-mel.
- **Syarat:** bayaran disahkan (WAJIB) + hadir ≥ 1 hari, atau pengecualian ADMIN.
- **Had sekarang:** V3 **belum ada rekod kehadiran sendiri** (Fasa D: check-in V3 guna No. Daftar + 4 digit telefon). Jadi buat masa ini sijil V3 hanya melalui pengecualian, satu demi satu. Perlu: check-in V3 + butang "Keluarkan sijil untuk semua yang layak" per batch.
- **Templat:** sijil dijana oleh templat HTML ringkas dalam GAS (`gsv3DocHtml_`, bingkai ungu, logo sedia ada, ruang tandatangan kosong). Templat Batch 3 hijau/emas (A4, `sijil-batch3/` dalam fail projek, 30 Nov) **belum** disambung.

## 4. Baki kerja

1. Sijil: sambung templat Batch 3 (latar PNG A4 + nama/no. sijil di atas) dan dapatkan logo bersih, tandatangan, nama + jawatan penandatangan (Script Properties `GSV3_DOC_LOGO_URL`, `GSV3_DOC_SIGNATURE_URL`, `GSV3_DOC_SIGNER_NAME`, `GSV3_DOC_SIGNER_TITLE`).
2. Check-in V3 (Fasa D) + keluarkan sijil secara pukal.
3. Salinan ke spreadsheet **Daftar GS** dengan lajur asal: cadangan tab baharu (IMPORTRANGE dari sheet V3, susunan lajur sama), tab asal/AutoCrat tidak disentuh. **Menunggu pilihan + GO Burn.**
4. Uji Bantu daftar (tunai) dan Sijil; sahkan tab DAFTAR V3.
5. Selepas ujian: **Tutup pendaftaran** sehingga Batch 3 sebenar dibuka; padam/abaikan rekod dummy D001 mengikut keputusan Burn.
6. Backlog keselamatan (CSP homepage, escape nama operator GS26, eCERT filter).

## 5. Rollback

- GAS: Manage deployments → ✏️ → **Version 3** → Deploy. (Version 3 menolak suis Buka portal; portal ibu bapa akan papar "belum dibuka".)
- Frontend: revert PR #35–#39 di `main`.
- Jangan tukar projek Cloud skrip (lihat §1).
