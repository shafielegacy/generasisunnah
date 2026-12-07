# Generasi Sunnah V3 — MILESTONE r4 LIVE (6 Dis 2026)

## Checkpoint disahkan live — login ibu bapa & e-mel sijil (7 Dis 2026)

**Keputusan semasa: login → Rekod Anak Saya PASS; e-mel ujian diterima dan PDF lampiran dibuka.** Checkpoint ini mengatasi kenyataan “penerimaan/lampiran belum disahkan” dan “penghantaran belum diuji” dalam rekod bertarikh terdahulu.

### Pembaikan portal selepas Google sign-in

- Gejala sebenar: selepas memilih akaun Google penjaga yang betul, e-mel pengguna muncul pada header tetapi portal kekal pada **Langkah 1 — Log masuk**.
- Punca: sel tarikh lahir Google Sheets ialah nilai DATE. GAS menukarkannya kepada timestamp MYT; pemformat tarikh frontend menganggap input sentiasa `YYYY-MM-DD`, menambah `T00:00:00Z` pada timestamp lalu menghasilkan **RangeError: Invalid time value** semasa menyediakan pilihan anak. Navigasi ke rekod terhenti.
- Pembaikan frontend: normalkan tarikh lahir sah kepada tarikh sahaja, kendalikan tarikh kosong/rosak tanpa exception, dan kira umur paparan menggunakan tarikh yang telah dinormalkan.
- Commit kod: [9c80145](https://github.com/shafielegacy/generasisunnah/commit/9c80145d375fe1b7f6c67f0a063fe80e4ad75a52). Ujian regresi: [c17fc90](https://github.com/shafielegacy/generasisunnah/commit/c17fc901a100340fda078b600d22824d782257c8), `tests/v3/parent-date.test.js`. Cache script HTML: [e032c02](https://github.com/shafielegacy/generasisunnah/commit/e032c02cf441cd326cf6badae82d5eb129b5bab6), `20261207-r7-datefix1`.
- **6/6 ujian regresi lulus**: tarikh biasa, timestamp MYT, timestamp UTC, tarikh mustahil, kosong dan teks rosak. Aliran ibu bapa sedia ada mencapai langkah 10. Kod lama juga diuji dengan timestamp MYT dan menghasilkan `Invalid time value` sebelum navigasi.
- GitHub Pages pada mulanya masih menggunakan versi lama kerana build terdahulu berjalan dan build terkini pending. Build terdahulu yang telah diganti dibatalkan; [deployment versi e032c02](https://github.com/shafielegacy/generasisunnah/actions/runs/47831286648) kemudian **completed / success**. Fail JavaScript live diperiksa dan mengandungi pembaikan.
- **UAT live PASS:** Burn log masuk semula dengan akaun penjaga dummy. Pemerhatian UI sebenar mengesahkan **Langkah 10 — Rekod Anak Saya**, **Anak Ujian Dummy**, **10 tahun**, **BATCH 3 TESTING**, **Disahkan**, No. Daftar `GS26-B03-D001`, No. Resit `GS26-B03-R001`, yuran **RM50.00**, dan tiga butang **Slip daftar (PDF), Resit (PDF), Sijil (PDF)**.
- Butang PDF pada portal hanya disahkan **dipaparkan** dalam semakan terakhir; muat turun melalui ketiga-tiga butang tidak diulang dalam semakan tersebut.

### E-mel dan sijil ujian

- Satu sijil **GS26-B03-S001** diterbitkan melalui pengecualian ADMIN yang diluluskan Burn; sebab ujian direkod dalam audit. Kehadiran kekal 0 hari.
- **Satu e-mel sahaja** dihantar ke akaun penjaga dummy milik pemilik yang dipersetujui. Ledger `SENT|2026-12-07T21:21:07+08:00` dan audit `CERT_MAIL` pada **21:21:08 MYT** disahkan.
- Screenshot daripada Burn mengesahkan e-mel **“Sijil Penyertaan Generasi Sunnah: Anak Ujian Dummy”** diterima serta PDF lampiran dibuka; nama dummy, batch ujian dan nombor sijil sepadan. Ini melengkapkan bukti penerimaan dan pembukaan lampiran bagi **satu dummy**.
- UI penghantaran masih pernah memaparkan **“Sambungan ke pelayan gagal. Status tindakan tidak pasti.”** walaupun ledger SENT. **Isu respons rangkaian/UI ini belum dibaiki**; tiada klik hantar kedua/retry dibuat.

### Batas dan susulan

- Ujian duplicate penghantaran sebenar, penghantaran pukal dan konkurensi GAS sebenar **belum disahkan**. Jangan menanda semuanya PASS berdasarkan satu dummy.
- Susulan utama: siasat respons UI penghantaran yang tidak sampai walaupun pelayan selesai; semak ledger sebelum sebarang retry.
- Slip daftar/resit telah dijana dalam ujian pemilik terdahulu. Pengesahan kehadiran dan sijil pukal pada tarikh program sebenar ialah skop ujian berasingan.
- **GAS kekal Version 9**, rollback **Version 8**, URL `/exec` kekal; pembaikan login hanya frontend, tiada deployment GAS baharu.
- GCP kekal **754338451375**. GS26, tab asal Daftar GS, AutoCrat dan trigger tidak diubah. Tiada penghantaran tambahan atau pukal kepada ibu bapa sebenar dilaksanakan.

## QA satu e-mel sijil — 7 Dis 2026, 21:21 MYT

Kemas kini ini mengatasi kenyataan “penghantaran belum diuji” bagi ujian satu dummy sahaja. Burn memberi GO khusus untuk satu e-mel ke akaun ujian pemilik, kemudian meluluskan penerbitan melalui pengecualian Admin.

- Rekod dummy `GS26-B03-D001`: sijil **GS26-B03-S001** diterbitkan **21:20:07 MYT**. Audit `CERT_ISSUE_EXCEPTION` menyimpan sebab ujian dan kelulusan owner. Kehadiran kekal **0 hari**; tiada tarikh atau rekod kehadiran dipinda.
- Satu permintaan hantar dibuat melalui Admin → Kehadiran & sijil. Batch hanya mempunyai satu pendaftaran dummy dan satu sijil diterbitkan; penerima ialah akaun ujian pemilik yang telah dipersetujui (alamat tidak diterbitkan dalam repo awam).
- Paparan membalas **“Sambungan ke pelayan gagal. Status tindakan tidak pasti.”** Tiada retry atau klik hantar kedua dilakukan.
- Semakan baca sahaja selepas itu mengesahkan `V3_META` penanda `MAIL_S_<certificateId>` = **`SENT|2026-12-07T21:21:07+08:00`** dan satu audit **`CERT_MAIL` pada 21:21:08 MYT**, bagi sijil yang sama; penerima ditopeng dalam audit.
- **Keputusan: penghantaran disahkan oleh rekod pelayan.** Penerimaan dalam peti masuk, pembukaan/kandungan lampiran dan ujian duplicate sebenar **belum disahkan**. Jangan menganggap mesej rangkaian sebagai bukti bahawa e-mel tidak dihantar.
- **Isu susulan:** siasat respons UI/rangkaian yang tidak sampai walaupun pelayan selesai. Kekalkan amalan semak ledger sebelum retry.
- GS26, AutoCrat, trigger, GCP dan deployment tidak diubah untuk QA ini. Tiada kebenaran penghantaran pukal kepada ibu bapa sebenar diberikan.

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

## 4. Senarai tugasan (dikemas kini selepas deployment 7 Dis 2026, 21:09 MYT)

**Siap**
- [x] Portal ibu bapa live: Google sign-in, borang 10 langkah, slip ke Drive peribadi (GAS Version 4+, projek Cloud 754338451375 + Drive API)
- [x] Suis Buka/Tutup pendaftaran di Pentadbir
- [x] Semak bayaran → Lulus/Tolak, No. Resit kekal
- [x] Tab DAFTAR V3 (sehala, dalam sheet V3, termasuk alahan/kesihatan)
- [x] PDF slip daftar, resit, sijil guna **templat lama GS26** (r5/r5.1, latar 2000px disimpan peribadi di Templat dokumen)
- [x] Bantu daftar (urusetia) + tunai (kod siap)
- [x] Animasi loading semua butang, nota No. rujukan (CASH DI TANGAN), mesej ralat bahasa mudah
- [x] Resit: "Dikeluarkan oleh Syafie Legacy" (PR #47, GAS Version 7)
- [x] **Check-in V3 (Fasa D):** `/v3/checkin/` (No. Daftar + 4 digit telefon, hari program sahaja) + kaunter Pentadbir "Kehadiran & sijil" (r6, §7)
- [x] **Sijil ikut kehadiran:** Terbit sijil pukal per batch (r6)
- [x] **GAS r6 LIVE = Version 8** (7 Dis 08:40 MYT, rollback Version 7)
- [x] **Salinan Daftar GS:** tab `DAFTAR GS (V3)` dalam sheet V3 (lajur asal GS26) → tab `V3` dalam fail Daftar GS melalui IMPORTRANGE (berfungsi)
- [x] Pautan check-in V3 di halaman Utama (PR #50, GO Burn). Poster QR kekal ke Utama
- [x] Fungsi editor `gsv3DaftarSyncNow` tulis kedua-dua tab (PR #49)
- [x] **E-mel sijil (r7):** kod merge (PR #52, GO Burn 7 Dis). Butang Hantar sijil ke e-mel, taip HANTAR, Admin sahaja (§8)
- [x] Logo/tahun: tiada perubahan kod. Latar "2026" betul untuk Batch 3; tahun baharu = muat naik latar baharu di Templat dokumen
- [x] Dokumentasi milestone r4–r7, status terkini, sejarah projek, README V3

- [x] **Deploy r7 LIVE = Version 9** (7 Dis 21:09 MYT), bundle @b0c532e, empat OAuth scopes, OAuth diluluskan Burn, `GSV3_CERT_EMAIL=on`; semakan panel Admin PASS. **Penghantaran e-mel belum diuji** (§9).

**Belum / menunggu**
- [ ] Ujian dummy di live: tunai, check-in, Hadir, Terbit sijil, muat turun sijil (prompt `gs-v3-r6/prompt-chatgpt-ujian-dummy.md`). Uji e-mel sijil hanya pada e-mel dummy milik Burn, bukan ibu bapa sebenar
- [ ] Batch 3 sebenar: tarikh belum ada. Bila ada: cipta batch (tarikh, kuota, yuran), abaikan dummy BATCH 3 TESTING, Buka pendaftaran pada tarikh rasmi
- [ ] Uji konkurensi GAS sebenar (beberapa ibu bapa serentak)
- [ ] Backlog keselamatan (CSP homepage, escape nama operator GS26, penapis eCERT AutoCrat)

## 5. Rollback

- GAS: **Version 8** = r6 (kehadiran, live). r7 (e-mel sijil) = **Version 9 LIVE**, disahkan 7 Dis 21:09 MYT; rollback r7 → Version 8, atau set `GSV3_CERT_EMAIL=off`. Version 7 = Syafie Legacy (PR #47); Version 6 (r5.1), Version 5 (r5, susun atur lama), Version 4 (r4, tanpa templat), Version 3 (portal tertutup).
- Frontend: revert PR #35–#39 di `main`.
- Jangan tukar projek Cloud skrip (lihat §1).

## 6. r5: templat lama GS26 untuk slip, resit dan sijil (7 Dis 2026)

| Perkara | Butiran |
|---|---|
| Keputusan Burn | Guna semula reka bentuk Slides lama (eCert, Slip daftar, Resit). Fail Slides asal dan AutoCrat **tidak disentuh**. |
| Cara | `v3/gas/GsV3Pdf.js` menjana PDF sendiri (JS tulen): gambar latar JPEG + teks Arial/Helvetica pada kedudukan asal yang diukur daripada Slides (EMU). Tiada skop Google baharu, tiada salinan Slides. |
| Latar | PNG tanpa kotak teks, dimuat naik oleh ADMIN di **Pentadbir → Templat dokumen** (langkah 1–3: pilih fail, Simpan, Pratonton). Pelayar menukar ke JPEG; GAS menyimpan **peribadi dalam Drive pemilik** (drive.file), ID dalam Script Properties `GSV3_DOC_TPL_<DAFTAR/RESIT/SIJIL>`. **Tidak** diletak dalam GitHub kerana eCert mengandungi tandatangan. |
| Tiada latar | Kembali kepada reka letak ringkas r4. |
| Tag diisi | Nama peserta, No. daftar/resit/sijil, Batch, Umur (tahun program − tahun lahir), Tempat (venue batch atau "Surau Jabal Nur, Taman Seri Paya Rumput"), tarikh resit/bayaran, pembayar, kaedah (Tunai jika CASH/CASH DI TANGAN), rujukan, jumlah + perkataan. |
| PR | #42 (r5), #43 (r5.1: sijil tidak bertindih tandatangan, saiz Batch/Umur slip seragam, satu fon resit). |
| GAS | r5 = **Version 5**; r5.1 (bundle @ `39d6f76`) = **Version 6**, live 7 Dis 01:12 MYT (rollback Version 5). Tiada migrasi skema. |
| Projek Cloud | Kekal **754338451375** (Drive API). Jangan tukar ke projek lalai: latar dan slip drive.file terikat pada projek ini. |

Diuji: pratonton ketiga-tiga templat di production (Burn, 7 Dis 00:45 MYT) → susun atur dibetulkan dalam r5.1.
Latar 2000 px (lakaran kecil Slides) untuk ketiga-tiga templat sudah dimuat naik oleh Burn (7 Dis), jadi slip tidak lagi kabur.
Teks resit "Dikeluarkan oleh Syafie96legacy" dikekalkan (keputusan Burn 7 Dis).

Pratonton: `/mnt/project-files/gs-v3-templat-lama/` (fail projek).

## 7. r6: kehadiran V3, sijil pukal, salinan Daftar GS (7 Dis 2026)

**Check-in ibu bapa** — `https://shafielegacy.github.io/generasisunnah/v3/checkin/` (boleh `?no=GS26-B03-D001`).
- Langkah 1 No. Daftar (penuh atau ringkas `D001`), 2 empat digit akhir telefon penjaga, 3 Check-in.
- Pelayan semak: tarikh MYT mesti hari program batch (startAt..endAt), status **Disahkan** (bayaran lulus), telefon sepadan.
- Satu rekod per peserta per hari; ulang = "Kehadiran sudah direkod". 8 cubaan salah / 15 minit per No. Daftar → disekat sementara.
- Bayaran belum disahkan → "Sila ke kaunter urusetia".
- Batch 1/2 GS26 kekal guna check-in halaman Utama (tidak diubah).

**Kaunter Pentadbir** — kad batch V3 → **Kehadiran & sijil** (Admin + Urusetia).
- Pilih hari → cari nama/No. Daftar → **Hadir**. Urusetia: hari ini sahaja. Admin: boleh rekod hari lepas.
- Admin: taip TERBIT → **Terbit sijil** = sijil untuk semua yang bayaran disahkan + hadir ≥1 hari. Ulang tidak menggandakan.
- Ibu bapa muat turun sijil di **Rekod Anak Saya**. Tiada e-mel.

**Salinan Daftar GS** — GAS tulis tab `DAFTAR GS (V3)` dalam **sheet V3** (bukan fail Daftar GS) selepas setiap daftar/bayaran/sijil.
- Lajur sama susunan borang asal (Timestamp … No_Resit, No_Sijil, 16 lajur AutoCrat kosong) + `No_Daftar`, `Status_V3` di hujung.
- Bukti bayaran = "Slip (Drive peribadi V3)" atau "TUNAI" (slip tidak disalin).
- Tab ini dicipta/ditulis semula bila Admin tekan **Kemas kini tab DAFTAR V3** di Pentadbir, atau selepas daftar/bayaran/sijil baharu.
- Dalam fail **Daftar GS**, Burn cipta tab BAHARU (cth. `V3`) dan tampal di A1 (SIAP 7 Dis):
  `=IMPORTRANGE("<URL sheet V3>","'DAFTAR GS (V3)'!A1:AL")` → tekan Allow access sekali.
- Tab asal Daftar GS, formula S/T dan AutoCrat **tidak disentuh**.

**Deploy (Burn)** — tampal bundle `v3/gas/dist/GsV3Bundle.gs` pada SHA merge r6 → Deploy → Manage deployments → ✏️ → New version. Tiada migrasi (jadual kehadiran sudah wujud sejak r1). Rollback = versi sebelumnya.

## 8. r7: hantar sijil ke e-mel ibu bapa (PR #52 merge, GO Burn 7 Dis)

Keputusan Burn (7 Dis): sijil **dihantar ke e-mel ibu bapa** dan **boleh dimuat turun sendiri** di Rekod Anak Saya.

- Pentadbir → kad batch → **Kehadiran & sijil** → langkah 6–7: taip HANTAR → **Hantar sijil ke e-mel** (Admin sahaja).
- Setiap sijil yang sudah diterbitkan dihantar **sekali** ke e-mel Google penjaga, lampiran PDF templat sijil + pautan muat turun.
- 25 e-mel setiap tekan (had masa GAS); tekan lagi untuk baki. Juga dihadkan oleh kuota harian akaun Google pemilik (akaun Gmail biasa: lebih kurang 100 penerima sehari).
- Gagal satu tidak menghalang yang lain; yang gagal boleh dihantar semula. Semua diaudit (e-mel ditopeng).
- **Dimatikan secara lalai.** Untuk menghidupkan (selepas GO Burn untuk hantaran sebenar):
  1. Deploy bundle r7 (New version).
  2. Dalam Apps Script → Project Settings → tandakan "Show appsscript.json"; tambah skop `https://www.googleapis.com/auth/script.send_mail` (salin dari `v3/gas/appsscript.json`). Benarkan kebenaran baharu sekali.
  3. Script Properties: `GSV3_CERT_EMAIL` = `on`. (Padam atau tukar ke `off` untuk mematikan semula.)

## 9. Pengesahan deployment r7 — 7 Disember 2026

**GAS V3 Version 9 LIVE**, dideploy pada **7 Dis 2026, 21:09 MYT**. Description tepat: `r7 e-mel sijil (b0c532e)`. Bukti ialah pemerhatian UI Apps Script dan Admin sebenar dalam sesi ChatGPT bersama Burn.

| Semakan | Hasil diperhatikan |
| --- | --- |
| Sumber Code.gs | Semua kandungan bundle commit `b0c532e96777ef6c1b50a925bb895738e5f55ea9`; cap kandungan `84e94fdb645e4df7`; disimpan |
| Manifest | Dipaparkan dalam editor; empat OAuth scopes tepat seperti senarai di bawah; disimpan |
| GCP | Kekal **754338451375**; tidak ditukar |
| OAuth | Burn menyelesaikan kebenaran secara manual |
| `gsv3DaftarSyncNow` | Execution started **21:07:46** → Execution completed **21:07:51 MYT**; tiada ralat dalam log |
| Script Property | `GSV3_CERT_EMAIL=on` disimpan dan dibaca semula |
| Deployment | “Deployment successfully updated”, **Version 9**; deployment sedia ada dan URL `/exec` kekal |
| Admin live | Burn log masuk ADMIN → **BATCH 3 TESTING** → **Kehadiran & sijil**; data panel selesai dimuatkan |
| Mesej suis e-mel | **“Hantaran e-mel belum dihidupkan” tidak muncul**; bahagian “Hantar sijil ke e-mel ibu bapa” dan butang hantar dipaparkan |
| Penghantaran | **TIDAK DIUJI**: medan HANTAR tidak diisi; butang “Hantar sijil ke e-mel” tidak ditekan; tiada e-mel dihantar |

OAuth scopes tepat (tiada skop tambahan):

```json
[
  "https://www.googleapis.com/auth/spreadsheets.currentonly",
  "https://www.googleapis.com/auth/script.external_request",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/script.send_mail"
]
```

**Batas bukti:** deployment dan semakan UI langkah 8 **PASS**; ini bukan bukti penghantaran, penerimaan e-mel, kandungan lampiran atau pencegahan penghantaran berganda dalam Google sebenar. Tiada ujian automatik dijalankan semula dalam sesi deployment ini. Panel menunjukkan tarikh program ujian 26–27 Disember 2026 dan 0 hadir; kehadiran/sijil tidak diubah untuk memintas tarikh.

**Pengasingan:** projek GS26, tab asal Daftar GS, AutoCrat, trigger dan GCP tidak diubah. Sync yang diluluskan hanya menyegarkan salinan `DAFTAR V3` dan `DAFTAR GS (V3)` dalam spreadsheet V3 terikat.

**Rollback:** Manage deployments → deployment yang sama → Edit → **Version 8** → Deploy. Untuk mematikan fungsi e-mel, tetapkan `GSV3_CERT_EMAIL=off`. Rollback belum dilakukan; jangan tukar projek GCP.

**Langkah seterusnya (belum dilaksanakan):**
1. QA dummy V3: Bantu daftar tunai → pengesahan bayaran → check-in pada tarikh yang sah → terbit sijil → muat turun PDF, dengan data dan batch ujian terasing. Jangan ubah tarikh batch sedia ada tanpa arahan.
2. Selepas **GO penghantaran berasingan**: satu e-mel sijil kepada akaun ujian milik Burn yang dipersetujui; semak penerimaan, lampiran dan rekod audit, kemudian uji tiada penghantaran berganda.
3. Uji konkurensi GAS sebenar dalam persekitaran QA terasing.
4. Sahkan tarikh, kuota, yuran dan urusetia batch sebenar sebelum buka pendaftaran rasmi.

Larangan semasa kekal: **jangan hantar e-mel atau tekan butang hantar tanpa arahan baharu owner**.
