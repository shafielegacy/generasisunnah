/**
 * Generasi Sunnah V3 — Titik masuk web app STAGING.
 *
 * AMARAN: fail ini untuk projek Apps Script V3 STAGING yang BAHARU dan berasingan sahaja.
 *
 * PENGASINGAN PERINGKAT OAUTH: projek ini mesti TERIKAT (container-bound) pada spreadsheet V3 staging
 * dan hanya memohon skop `spreadsheets.currentonly`. Kod tidak memanggil SpreadsheetApp.openById, jadi
 * Google sendiri menghalang skrip ini daripada membuka mana-mana spreadsheet lain (termasuk GS26),
 * walaupun ia dideploy sebagai pemilik akaun yang mempunyai akses kepada GS26.
 * JANGAN tampal ke projek GAS GS26 "GenerasiSunnah" (deployment "GS26 V7 PRODUCTION"),
 * kerana doGet/doPost di sini akan bertembung dengan gas/Code.gs production.
 *
 * Script Properties yang diperlukan (tiada nilai dikodkan keras):
 *   GSV3_ENV                 'staging' (wajib; nilai lain ditolak dalam fasa ini)
 *   GSV3_SPREADSHEET_ID      ID spreadsheet V3 staging tempat skrip ini terikat (disemak sama dengan fail aktif)
 *   GSV3_OAUTH_CLIENT_ID     OAuth Web client ID khusus V3 (bukan klien UPKK). Nilai AWAM; tiada client secret
 *                            diperlukan kerana aliran ID token GIS disahkan melalui tokeninfo Google.
 *   GSV3_BOOTSTRAP_ADMINS    e-mel ADMIN awal, dipisah koma (pilihan; selebihnya melalui V3_ROLE_GRANTS)
 *   GSV3_QA_MODE             '1' untuk membenarkan probe serentak [QA] (ADMIN sahaja). Kosongkan selepas ujian.
 *   GSV3_PARENT_PORTAL       r3: 'qa' menghidupkan portal ibu bapa + Semak bayaran HANYA jika GSV3_ENV=staging, dan HANYA
 *                            untuk batch "[QA] ...". Diabaikan sepenuhnya dalam production (dikunci dalam kod).
 *   GSV3_SLIP_ROOT_FOLDER / GSV3_SLIP_FOLDER_<Batch_ID>  dicipta automatik oleh skrip (drive.file); jangan isi manual.
 * Jika GSV3_OAUTH_CLIENT_SECRET wujud daripada versi r1, ia diabaikan dan boleh dipadam.
 */
function gsv3Config_() {
  const p = PropertiesService.getScriptProperties();
  const env = String(p.getProperty('GSV3_ENV') || '');
  if (env !== 'production' && env !== 'staging') throw GsV3Error('NOT_CONFIGURED', 'GSV3_ENV mesti "production" atau "staging".');
  const sheetId = String(p.getProperty('GSV3_SPREADSHEET_ID') || '');
  if (!/^[A-Za-z0-9_-]{25,}$/.test(sheetId)) throw GsV3Error('NOT_CONFIGURED', 'GSV3_SPREADSHEET_ID belum ditetapkan.');
  if (GSV3_PRODUCTION_DENYLIST.indexOf(sheetId) >= 0) throw GsV3Error('PRODUCTION_LOCK', 'GSV3_SPREADSHEET_ID menunjuk ke spreadsheet GS26 production. Ditolak.');
  return {
    env: env, spreadsheetId: sheetId,
    clientId: String(p.getProperty('GSV3_OAUTH_CLIENT_ID') || '').trim(),
    qaMode: String(p.getProperty('GSV3_QA_MODE') || '') === '1',
    // r3: hanya bermakna dalam staging; gsv3ParentEnabled_ mengabaikannya dalam production.
    parentPortalQa: env === 'staging' && String(p.getProperty('GSV3_PARENT_PORTAL') || '') === 'qa',
    bootstrapAdmins: String(p.getProperty('GSV3_BOOTSTRAP_ADMINS') || '').split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean)
  };
}

/** Spreadsheet terikat SAHAJA. ID mesti sepadan dengan Script Property (mengesan tampalan ke projek salah). */
function gsv3OpenBoundSpreadsheet_(config) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw GsV3Error('NOT_CONFIGURED', 'Projek V3 mesti terikat pada spreadsheet V3 staging (Extensions > Apps Script).');
  const id = ss.getId();
  if (GSV3_PRODUCTION_DENYLIST.indexOf(id) >= 0) throw GsV3Error('PRODUCTION_LOCK', 'Skrip V3 terikat pada spreadsheet GS26 production. Ditolak.');
  if (id !== config.spreadsheetId) throw GsV3Error('PRODUCTION_LOCK', 'Spreadsheet terikat tidak sepadan dengan GSV3_SPREADSHEET_ID. Ditolak.');
  return ss;
}

function gsv3HexOf_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }

/** Persekitaran sebenar Google: CacheService, UrlFetchApp, Utilities. */
function gsv3GasEnv_(config) {
  const cache = CacheService.getScriptCache();
  return {
    config: config,
    cache: { get: function (k) { return cache.get(k); }, put: function (k, v, t) { cache.put(k, v, t); }, remove: function (k) { cache.remove(k); } },
    randomHex: function (n) {
      // Utilities.getUuid() menggunakan sumber rawak kriptografi pelayan; dicampur melalui SHA-256.
      let out = '';
      while (out.length < n * 2) out += gsv3HexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + out));
      return out.slice(0, n * 2);
    },
    sha256Hex: function (s) { return gsv3HexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); },
    sha256B64Url: function (s) {
      return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.US_ASCII)).replace(/=+$/, '');
    },
    /**
     * Pengesahan tandatangan RS256 + tamat tempoh oleh Google sendiri (Apps Script tiada API pengesahan RSA).
     * Endpoint rasmi: https://developers.google.com/identity/sign-in/web/backend-auth (tokeninfo).
     * Tuntutan kemudian disemak semula oleh gsv3VerifyGoogleClaims_.
     */
    verifyIdToken: function (idToken) {
      let res;
      try {
        res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { method: 'get', muteHttpExceptions: true, followRedirects: false });
      } catch (_) { throw GsV3Error('AUTH_UNAVAILABLE', 'Pengesahan Google tidak dapat dihubungi. Cuba lagi sebentar.'); }
      const code = res.getResponseCode();
      if (code >= 500) throw GsV3Error('AUTH_UNAVAILABLE', 'Pengesahan Google tidak dapat dihubungi. Cuba lagi sebentar.');
      if (code !== 200) throw GsV3Error('AUTH', 'Google menolak token log masuk. Cuba sekali lagi.');
      try { return JSON.parse(res.getContentText()); } catch (_) { throw GsV3Error('AUTH', 'Jawapan pengesahan Google tidak sah.'); }
    },
    now: function () { return Date.now(); },
    // r3: penggunaan nonce sekali guna di bawah LockService (CacheService get/remove tidak atomik).
    lock: gsv3GasLock_()
  };
}

/** r3: storan slip Drive peribadi (drive.file, REST v3). Dicipta hanya apabila portal ibu bapa hidup. */
function gsv3GasSlips_() {
  const props = PropertiesService.getScriptProperties();
  return gsv3DriveStorage_({
    token: function () { return ScriptApp.getOAuthToken(); },
    props: { get: function (k) { return props.getProperty(k); }, set: function (k, v) { props.setProperty(k, v); } },
    http: { fetch: function (url, opts) {
      const o = Object.assign({}, opts);
      if (Array.isArray(o.payload)) o.payload = Utilities.newBlob(o.payload, o.contentType);
      const r = UrlFetchApp.fetch(url, o);
      const code = r.getResponseCode();
      return { code: code, text: /alt=media/.test(url) ? '' : r.getContentText(), bytes: /alt=media/.test(url) && code === 200 ? r.getContent() : null };
    } },
    b64: {
      decode: function (s) { return Utilities.base64Decode(s); },
      encode: function (bytes) { return Utilities.base64Encode(bytes); },
      bytesOf: function (str) { return Utilities.newBlob(str).getBytes(); }
    }
  });
}

/**
 * r4: tulis semula tab DAFTAR V3 (spreadsheet V3 terikat SAHAJA; skop spreadsheets.currentonly).
 * Tab dilindungi "amaran sahaja" supaya AJK tahu ia salinan baca sahaja. Dipanggil di luar kunci perkhidmatan.
 */
function gsv3GasDaftarSink_(rows, updatedAt, sheetName) {
  const ss = gsv3OpenBoundSpreadsheet_(gsv3Config_());
  gsv3AssertNotProductionSheet_(ss);
  const name = sheetName === GSV3_DAFTAR_GS_SHEET ? GSV3_DAFTAR_GS_SHEET : GSV3_DAFTAR_SHEET;
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, name === GSV3_DAFTAR_SHEET ? 0 : 1);
    sh.protect().setDescription('DAFTAR V3: salinan automatik daripada sistem V3. Jangan sunting; perubahan akan ditimpa.').setWarningOnly(true);
  }
  const width = rows[0].length;
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  sh.getRange(1, 1, Math.max(sh.getMaxRows(), rows.length), sh.getMaxColumns()).clearContent();
  const range = sh.getRange(1, 1, rows.length, width);
  range.setNumberFormat('@');
  range.setValues(rows);
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#ece8ff');
  sh.setFrozenRows(1);
  sh.getRange(1, 1).setNote('Dikemas kini automatik: ' + updatedAt + '. Sumber: jadual V3_*. Jangan sunting tab ini.');
}
/** r4: HTML -> PDF dalam GAS (tiada Drive, tiada e-mel). */
/** r5: bait PDF (0–255) -> base64. */
function gsv3GasPdfBytes_(bytes, name) {
  const signed = bytes.map(function (b) { return b > 127 ? b - 256 : b; });
  return { name: name, base64: Utilities.base64Encode(signed) };
}
/**
 * r5: latar templat dokumen (JPEG) disimpan PERIBADI dalam Drive pemilik melalui Drive REST + drive.file
 * (fail dicipta oleh skrip ini sahaja). ID + metadata dalam Script Properties GSV3_DOC_TPL_<KIND>. Dicache 6 jam (berpecah, had 100 KB/kunci).
 */
function gsv3GasDocAssets_() {
  const props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  const auth = function () { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; };
  const keyOf = function (kind) { return 'GSV3_DOC_TPL_' + kind; };
  const metaOf = function (kind) { try { return JSON.parse(props.getProperty(keyOf(kind)) || 'null'); } catch (_) { return null; } };
  const unsigned = function (arr) { const out = new Array(arr.length); for (let i = 0; i < arr.length; i++) out[i] = arr[i] & 255; return out; };
  return {
    decode: function (b64) { return unsigned(Utilities.base64Decode(b64)); },
    meta: function (kind) { const m = metaOf(kind); return m ? { w: m.w, h: m.h, bytes: m.bytes, at: m.at, by: m.by } : null; },
    put: function (kind, b64, info) {
      const boundary = 'gsv3' + Utilities.getUuid().replace(/-/g, '');
      const meta = { name: 'GS V3 templat ' + kind + '.jpg', mimeType: 'image/jpeg', appProperties: { gsv3: 'doc-template', kind: kind } };
      const head = Utilities.newBlob('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: image/jpeg\r\n\r\n').getBytes();
      const tail = Utilities.newBlob('\r\n--' + boundary + '--').getBytes();
      const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'post', muteHttpExceptions: true,
        contentType: 'multipart/related; boundary=' + boundary, payload: head.concat(Utilities.base64Decode(b64), tail), headers: auth() });
      if (r.getResponseCode() >= 300) throw GsV3Error('STORAGE_FORBIDDEN', 'Templat tidak dapat disimpan dalam Drive (' + r.getResponseCode() + ').');
      const id = JSON.parse(r.getContentText()).id, old = metaOf(kind);
      props.setProperty(keyOf(kind), JSON.stringify(Object.assign({ fileId: id }, info)));
      if (old && old.fileId) {
        try { UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(old.fileId), { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ trashed: true }), headers: auth(), muteHttpExceptions: true }); } catch (_) {}
      }
      return { w: info.w, h: info.h, bytes: info.bytes, at: info.at, by: info.by };
    },
    get: function (kind) {
      const m = metaOf(kind);
      if (!m || !m.fileId) return null;
      const base = 'GSV3TPL_' + m.fileId + '_', n = Number(cache.get(base + 'n') || 0);
      if (n) {
        const keys = []; for (let i = 0; i < n; i++) keys.push(base + i);
        const got = cache.getAll(keys);
        if (keys.every(function (k) { return got[k]; })) return unsigned(Utilities.base64Decode(keys.map(function (k) { return got[k]; }).join('')));
      }
      const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(m.fileId) + '?alt=media', { headers: auth(), muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) return null;
      const bytes = r.getContent(), b64 = Utilities.base64Encode(bytes), parts = {}, size = 90000;
      let i = 0; for (let p = 0; p < b64.length; p += size, i++) parts[base + i] = b64.slice(p, p + size);
      try { cache.putAll(parts, 21600); cache.put(base + 'n', String(i), 21600); } catch (_) {}
      return unsigned(bytes);
    }
  };
}
function gsv3GasPdf_(html, name) {
  const blob = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf').setName(name);
  return { name: name, base64: Utilities.base64Encode(blob.getBytes()) };
}
/**
 * r4: jenama dokumen. Logo/tandatangan diambil dari URL HTTPS dalam Script Properties (atau logo laman), dicache 6 jam.
 * GSV3_DOC_LOGO_URL, GSV3_DOC_SIGNATURE_URL, GSV3_DOC_SIGNER_NAME, GSV3_DOC_SIGNER_TITLE (semua pilihan).
 */
function gsv3GasBrand_() {
  const props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache();
  const fetchImg = function (url, key) {
    if (!/^https:\/\/[^\s]+\.(png|jpe?g)(\?[^\s]*)?$/i.test(String(url || ''))) return '';
    const hit = cache.get(key + url.length);
    if (hit) return hit;
    try {
      const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
      if (r.getResponseCode() !== 200) return '';
      const bytes = r.getContent();
      if (bytes.length > 70000) return '';
      const mime = /\.png/i.test(url) ? 'image/png' : 'image/jpeg';
      const uri = 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes);
      cache.put(key + url.length, uri, 21600);
      return uri;
    } catch (_) { return ''; }
  };
  return {
    logo: fetchImg(props.getProperty('GSV3_DOC_LOGO_URL') || 'https://shafielegacy.github.io/generasisunnah/sl-logo.png', 'DOCLOGO'),
    signature: fetchImg(props.getProperty('GSV3_DOC_SIGNATURE_URL'), 'DOCSIG'),
    signerName: String(props.getProperty('GSV3_DOC_SIGNER_NAME') || '').slice(0, 80),
    signerTitle: String(props.getProperty('GSV3_DOC_SIGNER_TITLE') || '').slice(0, 80)
  };
}
/** r4: jalankan dari editor untuk mencipta/menyegarkan tab DAFTAR V3 serta-merta. */
function gsv3DaftarSyncNow() {
  const deps = gsv3GasDeps_();
  const rows = gsv3DaftarRows_(deps.store), at = gsv3FormatMyt_(Date.now());
  gsv3GasDaftarSink_(gsv3DaftarGsRows_(deps.store), at, GSV3_DAFTAR_GS_SHEET); // r6: tab lajur asal Daftar GS
  gsv3GasDaftarSink_(rows, at);
  return 'DAFTAR V3 + DAFTAR GS (V3) dikemas kini: ' + (rows.length - 1) + ' rekod.';
}

function gsv3GasLock_() {
  return { withLock: function (fn) {
    const lock = LockService.getScriptLock();
    // Tunggu maksimum 10 s; jika gagal, TIADA tulisan berlaku dan klien diberitahu dengan pasti (bukan uncertain).
    if (!lock.tryLock(10000)) throw GsV3Error('BUSY', 'Sistem sedang sibuk. Cuba lagi sebentar. Tiada perubahan dibuat.');
    try { return fn(); } finally { lock.releaseLock(); }
  } };
}

/**
 * r7: penghantar e-mel sijil. DIMATIKAN secara lalai. Hidup HANYA jika Script Property GSV3_CERT_EMAIL = 'on'
 * dan manifest ada skop https://www.googleapis.com/auth/script.send_mail (pemilik lulus sekali). Hantar sebagai akaun pemilik.
 */
function gsv3GasMailer_() {
  if (String(PropertiesService.getScriptProperties().getProperty('GSV3_CERT_EMAIL') || '') !== 'on') return null;
  return {
    remaining: function () { return MailApp.getRemainingDailyQuota(); },
    send: function (m) {
      MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.body, name: 'Generasi Sunnah (Syafie Legacy)', noReply: false,
        attachments: [Utilities.newBlob(Utilities.base64Decode(m.base64), 'application/pdf', m.fileName)] });
    }
  };
}

function gsv3GasDeps_() {
  const config = gsv3Config_();
  return {
    env: gsv3GasEnv_(config),
    store: gsv3SheetStore_(gsv3OpenBoundSpreadsheet_(config)),
    lock: gsv3GasLock_(),
    now: function () { return Date.now(); },
    sha256Hex: function (s) { return gsv3HexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); },
    qaMode: config.qaMode,
    slips: gsv3ParentEnabled_(config) ? gsv3GasSlips_() : null,
    daftarSink: gsv3GasDaftarSink_,
    pdf: gsv3GasPdf_,
    pdfBytes: gsv3GasPdfBytes_,
    docAssets: gsv3GasDocAssets_(),
    brand: gsv3GasBrand_,
    mailer: gsv3GasMailer_(),
    newId: function (prefix) { return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20).toUpperCase(); },
    logError: function (e) { console.error('GSV3 ' + (e && e.stack || e)); }
  };
}

function doPost(e) {
  const out = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    const raw = e && e.postData && String(e.postData.contents || '');
    // r3: had 16 KB kekal untuk semua tindakan; hanya tindakan slip (GSV3_BIG_ACTIONS) dibenarkan sehingga ~7 MB.
    if (!raw || raw.length > GSV3_BIG_BODY) return out({ ok: false, code: 'VALIDATION', error: 'Permintaan tidak sah.' });
    if (raw.length > 16384 && !/^\{"action":"v3\.(regSubmit|slipReupload|assistSubmit|docAssetSet)"/.test(raw)) return out({ ok: false, code: 'VALIDATION', error: 'Permintaan terlalu besar.' });
    let input;
    try { input = JSON.parse(raw); } catch (_) { return out({ ok: false, code: 'VALIDATION', error: 'JSON tidak sah.' }); }
    if (input && typeof input === 'object' && !Array.isArray(input)) input.bodyLength = raw.length;
    return out(gsv3HandleRpc_(input, gsv3GasDeps_()));
  } catch (err) {
    if (gsv3IsError_(err)) return out({ ok: false, code: err.gsv3Code, error: String(err.message).slice(0, 240) });
    console.error('GSV3 doPost ' + (err && err.stack || err));
    return out({ ok: false, code: 'INTERNAL', error: 'Ralat sistem.' });
  }
}

function doGet() {
  let status;
  try { const c = gsv3Config_(); status = { ok: true, service: 'gsv3', env: c.env, schema: GSV3_SCHEMA_VERSION, googleConfigured: /\.apps\.googleusercontent\.com$/.test(c.clientId), parentPortal: gsv3ParentEnabled_(c), parentPortalProduction: GSV3_FEATURES.parentPortal, qaMode: c.qaMode }; }
  catch (e) { status = { ok: false, service: 'gsv3', error: e.message }; }
  return ContentService.createTextOutput(JSON.stringify(status)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Jalankan SEKALI dari editor projek V3 staging. Mencipta tab V3_* dalam spreadsheet staging kosong
 * dan menyemai rekod LEGACY GS26 baca-sahaja. Enggan berjalan pada spreadsheet GS26.
 */
function gsv3SetupStaging() {
  const config = gsv3Config_();
  const ss = gsv3OpenBoundSpreadsheet_(config);
  gsv3AssertNotProductionSheet_(ss);
  const created = [];
  Object.keys(GSV3_TABLES).forEach(function (t) {
    const d = GSV3_TABLES[t];
    let sh = ss.getSheetByName(d.sheet);
    if (!sh) {
      sh = ss.insertSheet(d.sheet);
      sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), d.columns.length).setNumberFormat('@');
      sh.getRange(1, 1, 1, d.columns.length).setValues([d.columns]).setFontWeight('bold');
      sh.setFrozenRows(1);
      created.push(d.sheet);
    }
  });
  const store = gsv3SheetStore_(ss);
  gsv3LegacyBatchRecords_().forEach(function (b) { if (!store.get('BATCHES', b.batchId)) store.insert('BATCHES', b); });
  gsv3LegacySessionRecords_().forEach(function (s) { if (!store.get('ATTENDANCE_SESSIONS', s.sessionId)) store.insert('ATTENDANCE_SESSIONS', s); });
  if (!store.getMeta('BATCH_SEQ_2026')) store.setMeta('BATCH_SEQ_2026', 2); // GS2026-B01/B02 = GS26 legasi
  if (!store.getMeta('SCHEMA_VERSION')) store.setMeta('SCHEMA_VERSION', GSV3_SCHEMA_VERSION);
  return 'V3 staging sedia. Tab baharu: ' + (created.join(', ') || 'tiada') + '. Tiada data GS26 disentuh.';
}

/**
 * r3: MIGRASI SKEMA (jalankan SEKALI dari editor selepas menampal bundle r3, SEBELUM deploy versi baharu).
 * Hanya MENAMBAH lajur baharu di hujung header dan mencipta tab baharu (V3_OPERATIONS). Tidak memadam, menyusun
 * semula atau menulis data sedia ada. Gagal tertutup jika header sedia ada bukan awalan tepat skema r3.
 * Serasi ke belakang: kod r2 hanya membaca lajur awal, jadi rollback ke versi deployment lama selamat.
 */
/** r4 (6 Dis 2026): migrasi yang sama (tambah lajur REGISTRATIONS.assistedBy). Selamat dijalankan berulang kali. */
function gsv3MigrateSchemaR4() { return gsv3MigrateSchemaR3(); }
function gsv3MigrateSchemaR3() {
  const config = gsv3Config_();
  const ss = gsv3OpenBoundSpreadsheet_(config);
  gsv3AssertNotProductionSheet_(ss);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sistem sibuk; cuba lagi.');
  try { return gsv3MigrateSpreadsheet_(ss); } finally { lock.releaseLock(); }
}
function gsv3MigrateSpreadsheet_(ss) {
  const report = [];
  Object.keys(GSV3_TABLES).forEach(function (t) {
    const d = GSV3_TABLES[t];
    let sh = ss.getSheetByName(d.sheet);
    if (!sh) {
      sh = ss.insertSheet(d.sheet);
      sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), d.columns.length).setNumberFormat('@');
      sh.getRange(1, 1, 1, d.columns.length).setValues([d.columns]).setFontWeight('bold');
      sh.setFrozenRows(1);
      report.push(d.sheet + ': tab baharu');
      return;
    }
    const width = Math.max(sh.getLastColumn(), 1);
    const head = sh.getRange(1, 1, 1, width).getValues()[0].map(String).filter(function (h, i, a) { return h !== '' || a.slice(i).some(function (x) { return x !== ''; }); });
    for (let i = 0; i < head.length; i++) {
      if (head[i] !== d.columns[i]) throw new Error('Header ' + d.sheet + ' lajur ' + (i + 1) + ' = "' + head[i] + '" tidak sepadan dengan skema r3 ("' + d.columns[i] + '"). Migrasi dihentikan; tiada perubahan pada tab ini.');
    }
    if (head.length < d.columns.length) {
      const add = d.columns.slice(head.length);
      if (sh.getMaxColumns() < d.columns.length) sh.insertColumnsAfter(sh.getMaxColumns(), d.columns.length - sh.getMaxColumns());
      sh.getRange(1, head.length + 1, Math.max(sh.getMaxRows(), 2), add.length).setNumberFormat('@');
      sh.getRange(1, head.length + 1, 1, add.length).setValues([add]).setFontWeight('bold');
      report.push(d.sheet + ': +' + add.join(','));
    }
  });
  const store = gsv3SheetStore_(ss);
  store.setMeta('SCHEMA_VERSION', GSV3_SCHEMA_VERSION);
  return 'Migrasi r3 selesai. ' + (report.join(' | ') || 'Tiada perubahan diperlukan.');
}
