'use strict';
// Pengerasan r2 (FINAL GO 29 Nov 2026): medan penerangan, audit write-ahead berantai hash, kegagalan tulisan
// di setiap langkah, cubaan semula idempoten, LockService tamat masa, dan titik masuk GAS (doPost) penuh di atas
// spreadsheet + CacheService + LockService + UrlFetchApp(tokeninfo) TIRUAN. Tiada rangkaian, tiada Google sebenar.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const { loadV3, makeCtx, test, done, throwsCode, ROOT, sha256Hex } = require('./_load.js');
const g = loadV3();
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const base = over => Object.assign({ name: 'Batch Ujian', programmeYear: 2027, programmeType: 'DAY_PROGRAMME', startAt: '2027-03-06T08:00', endAt: '2027-03-06T17:00',
  registrationOpensAt: '2027-01-11T09:00', registrationClosesAt: '2027-03-01T09:00', quota: 10, feeMyr: '50' }, over || {});

/* ---------- Penerangan batch ---------- */
test('penerangan: pilihan, berbilang baris dikekalkan, CRLF dinormalkan, had 1000, aksara kawalan ditolak', () => {
  const ctx = makeCtx(g);
  const b = g.gsv3SvcCreateBatch_(ctx, base({ description: '  Baris satu \r\nBaris   dua\r\n\r\n\r\n\r\n\r\nBaris tiga  ' }), 'req-desc-00000001');
  assert.equal(b.description, 'Baris satu\nBaris dua\n\n\nBaris tiga');
  assert.equal(g.gsv3SvcCreateBatch_(ctx, base(), 'req-desc-00000002').description, '', 'tanpa penerangan = kosong');
  const e1 = throwsCode(() => g.gsv3SvcCreateBatch_(ctx, base({ description: 'x'.repeat(1001) }), 'req-desc-00000003'), 'VALIDATION');
  assert.ok(e1.gsv3Fields.description);
  throwsCode(() => g.gsv3SvcCreateBatch_(ctx, base({ description: 'a\u0007b' }), 'req-desc-00000004'), 'VALIDATION');
  throwsCode(() => g.gsv3SvcCreateBatch_(ctx, base({ description: 12 }), 'req-desc-00000005'), 'VALIDATION');
  assert.equal(g.gsv3SvcCreateBatch_(ctx, base({ description: 'x'.repeat(1000) }), 'req-desc-00000006').description.length, 1000);
});
test('penerangan: kemaskini direkod dalam audit, bukan sensitif, dan tersedia pada senarai + bacaan', () => {
  const ctx = makeCtx(g);
  const b = g.gsv3SvcCreateBatch_(ctx, base(), 'req-desc-00000010');
  const u = g.gsv3SvcUpdateBatch_(ctx, b.batchId, { description: 'Penerangan baharu' }, 1, '');
  assert.equal(u.description, 'Penerangan baharu'); assert.equal(u.version, 2); assert.deepEqual([...u.changed], ['description']);
  assert.equal(g.gsv3SvcListBatches_(ctx).find(x => x.batchId === b.batchId).description, 'Penerangan baharu');
  const last = ctx.store.list('AUDIT_LOG').pop();
  assert.equal(last.action, 'BATCH_UPDATE'); assert.match(last.afterJson, /Penerangan baharu/);
});

/* ---------- Rantaian audit ---------- */
test('audit berantai hash: setiap mutasi menambah satu baris; rantaian sah; seq berturutan', () => {
  const ctx = makeCtx(g);
  const b = g.gsv3SvcCreateBatch_(ctx, base(), 'req-chain-0000001');
  g.gsv3SvcUpdateBatch_(ctx, b.batchId, { quota: 12 }, 1, '');
  g.gsv3SvcSetStatus_(ctx, b.batchId, 'OPEN', 2, b.batchId);
  const rows = ctx.store.list('AUDIT_LOG');
  assert.deepEqual(rows.map(r => Number(r.seq)), [1, 2, 3]);
  assert.equal(rows[0].prevHash, 'GSV3-AUDIT-GENESIS'); assert.equal(rows[1].prevHash, rows[0].hash);
  const v = g.gsv3VerifyAuditChain_(rows, sha256Hex);
  assert.equal(v.ok, true); assert.equal(v.count, 3);
});
test('audit: suntingan kandungan, padam baris, sisip baris dan susun semula dikesan', () => {
  const ctx = makeCtx(g);
  const b = g.gsv3SvcCreateBatch_(ctx, base(), 'req-chain-0000002');
  for (let q = 11; q <= 14; q++) g.gsv3SvcUpdateBatch_(ctx, b.batchId, { quota: q }, q - 10, '');
  const rows = ctx.store.list('AUDIT_LOG');
  const edited = rows.map(r => Object.assign({}, r)); edited[2].actorEmail = 'orang.lain@contoh.test';
  assert.equal(g.gsv3VerifyAuditChain_(edited, sha256Hex).ok, false);
  assert.equal(g.gsv3VerifyAuditChain_(rows.filter((_, i) => i !== 1), sha256Hex).ok, false, 'baris dipadam');
  const forged = Object.assign({}, rows[4], { auditId: 'AUD-PALSU', seq: 6, prevHash: rows[4].hash, hash: 'f'.repeat(64) });
  assert.equal(g.gsv3VerifyAuditChain_(rows.concat([forged]), sha256Hex).ok, false, 'baris palsu tanpa hash sah');
  const swapped = rows.map(r => Object.assign({}, r)); [swapped[1].seq, swapped[2].seq] = [swapped[2].seq, swapped[1].seq];
  assert.equal(g.gsv3VerifyAuditChain_(swapped, sha256Hex).ok, false, 'susunan ditukar');
  assert.equal(g.gsv3VerifyAuditChain_(rows, sha256Hex).ok, true);
});
test('audit: tanpa fungsi hash -> INTEGRITY dan TIADA tulisan data', () => {
  const ctx = makeCtx(g); delete ctx.sha256Hex;
  throwsCode(() => g.gsv3SvcCreateBatch_(ctx, base(), 'req-chain-0000003'), 'INTEGRITY');
  assert.equal(ctx.store.list('BATCHES').length, 0);
});

/* ---------- Kegagalan tulisan di setiap langkah ---------- */
/** Bungkus stor: tulisan ke-N (insert/update/setMeta) melontar ralat Sheets. */
function failingStore(failAt) {
  const s = g.gsv3MemoryStore_(); let n = 0;
  const wrap = name => { const f = s[name]; s[name] = (...a) => { n++; if (n === failAt) throw new Error('Service Spreadsheets timed out'); return f(...a); }; };
  ['insert', 'update', 'setMeta'].forEach(wrap);
  return s;
}
test('cipta: kegagalan pada SETIAP langkah tulisan -> tiada pendua, tiada ID dikitar, cubaan semula requestId sama berjaya', () => {
  // Langkah cipta: 1 setMeta(kaunter) 2 setMeta(penanda permintaan) 3 insert(audit) 4 insert(batch) [+5 audit FAILED jika 4 gagal]
  for (let failAt = 1; failAt <= 4; failAt++) {
    const store = failingStore(failAt);
    const ctx = makeCtx(g, { store });
    let threw = false;
    try { g.gsv3SvcCreateBatch_(ctx, base(), 'req-fail-00000001'); } catch (_) { threw = true; }
    assert.ok(threw, 'langkah ' + failAt + ' sepatutnya gagal');
    const retry = g.gsv3SvcCreateBatch_(ctx, base(), 'req-fail-00000001');
    const all = store.list('BATCHES');
    assert.equal(all.length, 1, 'langkah ' + failAt + ': tepat satu batch');
    assert.equal(retry.batchId, all[0].batchId);
    // Langkah 2 gagal selepas kaunter disimpan: B01 "terbakar" (jurang dibenarkan, tidak dikitar semula); selainnya B01 digunakan.
    const expectId = failAt === 2 ? 'GS2027-B02' : 'GS2027-B01';
    assert.equal(retry.batchId, expectId, 'langkah ' + failAt);
    const again = g.gsv3SvcCreateBatch_(ctx, base(), 'req-fail-00000001');
    assert.equal(again.duplicate, true);
    const next = g.gsv3SvcCreateBatch_(ctx, base(), 'req-fail-00000002');
    assert.equal(next.batchId, failAt === 2 ? 'GS2027-B03' : 'GS2027-B02', 'langkah ' + failAt + ': ID seterusnya tidak berlanggar');
    // Setiap batch yang wujud mempunyai audit BATCH_CREATE (write-ahead)
    for (const b of store.list('BATCHES')) assert.ok(store.list('AUDIT_LOG').some(a => a.action === 'BATCH_CREATE' && a.entityId === b.batchId));
    assert.equal(g.gsv3VerifyAuditChain_(store.list('AUDIT_LOG'), sha256Hex).ok, true, 'rantaian kekal sah selepas kegagalan');
  }
});
test('kemaskini/status/padam: tulisan data gagal -> WRITE_FAILED uncertain, audit *_FAILED, data tidak berubah', () => {
  const store = g.gsv3MemoryStore_();
  const ctx = makeCtx(g, { store });
  const b = g.gsv3SvcCreateBatch_(ctx, base(), 'req-fail-00000010');
  const realUpdate = store.update;
  store.update = () => { throw new Error('Service Spreadsheets failed'); };
  const e1 = throwsCode(() => g.gsv3SvcUpdateBatch_(ctx, b.batchId, { quota: 20 }, 1, ''), 'WRITE_FAILED');
  assert.equal(e1.gsv3Uncertain, true);
  throwsCode(() => g.gsv3SvcSetStatus_(ctx, b.batchId, 'OPEN', 1, b.batchId), 'WRITE_FAILED');
  throwsCode(() => g.gsv3SvcDeleteBatch_(ctx, b.batchId, 1, b.batchId), 'WRITE_FAILED');
  store.update = realUpdate;
  const cur = store.get('BATCHES', b.batchId);
  assert.equal(cur.version, 1); assert.equal(Number(cur.quota), 10); assert.equal(cur.status, 'DRAFT'); assert.equal(cur.deletedAt, '');
  const actions = store.list('AUDIT_LOG').map(a => a.action);
  assert.deepEqual(actions, ['BATCH_CREATE', 'BATCH_UPDATE', 'BATCH_UPDATE_FAILED', 'BATCH_STATUS', 'BATCH_STATUS_FAILED', 'BATCH_DELETE', 'BATCH_DELETE_FAILED']);
  assert.equal(g.gsv3VerifyAuditChain_(store.list('AUDIT_LOG'), sha256Hex).ok, true);
  // selepas pulih, operasi sama berjaya dengan versi asal (tiada keadaan separa)
  assert.equal(g.gsv3SvcUpdateBatch_(ctx, b.batchId, { quota: 20 }, 1, '').version, 2);
});
test('RPC: WRITE_FAILED dipulangkan dengan uncertain:true dan mesej tanpa butiran dalaman', () => {
  const store = g.gsv3MemoryStore_();
  const ctx = makeCtx(g, { store });
  const b = g.gsv3SvcCreateBatch_(ctx, base(), 'req-fail-00000020');
  const actor = { email: 'admin@contoh.test', role: 'ADMIN', sub: '100000000000000000001' };
  const env = { config: { clientId: '1-x.apps.googleusercontent.com' }, sha256Hex, now: ctx.now, cache: { get: () => JSON.stringify({ email: actor.email, sub: actor.sub, role: 'ADMIN', csrf: sha256Hex('a'.repeat(32)), abs: ctx.now() + 1e6 }), put() {}, remove() {} } };
  store.insert('ROLE_GRANTS', { grantId: 'G1', email: actor.email, googleSub: actor.sub, role: 'ADMIN', status: 'ACTIVE' });
  store.update = () => { throw new Error('Service Spreadsheets failed: ID dalaman 1AbC'); };
  const r = g.gsv3HandleRpc_({ action: 'v3.batchUpdate', args: ['e'.repeat(64), 'a'.repeat(32), b.batchId, { quota: 30 }, 1, ''] },
    { env, store, lock: ctx.lock, now: ctx.now, newId: ctx.newId, sha256Hex });
  assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.code, 'WRITE_FAILED', JSON.stringify(r)); assert.equal(r.uncertain, true); assert(!/1AbC|Spreadsheets/.test(r.error));
});

/* ---------- LockService ---------- */
function gasMain(over) {
  const cache = new Map();
  const lockState = { tries: [], released: 0, grant: true };
  const c = loadV3(Object.assign({
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    CacheService: { getScriptCache: () => ({ get: k => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ tryLock: ms => { lockState.tries.push(ms); return lockState.grant; }, releaseLock: () => { lockState.released++; } }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_, s) => Array.from(crypto.createHash('sha256').update(String(s)).digest()).map(b => (b > 127 ? b - 256 : b)), // GAS: bait bertanda
      base64EncodeWebSafe: bytes => Buffer.from(bytes.map(b => b & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      DigestAlgorithm: { SHA_256: 'sha' }, Charset: { UTF_8: 'utf8', US_ASCII: 'ascii' }
    },
    UrlFetchApp: { fetch: () => { throw new Error('RANGKAIAN DILARANG'); } },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } }
  }, over || {}));
  vm.runInContext(read('v3/gas/GsV3Main.js'), c);
  c.lockState = lockState; c.cacheMap = cache;
  return c;
}
test('LockService: tryLock gagal (tamat masa 10 s) -> BUSY tanpa sebarang tulisan; kunci dilepaskan walaupun ralat', () => {
  const c = gasMain();
  const lock = c.gsv3GasLock_();
  c.lockState.grant = false;
  let ran = false;
  throwsCode(() => lock.withLock(() => { ran = true; }), 'BUSY');
  assert.equal(ran, false); assert.deepEqual(c.lockState.tries, [10000]); assert.equal(c.lockState.released, 0);
  c.lockState.grant = true;
  assert.throws(() => lock.withLock(() => { throw new Error('tulisan gagal'); }), /tulisan gagal/);
  assert.equal(c.lockState.released, 1, 'releaseLock dalam finally');
  // BUSY daripada servis: tiada tulisan dan bukan uncertain
  const store = g.gsv3MemoryStore_(); const ctx = makeCtx(g, { store }); ctx.lock = lock; c.lockState.grant = false;
  const before = store.writes;
  throwsCode(() => g.gsv3SvcCreateBatch_(ctx, base(), 'req-lock-00000001'), 'BUSY');
  assert.equal(store.writes, before);
});
test('GAS env: sha256 (bait bertanda GAS) dan base64url sepadan dengan pelayar/Node', () => {
  const c = gasMain();
  const env = c.gsv3GasEnv_({ clientId: '1-x.apps.googleusercontent.com' });
  assert.equal(env.sha256Hex('abc'), sha256Hex('abc'));
  const b64 = crypto.createHash('sha256').update('pengikat-tab').digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(env.sha256B64Url('pengikat-tab'), b64);
  assert.match(env.randomHex(32), /^[a-f0-9]{64}$/);
});
test('GAS env: verifyIdToken memanggil tokeninfo Google sahaja; 4xx -> AUTH, 5xx/rangkaian -> AUTH_UNAVAILABLE', () => {
  const calls = [];
  let reply = { code: 200, body: '{"aud":"x"}' };
  const c = gasMain({ UrlFetchApp: { fetch: (url, o) => { calls.push([url, o]); if (reply === 'throw') throw new Error('DNS'); return { getResponseCode: () => reply.code, getContentText: () => reply.body }; } } });
  const env = c.gsv3GasEnv_({ clientId: '1-x.apps.googleusercontent.com' });
  assert.equal(env.verifyIdToken('a.b.c').aud, 'x');
  assert.match(calls[0][0], /^https:\/\/oauth2\.googleapis\.com\/tokeninfo\?id_token=a\.b\.c$/);
  assert.equal(calls[0][1].followRedirects, false);
  reply = { code: 400, body: '{"error":"invalid_token"}' }; throwsCode(() => env.verifyIdToken('a.b.c'), 'AUTH');
  reply = { code: 503, body: '' }; throwsCode(() => env.verifyIdToken('a.b.c'), 'AUTH_UNAVAILABLE');
  reply = 'throw'; throwsCode(() => env.verifyIdToken('a.b.c'), 'AUTH_UNAVAILABLE');
  assert(!/client_secret|clientSecret/.test(read('v3/gas/GsV3Main.js').replace(/GSV3_OAUTH_CLIENT_SECRET[^\n]*\n/g, '')), 'tiada client secret dalam kod');
});

/* ---------- doPost hujung-ke-hujung di atas GAS tiruan ---------- */
function mockSpreadsheet(id) {
  const sheets = {};
  const mk = name => {
    const rows = [];
    const sh = { name, rows, fmt: null,
      getRange(r, c, nr = 1, nc = 1) { return {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? '')),
        setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        setNumberFormat(f) { sh.fmt = f; return this; }, setFontWeight() { return this; } }; },
      appendRow(row) { rows.push(row.slice()); }, getLastRow: () => rows.length, getMaxRows: () => 1000, setFrozenRows() {} };
    sheets[name] = sh; return sh;
  };
  return { getId: () => id, getSheetByName: n => sheets[n] || null, insertSheet: n => mk(n), sheets };
}
test('doPost hujung-ke-hujung: authBegin -> tokeninfo -> authExchange -> batchCreate disimpan dalam Sheets tiruan + audit sah', () => {
  const STAGING = '1StagingOnlyMockSpreadsheetIdForV3Tests000';
  const CLIENT = '123456789012-gsv3stagingabcdefghijklmnop.apps.googleusercontent.com';
  const ss = mockSpreadsheet(STAGING);
  const props = { GSV3_ENV: 'staging', GSV3_SPREADSHEET_ID: STAGING, GSV3_OAUTH_CLIENT_ID: CLIENT, GSV3_BOOTSTRAP_ADMINS: 'pemilik@contoh.test' };
  const issued = new Map();
  const c = gasMain({
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => { throw new Error('openById DILARANG (skop currentonly)'); } },
    UrlFetchApp: { fetch: url => {
      const tok = decodeURIComponent(url.split('id_token=')[1]);
      return issued.has(tok) ? { getResponseCode: () => 200, getContentText: () => JSON.stringify(issued.get(tok)) } : { getResponseCode: () => 400, getContentText: () => '{}' };
    } }
  });
  c.gsv3SetupStaging();
  const post = body => JSON.parse(c.doPost({ postData: { contents: JSON.stringify(body) } }).t);
  const health = JSON.parse(c.doGet().t);
  assert.equal(health.ok, true); assert.equal(health.googleConfigured, true); assert.equal(health.parentPortal, false);
  assert(!JSON.stringify(health).includes(CLIENT), 'health tidak mendedahkan client ID');
  const tab = crypto.randomBytes(32).toString('hex');
  const challenge = crypto.createHash('sha256').update(tab).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const begin = post({ action: 'v3.authBegin', args: [challenge, 'STAFF'] });
  assert.equal(begin.ok, true, JSON.stringify(begin));
  const t = Math.floor(Date.now() / 1000);
  const cred = 'eyJhbGciOiJSUzI1NiJ9.' + Buffer.from('x' + Math.random()).toString('base64url') + '.sig';
  issued.set(cred, { iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub: '108000000000000000001', email: 'pemilik@contoh.test', email_verified: 'true', nonce: begin.data.nonce, iat: String(t), exp: String(t + 3600) });
  const sess = post({ action: 'v3.authExchange', args: [begin.data.nonce, tab, cred] });
  assert.equal(sess.ok, true, JSON.stringify(sess)); assert.equal(sess.data.role, 'ADMIN');
  assert.equal(post({ action: 'v3.authExchange', args: [begin.data.nonce, tab, cred] }).code, 'AUTH', 'main semula ditolak');
  const yr = new Date().getUTCFullYear() + 1;
  const created = post({ action: 'v3.batchCreate', requestId: 'req-e2e-000000001', args: [sess.data.token, sess.data.csrf,
    base({ programmeYear: yr, startAt: yr + '-03-06T08:00', endAt: yr + '-03-06T17:00', registrationOpensAt: yr + '-01-11T09:00', registrationClosesAt: yr + '-03-01T09:00', description: 'E2E' }), 'req-e2e-000000001'] });
  assert.equal(created.ok, true, JSON.stringify(created)); assert.equal(created.data.batchId, 'GS' + yr + '-B01');
  // baca semula daripada "Sheets"
  const rows = ss.sheets.V3_BATCHES.rows; const hdr = rows[0];
  const row = rows.find(r => r[0] === created.data.batchId);
  assert.equal(row[hdr.indexOf('description')], 'E2E'); assert.equal(String(row[hdr.indexOf('status')]), 'DRAFT');
  const verify = post({ action: 'v3.auditVerify', args: [sess.data.token] });
  assert.equal(verify.ok, true); assert.equal(verify.data.ok, true); assert.equal(verify.data.count, 1);
  assert.equal(post({ action: 'v3.publicBatches', args: [] }).code, 'FEATURE_DISABLED');
  assert.equal(c.lockState.released, c.lockState.tries.length, 'setiap kunci dilepaskan');
  assert.equal(JSON.parse(c.doPost({ postData: { contents: 'x'.repeat(20000) } }).t).code, 'VALIDATION', 'badan > 16 KB ditolak');
  assert.equal(JSON.parse(c.doPost({ postData: { contents: '{bukan json' } }).t).code, 'VALIDATION');
  assert(!JSON.stringify([...c.cacheMap.entries()]).includes(sess.data.token), 'token sesi mentah tidak disimpan');
});
test('doPost: GSV3_SPREADSHEET_ID production atau GSV3_ENV salah -> ditolak sebelum spreadsheet dibuka', () => {
  let opened = 0;
  for (const props of [{ GSV3_ENV: 'staging', GSV3_SPREADSHEET_ID: '1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc' }, { GSV3_ENV: 'production', GSV3_SPREADSHEET_ID: '1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc' }, { GSV3_ENV: 'prod', GSV3_SPREADSHEET_ID: '1StagingOnlyMockSpreadsheetIdForV3Tests000' }]) {
    const c = gasMain({ PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) }, SpreadsheetApp: { getActiveSpreadsheet: () => { opened++; throw new Error('tidak sepatutnya dibuka'); }, openById: () => { opened++; throw new Error('tidak sepatutnya dibuka'); } } });
    const r = JSON.parse(c.doPost({ postData: { contents: JSON.stringify({ action: 'v3.batchList', args: ['f'.repeat(64)] }) } }).t);
    assert.ok(['PRODUCTION_LOCK', 'NOT_CONFIGURED'].includes(r.code), JSON.stringify(r));
  }
  assert.equal(opened, 0);
});

/* ---------- Pengasingan OAuth: projek terikat + skop currentonly ---------- */
// r3: drive.file ditambah DENGAN SENGAJA untuk slip bayaran (keputusan pelan 29 Nov §7: "skop drive.file sahaja"). Skop Drive lebih luas DILARANG.
test('manifest: skop HANYA spreadsheets.currentonly + script.external_request + drive.file; tiada drive/drive.readonly/openById/DriveApp', () => {
  const m = JSON.parse(read('v3/gas/appsscript.json'));
  assert.deepEqual([...m.oauthScopes].sort(), ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/script.external_request', 'https://www.googleapis.com/auth/script.send_mail', 'https://www.googleapis.com/auth/spreadsheets.currentonly']);
  assert(!m.oauthScopes.some(s => /auth\/drive(\.readonly|\.metadata|\.appdata)?$/.test(s)), 'tiada skop Drive luas');
  for (const f of fs.readdirSync(path.join(ROOT, 'v3/gas')).filter(f => f.endsWith('.js') && f !== 'build-bundle.js')) {
    const code = read('v3/gas/' + f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/function gsv3GasMailer_\(\) \{[\s\S]*?\n\}\n/g, ''); // r7: MailApp hanya di sini
    assert(!/openById|openByUrl|DriveApp|MailApp|GmailApp|FormApp|ScriptApp\.newTrigger/.test(code), f + ' tidak memanggil API di luar skop');
  }
});
test('projek terikat pada spreadsheet salah (GS26 / ID lain) -> PRODUCTION_LOCK sebelum sebarang bacaan', () => {
  const props = { GSV3_ENV: 'staging', GSV3_SPREADSHEET_ID: '1StagingOnlyMockSpreadsheetIdForV3Tests000', GSV3_OAUTH_CLIENT_ID: '1-x.apps.googleusercontent.com' };
  for (const boundId of ['1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc', '1SomeOtherSpreadsheetThatIsNotStaging0000']) {
    let read_ = 0;
    const ss = { getId: () => boundId, getSheetByName: () => { read_++; return null; } };
    const c = gasMain({ PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) }, SpreadsheetApp: { getActiveSpreadsheet: () => ss } });
    throwsCode(() => c.gsv3SetupStaging(), 'PRODUCTION_LOCK');
    const r = JSON.parse(c.doPost({ postData: { contents: JSON.stringify({ action: 'v3.batchList', args: ['f'.repeat(64)] }) } }).t);
    assert.equal(r.code, 'PRODUCTION_LOCK'); assert.equal(read_, 0);
  }
});
test('himpunan dist/GsV3Bundle.gs terkini dan boleh dimuat sebagai satu projek GAS', () => {
  const { build } = require(path.join(ROOT, 'v3/gas/build-bundle.js'));
  assert.equal(read('v3/gas/dist/GsV3Bundle.gs'), build(), 'jalankan: node v3/gas/build-bundle.js');
  const c = { console, Date, JSON, Math }; vm.createContext(c);
  vm.runInContext(read('v3/gas/dist/GsV3Bundle.gs'), c);
  for (const fn of ['doPost', 'doGet', 'gsv3SetupStaging', 'gsv3HandleRpc_']) assert.equal(typeof c[fn], 'function', fn);
  assert(!/gsv3MemoryStore_|GSV3_DEMO/.test(read('v3/gas/dist/GsV3Bundle.gs')), 'stor memori/demo tidak dihimpun ke pelayan');
});

test('gsv3-config.js: endpoint kosong ATAU web app V3 sahaja; bukan URL GS26 production; tiada rahsia/client ID', () => {
  const cfg = read('v3/admin/gsv3-config.js');
  const ep = (cfg.match(/endpoint:\s*'([^']*)'/) || [])[1];
  assert.notEqual(ep, undefined, 'medan endpoint wujud');
  const gs26 = read('assets/gs-v2.js').match(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/)[0];
  if (ep) {
    assert.match(ep, /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{40,}\/exec$/);
    assert.notEqual(ep, gs26, 'BUKAN backend GS26 production');
  }
  assert(!cfg.includes(gs26.split('/s/')[1].split('/')[0]), 'ID deployment GS26 tiada dalam konfigurasi V3');
  assert(!/GOCSPX|client_secret|apps\.googleusercontent\.com|AIza/.test(cfg), 'tiada rahsia atau client ID dalam frontend');
});

done('hardening tests passed; MOCK GAS SERVICES ONLY, NO GOOGLE CALLS.');
