# Generasi Sunnah V3 r3: Pendaftaran Ibu Bapa (Fasa B), Pentadbiran Bayaran (Fasa C) & Pengerasan Keselamatan

Tarikh: 5 Disember 2026 · Branch: `feature/v3-parent-registration-20261205` · Skema: `gsv3-schema-2026-12-05-r3`

> **STATUS RELEASE: DISEKAT.** Kod, ujian automatik, ujian pelayar (mock) dan ujian konkurensi berbilang proses (Node) sudah LULUS.
> Ujian Google sebenar (Apps Script, Sheets, Drive, Google Sign-In) di sumber QA **BELUM DIJALANKAN** kerana memerlukan log masuk OWNER
> dan persetujuan skop `drive.file`. Portal ibu bapa **dikunci MATI untuk production dalam kod** dan hanya boleh hidup di staging QA.
> Jangan merge/deploy tanpa OWNER GO akhir.

Dokumen ini menambah (tidak menggantikan) [GS_V3_ARCHITECTURE_2026-11-29.md](GS_V3_ARCHITECTURE_2026-11-29.md),
[GS_V3_RELEASE_GATE_2026-11-29.md](GS_V3_RELEASE_GATE_2026-11-29.md) dan pelan asal [GS_V3_PENDAFTARAN_IBU_BAPA_PELAN_2026-11-29.md](GS_V3_PENDAFTARAN_IBU_BAPA_PELAN_2026-11-29.md).

---

## 1. Ringkasan apa yang dibina

| Bahagian | Fail utama | Status |
| --- | --- | --- |
| Portal ibu bapa, langkah 1–10 bernombor | `v3/daftar/index.html`, `gsv3-parent.js`, `gsv3-parent.css`, `gsv3-parent-config.js` | Siap, diuji (mock) |
| Domain borang & slip (dikongsi pelayar + pelayan) | `v3/gas/GsV3ParentDomain.js` | Siap |
| Servis ibu bapa + bayaran + pemulihan | `v3/gas/GsV3Parent.js` | Siap |
| Storan slip Drive peribadi (`drive.file`, REST v3) | `v3/gas/GsV3Drive.js` | Siap, diuji dengan Drive tiruan; **belum diuji Drive sebenar** |
| UI admin "Semak bayaran" | `v3/admin/gsv3-admin.js`, `index.html`, `gsv3-admin.css` | Siap, diuji (mock) |
| Migrasi skema r3 (tambah lajur di hujung sahaja) | `gsv3MigrateSchemaR3()` dalam `GsV3Main.js` | Siap; **belum dijalankan pada sheet sebenar** |
| Ujian | `tests/v3/parent-payment`, `parent-ui`, `admin-payment-ui`, `concurrency-multiprocess` | Semua PASS |

Langkah ibu bapa (nombor dipapar pada rel dan setiap tajuk, termasuk langkah akhir):

1. Log masuk (Google) → 2. Pilih batch (yuran + baki tempat, tempat ditahan 15 minit) → 3. Maklumat penjaga (profil disimpan & diisi semula)
→ 4. Maklumat anak (tarikh lahir; umur dikira; pilih anak sedia ada) → 5. Kesihatan & alahan (Ya/Tidak + butiran jika Ya)
→ 6. Hubungan kecemasan (nama, hubungan, telefon) → 7. Kebenaran (penyertaan WAJIB; gambar/video Ya/Tidak berasingan)
→ 8. Bayaran & slip (JPG/PNG/PDF ≤ 5 MB; gambar dimampatkan dalam pelayar) → 9. Semak & hantar → 10. Rekod Anak Saya.

Ibu bapa Batch 1/2 mendaftar baharu dengan Google. **Tiada** padanan/import rekod GS26 (telefon atau e-mel).

## 2. Seni bina (tambahan r3)

```
Ibu bapa ──► GitHub Pages /v3/daftar/  ──POST text/plain──►  V3 Apps Script (terikat sheet V3)
                                                            │  LockService (kunci skrip) + CacheService (sesi/nonce/had kadar)
                                                            ├─► Sheets V3: GUARDIANS, PARTICIPANTS, REGISTRATIONS, PAYMENTS,
                                                            │              QUOTA_RESERVATIONS, OPERATIONS (baharu), AUDIT_LOG, META
                                                            └─► Drive REST v3 (UrlFetchApp + ScriptApp.getOAuthToken, skop drive.file)
                                                                   Folder slip peribadi / folder per batch (ID dalam Script Properties)
Admin ──► /v3/admin/ "Semak bayaran" ──► v3.payList/payDetail/slipView/payApprove/payReject/opsList/opsAbandon
```

**Hantar dua fasa (`v3.regSubmit`)**, dijurnal dalam `V3_OPERATIONS` (`opId = OP-` + sha256(jenis|sub|kunci)):

1. *Di bawah kunci:* sapu tempahan tamat → semak jurnal operasi dahulu → semak pendaftaran sedia ada / pendua / pemilikan / tempahan → `ALLOCATED` (pajakan muat naik 90 s).
2. *Di luar kunci:* simpan slip di Drive (idempoten ikut `opId` melalui `appProperties`), semak sha256 → `STORED`.
3. *Di bawah kunci:* semak semula tempahan & kuota, ambil No. Daftar (ditulis ke jurnal DAHULU), masukkan hanya baris yang belum ada → `COMMITTED`.

Kegagalan di mana-mana fasa boleh dicuba semula dengan kunci yang sama tanpa pendua. Operasi tergantung > 10 minit disenaraikan untuk ADMIN (`v3.opsList`) dan boleh ditamatkan dengan menaip ID operasi.

**Nombor kekal:** `GS27-B03-D001` (Daftar, semasa hantar), `GS27-B03-R001` (Resit, semasa disahkan). Kaunter tinggi (high-water) dalam META per batch; tidak berasaskan baris; tidak dikitar semula selepas batal; had 999 (kuota maksimum kini 1–999).

**Wang:** disimpan sebagai integer sen (`feeSen`, `amountSen`).

**Tamat tempoh:** tempahan 15 minit; slip ditolak → 48 jam untuk slip baharu, kemudian `CANCELLED` (`system:48h`) dan tempat dilepaskan (sapuan berlaku pada setiap permintaan berkaitan di bawah kunci; tiada trigger baharu).

## 3. Pengasingan production / QA (gagal tertutup)

| Keadaan | Portal ibu bapa & tindakan bayaran |
| --- | --- |
| `GSV3_ENV=production` (keadaan LIVE sekarang) | **MATI**, walaupun `GSV3_PARENT_PORTAL=qa`. `GSV3_FEATURES.parentPortal=false` dalam kod. Semua tindakan ibu bapa/bayaran → `FEATURE_DISABLED` sebelum sebarang bacaan data. |
| `GSV3_ENV=staging`, tiada `GSV3_PARENT_PORTAL` | MATI |
| `GSV3_ENV=staging` + `GSV3_PARENT_PORTAL=qa` | HIDUP, **QA sahaja**: hanya batch bernama `[QA] …` disenaraikan/diterima |
| Laman awam GitHub Pages | `gsv3-parent-config.js` endpoint kosong → "Pendaftaran belum dibuka". `?demo=1` dan override `localStorage.gsv3QaEndpoint` hanya berfungsi pada `localhost`. Endpoint mesti padan `https://script.google.com/macros/s/…/exec`. |

Untuk QA sebenar: gunakan **spreadsheet V3 QA berasingan** + skrip terikat + deployment berasingan + folder Drive QA + akaun ujian. Jangan guna sheet/deployment production.

## 4. Audit keselamatan

| # | Kawalan | Pelaksanaan | Bukti ujian |
| --- | --- | --- | --- |
| 1 | Auth & RBAC pelayan | Sesi pelayan (CacheService) disemak setiap permintaan; peranan staf disemak semula terhadap `ROLE_GRANTS`; kebenaran `payment.*`, `ops.recover` = ADMIN sahaja | `parent-payment`: "ADMIN sahaja…"; `admin-payment-ui`: URUSETIA → FORBIDDEN |
| 2 | Token Google | tokeninfo (pelayan) + `aud`, `iss`, `exp`, `email_verified`, `nonce`; pengikat tab (hash rahsia tab) | `auth-access` (sedia ada) + RPC hujung-ke-hujung |
| 3 | Nonce sekali guna ATOMIK | `gsv3ConsumeNonce_` di bawah LockService + penanda `_USED` sebelum `remove`; tiada kunci → gagal tertutup. **Tidak menganggap CacheService get/remove atomik.** | `parent-payment` "nonce…ATOMIK"; **12 proses serentak → 1 sesi** (`concurrency-multiprocess`) |
| 4 | CSRF | Mutasi wajib token CSRF (hash dalam sesi) | `auth-access`, `parent-payment` |
| 5 | Pemilikan / IDOR | Setiap operasi ibu bapa ditapis ikut `guardianId` daripada sesi (`sub`); anak/pendaftaran orang lain → FORBIDDEN | `parent-payment` "pemilikan/IDOR", "berbilang anak…anak orang lain" |
| 6 | Pengesahan input & suntikan formula | Senarai kunci ketat (`__proto__` ditolak), regex nama, E.164, tarikh; sel Sheets yang bermula `= + - @ tab CR` (termasuk ruang di depan) diawali petik | `parent-payment` "suntikan formula", "borang…" |
| 7 | Muat naik | Senarai MIME putih, tandatangan magic + penamat (FFD9/IEND/%%EOF), base64 ketat, saiz ≤ 5 MB, minimum 64 bait; badan > 16 KB hanya untuk `regSubmit/slipReupload` | `parent-payment` "slip…", "saiz badan"; `parent-ui` fail palsu |
| 8 | Storan peribadi, gagal tertutup | Folder & setiap fail disemak: hanya satu kebenaran (owner). Lain → `STORAGE_NOT_PRIVATE`, tiada pendaftaran/nombor | `parent-payment` "storan tidak peribadi", "Drive: folder/fail dikongsi" |
| 9 | Tiada URL/ID slip awam | ID fail tidak pernah dipulangkan; admin melihat slip melalui `v3.slipView` (kandungan base64 → `blob:` setempat), sha256 disemak, setiap paparan diaudit `SLIP_VIEW` | `parent-payment` "lihat slip"; `admin-payment-ui` tiada URL Drive dalam DOM |
| 10 | Idempotensi terikat pelaku + kandungan | `opId` = hash(jenis, `sub`, kunci); `requestHash` kandungan kanonik; pelaku lain → CONFLICT; kandungan lain → IDEMPOTENCY_MISMATCH | `parent-payment` "idempotensi"; **8 proses kunci sama** & **4+4 kandungan berbeza** |
| 11 | Kunci, konkurensi & kuota | Semua keputusan kuota/nombor di bawah kunci skrip; tempahan terikat `holderSub`; semakan semula kuota semasa komit | **16 proses / 5 tempat → tepat 5** (bertindih: 120 pasangan, 16 serentak) |
| 12 | Had kadar | Per akaun (`sub`): tahan 30, hantar 12, muat naik semula 12 / 10 min; lihat slip 200, keputusan 300 / 10 min | `parent-payment` "had kadar" |
| 13 | Nombor tahan lama | Kaunter META (high-water) di bawah kunci; nombor ditulis ke jurnal sebelum baris; tidak dikitar semula | `parent-payment` "nombor kekal", "batch kedua…"; **6 admin serentak → satu R001** |
| 14 | Audit & pemulihan ranap | Audit berantai hash (write-ahead); jurnal `OPERATIONS`; sambung semula selepas kegagalan Drive/Sheets | `parent-payment` "kegagalan rangkaian SELEPAS fail Drive", "kegagalan Sheets di tengah komit", "pemulihan" |
| 15 | Tiada rahsia/data sebenar | Tiada client secret/token dalam repo; semua data ujian & demo REKAAN; slip ujian dijana (bukan slip sebenar) | `hardening` (imbasan rahsia) |
| 16 | Skop Drive minimum | Hanya `drive.file` ditambah; `DriveApp` tidak digunakan; skop `drive`/`drive.readonly` dilarang oleh ujian | `hardening` manifest; `parent-payment` "Drive: kod tidak menggunakan DriveApp" |
| 17 | CSP portal ibu bapa | `<meta http-equiv=CSP>`: skrip hanya `'self'` + GIS; `connect-src` hanya script.google.com/googleusercontent | `parent-ui` (tiada pelanggaran CSP dalam demo) |

### Risiko baki (residual)

1. **Tiada bukti Google sebenar lagi.** LockService/CacheService/Sheets/Drive sebenar belum diuji untuk r3. Ujian berbilang proses Node membuktikan logik di bawah pertindihan sebenar, tetapi bukan semantik GAS (contoh: `LockService.waitLock` timeout, kuota UrlFetch, had 50 MB/6 min).
2. **`drive.file` dan projek Google Cloud.** Fail yang dicipta hanya boleh dibaca oleh projek Cloud yang sama. Jika projek Cloud skrip ditukar (contoh: dari projek lalai ke `gs-v3-staging`), slip lama tidak boleh dibaca lagi. Tetapkan projek Cloud **sebelum** slip pertama disimpan.
3. **Saiz permintaan GAS.** Slip 5 MB → ~6.7 MB base64. Batas doPost ~7.2 MB ditetapkan; perlu diuji pada GAS sebenar (masa muat naik & `UrlFetchApp` multipart).
4. **CSP baharu belum diuji dengan Google Sign-In sebenar** (hanya mod demo). Jika butang Google gagal dalam QA, semak konsol untuk pelanggaran CSP.
5. **Had kadar CacheService tidak atomik** (kasar). Ia had perlahan, bukan kawalan keselamatan utama; kuota & nombor dilindungi kunci.
6. **Tulisan `ROLE_GRANTS.googleSub` semasa log masuk staf di luar kunci** (kod sedia ada sebelum r3, staf sahaja, idempoten). Tidak menjejaskan laluan ibu bapa (ujian berbilang proses: 0 tulisan tanpa kunci dalam laluan ibu bapa). Cadangan: bungkus dalam kunci pada pusingan seterusnya.
7. **Data kesihatan anak** disimpan dalam sheet V3 (perkongsian sheet mesti terhad kepada pemilik). Dasar penyimpanan ikut notis privasi v2 (12 bulan kesihatan/kecemasan); pemadaman automatik belum dibina.
8. **E-mel pengesahan kepada ibu bapa tidak dihantar** (tiada GO berasingan). Ibu bapa melihat status di "Rekod Anak Saya".
9. **Tiada trigger masa.** Pembatalan 48 jam & pelepasan tempahan berlaku secara malas pada permintaan seterusnya (cukup untuk ketepatan kuota; paparan admin mungkin lewat sehingga dibuka).

## 5. Laporan QA (berasingan, tiada PASS tanpa bukti)

### 5.1 Automatik / mock — **PASS**

`node tests/v3/run-all.js` → **21 suite PASS** (GS26 sedia ada + V3). Suite r3 baharu/diubah:

| Suite | Keputusan |
| --- | --- |
| `tests/v3/parent-payment.test.js` | 35/35 PASS (semua item senarai keselamatan, Drive tiruan, crash Drive/Sheets, IDOR, formula) |
| `tests/v3/registration-quota.test.js` | 16/16 PASS (ditulis semula untuk API r3) |
| `tests/v3/auth-access.test.js` | 26/26 PASS (FEATURE_DISABLED untuk semua tindakan baharu) |
| `tests/v3/hardening.test.js` | 17/17 PASS (manifest: `drive.file` dibenarkan; skop Drive luas dilarang) |
| Lain-lain (batch-manager, access-manage, gs26-compat, GS26) | PASS |

### 5.2 Pelayar / mock — **PASS** (Chromium, Playwright 1.63; backend V3 sebenar dalam pelayar + data rekaan; rangkaian luar disekat)

| Suite | Keputusan | Liputan |
| --- | --- | --- |
| `tests/v3/parent-ui.test.js` | 13/13 PASS | Desktop 1280, iPhone 13, iPad: aliran 1→10, pengesahan per langkah, kebenaran wajib, fail palsu/exe ditolak, PDF diterima, klik berganda = 1 hantar, rangkaian hilang → cuba semula kunci sama tanpa pendua, slip ditolak → muat naik semula, profil diisi semula + anak kedua, tiada limpahan mendatar, pergerakan dikurangkan, tiada endpoint → dikunci |
| `tests/v3/admin-payment-ui.test.js` | 6/6 PASS | Senarai menunggu, amaran rujukan pendua, slip melalui `blob:`, sahkan (klik berganda → satu R019), tolak dengan sebab, URUSETIA tiada akses, mudah alih |
| `tests/v3/admin-ui.test.js` | 23/23 PASS | Pengurus Batch sedia ada tidak rosak |

Tangkapan skrin: folder projek `gs-v3-r3-20261205/shots/` (bukan dalam repo).

### 5.3 Google sebenar — **NOT RUN / BLOCKED**

Memerlukan OWNER: spreadsheet QA + skrip terikat, Script Properties, persetujuan `drive.file`, akaun ujian ibu bapa, deployment QA. Lihat §6.

### 5.4 Konkurensi bertindih sebenar — **PASS (proses OS Node, BUKAN GAS)**

`tests/v3/concurrency-multiprocess.test.js` → 5/5 PASS (diulang 4 kali, semua PASS). Pekerja = proses OS berasingan, satu "tembakan permulaan", stor fail + kunci `mkdir` + cache fail tidak atomik.

| Senario | Keputusan | Bukti pertindihan |
| --- | --- | --- |
| 16 ibu bapa, kuota 5 (tahan → hantar slip) | tepat 5 berjaya, 11 `QUOTA_FULL`, D001–D005 | 120 pasangan bertindih, 16 serentak, sebar mula 10 ms |
| Replay nonce + token sama ×12 | 1 sesi, 11 `AUTH` | 66 pasangan, 12 serentak |
| Kunci + kandungan sama ×8 | 1 pendaftaran, 1 fail slip, No. Daftar sama | 28 pasangan, 8 serentak |
| Kunci sama, kandungan berbeza 4+4 | 1 pendaftaran; lain `IN_PROGRESS`/`IDEMPOTENCY_MISMATCH` | 28 pasangan |
| 6 admin sahkan bayaran sama | 1 kali pertama, 5 `duplicate`, satu R001 | 15 pasangan |

**Konkurensi GAS sebenar: NOT RUN** (memerlukan deployment QA; probe "ujian serentak" sedia ada boleh diguna untuk tahan tempat).

### 5.5 BLOCKED / NOT RUN

- Google Sign-In sebenar untuk PARENT (akaun ujian), termasuk CSP baharu.
- Muat naik slip ke Drive sebenar (drive.file), semakan folder peribadi, `slipView` sebenar, slip 5 MB pada GAS.
- `gsv3MigrateSchemaR3()` pada sheet QA, kemudian sheet production.
- Konkurensi pada LockService/Sheets sebenar.
- E-mel kepada ibu bapa (tiada GO; tidak dibina).

## 6. Senarai semak deployment (QA dahulu; production kekal MATI)

**A. QA staging (perlu OWNER, akaun pemilik sumber)**

1. Salin spreadsheet V3 kosong baharu bernama `GS V3 QA (r3)`; Extensions → Apps Script (skrip terikat baharu). Jangan guna sheet production.
2. Tampal `v3/gas/dist/GsV3Bundle.gs` (dijana `node v3/gas/build-bundle.js`; semak sha256 sama dengan commit) dan `v3/gas/appsscript.json`.
3. Tetapkan projek Google Cloud skrip (OAuth client sedia ada atau projek QA) **sebelum** slip pertama (risiko #2).
4. Script Properties: `GSV3_ENV=staging`, `GSV3_PARENT_PORTAL=qa`, `GSV3_SPREADSHEET_ID=<sheet QA>`, `GSV3_OAUTH_CLIENT_ID`, `GSV3_BOOTSTRAP_ADMINS=<admin QA>`.
5. Jalankan `gsv3MigrateSchemaR3()` sekali → luluskan skop baharu **`drive.file`** (skrin persetujuan akan memaparkannya; tiada skop Drive lain).
6. Deploy → Web app (Execute as: Me; Access: Anyone) → salin URL `/exec` QA.
7. Pada localhost: `localStorage.gsv3QaEndpoint = '<URL /exec QA>'` → buka `/v3/daftar/` dan `/v3/admin/` (admin memerlukan `gsv3-config.js` staging tempatan).
8. Cipta batch `[QA] …`, buka pendaftaran, jalankan senario §5.3 dengan 2–3 akaun ujian; semak folder Drive: hanya pemilik, tiada pautan.

**B. Production (hanya selepas QA PASS + OWNER GO akhir)**

1. Jalankan `gsv3MigrateSchemaR3()` pada sheet V3 production **sebelum** versi baharu dideploy (lajur hanya ditambah di hujung; gagal jika tajuk tidak sepadan).
2. Deploy versi baharu pada deployment `/exec` sedia ada (URL sama). Portal ibu bapa **kekal MATI** (kod).
3. Membuka pendaftaran sebenar memerlukan perubahan kod (`GSV3_FEATURES.parentPortal`) + PR berasingan + OWNER GO.

## 7. Rollback

- **Frontend:** revert commit merge (Pages) — `/v3/daftar/` hilang; admin kembali ke versi sebelumnya.
- **Backend:** Deploy → Manage deployments → pilih versi sebelumnya (Version 2). Lajur r3 tambahan boleh kekal (kod lama mengabaikan lajur di hujung). Jangan padam lajur.
- **QA:** padam deployment QA / buang `GSV3_PARENT_PORTAL` → portal mati serta-merta.
- **Drive:** slip QA kekal dalam folder QA peribadi; padam folder QA selepas ujian jika dikehendaki pemilik.

## 8. Keperluan OWNER (penyekat release)

1. Log masuk OWNER untuk mencipta sumber QA & deployment QA (§6A).
2. Persetujuan skop sensitif baharu **`drive.file`** (satu-satunya skop Drive; diperlukan untuk slip peribadi).
3. Akaun Google ujian (ibu bapa) untuk QA.
4. Ujian konkurensi pada GAS sebenar.
5. **OWNER GO akhir** untuk merge, deploy production dan membuka pendaftaran sebenar.

---

## 9. r3.1 (5 Dis 2026, malam): pautan homepage + suis Buka/Tutup pendaftaran

- **Homepage:** dua tambahan sahaja.
  - Nav desktop "Daftar baharu".
  - Kad "Pendaftaran ibu bapa dengan Google" di Utama, yang memaut ke `./v3/daftar/`.
  - Tabbar mudah alih, butang Check-in, `gs-v2.js` dan aliran check-in/urusetia tidak diubah. Ini dibuktikan oleh `tests/v3/homepage-daftar.test.js`, yang membuang kedua-dua tambahan lalu membandingkan baki fail dengan `main` bait demi bait.
- **Suis Pentadbir (ADMIN):** panel "Pendaftaran ibu bapa (Google)" dengan butang Buka/Tutup. Pengesahan dibuat dengan menaip BUKA atau TUTUP, dan setiap tukaran direkod dalam audit (`PORTAL_OPEN`/`PORTAL_CLOSE`).
  - Nilai disimpan dalam META `PARENT_REG_OPEN`, dengan lalai **TUTUP** (gagal tertutup).
  - Semasa ditutup, senarai batch kosong dan permintaan baharu `parentHold`/`regSubmit` menerima `REG_CLOSED`.
  - Semasa ditutup, Rekod Anak Saya, muat naik semula slip yang ditolak, Semak bayaran, dan cubaan semula penghantaran yang sedang diproses tetap berfungsi.
- **Tindakan RPC baharu:**
  - `v3.portalStatus` (awam): memulangkan `{allowed, open, qaOnly, changedAt}`, tanpa data peribadi.
  - `v3.portalSet` (ADMIN, CSRF).
- **Production:** suis hanya berkesan apabila portal dibenarkan oleh kod (`GSV3_FEATURES.parentPortal`), yang **kekal false** sehingga ujian Google sebenar lulus dan pemilik memberi GO. Sebelum itu, panel Pentadbir memaparkan "Dikunci" (atau "Belum tersedia" selagi GAS masih Version 2), dan `/v3/daftar/` memaparkan "belum dibuka".

## 10. Status akhir 5 Dis 2026 (diparkir hingga selepas 6 Dis)

- LIVE frontend: PR #29 (78d2bd7), #30 (39e4a28), #31 (116e16e, nav CSS), #32 (kontras langkah aktif, CSS). Portal ibu bapa kekal **MATI** dalam kod.
- GAS V3 production: **Version 2**, r3 TIDAK dideploy. Bundle r3.1 sedia (sha `1420a70e…a34af`).
- Belum: QA sheet/skrip + `gsv3QaSelfTestR3`, persetujuan `drive.file`, QA Google sebenar, konkurensi GAS sebenar, `gsv3MigrateSchemaR3`, deploy GAS r3, final OWNER GO.
- Rollback: `rollback/pre-v3-r3-20261205` (8c7bbc8).
- Sambung selepas Batch 2 hari 2 (6 Dis) selesai; ringkasan penuh dalam [GS_STATUS_TERKINI_2026-11-29.md](GS_STATUS_TERKINI_2026-11-29.md).

## 11. GAS r3.1 dideploy (5 Dis 2026, 23:05 MYT)

- Version 3 pada deployment /exec yang sama, kod commit `0d35dc8` (bundle sha `1420a70e…a34af`), skop `drive.file` ditambah. Dideploy manual oleh Burn.
- `gsv3MigrateSchemaR3` dijalankan sekali selepas sandaran sheet; `V3_OPERATIONS` dan `SCHEMA_VERSION` r3 disahkan (lajur `relationship`/`school` belum disemak visual).
- Login Admin + Urusetia PASS selepas deploy. Portal ibu bapa kekal DIKUNCI.
- Rollback: deployment → Version 2 (serasi dengan sheet yang telah dimigrasi).
- Masih belum: QA Google sebenar, slip Drive sebenar, konkurensi GAS sebenar, tab DAFTAR V3 untuk AJK, slip/resit/sijil V3, urusetia bantu pendaftaran, final OWNER GO. Butiran: [GS_STATUS_TERKINI_2026-11-29.md](GS_STATUS_TERKINI_2026-11-29.md).

## 12. r4 live (6 Dis 2026)

Diteruskan dalam [GS_V3_R4_MILESTONE_2026-12-06.md](GS_V3_R4_MILESTONE_2026-12-06.md): GAS Version 4, projek Cloud 754338451375 + Drive API, portal hidup (suis Buka), DAFTAR V3, PDF, Bantu daftar.
