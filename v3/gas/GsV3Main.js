/**
 * Generasi Sunnah V3 — Titik masuk web app STAGING.
 *
 * AMARAN: fail ini untuk projek Apps Script V3 STAGING yang BAHARU dan berasingan sahaja.
 * JANGAN tampal ke projek GAS GS26 "GenerasiSunnah" (deployment "GS26 V7 PRODUCTION"),
 * kerana doGet/doPost di sini akan bertembung dengan gas/Code.gs production.
 *
 * Script Properties yang diperlukan (tiada nilai dikodkan keras):
 *   GSV3_ENV                 'staging' (wajib; nilai lain ditolak dalam fasa ini)
 *   GSV3_SPREADSHEET_ID      ID spreadsheet V3 staging (BUKAN spreadsheet GS26)
 *   GSV3_OAUTH_CLIENT_ID     OAuth Web client ID khusus V3 (bukan klien UPKK)
 *   GSV3_OAUTH_CLIENT_SECRET rahsia klien tersebut (hanya dalam Script Properties)
 *   GSV3_BOOTSTRAP_ADMINS    e-mel ADMIN awal, dipisah koma (pilihan; selebihnya melalui V3_ROLE_GRANTS)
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
    clientId: String(p.getProperty('GSV3_OAUTH_CLIENT_ID') || ''),
    clientSecret: String(p.getProperty('GSV3_OAUTH_CLIENT_SECRET') || ''),
    bootstrapAdmins: String(p.getProperty('GSV3_BOOTSTRAP_ADMINS') || '').split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean)
  };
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
    decodeJwtPayload: function (jwt) {
      const parts = String(jwt).split('.');
      if (parts.length !== 3) throw GsV3Error('AUTH', 'Token Google tidak sah.');
      return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[1])).getDataAsString('UTF-8'));
    },
    exchangeCode: function (code, c) {
      // GIS popup code flow: redirect_uri mesti 'postmessage'.
      const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
        method: 'post', muteHttpExceptions: true,
        payload: { code: code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: 'postmessage', grant_type: 'authorization_code' }
      });
      if (res.getResponseCode() !== 200) throw GsV3Error('AUTH', 'Google menolak kod log masuk. Cuba sekali lagi.');
      return JSON.parse(res.getContentText());
    },
    now: function () { return Date.now(); }
  };
}

function gsv3GasLock_() {
  return { withLock: function (fn) {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) throw GsV3Error('BUSY', 'Sistem sedang sibuk. Cuba lagi sebentar.');
    try { return fn(); } finally { lock.releaseLock(); }
  } };
}

function gsv3GasDeps_() {
  const config = gsv3Config_();
  return {
    env: gsv3GasEnv_(config),
    store: gsv3SheetStore_(SpreadsheetApp.openById(config.spreadsheetId)),
    lock: gsv3GasLock_(),
    now: function () { return Date.now(); },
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
    if (gsv3IsError_(err)) return out({ ok: false, code: err.gsv3Code, error: err.message });
    console.error('GSV3 doPost ' + (err && err.stack || err));
    return out({ ok: false, code: 'INTERNAL', error: 'Ralat sistem.' });
  }
}

function doGet() {
  let status;
  try { const c = gsv3Config_(); status = { ok: true, service: 'gsv3-staging', env: c.env, schema: GSV3_SCHEMA_VERSION, google: !!c.clientId }; }
  catch (e) { status = { ok: false, service: 'gsv3-staging', error: e.message }; }
  return ContentService.createTextOutput(JSON.stringify(status)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Jalankan SEKALI dari editor projek V3 staging. Mencipta tab V3_* dalam spreadsheet staging kosong
 * dan menyemai rekod LEGACY GS26 baca-sahaja. Enggan berjalan pada spreadsheet GS26.
 */
function gsv3SetupStaging() {
  const config = gsv3Config_();
  const ss = SpreadsheetApp.openById(config.spreadsheetId);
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
