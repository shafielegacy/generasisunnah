# Generasi Sunnah 2026: Status Terkini Sistem (kemas kini V3: 7 Disember 2026, selepas 21:09 MYT)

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

## Checkpoint V3 terkini — r7 Version 9 LIVE (7 Dis 2026)

- **Version 9** dideploy pada **21:09 MYT**, description `r7 e-mel sijil (b0c532e)`; URL `/exec` kekal. Rollback **Version 8**.
- GCP kekal **754338451375**; empat OAuth scopes disimpan termasuk `script.send_mail`; Burn menyelesaikan OAuth; `GSV3_CERT_EMAIL=on` disahkan.
- `gsv3DaftarSyncNow`: **Execution completed**, 21:07:51 MYT, tiada ralat.
- Admin sebenar → **BATCH 3 TESTING → Kehadiran & sijil**: panel dimuatkan; mesej **“Hantaran e-mel belum dihidupkan” sudah hilang**.
- **Tiada e-mel dihantar**; butang hantar tidak ditekan. Penghantaran/penerimaan/lampiran/dedup sebenar **BELUM DIUJI**. Perlu GO berasingan sebelum penghantaran ujian.
- GS26, tab asal Daftar GS, AutoCrat dan trigger tidak diubah dalam sesi ini.
- Bukti dan langkah seterusnya: [milestone r4–r7 §9](GS_V3_R4_MILESTONE_2026-12-06.md#9-pengesahan-deployment-r7--7-disember-2026).

Checkpoint ini mengatasi status V3 Version 2–8 atau “r7 belum deploy” dalam rekod sejarah di bawah. Status GS26 lama tidak diaudit semula dalam sesi ini.

Dokumen ini mengandungi checkpoint V3 terkini di atas dan rekod sejarah sistem sehingga 30 November 2026, 13:50 MYT (nama fail kekal supaya pautan lama tidak putus). Dokumen lain dalam `docs/` kekal sebagai rekod sejarah dan bukti terperinci; jika bercanggah, **dokumen ini yang terkini**.

Repo awam: maklumat rahsia (kunci, token, kata laluan) tidak disimpan di sini. E-mel peribadi urusetia tidak dicatat; rujuk senarai **Urus akses** dalam dashboard Pentadbir.

---

## 1. Gambaran ringkas

| Bahagian | URL | Status |
| --- | --- | --- |
| Portal utama (QR poster tetap) | https://shafielegacy.github.io/generasisunnah/ | **LIVE** |
| Check-in kendiri peserta | homepage → **Check-in** | **LIVE** (QR poster tetap ke homepage) |
| Kaunter urusetia (buka/tutup daftar, tanda hadir manual) | https://shafielegacy.github.io/generasisunnah/#/urusetia | **LIVE**, log masuk **Google sahaja** sejak 29 Nov |
| Pengurus Batch V3 (Pentadbir) | https://shafielegacy.github.io/generasisunnah/v3/admin/ | **LIVE**, mod production, Urus akses |
| Notis privasi V3 | `v3/privasi.html` | **LIVE** 30 Nov (PR #16, versi 2: log masuk Google + pendaftaran ibu bapa, PDPA) |

**Penting untuk urusetia:** kaunter check-in manual ada di **homepage → tab Urusetia**, bukan di halaman Pentadbir. Halaman Pentadbir hanya untuk urus batch dan akses.

---

## 2. Seni bina semasa

```
Peserta/penjaga ──► GitHub Pages (index.html + assets/gs-v2.js + gs-v2.css + gs-v3.css)
                         │  fetch POST text/plain (direct CORS)
                         ▼
                  GS26 Apps Script "GenerasiSunnah" (standalone, Version 11)
                         │  baca Daftar GS (read-only), tulis KEHADIRAN_GS sahaja
                         │  UrlFetchApp ──► V3 /exec  action v3.session (sahkan sesi urusetia)
                         ▼
                  Google Sheets GS26 rasmi (Daftar GS, KEHADIRAN_GS, KEHADIRAN_PEMBETULAN)

Pentadbir/urusetia ──► /v3/admin/ ──► V3 Apps Script (bound pada sheet V3 terasing, Version 2)
                         Google Identity Services (ID token) + nonce pelayan sekali guna
                         V3_ROLE_GRANTS = satu senarai akses untuk Pentadbir DAN kaunter GS26
```

- **GS26** (program 28–29 Nov dan 5–6 Dis) dan **V3** (batch 3, 4, 5 dan seterusnya) diasingkan: spreadsheet, projek Apps Script dan deployment berbeza. V3 tidak membaca atau menulis sheet GS26.
- Satu-satunya hubungan: GS26 bertanya kepada V3 "adakah token sesi ini sah, dan apa peranannya?" (`v3.session`). V3 tidak memberi akses ke data GS26.

---

## 3. Deployment Google semasa

| Projek | Pemilik / jalankan sebagai | Deployment | Versi aktif | Rollback |
| --- | --- | --- | --- | --- |
| GS26 `GenerasiSunnah` (standalone) | shafielegacykelasmengaji | `/exec` sedia ada (URL QR tidak berubah) | **Version 11** (PR #17, 29 Nov ~19:35 MYT) | Version 10 (PR #12). Nota: V10 menghidupkan semula log masuk kunci lama. |
| V3 Pengurus Batch (bound pada sheet V3) | shafielegacykelasmengaji | `/exec` V3 | **Version 2** (PR #15) | Version 1 (perlu `GSV3_ENV=staging`) |

Sejarah versi GS26: V7 (27 Nov 17:07, CORS + kunci tarikh) → V8 (QA sementara, tidak aktif) → V9 (PR #11, 29 Nov 09:29) → V10 (PR #12, penyelarasan kehadiran) → **V11** (PR #17, log masuk Google).

**Kebenaran OAuth GS26:** skop `script.external_request` (UrlFetchApp) telah dibenarkan oleh owner pada 29 Nov 19:41 MYT. Tanpa kebenaran ini kaunter memaparkan "Pengesahan akses Google tidak dapat dibuat".

**Kod di editor = kod di GitHub:** `gas/Code.gs` di editor GS26 sepadan dengan `main` (sha256 `f813a6b7e64e9c3119161301facce1dedde70705c3ae3c212a8abc6c9fc195aa`). Fungsi diagnostik sementara telah dibuang.

Push ke GitHub **tidak** men-deploy Apps Script. Setiap perubahan `gas/` perlu ditampal dalam editor dan dideploy sebagai *New version* pada deployment yang sama.

---

## 4. Akses dan log masuk

### 4.1 Satu senarai akses (Urus akses)

- Pentadbir (ADMIN) membuka `/v3/admin/` → **Urus akses** → masukkan e-mel Google → pilih **Urusetia** atau **Admin** → **Beri akses**.
- Senarai ini mengawal **kedua-dua** halaman Pentadbir dan kaunter urusetia homepage.
- **Tarik balik** berkuat kuasa serta-merta (peranan disemak semula pada setiap permintaan; kaunter GS26 cache 60 saat).
- Admin utama ditetapkan dalam Script Properties V3 dan tidak boleh ditarik balik dari UI. Admin tidak boleh tarik balik dirinya sendiri.

| Peranan | Pentadbir `/v3/admin/` | Kaunter homepage `#/urusetia` |
| --- | --- | --- |
| ADMIN | cipta/sunting/buka/tutup batch, urus akses | buka/tutup check-in, tanda hadir manual |
| URUSETIA | lihat batch sahaja | buka/tutup check-in, tanda hadir manual |

### 4.2 App OAuth: *In production* (30 Nov 2026)

- Cloud project `gs-v3-staging`, app **Generasi Sunnah Pentadbir**, status **In production** sejak 30 Nov 2026 kira-kira 12:08 MYT.
- Branding: home page `https://shafielegacy.github.io/generasisunnah/`, privacy policy `https://shafielegacy.github.io/generasisunnah/v3/privasi.html`, authorised domain `shafielegacy.github.io`.
- Verification tidak diperlukan (tiada skop sensitif). Jenama app (nama/logo) belum disahkan Google, jadi skrin pilih akaun tidak memaparkan nama app; tidak menjejaskan fungsi.
- **Urusetia baharu hanya perlu ditambah dalam Urus akses.** Senarai test user tidak lagi diperlukan.
- Ujian live 30 Nov: akaun Google tanpa geran berjaya log masuk Google tetapi ditolak pelayan ("tidak diluluskan"); 2 ADMIN + 1 URUSETIA berjaya di kaunter dan Pentadbir selepas Publish dan PR #22.

### 4.3 Log masuk kaunter urusetia (PR #17)

- Borang kunci urusetia lama **dimatikan** atas arahan owner ("satu-satunya login page urusetia yg guna google sign in"). `gsStaffLogin` kini menolak dengan mesej "Sila log masuk dengan Google".
- Aliran: butang Google → V3 `authBegin`/`authExchange` → token sesi 64 hex → setiap tindakan kaunter menghantar token → GS26 `gsStaff_` mengesahkan dengan V3 (`v3.session`), terima ADMIN/URUSETIA sahaja.
- `Direkod_Oleh` dalam `KEHADIRAN_GS` kini mencatat e-mel Google urusetia: `URUS SETIA · <e-mel> · <nama meja>`.
- **Tiada ciri kaunter dibuang:** suis buka/tutup daftar, senarai peserta, carian, butang **Tanda hadir** dan modal pengesahan kekal sama.
- Token sesi disimpan dalam memori tab sahaja (bukan localStorage/URL). Halaman Pentadbir dan kaunter homepage menyimpan sesi berasingan, jadi urusetia perlu log masuk sekali di setiap halaman, dan sekali lagi selepas muat semula halaman.

---

## 5. Kronologi pembangunan (PR #1–#26)

| PR | Tarikh (MYT) | Perkara | Status |
| --- | --- | --- | --- |
| #1, #2 | 27 Nov | Hotfix pautan kuota mudah alih; QR terus ke check-in | Merged |
| #3 | 27 Nov | Direct CORS, kunci tarikh di pelayan, QR poster tetap | Merged, GAS V7 |
| #4 | 27 Nov | Dropdown sesi urusetia di luar tarikh program | Merged |
| #5, #8 | 27 Nov | Native eCERT Phase 2/3 (QA terasing) | **Draft, jangan merge** |
| #6 | 27 Nov | Prototaip reka bentuk Premium UI V2 | **Draft, jangan merge** |
| #7, #9 | 27 Nov | Premium UI V2 LIVE + rekod release | Merged |
| #10 | 28 Nov | UI V3 Clay Lavender (CSS sahaja) | Merged |
| #11 | 29 Nov | "Kehadiran sudah ada" selepas check-in urusetia; had cubaan hanya kira digit telefon salah | Merged, GAS V9 |
| #12 | 29 Nov | Penyelarasan statistik kehadiran (kad = senarai), audit pembetulan owner | Merged, GAS V10 |
| (commit `0ba75ea`) | 29 Nov | Penomboran kekal `GsNumbering.gs` (No_Resit/No_Sijil statik, counter) | LIVE PASS 13:43 |
| #13 | 29 Nov | V3 Pengurus Batch, model berbilang batch, Google Sign-In | Merged |
| #14 | 29 Nov | Butang Pentadbir di homepage | Merged |
| #15 | 29 Nov | V3 mod production + **Urus akses** | Merged, V3 Version 2 |
| #16 | 30 Nov | Notis privasi versi 2 (log masuk Google + pendaftaran ibu bapa, tempoh simpanan diluluskan owner) | Merged `e77970a` |
| #17 | 29 Nov | Kaunter GS26: log masuk urusetia Google sahaja | Merged, GAS V11 |
| #18 | 29 Nov | Dokumentasi status terkini | Merged |
| #19 | 29 Nov | Nombor langkah pada borang Cipta batch dan Urus akses (peraturan owner) | Merged |
| #20 | 29 Nov | Dokumentasi pelan pendaftaran ibu bapa | Merged |
| #21 | 29 Nov | Butang Kaunter kehadiran di halaman Pentadbir | Merged |
| #22 | 30 Nov | Log masuk Google kaunter + Pentadbir: padankan token dengan nonce sendiri (betulkan "tidak sepadan dengan sesi ini") | Merged `b1a760f`, diuji live |
| #23 | 30 Nov | Dokumentasi: app OAuth *In production*, notis privasi v2, PR #22, keputusan ibu bapa lama | Merged `e253700` |
| #24 | 30 Nov | Ujian `admin-ui`: jam pelayar dipin kepada 29 Nov 2026 supaya data demo tidak tamat tempoh | Merged `d8e56ce` (ujian sahaja) |
| #25 | 30 Nov | Dokumentasi progress 30 Nov + kemas kini hash asas ujian `gs26-compat` selepas PR #22 | Merged `329018f` |
| #26 | 30 Nov | GS26: tutup borang Google automatik bila Batch 2 penuh (`gas/GsKuotaAutoTutup.gs`, trigger `gsqSemakKuota`) + dokumentasi | Dipasang dalam editor GS26 13:40; tiada deploy baharu |

---

## 6. Pembaikan data dan operasi (29 November)

Semua dengan kelulusan owner pada masa itu. Butiran: [sejarah projek §12](GS_PROJECT_HISTORY_AND_RELEASE_2026-11-27.md).

1. **Nombor resit beranjak.** `No_Resit`/`No_Sijil` dahulunya ARRAYFORMULA berdasarkan nombor baris; satu baris pendua dipadam dan semua resit di bawahnya beranjak -1. Dibaiki dengan satu baris kosong di **baris 75** (jangan padam tanpa arahan owner), kemudian rekod kehadiran pendua dibetulkan dengan nota.
2. **Pautan slip/resit tersalah baris.** AutoCrat menulis pautan peserta baris 151 ke baris 150 (kesan baris kosong). Pautan kedua-dua peserta dipulihkan secara manual; backup disimpan.
3. **Penomboran kekal LIVE PASS (13:43).** 149 pasangan nombor statik, 0 formula di S/T, counter `GSN_LAST_ISSUED = 153`, nombor seterusnya ≥ `GS26_R0154`. Satu trigger `gsnOnFormSubmit` (sejak 30 Nov ditambah 2 trigger `gsqSemakKuota` untuk tutup borang bila penuh). Jangan ulang freeze atau reset counter.
4. **AutoCrat.** Trigger form slip dan semua flag Form/Time job **OFF** dengan sengaja. Empat job (Slip, Resit, eCERT B1, eCERT B2). **Jangan Run tanpa GO owner**: job eCERT boleh menghantar e-mel kepada semua penjaga sebenar.
5. **Penyelarasan kehadiran Batch 1 Hari 1** (PR #12): kad dan senarai guna satu sumber; pembetulan owner dalam tab append-only `KEHADIRAN_PEMBETULAN`, `KEHADIRAN_GS` tidak diedit.
6. **Had cubaan check-in** (PR #11): hanya digit telefon salah dikira; peserta yang sudah direkod nampak "Kehadiran sudah ada".

---

## 7. Bukti live (29 November)

| Ujian | Keputusan |
| --- | --- |
| Log masuk Google ADMIN sebenar (2 akaun admin utama) | PASS |
| V3: cipta/buka/tutup batch, persistence sheet, rantaian audit 7 rekod sah | PASS |
| V3: serentak sebenar 12 permintaan, kuota 5 → tepat 5 RESERVED | PASS |
| V3 mod production (`env:production`, tiada reben staging, QA mode dibuang) | PASS |
| Akaun Google **tanpa** grant → "Akaun ini tidak diluluskan…" | PASS (urusetia ketiga sebelum ditambah) |
| Urus akses: tambah urusetia → log masuk di telefon → paparan baca sahaja, status "sudah log masuk" | PASS |
| GS26 V11: token palsu → "Sesi tamat. Sila login semula." (bukti GS26 berjaya hubungi V3) | PASS |
| GS26 V11: `gsPublicStatus` awam masih normal | PASS |
| GS26 V11: log masuk kunci lama ditolak | PASS |
| Urusetia sebenar tanda hadir melalui kaunter Google | **Belum diuji** (akan diuji pada Batch 2) |

## 8. Ujian luar talian

`node tests/v3/run-all.js` menjalankan semua suite (GS26 + V3): **17 suite, 293 ujian, semua PASS** pada 30 Nov 13:50 MYT (selepas hash asas `gs26-compat` dikemas kini untuk perubahan PR #22). Ujian ini menggunakan mock (GAS, UrlFetchApp, GIS); ia bukan bukti integrasi, rujuk §7 untuk bukti live.

| Suite | Ujian |
| --- | --- |
| checkin-date-gate | 29 |
| checkin-frontend-outcomes | 9 |
| checkin-google-auth | 10 |
| checkin-rate-limit | 8 |
| checkin-reconcile | 16 |
| gs-kuota-autotutup | 9 |
| numbering | 18 |
| staff-gis-nonce | 8 |
| v2-frontend-integration | 23 |
| v2-release-static | 11 |
| v3/access-manage | 11 |
| v3/admin-ui | 23 |
| v3/auth-access | 26 |
| v3/batch-manager | 35 |
| v3/gs26-compat | 24 |
| v3/hardening | 17 |
| v3/registration-quota | 16 |

---

## 9. Peraturan yang masih berkuat kuasa

- Tiada perubahan production, deploy, tulis sheet, toggle sesi atau check-in ujian **tanpa kelulusan jelas owner**.
- `Daftar GS` baca sahaja kecuali owner meluluskan penulisan tertentu. Baris 75 kekal.
- QR poster kekal ke homepage. URL `/exec` GS26 tidak boleh berubah.
- **eCERT Batch 1: KES DITUTUP.** Jangan buka semula, nombor semula atau hantar semula.
- **Batch 2 (5–6 Dis 2026)** mesti beroperasi seperti biasa; tiada hotfix semasa kaunter sibuk kecuali kritikal dan rollback tersedia.
- Jangan buang ciri sedia ada tanpa arahan owner.
- Setiap borang untuk ibu bapa dan admin mesti ada nombor langkah (1, 2, 3 …), termasuk langkah akhir.
- V3 dan GS26 kekal terasing; akses diputuskan di pelayan; tiada rahsia dalam frontend atau Git.
- Portal pendaftaran ibu bapa V3 masih **dikunci dalam kod**.

## 10. Perkara belum selesai

1. ~~PR #16 notis privasi → Publish app OAuth~~ **Selesai 30 Nov.**
2. Ujian tanda hadir sebenar oleh urusetia melalui kaunter Google (Batch 2, 5 Dis).
3. ~~Butang "Kaunter kehadiran" di halaman Pentadbir~~ **Selesai (PR #21).**
4. **eCERT Batch 2:** keputusan owner 30 Nov: sama seperti Batch 1 (AutoCrat, PDF, e-mel); layak = hadir sekurang-kurangnya satu hari. Risiko: syarat merge job "eCERT Batch 2 GS26" hanya menapis batch, jadi peserta yang tidak hadir langsung juga akan dapat. Laporan kehadiran Batch 2 dibuat 7 Dis; jika ada yang tidak hadir langsung, cadangan lajur `Layak_Sijil` + syarat merge tambahan perlu GO owner. AutoCrat kekal OFF sehingga GO.
5. Pembersihan cawangan lama (pilihan): cawangan feature yang telah merged masih wujud di remote.
6. **Pendaftaran ibu bapa V3 (Batch 3+):** pelan diterima owner, belum dibina. Lihat [pelan pendaftaran ibu bapa](GS_V3_PENDAFTARAN_IBU_BAPA_PELAN_2026-11-29.md). Fasa A **selesai 30 Nov**; Fasa B (borang) **bermula hanya selepas Batch 2 tamat** (selepas 6 Dis) atas keputusan owner, kerana pendaftaran Batch 2 masih guna Google Form.
7. ~~Ujian `tests/v3/admin-ui.test.js` gagal kerana tarikh relatif~~ **Selesai (PR #24).**
8. Satu baris Batch 2 dalam `Daftar GS` mempunyai alamat e-mel dalam ruang Nama penuh. Urusetia sedang mendapatkan nama sebenar peserta daripada penjaga (30 Nov). Bila diperoleh, betulkan di `Daftar GS` dan tab `MEMANAH GROUPING - B2`.
9. Templat sijil Batch 3: menunggu logo GS yang bersih (2027 atau tanpa tahun) dan logo Syafie Legacy resolusi tinggi daripada owner.

## 11. Operasi dan keputusan 30 November 2026

| Masa (MYT) | Perkara |
| --- | --- |
| Pagi | Semakan kesiapsiagaan Batch 2 (baca sahaja): sesi Batch 2 tertutup, kunci tarikh berfungsi. |
| ~12:08 | App OAuth **Generasi Sunnah Pentadbir** dipindah ke *In production* (atas permintaan owner). |
| 12:23 | **Ibu bapa lama:** Batch 3+ wajib Google Sign In untuk semua; ibu bapa lama daftar baharu, rekod Batch 1/2 **tidak** dipadankan (telefon atau e-mel). |
| 12:29 | **Masa Fasa B:** borang pendaftaran ibu bapa dibina selepas Batch 2 tamat. |
| Tengah hari | PR #22 (nonce token) diuji live: 2 ADMIN + 1 URUSETIA berjaya log masuk di kaunter dan Pentadbir, termasuk iPad dan telefon. |
| Tengah hari | **Kuota Batch 2 dinaikkan kepada 100** oleh owner terus dalam spreadsheet (kemudian ditetapkan **90** oleh owner, ~13:35); Google Form Batch 2 masih dibuka. |
| Tengah hari | Panduan kaunter urusetia Batch 2 dan laporan kehadiran Batch 1 disediakan (dokumen kongsi owner, bukan dalam repo kerana mengandungi nama). |
| Tengah hari | Pelan sijil Batch 2 dipersetujui (lihat §10 item 4). |
| 12:55 | Templat sijil Batch 3 (A4 potret, tepat 21.0 × 29.7 cm, satu tandatangan di tengah, logo penganjur atas kiri, teks tetap sahaja; owner letak tag sendiri dalam Google Slides) disediakan sebagai PNG 300 dpi dan PDF. Fail disimpan dalam folder projek, bukan repo. |
| 13:00 | Owner tambah tab senarai Batch 2 automatik (formula `LET`/`FILTER` dari `Daftar GS`, susun ikut jantina dan umur, jadual bilangan umur × jantina). Tab ditulis oleh owner sendiri. |
| 13:15 | Atas arahan owner ("masuk sheet"), tab baharu **`MEMANAH GROUPING - B2`** dicipta: format sama dengan B1, 12 kumpulan × 7 slot, 80 peserta, setiap kumpulan 4 lelaki dan julat umur seimbang, adik-beradik dipisahkan. Nilai statik; tiada tab lain diusik. Slot kosong dalam kumpulan 1, 4, 9 dan 12 untuk pendaftaran lewat. |
| 13:19 | **Prosedur grouping:** bila owner berkata "update grouping", peserta Batch 2 baharu dimasukkan ke slot terbaik (atau kumpulan 13+). Kumpulan sedia ada **tidak** disusun semula supaya senarai bercetak kekal sah. |
| 13:40 | **Borang Google tutup automatik bila Batch 2 penuh** (arahan owner, dipasang dalam projek GS26 `GenerasiSunnah` atas permintaan owner). Fail baharu `gas/GsKuotaAutoTutup.gs`: baca `DASHBOARD KUOTA` B4 (daftar) dan C4 (kuota, 90 pada masa itu); bila B4 ≥ C4, borang berhenti menerima jawapan dengan mesej PENUH. Tidak buka semula secara automatik. Trigger `gsqSemakKuota` (on form submit + setiap 5 minit); trigger `gsnOnFormSubmit` tidak disentuh. Tiada deploy baharu: web app kekal Version 11. Berhenti: jalankan `gsqBuang()`. |
| 13:44 | **Mesej pengesahan Google Form** (skrin selepas ibu bapa tekan Hantar) ditambah satu baris jemputan ke group WhatsApp rasmi PROGRAM GENERASI SUNNAH 2026 (arahan owner). Pautan jemputan sengaja tidak dicatat dalam repo awam ini; rujuk tetapan borang. Ayat asal tidak diubah. |

Tiada perubahan production, deploy GAS, toggle sesi atau check-in ujian pada 30 Nov selain yang tersenarai di atas dan PR #16/#22.

## 12. Rollback ringkas

| Komponen | Cara |
| --- | --- |
| Frontend (homepage, V3 admin) | `git revert -m 1 <merge>` di `main` (Pages terbit semula ~1 minit). Cawangan rollback: `rollback/pre-v3-20261129`, `rollback/pre-homepage-pentadbir-20261129`, `rollback/pre-ui-v3-20261128`, `rollback/pre-ui-v2-20261127` |
| GS26 Apps Script | Manage deployments → pensel → pilih versi lama pada deployment **yang sama** |
| V3 Apps Script | Manage deployments → Version 1 (+ `GSV3_ENV=staging`) |
| Akses seseorang | Urus akses → **Tarik balik** (serta-merta) |

## 13. Dokumen berkaitan

- [Sejarah projek, milestone dan handover](GS_PROJECT_HISTORY_AND_RELEASE_2026-11-27.md)
- [Seni bina V3](GS_V3_ARCHITECTURE_2026-11-29.md)
- [Pintu pelepasan & keselamatan V3](GS_V3_RELEASE_GATE_2026-11-29.md)
- [Audit check-in 27 Nov](AUDIT_CHECKIN_2026-11-27.md)
- [Release UI V2](GS_UI_V2_LIVE_RELEASE_2026-11-27.md)
- [Native eCERT UAT](GS_NATIVE_ECERT_UAT_2026-11-27.md)

---

## Kemas kini 5 Disember 2026: V3 r3 Pendaftaran Ibu Bapa + Semak Bayaran (BELUM LIVE)

- Branch `feature/v3-parent-registration-20261205` (Draft PR). **Tiada perubahan production**: GS26 Batch 1/2, check-in, eCERT/AutoCrat, trigger dan deployment sedia ada tidak disentuh.
- Dibina: portal ibu bapa `/v3/daftar/` (langkah 1–10), storan slip Drive peribadi (`drive.file`), No. Daftar/No. Resit kekal (`GS27-B03-D001` / `R001`), UI admin **Semak bayaran**, jurnal operasi & pemulihan, migrasi skema r3.
- Portal ibu bapa **dikunci MATI untuk production dalam kod**; hanya hidup di staging dengan `GSV3_PARENT_PORTAL=qa` dan batch `[QA]`.
- Ujian: semua suite PASS (automatik, pelayar mock, konkurensi berbilang proses Node). **Ujian Google sebenar belum dijalankan** (perlu log masuk OWNER + persetujuan `drive.file`).
- Butiran, audit keselamatan, laporan QA, deployment & rollback: [GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md](GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md).

## Kemas kini 5 Dis 2026, malam (~22:00 MYT): kerja V3 DIPARKIR hingga Batch 2 hari 2 selesai

Keputusan Burn: simpan dulu sampai selesai Batch 2 hari ke-2 (6 Dis). Keutamaan esok = check-in berjalan seperti biasa.

**Yang LIVE (frontend sahaja, GitHub Pages):**
- PR #29 (78d2bd7): portal ibu bapa `/v3/daftar/` + UI admin Semak bayaran. Portal **dikunci MATI** (`GSV3_FEATURES.parentPortal=false`), halaman menunjukkan "Pendaftaran belum dibuka".
- PR #30 (39e4a28): pautan "Daftar baharu" di nav desktop + kad Utama; suis Buka/Tutup pendaftaran di Pentadbir (hanya berfungsi selepas GAS r3 dideploy).
- PR #31 (116e16e): nav desktop satu baris, jarak sekata (CSS sahaja).
- PR #32: kontras label langkah aktif di `/v3/daftar/` (CSS sahaja) + dokumen ini.
- Check-in, tabbar mudah alih, GS26 Batch 1/2, eCERT/AutoCrat: **tidak diubah** (ujian regresi lulus).

**TIDAK dideploy:** GAS V3 production kekal **Version 2** (kod pra-r3). Log masuk urusetia kaunter bergantung padanya untuk 6 Dis.

**Belum selesai (selepas 6 Dis, perlu OWNER):**
1. Cipta sheet/skrip/deployment QA; jalankan `gsv3QaSelfTestR3`.
2. Persetujuan skop `drive.file` (tetapkan projek GCP sebelum slip pertama).
3. QA Google sebenar hujung ke hujung dengan akaun ibu bapa ujian.
4. Ujian konkurensi GAS sebenar (setakat ini hanya proses Node berbilang).
5. `gsv3MigrateSchemaR3` pada sheet production, kemudian deploy GAS r3 (versi baharu, URL sama).
6. **Final OWNER GO** untuk membuka `parentPortal` dan suis Buka.
Tiada e-mel sebenar kepada ibu bapa tanpa GO berasingan.

**Rollback:** `rollback/pre-v3-r3-20261205` (8c7bbc8, sebelum PR #29). Lain-lain: `rollback/pre-v3-20261129`, `rollback/pre-homepage-pentadbir-20261129`, `rollback/pre-ui-v3-20261128`, `rollback/pre-ui-v2-20261127`. GAS: kekal Version 2 (tiada perubahan untuk dirollback).

**Pelan sambung (7 Dis ke atas):** semak check-in Batch 2 selesai → langkah 1–6 di atas mengikut [GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md](GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md) §6–§9.

## Kemas kini 5 Dis 2026, 23:55 MYT: GAS V3 r3.1 DIDEPLOY (Version 3)

Burn berubah fikiran ("jom Deploy GAS V3 baharu") dan mendeploy sendiri secara manual (projek Claude tidak boleh mengakses peranti Burn).

**GAS V3 production:**
- **Version 3** dideploy oleh Burn pada 5 Dis 23:05 MYT, pada deployment /exec yang SAMA (URL tidak berubah).
- Kod: `v3/gas/dist/GsV3Bundle.gs` dari commit `0d35dc8` (sha256 `1420a70e…a34af`).
- Manifest: skop `drive.file` ditambah (persetujuan pemilik sekali; login Google staf tidak terjejas).
- Sebelum deploy: salinan sandaran sheet V3 dibuat; `gsv3MigrateSchemaR3` dijalankan SEKALI (selesai tanpa ralat; fungsi hanya *return* teks, jadi Execution log kosong adalah normal).
- Disahkan: tab `V3_OPERATIONS` wujud; `V3_META.SCHEMA_VERSION` = `gsv3-schema-2026-12-05-r3`. Lajur `relationship`/`school` belum disemak secara visual.
- Selepas deploy: log masuk **Admin** (Pentadbir) dan **Urusetia** (kaunter) **PASS**. Tiada check-in ujian, tiada tulisan GS26.

**Rollback GAS:** Manage deployments → ✏️ → **Version 2** → Deploy. Version 2 masih boleh membaca sheet selepas migrasi (hanya lajur/tab tambahan; V2 membaca awalan header sahaja). Sandaran sheet: salinan "V3 backup 5 Dis".

**Frontend yang dimerge malam ini:** PR #30 (pautan Daftar baharu + suis Buka/Tutup), #31 (nav desktop satu baris), #32 (kontras langkah aktif + dokumen), #33 (butang **Utama** di Pentadbir dan Daftar).

**Portal ibu bapa kekal DIKUNCI** (`GSV3_FEATURES.parentPortal=false`); suis Pentadbir menunjukkan TUTUP. Tiada pendaftaran dibuka, tiada e-mel kepada ibu bapa.

**Pelan selepas 6 Dis (Batch 2 hari 2 selesai):**
1. Tab **DAFTAR V3** sehala (baca sahaja) untuk AJK.
2. Slip/resit/sijil dijana oleh V3 sendiri; AutoCrat kekal untuk Batch 1/2 sahaja.
3. Urusetia bantu pendaftaran peserta (cadangan: pemilik rekod = e-mel Google ibu bapa, audit `Dibantu_Oleh`, kebenaran `reg.assist` STAFF+ADMIN, lulus bayaran ADMIN sahaja). Perlu keputusan Burn: model pemilikan dan bayaran tunai.
4. QA Google sebenar hujung ke hujung (akaun ibu bapa ujian, slip Drive sebenar; tetapkan projek GCP sebelum slip pertama).
5. Ujian konkurensi GAS sebenar (`gsv3QaSelfTestR3` di skrip QA).
6. **Final OWNER GO** sebelum `parentPortal` dihidupkan dan suis Buka ditekan.

## Kemas kini 6 Dis 2026, 23:15 MYT: MILESTONE r4 LIVE

V3 r4 **live**: GAS **Version 4** (rollback Version 3), skrip guna projek Cloud **754338451375** dengan Drive API (jangan kembali ke projek lalai). Portal ibu bapa hidup, dikawal suis Buka/Tutup di Pentadbir. Ujian Burn LULUS: login Admin, Google sign-in ibu bapa, daftar dummy GS26-B03-D001 dengan slip, lulus bayaran → resit, PDF slip + resit. Belum: sijil, Bantu daftar tunai, konkurensi GAS sebenar, salinan ke Daftar GS (menunggu GO). Butiran penuh: [GS_V3_R4_MILESTONE_2026-12-06.md](GS_V3_R4_MILESTONE_2026-12-06.md).

## Kemas kini 7 Dis 2026, 01:00 MYT: r5 templat lama GS26

Slip daftar, resit dan sijil V3 kini guna reka bentuk Slides lama (latar + teks pada kedudukan asal), dijana oleh GAS sendiri. Latar dimuat naik di Pentadbir → **Templat dokumen** dan disimpan peribadi dalam Drive pemilik. GAS **Version 5** (rollback Version 4); r5.1 (PR #43) perlu New version. Butiran: [GS_V3_R4_MILESTONE_2026-12-06.md §6](GS_V3_R4_MILESTONE_2026-12-06.md).

## Kemas kini 7 Dis 2026, 01:20 MYT: r5.1 live (Version 6)

GAS V3 **Version 6** (r5.1, rollback Version 5). Templat lama GS26 aktif dengan latar 2000 px. Senarai tugasan siap/belum: [GS_V3_R4_MILESTONE_2026-12-06.md §4](GS_V3_R4_MILESTONE_2026-12-06.md).

## Kemas kini 7 Dis 2026 (r6)
- Resit V3: "Dikeluarkan oleh Syafie Legacy" (PR #47).
- Check-in V3 `/v3/checkin/` + kaunter "Kehadiran & sijil" di Pentadbir + Terbit sijil pukal.
- Tab `DAFTAR GS (V3)` (lajur asal Daftar GS) dalam sheet V3; tarik ke Daftar GS melalui IMPORTRANGE dalam tab baharu.
- Butiran: `docs/GS_V3_R4_MILESTONE_2026-12-06.md` §7.
- 7 Dis 08:40 MYT: GAS r6 LIVE = **Version 8** (rollback 7). Tab `V3` dalam Daftar GS (IMPORTRANGE daripada `DAFTAR GS (V3)`) berfungsi.

## Kemas kini 7 Dis 2026, 21:00 MYT: ringkasan V3 terkini
- Live: GAS **Version 8** (r6). Check-in V3 `/v3/checkin/` + pautan di Utama (PR #50). Tab `V3` di Daftar GS (IMPORTRANGE) berfungsi.
- PR #52 (r7, e-mel sijil) merge dengan GO Burn. Deploy + `GSV3_CERT_EMAIL=on` dibuat oleh Burn melalui prompt ChatGPT; tiada e-mel keluar sehingga Admin taip HANTAR.
- Menunggu: tarikh Batch 3 sebenar, ujian dummy live, uji serentak sebenar.
- Senarai penuh: `docs/GS_V3_R4_MILESTONE_2026-12-06.md` §4.
