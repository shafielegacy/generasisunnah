# Generasi Sunnah V3 — Seni Bina Pengurus Batch & Pendaftaran Berbilang Batch

**Tarikh:** 29 November 2026 · **Cawangan:** `feature/gs-v3-batch-manager` · **Status:** STAGING / DRAFT — belum dideploy, belum di-merge.

> **Kemas kini r2 (29 Nov 2026, FINAL OWNER GO):** pengerasan keselamatan, pengasingan OAuth dan pintu pelepasan direkod dalam [GS_V3_RELEASE_GATE_2026-11-29.md](GS_V3_RELEASE_GATE_2026-11-29.md). Teks r1 di bawah dikekalkan sebagai sejarah; bahagian yang digantikan ditanda **[r1, digantikan]**.

> **Kunci keselamatan production.** Kerja V3 tidak menyentuh GS26: tiada perubahan pada `gas/`, `index.html`, `assets/`, `js/`, Google Sheets rasmi, 149 peserta, penomboran kekal (counter 153, Seksyen 12), trigger, AutoCrat, e-mel, kehadiran atau sijil. Ujian `tests/v3/gs26-compat.test.js` mengesahkan hash SHA-256 fail production sama dengan `main` `aa1c4a6`.

## 1. Matlamat

Membolehkan Batch 3, 4, 5 dan seterusnya diurus melalui data (Batch Manager) tanpa mengubah Google Form, Apps Script atau struktur spreadsheet bagi setiap batch baharu, sambil mengekalkan GS26 Batch 1/2 tanpa perubahan tingkah laku.

## 2. Dilaksanakan vs direka sahaja

| Komponen | Status | Bukti |
| --- | --- | --- |
| Model data 15 jadual (`v3/gas/GsV3Schema.js`) | **DILAKSANA** (definisi + setup staging) | `gsv3SetupStaging` diuji pada spreadsheet tiruan |
| Logik domain: tarikh MYT, yuran sen, kuota, jenis program, peralihan status (`GsV3Domain.js`) | **DILAKSANA** | 35 ujian batch manager |
| Servis Admin Batch Manager: cipta/sunting/status/padam lembut/audit/idempotensi/versi (`GsV3Service.js`) | **DILAKSANA** | 35 + 24 ujian |
| Tempahan kuota berkunci + pendaftaran idempoten + pengesanan pendua | **DILAKSANA (backend sahaja)** | 16 ujian pendaftaran/kuota |
| Stor Google Sheets staging dengan kunci production (`GsV3SheetStore.js`) | **DILAKSANA**, diuji dengan Sheets tiruan sahaja | ujian keserasian |
| ~~Google Sign-In: state sekali guna + PKCE, pertukaran kod di backend~~ **[r1, digantikan]** → r2: GIS ID token + nonce sekali guna + pengikat tab, pengesahan tokeninfo, semakan tuntutan termasuk nonce, senarai diluluskan, sesi, CSRF, tanpa client secret (`GsV3Auth.js`) | **DILAKSANA**, Google DIPALSUKAN | r2: 26 ujian akses + 1 ujian pelayar |
| r2: audit write-ahead berantai hash, `v3.auditVerify`, idempotensi kemaskini/status/padam, medan penerangan, probe serentak QA | **DILAKSANA**, luar talian | 16 ujian `hardening` |
| r2: projek GAS terikat + skop `spreadsheets.currentonly`, himpunan `dist/GsV3Bundle.gs` | **DILAKSANA**, belum dideploy | `hardening` |
| Penghala RPC + titik masuk web app staging (`GsV3Api.js`, `GsV3Main.js`) | **DILAKSANA**, belum dideploy | ujian RPC |
| UI Admin Batch Manager (`v3/admin/`) + mod demo | **DILAKSANA** | 18 ujian Playwright (desktop + iPhone 13) |
| Portal penjaga (UI pendaftaran & "rekod anak saya") | **DIREKA SAHAJA** — logik servis wujud; r2: semua tindakan RPC penjaga **DIMATIKAN** (`FEATURE_DISABLED`) | — |
| Peranan URUSETIA untuk kehadiran V3 / sesi kehadiran V3 | **DIREKA SAHAJA** (jadual `ATTENDANCE_*` wujud, tiada servis) | — |
| Pembayaran: muat naik bukti, pengesahan admin | **DIREKA SAHAJA** (jadual `PAYMENTS`; rekod PENDING dicipta) | — |
| Penginapan kem bermalam, sijil V3 | **DIREKA SAHAJA** (jadual sahaja) | — |
| Pengurusan geran peranan melalui UI | **DIREKA SAHAJA** (geran diisi terus dalam tab `V3_ROLE_GRANTS` atau `GSV3_BOOTSTRAP_ADMINS`) | — |
| Migrasi rekod GS26 ke V3 | **TIDAK DIBUAT** (dilarang dalam fasa ini). Batch 1/2 hanya dipetakan sebagai rekod LEGASI baca-sahaja | — |
| Deployment Google sebenar, OAuth client sebenar, LockService sebenar | **BELUM DISAHKAN** | perlu UAT staging |

## 3. Struktur fail

```
v3/
  gas/                      kod projek Apps Script V3 STAGING (clasp boleh push fail .js)
    appsscript.json         Asia/Kuala_Lumpur, V8, skop spreadsheets + external_request
    GsV3Schema.js           jadual, enum, pemetaan legasi GS26
    GsV3Domain.js           logik tulen (dikongsi dengan pelayar)
    GsV3Service.js          operasi perniagaan di bawah kunci + audit
    GsV3Auth.js             Google Sign-In, peranan, sesi, CSRF
    GsV3Api.js              penghala RPC
    GsV3SheetStore.js       stor Sheets + kunci production
    GsV3MemoryStore.js      stor memori (ujian/demo)
    GsV3Main.js             doGet/doPost/gsv3SetupStaging — PROJEK STAGING SAHAJA
  admin/
    index.html, gsv3-admin.js, gsv3-admin.css, gsv3-config.js (endpoint kosong), gsv3-demo.js
tests/v3/                   ujian luar talian + Playwright, run-all.js
```

`gas/` (projek GS26) **tidak** menerima sebarang fail V3. Nama global V3 berawalan `gsv3`/`GSV3_` dan diuji tidak bertembung dengan `gas/Code.gs` + `gas/GsNumbering.gs`. `GsV3Main.js` mempunyai `doGet/doPost` sendiri, jadi ia **mesti** berada dalam projek Apps Script berasingan.

## 4. Model data (Fasa 2)

Semua ID kekal dan tidak bergantung kedudukan baris (pelajaran insiden 29 Nov). Wang dalam **sen** (integer), masa ISO 8601 `+08:00`. Tiada formula. Tiada padam fizikal.

| Jadual | Tujuan | Nota utama |
| --- | --- | --- |
| `V3_PROGRAMMES` | Program (cth. GS) | |
| `V3_BATCHES` | Batch | `batchId` kekal `GS{tahun}-B{nn}`; `programmeType`; `status`; `quota`; `feeSen`; `version` (kunci optimistik); `source` = `V3` atau `LEGACY_GS26`; `deletedAt` (padam lembut) |
| `V3_GUARDIANS` | Penjaga | dikenal pasti oleh `googleSub` Google yang stabil, bukan e-mel |
| `V3_PARTICIPANTS` | Peserta | `nameKey` ternormal + `birthDate` untuk pengesanan pendua |
| `V3_GUARDIAN_LINKS` | Hak akses penjaga→peserta | hanya `VERIFIED` memberi akses; boleh dibatalkan |
| `V3_REGISTRATIONS` | Pendaftaran | `feeSenAtRegistration` (yuran dibekukan), `idempotencyKey`, `receiptNo` (belum dijana) |
| `V3_QUOTA_RESERVATIONS` | Tempahan tempat | `HELD` 15 minit → `CONVERTED`/`RELEASED` |
| `V3_PAYMENTS` | Bayaran | `amountSen`, status PENDING/VERIFIED/REJECTED/REFUNDED |
| `V3_ATTENDANCE_SESSIONS` | Sesi kehadiran | `legacyKey` = `b1d1/b1d2/b2d1/b2d2` untuk GS26 |
| `V3_ATTENDANCE_RECORDS` | Rekod check-in V3 | (belum digunakan) |
| `V3_ACCOMMODATION` | Penginapan kem | hanya OVERNIGHT_CAMP |
| `V3_CERTIFICATES` | Sijil | `legacyRef` untuk eCERT GS26 jika dipaut kelak |
| `V3_ROLE_GRANTS` | Senarai akaun ADMIN/URUSETIA | dipin pada `googleSub` semasa log masuk pertama |
| `V3_AUDIT_LOG` | Jejak audit | sebelum/selepas JSON, pelaku, peranan, requestId |
| `V3_META` | Kaunter & versi skema | `BATCH_SEQ_{tahun}` high-water (ID tidak dikitar semula) |

**Keserasian GS26:** `GS2026-B01` dan `GS2026-B02` ialah rekod `LEGACY_GS26` baca-sahaja dengan tarikh sesi disalin daripada `GS_CFG_.sessions` (diuji automatik). Kuota/yuran dibiar `null` — sumber kebenaran kekal `DASHBOARD KUOTA` dan borang asal. Rekod GS26 (Daftar GS, KEHADIRAN_GS, eCERT) tidak disalin. Batch V3 2026 baharu bermula `GS2026-B03`.

## 5. Admin Batch Manager (Fasa 1)

**Pengesahan:** nama 3–80 aksara; tahun 2026–2100 dan sama dengan tahun tarikh mula; tarikh `YYYY-MM-DDTHH:mm` MYT (tarikh mustahil dan offset lain ditolak); `buka pendaftaran < tutup ≤ mula program < tamat`; tempoh ≤ 14 hari; Kem Bermalam mesti merentas sekurang-kurangnya satu malam; kuota integer 1–1000; yuran RM0.00–RM10,000.00 maksimum 2 perpuluhan; batch baharu mesti bermula pada masa hadapan; medan asing ditolak.

**Peralihan status:**

```
DRAFT ──► OPEN ──► CLOSED ──► COMPLETED ──► ARCHIVED
  │                  │  ▲
  └──► ARCHIVED      └──┘ (buka semula jika tarikh tutup belum berlalu)
```

- OPEN memerlukan tetapan sah dan tarikh tutup pendaftaran belum berlalu. COMPLETED hanya selepas program tamat. COMPLETED/ARCHIVED baca sahaja.
- Pendaftaran diterima hanya jika status OPEN **dan** `buka ≤ sekarang < tutup` **dan** tempat masih ada.

**Tindakan sensitif** (semua peralihan status, padam, kuota dikurangkan, yuran diubah selepas ada pendaftaran, tarikh batch dibuka diubah) memerlukan pengguna menaip Batch_ID tepat; disemak di pelayan.

**Sekatan lain:** Batch_ID tidak boleh diubah; jenis program dikunci selepas ada pendaftaran; kuota tidak boleh kurang daripada tempat digunakan; padam hanya batch DRAF/ARKIB tanpa pendaftaran (termasuk dibatalkan), tempahan, sesi kehadiran atau penginapan — padam adalah lembut dan ID tidak digunakan semula; versi lapuk (dua admin serentak) ditolak `STALE`; setiap mutasi di bawah kunci skrip dan direkod dalam audit.

## 6. Kuota & pendaftaran

`terpakai = CONFIRMED + PENDING_PAYMENT + HELD belum tamat`. Tempahan dan pendaftaran dibuat di bawah `LockService` (satu bahagian kritikal); tempahan tamat dibebaskan sebelum dikira. Kunci idempotensi menjadikan klik berganda/cuba semula rangkaian memulangkan pendaftaran yang sama; peserta sama (nama ternormal + tarikh lahir) pada batch sama ditolak `DUPLICATE`. Yuran dibekukan pada pendaftaran.

**Had bukti jujur:** ujian serentak menggunakan kunci tiruan yang mengesan kemasukan semula, 300 permintaan rawak dan `Promise.all` melalui baris gilir. JavaScript Node berbenang tunggal; **tingkah laku LockService Google sebenar di bawah beban belum diuji.**

## 7. Google Sign-In & kawalan akses (Fasa 4)

> **[r1, digantikan]** Rajah dan nota PKCE di bawah menerangkan r1. Dakwaan "PKCE" adalah **tidak tepat**: GIS `initCodeClient` tidak menyokong PKCE. r2 menggunakan aliran ID token GIS dengan nonce sekali guna daripada pelayan dan tidak memerlukan client secret. Lihat rajah r2 di bawah dan [pintu pelepasan §2](GS_V3_RELEASE_GATE_2026-11-29.md).
>
> ```
> r2: Pelayar                           GAS V3 (terikat, currentonly)          Google
> rahsiaTab (memori) ─ SHA256 ─────────► nonce sekali guna (10 min, hash) 
> GIS id.initialize({client_id, nonce}) + butang rasmi ────────────────────────► pilih akaun
>                      ◄──────────────────────────────── ID token (mengandungi nonce)
> nonce + rahsiaTab + ID token ────────► padam nonce; SHA256(rahsiaTab)=cabaran?
>                                       tokeninfo (tandatangan+tamat) ─────────► tuntutan
>                                       iss/aud/azp/exp/iat/nonce/email_verified/sub
>                                       peranan: V3_ROLE_GRANTS / bootstrap
>                      ◄── token sesi 256-bit + CSRF (hash sahaja disimpan)
> ```

Diadaptasi daripada corak UPKK Admin G23.2 (`admin-2027.js`, baca sahaja) tanpa menggunakan semula token, klien OAuth, rahsia atau awalan state UPKK.

```
Pelayar                              GAS V3 staging                      Google
verifier rawak (tab)  ── cabaran ──► state sekali guna (5 min, hash)
GIS initCodeClient(popup, state) ───────────────────────────────────────► pilih akaun
                      ◄──────────────────────────────── code ───────────
code + verifier + state ───────────► padam state; SHA256(verifier)=cabaran?
                                     POST oauth2.googleapis.com/token ──► id_token
                                     sahkan iss/aud/azp/exp/iat/email_verified/sub
                                     peranan: V3_ROLE_GRANTS / bootstrap
                      ◄── token sesi 256-bit + CSRF (hanya hash disimpan)
```

- **Log masuk Google sahaja tidak memberi akses.** Portal STAFF memerlukan geran ADMIN/URUSETIA aktif (atau e-mel bootstrap dalam Script Properties); geran dipin pada `googleSub`. Portal PARENT sentiasa PARENT.
- Peranan staf disemak semula pada setiap permintaan, jadi pembatalan geran berkuat kuasa serta-merta. Sesi: 30 minit tidak aktif, had mutlak 4 jam, log keluar membatalkan di pelayan.
- Mutasi memerlukan token CSRF. Nota: GAS tidak mendedahkan header `Origin`, dan kelayakan dihantar dalam badan POST (bukan kuki), jadi CSRF ialah lapisan pertahanan tambahan.
- **PKCE:** seperti UPKK, pengesah diikat di peringkat aplikasi (cabaran dihantar ke backend kita). Aliran popup GIS tidak menghantar `code_challenge` kepada Google; perlindungan pertukaran kod bergantung pada client secret di pelayan.
- Penjaga hanya melihat peserta dengan pautan `VERIFIED` kepada `googleSub` mereka; ID peserta lain → `FORBIDDEN`; e-mel sama dengan `sub` berbeza tidak mewarisi rekod.
- Kelayakan tidak pernah dalam URL; token disimpan dalam memori tab sahaja.

**Matriks kebenaran:** `batch.list/read` ADMIN+URUSETIA; `batch.create/update/status/delete`, `audit.read` ADMIN; `registration.submit/mine` PARENT.

## 8. Keperluan deployment staging pada masa hadapan (memerlukan OWNER GO)

> **[r1, digantikan]** Langkah terkini (projek terikat, skop `currentonly`, tiada client secret, spreadsheet staging sudah dicipta): [pintu pelepasan §6](GS_V3_RELEASE_GATE_2026-11-29.md). Senarai r1 di bawah dikekalkan sebagai sejarah.

1. **Akaun & projek:** cipta projek Apps Script **baharu** "GenerasiSunnah V3 STAGING" (jangan guna projek `1e80ZQ…` GS26). Disyorkan gunakan akaun Google yang **tiada akses** ke spreadsheet GS26 production untuk pengasingan paling kuat; kod juga menolak ID production dan sebarang spreadsheet yang mempunyai tab GS26.
2. **Spreadsheet staging kosong** baharu (bukan salinan GS26).
3. **Google Cloud project** untuk V3 staging:
   - OAuth consent screen (Internal/External mengikut akaun), skop `openid`, `email`.
   - OAuth 2.0 Client ID jenis **Web application**, khusus V3 (bukan klien UPKK).
   - Authorized JavaScript origins: `https://shafielegacy.github.io` (dan `http://localhost:<port>` untuk ujian tempatan jika perlu). Aliran popup menggunakan `redirect_uri=postmessage`; tiada redirect URI tambahan diperlukan.
   - Klien production kelak hendaklah **berasingan** daripada klien staging.
4. **Script Properties** (projek V3 staging): `GSV3_ENV=staging`, `GSV3_SPREADSHEET_ID`, `GSV3_OAUTH_CLIENT_ID`, `GSV3_OAUTH_CLIENT_SECRET`, `GSV3_BOOTSTRAP_ADMINS` (pilihan). Jangan simpan dalam GitHub.
5. Tampal/clasp-push `v3/gas/*` dan `appsscript.json`, jalankan `gsv3SetupStaging()` sekali, kemudian Deploy → Web app (Execute as: Me, Access: Anyone). Skop `spreadsheets` meliputi semua spreadsheet akaun pelaksana — inilah sebab akaun berasingan disyorkan.
6. Isi `endpoint` dalam `v3/admin/gsv3-config.js` dengan URL `/exec` staging (dalam cawangan staging, bukan `main`).
7. UAT staging: log masuk admin/urusetia/tanpa geran, cipta/sunting/buka/tutup batch, padam draf, uji klik berganda dan dua admin serentak, semak tab `V3_AUDIT_LOG`.

## 9. Ujian

Jalankan `node tests/v3/run-all.js` (Playwright + Chromium diperlukan untuk ujian pelayar). Keputusan r2: **13 suite PASS — 113 sedia ada + 137 V3** (butiran: [pintu pelepasan §4](GS_V3_RELEASE_GATE_2026-11-29.md)). Keputusan r1 (sejarah): 12 suite PASS — 113 ujian GS26 sedia ada + 114 ujian V3. Semua data adalah tiruan; Google dipalsukan; tiada akses production.

| Suite | Lulus | Liputan |
| --- | --- | --- |
| `tests/v3/batch-manager.test.js` | 35 | cipta, Batch_ID, idempotensi, tarikh, yuran, kuota, jenis, sunting, versi, status, padam, kunci |
| `tests/v3/registration-quota.test.js` | 16 | tetingkap pendaftaran, kuota, tempahan tamat, pendua, idempotensi, simulasi serentak |
| `tests/v3/auth-access.test.js` | 21 | state/PKCE, tuntutan token, geran, sesi, CSRF, RPC, akses penjaga |
| `tests/v3/gs26-compat.test.js` | 24 | hash production, tiada pertembungan global, pemetaan legasi, kunci production, setup, stor Sheets |
| `tests/v3/admin-ui.test.js` | 18 | UI demo desktop/mobile, akses, borang, pengesahan sensitif, audit, aliran GIS dipintas |
| 7 suite GS26 sedia ada | 113 | regresi — tidak berubah |

## 10. Risiko & langkah seterusnya

- UAT dengan Google sebenar (OAuth, LockService, CacheService, kuota UrlFetch) belum dibuat.
- Sheets sebagai pangkalan data: sesuai untuk ratusan rekod; prestasi pada ribuan rekod perlu dipantau (setiap operasi membaca tab).
- Seterusnya (perlu GO): portal penjaga & borang pendaftaran native, aliran bukti bayaran, sesi kehadiran V3, penjanaan resit V3 (format baharu, bukan `GS26_R`), UI pengurusan geran.

---

## 11. Tambahan r3 (5 Disember 2026): pendaftaran ibu bapa & pentadbiran bayaran

Seksyen di atas kekal sebagai rekod Fasa 1–4. r3 menambah: `GsV3ParentDomain.js` (pengesahan dikongsi), `GsV3Parent.js` (servis ibu bapa, bayaran, pemulihan), `GsV3Drive.js` (Drive REST v3, `drive.file`), jadual `V3_OPERATIONS`, lajur baharu di hujung jadual sedia ada (skema `gsv3-schema-2026-12-05-r3`, migrasi `gsv3MigrateSchemaR3()`), frontend `v3/daftar/` dan dialog "Semak bayaran". `v3.registrationSubmit` lama dibuang dan digantikan `v3.regSubmit` (dua fasa). Kuota maksimum kini 1–999 (nombor 3 digit). Butiran penuh: [GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md](GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md).
