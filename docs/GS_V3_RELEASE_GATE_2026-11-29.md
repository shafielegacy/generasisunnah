# Generasi Sunnah V3: Pintu Pelepasan, Pengerasan Keselamatan & Pengasingan

**Tarikh:** 29 November 2026 (MYT) · **Cawangan:** `feature/gs-v3-batch-manager` · **PR:** #13 (DRAFT)
**Arahan:** FINAL OWNER GO (Burn), "IMPLEMENT → FIX → TEST → DEPLOY WHEN VERIFIED".
**Keputusan:** **BERHENTI SEBELUM MERGE/DEPLOY.** PR #13 kekal DRAFT. Pengerasan dan ujian luar talian selesai. Integrasi Google sebenar belum boleh disahkan kerana projek Apps Script, OAuth client dan persetujuan OAuth memerlukan pemilik akaun (lihat §6).

Dokumen ini melengkapkan [GS_V3_ARCHITECTURE_2026-11-29.md](GS_V3_ARCHITECTURE_2026-11-29.md). Sejarah r1 dikekalkan di sana.

---

## 1. Pengesahan semula (bebas)

| Semakan | Hasil |
| --- | --- |
| `main` terkini | `aa1c4a6` (tidak berubah sejak V3 bermula) |
| PR #13 sebelum kerja ini | head `8a9db0b`, draft, mergeable clean, tiada ulasan |
| `node tests/v3/run-all.js` pada `8a9db0b` (dijalankan sendiri) | 12 suite PASS: 113 sedia ada + 114 V3 = 227 |
| Fail production disentuh oleh V3 | Tiada. Hanya `v3/`, `tests/v3/`, `docs/GS_V3_*` (ujian hash SHA-256 terhadap `aa1c4a6`) |

## 2. Semakan keselamatan & pembetulan

| # | Penemuan (r1) | Tahap | Pembetulan (r2) | Bukti ujian |
| --- | --- | --- | --- | --- |
| S1 | Dokumentasi dan kod menggelar pengesah tab sebagai "PKCE". GIS `initCodeClient` (popup) **tidak** menyokong PKCE; Google tidak pernah menerima `code_challenge`. Dakwaan tidak tepat. | HIGH (dakwaan keselamatan palsu) | Tukar kepada **aliran ID token GIS** yang disokong rasmi: nonce sekali guna daripada pelayan (256-bit, TTL 10 min, disimpan sebagai hash), token disahkan melalui `oauth2.googleapis.com/tokeninfo`, kemudian `iss`, `aud` (tunggal), `azp`, `exp`, `iat`, `email_verified`, `sub`, `email` dan **`nonce`** disemak semula. Pengikat tab dikekalkan dan dinamakan dengan jujur (bukan PKCE). | `auth-access` 26, `admin-ui` (aliran live dipintas) |
| S2 | Aliran r1 memerlukan **client secret** dalam Script Properties. | MEDIUM | Tiada client secret langsung. Hanya client ID awam. | `hardening`: tiada `client_secret` dalam kod |
| S3 | Main semula token: token sah boleh diguna semula dengan state baharu? | (disemak) | Nonce dibakar pada penggunaan pertama walaupun langkah lain gagal; token dengan nonce lama ditolak pada nonce baharu. | `auth-access`: replay ×2 |
| S4 | Tindakan portal penjaga (`publicBatches`, `registrationSubmit`, `myRecords`, `authBegin(PARENT)`) masih boleh dipanggil walaupun portal "tidak dibuka". | HIGH (bercanggah dengan GO) | `GSV3_FEATURES.parentPortal=false` dibekukan dalam kod (tiada suis runtime). RPC menolak `FEATURE_DISABLED` **sebelum** sebarang bacaan data; sesi PARENT lama ditolak. | `auth-access`: 0 bacaan stor |
| S5 | Audit ditulis **selepas** data; kegagalan audit = perubahan tanpa audit. Baris audit boleh disunting tanpa dikesan. | HIGH (integriti audit) | Audit **write-ahead** + rantaian hash SHA-256 (`seq`, `prevHash`, `hash`). Kegagalan tulisan data → audit `*_FAILED` + `WRITE_FAILED` `uncertain:true`. `v3.auditVerify` mengesan suntingan, padam, sisip dan susun semula. UI memaparkan status rantaian. | `hardening`: 4 ujian rantaian |
| S6 | Kegagalan separa semasa cipta boleh menghasilkan Batch_ID terbiar atau pendua apabila dicuba semula. | MEDIUM | Urutan: kaunter high-water → penanda permintaan → audit → rekod. Cubaan semula dengan `requestId` sama menyambung dengan Batch_ID yang sama. | `hardening`: kegagalan di setiap 4 langkah |
| S7 | Kemaskini/status/padam: cubaan semula rangkaian memberi `STALE` yang mengelirukan. | LOW | Idempotensi melalui `requestId` klien (penanda `REQ_<tindakan>_<id>`); semakan versi kekal sebagai benteng utama. | `auth-access`: tiada audit berganda |
| S8 | `patch` dengan kunci `__proto__` / medan asing digabung sebelum disaring. | MEDIUM | Senarai putih kunci **sebelum** gabung; `__proto__` daripada `JSON.parse` ditolak. | `auth-access` |
| S9 | Tiada had kadar pada `authBegin` tanpa nama (banjir CacheService). | LOW | 30/minit (kasar, CacheService). | `auth-access` |
| S10 | Skop `spreadsheets` penuh: skrip yang dijalankan sebagai pemilik boleh membuka **mana-mana** spreadsheet pemilik, termasuk GS26. | HIGH (pengasingan) | Projek **terikat** pada spreadsheet V3 staging + skop **`spreadsheets.currentonly`**. Tiada `openById`. ID terikat mesti sama dengan `GSV3_SPREADSHEET_ID` dan bukan ID production. | `hardening`: manifest, tiada `openById`, terikat salah ditolak |
| S11 | `?demo=1` pada laman awam memaparkan antara muka admin yang berfungsi (data rekaan). | MEDIUM (GO: tiada UI admin awam boleh guna tanpa auth) | Demo hanya pada `localhost/127.0.0.1`. Di `shafielegacy.github.io` backend tiruan tidak dimuat langsung. | `admin-ui`: laman awam |
| S12 | LockService tamat masa | (disemak) | `tryLock(10000)` → `BUSY` dengan **tiada** tulisan (bukan uncertain); `releaseLock` dalam `finally`. | `hardening` |
| S13 | Kebocoran ralat | (disemak) | Ralat tidak dijangka → `INTERNAL`/`WRITE_FAILED` generik; tiada mesej Sheets/ID dalaman. | `auth-access`, `hardening` |

Kekal (tidak berubah, disahkan semula): token sesi 256-bit + CSRF (hash sahaja disimpan), 30 min tidak aktif / 4 jam mutlak, semakan semula geran setiap permintaan, geran dipin pada `googleSub`, RBAC pelayan, formula injection disekat, denylist ID production + pengesan tab GS26, `GSV3_ENV=staging` wajib, badan POST ≤ 16 KB.

**Status:** tiada kecacatan CRITICAL/HIGH terbuka yang diketahui (penilaian sendiri, bukan audit pihak ketiga).

**Risiko baki (MEDIUM/LOW, didokumen):**
- E-mel bootstrap (`GSV3_BOOTSTRAP_ADMINS`) memberi ADMIN mengikut e-mel, tidak dipin pada `sub`. Selepas log masuk pertama, cipta baris `V3_ROLE_GRANTS` (dipin automatik) dan kosongkan bootstrap.
- Had kadar & sesi menggunakan CacheService (tidak atomik, boleh dibuang awal). Gagal tertutup: pengguna perlu log masuk semula.
- `tokeninfo` ialah endpoint rasmi Google, sesuai untuk jumlah log masuk admin yang rendah.

## 3. Batch Manager: dilengkapkan

- Medan **penerangan** (pilihan, berbilang baris, 1000 aksara, kiraan aksara dalam borang, dipaparkan pada kad).
- **Makluman hasil kekal** di atas papan pemuka: tindakan, Batch_ID, versi, medan yang berubah, masa MYT; kad terlibat ditanda. Toast kekal untuk notis ringkas.
- Klik berganda/cubaan semula: cipta, kemaskini dan status idempoten; versi optimistik menghalang tulis-tindih antara dua admin.
- Tiada tarikh, yuran atau kuota Batch 3/4/5 dikod keras (data demo dijana relatif kepada hari ini dan hanya pada localhost).
- **Probe serentak QA** (staging sahaja: ADMIN + `GSV3_QA_MODE=1` + batch bernama `[QA] …`): menghantar N permintaan tempahan serentak dan merekod cap masa pelayan (mula / kunci diperoleh / selesai) untuk membuktikan pelaksanaan GAS yang bertindih disirikan oleh LockService. Probe **tidak** melaporkan PASS jika tiada pertindihan sebenar (diuji: mod demo memberi `SEMAK`).

## 4. Keputusan ujian (luar talian)

`node tests/v3/run-all.js` → **13 suite PASS: 113 sedia ada + 137 V3 = 250 ujian.**

| Jenis | Suite | Lulus | Apa yang dibuktikan |
| --- | --- | --- | --- |
| Regresi GS26 | 7 suite sedia ada | 113 | Tidak berubah |
| Luar talian | `batch-manager` | 35 | Domain & servis |
| Luar talian | `registration-quota` | 16 | Kuota, tempahan, pendua (servis; portal dimatikan) |
| Luar talian | `auth-access` | 26 | ID token + nonce, replay, pengikat tab, RBAC, CSRF, portal dimatikan, `__proto__`, idempotensi, probe QA |
| Luar talian | `gs26-compat` | 24 | Hash production, tiada pertembungan global, kunci production |
| Luar talian (GAS tiruan) | `hardening` | 16 | Penerangan, rantaian audit, kegagalan tulisan setiap langkah, LockService, tokeninfo, `doPost` hujung-ke-hujung, skop currentonly, himpunan |
| Pelayar (Playwright, Google dipintas) | `admin-ui` | 20 | Desktop + iPhone 13, makluman hasil, penerangan, rantaian audit, laman awam tanpa demo, aliran GIS ID token dipintas |
| **Serentak simulasi** | `registration-quota` | (1) | 300 tempahan rawak + kunci tiruan; **bukan** bukti GAS sebenar |
| **Integrasi Google sebenar** | — | **0** | **BELUM DIJALANKAN** (§6) |
| **Serentak GAS sebenar** | — | **0** | **BELUM DIJALANKAN** (§6) |

## 5. Sumber Google V3 (terasing)

| Sumber | ID / URL | Pemilik | Status |
| --- | --- | --- | --- |
| Spreadsheet V3 staging | `1GNtTqNj6oDgEZb6j_UCGBi3Ewz5BZXFS0KMw9Wu9zm4` · [buka](https://docs.google.com/spreadsheets/d/1GNtTqNj6oDgEZb6j_UCGBi3Ewz5BZXFS0KMw9Wu9zm4/edit) | shafielegacykelasmengaji@gmail.com | **DICIPTA** 29 Nov 17:51 MYT atas permintaan Burn (sheet pertama dalam akaun burn.kajang dipindah ke Trash). Peribadi. 15 tab `V3_*` dicipta oleh `gsv3SetupStaging()` (dijalankan 17:58 MYT, berjaya). |
| Projek Apps Script V3 (terikat) | `1GvkfelTQ4ngBXa2P3wgFX2DTByEOtpKHJXErhevEMJx7DbIesKEGsaM8` "GenerasiSunnah V3 STAGING" | shafielegacykelasmengaji@gmail.com | **DICIPTA**: bundle sha256 `7189a114…` disahkan dalam editor; manifest = repo (`1ef869a6…`); Script Properties ENV/SPREADSHEET_ID/BOOTSTRAP_ADMINS/QA_MODE |
| Deployment web app V3 | Version 1 · `https://script.google.com/macros/s/AKfycbxrgXXgaVRBNVpDUW_48cHySD923iaXudSTL6TIHXA1r8pgHmUL-dKfiUxiw7_9J0wE_A/exec` | Execute as shafielegacykelasmengaji, Anyone | **HIDUP (staging)**: doGet `service=gsv3-staging, schema r2, googleConfigured=false, parentPortal=false, qaMode=true`; authBegin → NOT_CONFIGURED; batchList tanpa sesi → ditolak |
| Projek Google Cloud + OAuth Web client V3 | projek `gs-v3-staging`, client `754338451375-tlrke1je…apps.googleusercontent.com` | shafielegacykelasmengaji@gmail.com | **DICIPTA**: External/Testing, test users shafielegacy + burn.kajang; origins github.io, localhost:8080, localhost; Client ID dalam Script Property sahaja (secret tidak digunakan/disimpan) |
| Cawangan rollback | `rollback/pre-v3-20261129` → `aa1c4a6` | GitHub | **DICIPTA** |

Kemas kini 17:51 MYT: atas arahan Burn, sheet V3 dicipta semula dalam akaun `shafielegacykelasmengaji@gmail.com` (melalui pelayar terbina dalam, dengan Burn memerhati). Sheet pertama (`1l1a8x…`, milik burn.kajang) dipindah ke Trash. Persetujuan skop OAuth, syarat Google Cloud dan log masuk Google sebenar tetap dibuat oleh pemilik akaun.

## 6. Langkah minimum OWNER (akaun shafielegacykelasmengaji@gmail.com, pemilik sheet V3)

**A. Projek Apps Script terikat (±5 minit)**
1. Buka spreadsheet V3 staging (pautan §5) → **Extensions → Apps Script**. Namakan projek `GenerasiSunnah V3 STAGING`.
2. Padam isi `Code.gs`, tampal **keseluruhan** [`v3/gas/dist/GsV3Bundle.gs`](https://raw.githubusercontent.com/shafielegacy/generasisunnah/feature/gs-v3-batch-manager/v3/gas/dist/GsV3Bundle.gs). Simpan.
3. ⚙️ Project Settings → tanda *Show "appsscript.json"* → buka `appsscript.json`, ganti dengan [`v3/gas/appsscript.json`](https://raw.githubusercontent.com/shafielegacy/generasisunnah/feature/gs-v3-batch-manager/v3/gas/appsscript.json). Simpan.
4. ⚙️ Project Settings → **Script Properties**: `GSV3_ENV`=`staging`, `GSV3_SPREADSHEET_ID`=`1GNtTqNj6oDgEZb6j_UCGBi3Ewz5BZXFS0KMw9Wu9zm4`, `GSV3_BOOTSTRAP_ADMINS`=`shafielegacykelasmengaji@gmail.com,burn.kajang@gmail.com`, `GSV3_QA_MODE`=`1` (sementara).
5. Pilih fungsi `gsv3SetupStaging` → **Run** → benarkan. **Semak skrin persetujuan hanya menyenaraikan** "spreadsheet tempat aplikasi ini dipasang" dan "sambungan ke perkhidmatan luar". Jika ia meminta "semua spreadsheet anda", berhenti dan beritahu Claude.
6. **Deploy → New deployment → Web app**: Execute as *Me*, Who has access *Anyone*. Salin URL `/exec` (bukan rahsia) dan hantar kepada Claude.

**B. OAuth client V3 (±5 minit, Google Cloud Console)**
1. [console.cloud.google.com](https://console.cloud.google.com/) → projek **baharu** `gs-v3-staging` (bukan projek UPKK).
2. *Google Auth Platform* → Branding: nama `Generasi Sunnah V3 Staging`; Audience: External, mod *Testing*, tambah akaun yang akan menguji sebagai *Test users*. Tiada skop tambahan.
3. *Clients* → Create client → **Web application**, nama `GS V3 staging admin`. *Authorized JavaScript origins*: `https://shafielegacy.github.io` dan `http://localhost:8080`. Tiada redirect URI.
4. Salin **Client ID sahaja** (abaikan client secret, V3 tidak menggunakannya; jangan hantar kepada sesiapa). Masukkan sebagai Script Property `GSV3_OAUTH_CLIENT_ID` dan hantar Client ID kepada Claude (nilai awam).

**C. Selepas A & B, Claude akan:** isi endpoint staging dalam `gsv3-config.js` (cawangan feature sahaja), jalankan ujian integrasi sebenar dari `http://localhost:8080` (sebelum merge), baca semula tab `V3_*` melalui penyambung Sheets, dan meminta pemilik log masuk dengan akaun admin, akaun urusetia dan akaun tanpa geran, serta menekan **Probe serentak (QA)** pada batch `[QA]`. Selepas lulus: kosongkan `GSV3_QA_MODE`, kemudian semak semula pintu §7.

## 7. Pintu seksyen 8

| Syarat | Status |
| --- | --- |
| Tiada kecacatan CRITICAL/HIGH belum selesai | ✅ (penilaian sendiri, §2) |
| Log masuk admin berfungsi dengan akaun Google sebenar | ❌ **BELUM DISAHKAN**: tiada OAuth client/deployment |
| Autorisasi backend berfungsi (sebenar) | ❌ **BELUM DISAHKAN** (lulus luar talian sahaja) |
| Persistensi sheet terasing berfungsi | ❌ **BELUM DISAHKAN** (sheet wujud; GAS belum dideploy) |
| Ujian integrasi Batch Manager lulus | ❌ **BELUM DIJALANKAN** |
| Tiada akses tulis ke sumber GS26 production | ✅ secara reka bentuk: spreadsheet berasingan, skop `currentonly`, denylist (disahkan sebenar pada skrin persetujuan, langkah A5) |
| Check-in GS26 tidak terjejas | ✅ tiada fail production berubah; 113 ujian regresi PASS |
| Tiada rahsia dalam GitHub | ✅ tiada client secret wujud; imbasan diff bersih |
| Rollback didokumen | ✅ §8 |

**Keputusan: GAGAL (4 syarat belum boleh disahkan). Tiada merge, tiada deploy Pages, tiada perubahan production.**

## 8. Rollback

- **Sebelum merge (keadaan sekarang):** tiada perubahan production. Untuk membuang V3 staging: Deploy → Manage deployments → *Archive* deployment V3; padam projek Cloud `gs-v3-staging`; buang spreadsheet V3 ke Trash. GS26 tidak terlibat.
- **Selepas merge (kelak):** `git revert -m 1 <merge-commit>` pada `main` (Pages membina semula tanpa `/v3/`), atau set semula `main` ke cawangan `rollback/pre-v3-20261129` (`aa1c4a6`) dengan kelulusan OWNER. Arkibkan deployment V3 dan nyahdayakan OAuth client. Halaman utama GS26, QR, check-in, penomboran (counter 153), AutoCrat dan deployment "GS26 V7 PRODUCTION" tidak bergantung pada V3.

## 9. Laporan pengasingan

| Lapisan | GS26 production | V3 staging |
| --- | --- | --- |
| Spreadsheet | `1YOl…mwvc` (milik shafielegacykelasmengaji) | `1GNt…9zm4` (milik shafielegacykelasmengaji, baharu, kosong) |
| Projek Apps Script | GS26 sedia ada, deployment "GS26 V7 PRODUCTION" | projek **baharu terikat** pada sheet V3 |
| Skop OAuth skrip | (sedia ada) | `spreadsheets.currentonly` + `script.external_request` sahaja |
| OAuth client log masuk | tiada (GS26 guna telefon) | klien Web baharu dalam projek Cloud baharu; bukan UPKK |
| Kod | `gas/`, `index.html`, `assets/`, `js/` (tidak disentuh) | `v3/` sahaja; awalan `gsv3`/`GSV3_`; tiada pertembungan nama global (diuji) |
| Pengesan salah sasaran | — | denylist ID GS26, pengesan tab GS26, `GSV3_ENV=staging`, ID terikat mesti sama |
| UI | Laman GS26 | `/v3/admin/` (noindex), CSS sendiri; `gs-v2.css`/`gs-v3.css` dibaca sahaja |
| UPKK | — | corak sahaja; tiada token, klien, rahsia atau awalan state digunakan |

## 10. Had & TODO

- Integrasi Google sebenar, serentak GAS sebenar dan log masuk sebenar: menunggu §6.
- Portal penjaga, bayaran, kehadiran V3, penginapan, sijil V3, UI pengurusan geran: **direka sahaja**, dimatikan.
- Selepas pintu lulus: OAuth client production berasingan daripada staging; pertimbangkan akaun Google khusus V3.


## 11. Keputusan pemilik 29 Nov 18:14 MYT: merge sebelum login sebenar lulus

Burn memilih **"Merge sekarang, uji di live"** (kad keputusan dalam thread). Gate §7 dilonggarkan oleh pemilik untuk item *log masuk sebenar*, *persistence sebenar* dan *serentak sebenar*: ia akan diuji terus di `https://shafielegacy.github.io/generasisunnah/v3/admin/` selepas merge.

Kawalan yang kekal:
- Semua akses dikuatkuasa di pelayan.
- Tanpa sesi sah: batchList ditolak (disahkan pada web app sebenar).
- Portal ibu bapa dikunci dalam kod.
- Hanya fail `v3/`, `tests/v3/` dan `docs/GS_V3_*` berubah; homepage, check-in, GS26 GAS/sheet dan AutoCrat tidak disentuh.

Bukti sebelum merge:
- Web app V3 sebenar hidup (`googleConfigured=true`).
- Butang Google sebenar dilukis dengan nonce pelayan sebenar dari origin github.io.
- FedCM gagal dalam pelayar terbenam, maka GIS ditukar ke popup (`13463e4`).

Rollback: revert commit merge, atau `rollback/pre-v3-20261129`.

## 12. Bukti live sebenar (29 Nov 2026, selepas merge)

| Item | Keputusan | Bukti |
| --- | --- | --- |
| Log masuk Google sebenar ADMIN (burn.kajang) | **PASS** | Edge Burn, `/v3/admin/` live, dashboard ADMIN |
| Log masuk admin dalam pelayar terbina dalam | **PASS** | sesi ADMIN, cipta batch |
| Pintu masuk dari homepage (PR #14) | **PASS** | menu Pentadbir, pautan bawah login urusetia, `#/pentadbir` → `/v3/admin/` |
| Tulisan + persistence sheet V3 | **PASS** | GS2026-B03 dicipta (counter 2→3), dibuka, ditutup; dibaca semula dari V3_BATCHES |
| Audit hash-chain sebenar | **PASS** | 7 baris seq 1..7; `v3.auditVerify`: "Rantaian audit sah · 7 rekod · kepala bf3c1dea78d7" |
| Serentak GAS sebenar (probe QA) | **PASS** | 12 permintaan, 66 pasangan bertindih, 12 pelaksanaan serentak; tepat 5 RESERVED (kuota 5), 7 QUOTA_FULL, 0 lain; V3_QUOTA_RESERVATIONS = 5 baris |
| Mod QA dimatikan | **PASS** | Script Property `GSV3_QA_MODE` dibuang; doGet `qaMode=false` |
| Tanpa sesi → ditolak | **PASS** | batchList tanpa sesi ditolak pada web app sebenar |

Batch `[QA] Probe serentak 29 Nov` (GS2026-B03) kekal DITUTUP dalam sheet V3 sebagai rekod ujian. Tiada data GS26 disentuh.
Belum diuji pada masa itu: akaun Google tanpa grant. **Dikemas kini §13: PASS.**

## 13. Mod production, Urus akses dan kaunter GS26 (29 Nov 2026, 18:57–19:45 MYT)

| Item | Keputusan | Bukti |
| --- | --- | --- |
| PR #15: mod production, tiada reben staging | **PASS** | V3 Version 2, doGet `env:production` |
| Urus akses: ADMIN beri akses URUSETIA | **PASS** | urusetia ketiga muncul dalam senarai, "Diberi oleh … 19:40" |
| Akaun Google tanpa grant ditolak | **PASS** | telefon urusetia: "Akaun ini tidak diluluskan…" sebelum grant |
| Selepas grant: log masuk URUSETIA, paparan baca sahaja | **PASS** | screenshot telefon; senarai akses "sudah log masuk" |
| PR #17: GS26 V11 sahkan sesi melalui V3 | **PASS** | token palsu → "Sesi tamat. Sila login semula." dari origin github.io |
| Log masuk kunci urusetia lama | **Dimatikan** | `gsStaffLogin` menolak |

App OAuth masih *Testing*; Publish menunggu notis privasi (PR #16). Ringkasan sistem: [GS_STATUS_TERKINI_2026-11-29.md](GS_STATUS_TERKINI_2026-11-29.md).


---

## 14. Pintu pelepasan r3 (5 Disember 2026): DISEKAT

| Pintu | Status |
| --- | --- |
| Automatik / mock | PASS |
| Pelayar mock (desktop, iPhone, iPad) | PASS |
| Konkurensi bertindih berbilang proses (Node, bukan GAS) | PASS |
| Google sebenar (Sign-In PARENT, Drive `drive.file`, Sheets) di sumber QA | **NOT RUN** — perlu OWNER |
| Konkurensi GAS sebenar | **NOT RUN** |
| Persetujuan skop baharu `drive.file` | **Menunggu OWNER** |
| OWNER GO akhir (merge, deploy, buka pendaftaran) | **Menunggu** |

Portal ibu bapa kekal MATI di production dalam kod walaupun dimerge. Butiran: [GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md](GS_V3_PARENT_REGISTRATION_R3_2026-12-05.md).
