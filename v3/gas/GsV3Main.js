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
 * Jika GSV3_OAUTH_CLIENT_SECRET wujud daripada versi r1, ia diabaikan dan boleh dipadam.
 */
function gsv3Config_() {
  const p = PropertiesService.getScriptProperties();
  const env = String(p.getProperty('GSV3_ENV') || '');
  if (env !== 'staging') throw GsV3Error('NOT_CONFIGURED', 'GSV3_ENV mesti "staging" dalam fasa pembangunan ini.');
  const sheetId = String(p.getProperty('GSV3_SPREADSHEET_ID') || '');
  if (!/^[A-Za-z0-9_-]{25,}$/.test(sheetId)) throw GsV3Error('NOT_CONFIGURED', 'GSV3_SPREADSHEET_ID belum ditetapkan.');
  if (GSV3_PRODUCTION_DENYLIST.indexOf(sheetId) >= 0) throw GsV3Error('PRODUCTION_LOCK', 'GSV3_SPREADSHEET_ID menunjuk ke spreadsheet GS26 production. Ditolak.');
  return {
    env: env, spreadsheetId: sheetId,
    clientId: String(p.getProperty('GSV3_OAUTH_CLIENT_ID') || '').trim(),
    qaMode: String(p.getProperty('GSV3_QA_MODE') || '') === '1',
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
    now: function () { return Date.now(); }
  };
}

function gsv3GasLock_() {
  return { withLock: function (fn) {
    const lock = LockService.getScriptLock();
    // Tunggu maksimum 10 s; jika gagal, TIADA tulisan berlaku dan klien diberitahu dengan pasti (bukan uncertain).
    if (!lock.tryLock(10000)) throw GsV3Error('BUSY', 'Sistem sedang sibuk. Cuba lagi sebentar. Tiada perubahan dibuat.');
    try { return fn(); } finally { lock.releaseLock(); }
  } };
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
    newId: function (prefix) { return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20).toUpperCase(); },
    logError: function (e) { console.error('GSV3 ' + (e && e.stack || e)); }
  };
}

function doPost(e) {
  const out = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    const raw = e && e.postData && String(e.postData.contents || '');
    if (!raw || raw.length > 16384) return out({ ok: false, code: 'VALIDATION', error: 'Permintaan tidak sah.' });
    let input;
    try { input = JSON.parse(raw); } catch (_) { return out({ ok: false, code: 'VALIDATION', error: 'JSON tidak sah.' }); }
    return out(gsv3HandleRpc_(input, gsv3GasDeps_()));
  } catch (err) {
    if (gsv3IsError_(err)) return out({ ok: false, code: err.gsv3Code, error: String(err.message).slice(0, 240) });
    console.error('GSV3 doPost ' + (err && err.stack || err));
    return out({ ok: false, code: 'INTERNAL', error: 'Ralat sistem.' });
  }
}

function doGet() {
  let status;
  try { const c = gsv3Config_(); status = { ok: true, service: 'gsv3-staging', env: c.env, schema: GSV3_SCHEMA_VERSION, googleConfigured: /\.apps\.googleusercontent\.com$/.test(c.clientId), parentPortal: GSV3_FEATURES.parentPortal, qaMode: c.qaMode }; }
  catch (e) { status = { ok: false, service: 'gsv3-staging', error: e.message }; }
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
