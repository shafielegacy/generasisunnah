'use strict';
// Keserasian sejarah GS26 + kunci keselamatan production. Luar talian; Google DIPALSUKAN.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const { loadV3, makeCtx, test, done, throwsCode, ROOT } = require('./_load.js');
const g = loadV3();
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, p))).digest('hex');

/* ---------- 1. Fail production GS26 tidak berubah ---------- */
// Hash pada main aa1c4a6 (checkpoint Seksyen 12, 29 Nov 2026). Jika hash berubah, V3 telah menyentuh production.
// 30 Nov 2026 (pilihan pemilik "login urusetia Google sahaja"): gas/Code.gs, index.html, assets/gs-v2.js dan
// assets/gs-v3.css dikemas kini — login kunci dimatikan, sesi urusetia disemak dengan auth V3. Data GS26 tidak disentuh.
const BASELINE = {
  'gas/Code.gs': 'f813a6b7e64e9c3119161301facce1dedde70705c3ae3c212a8abc6c9fc195aa',
  'gas/GsNumbering.gs': 'a346711bf87692c98681b6d92f489db07525db16d545478ebaeb92d46b543349',
  'gas/Checkin.html': '206c4cba4e5bd3008c177a2af9997984915df9e8f1c146801694f66906798408',
  // index.html: dikemas kini 29 Nov 18:25 MYT atas pilihan pemilik (pautan Pentadbir + pintasan #/pentadbir; tiada kod V3 dimuat).
  // index.html + assets/gs-v2.js: dikemas kini 30 Nov (PR #22, merge b1a760f): log masuk Google padankan token
  // dengan nonce sendiri + cache-bust gs-v2.js. Tiada perubahan data atau GAS.
  // index.html + assets/gs-v2.js + assets/gs-v3.css: dikemas kini 30 Nov atas permintaan pemilik: kad
  // "Daftar Batch 2" (hilang bila kuota penuh / tamat) + "Sertai group WhatsApp". Tiada perubahan GAS atau data.
  // Susulan 30 Nov 14:33: baki tempat dibuang dari nota kad Daftar (permintaan pemilik) + cache-bust daftar-2.
  // 5 Dis 2026: pautan Daftar baharu (tambahan sahaja; lihat tests/v3/homepage-daftar.test.js untuk bukti tiada perubahan lain)
  // 7 Dis 2026 (PR #50, GO Burn): satu baris pautan check-in V3 dalam kad check-in + 3 baris CSS di hujung gs-v3.css.
  'index.html': 'ae5fc834b67701b27ed4cca1e51fe29f6540e83cef9f758689c40eafeb0af92e',
  'assets/gs-v2.js': '57d9ca4439d649f531ed44de8a274d9809b4a35b479effe2a3ee4d61dfa5829c',
  'assets/gs-v2.css': 'a34866d9d5efca04e62c1d98e960d40fbafb80a771f060f5fce9545927b62dd7',
  'assets/gs-v3.css': '65fd4ebc16697d6ca71defed1c88c6007a1432673cef4f098bd780448ec6a1cd',
  'js/checkin.js': '610a10ac86bdeb155ed54c20eba8c9b4bab18b9a106cee8f103effd7841d9137',
  'js/checkin.css': 'bc1c71530b43d01bdcc7298fb8c8e65de70528e8fac2c43fc48dba420331acbc'
};
for (const [f, h] of Object.entries(BASELINE)) test('production tidak berubah: ' + f, () => assert.equal(sha(f), h));
test('tiada fail V3 di dalam gas/ (projek GAS production) dan index.html tidak memuat V3', () => {
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'gas')).sort(), ['Checkin.html', 'Code.gs', 'GsKuotaAutoTutup.gs', 'GsNumbering.gs']);
  const html = read('index.html');
  assert(!/gsv3/i.test(html), 'tiada kod/nama V3 dalam homepage');
  assert(!/<(script|link|iframe)[^>]+(src|href)="[^"]*v3\//i.test(html), 'homepage TIDAK memuat skrip/gaya/iframe V3');
  assert.equal((html.match(/v3\/daftar\/"/g) || []).length, 3, 'hanya tiga pautan biasa ke ./v3/daftar/ (nav + kad + tabbar; susunan pemilik 6 Dis)');
  const links = html.match(/v3\/admin[^"']*/g) || [];
  assert(links.length >= 2 && links.every(l => l === 'v3/admin/'), 'hanya pautan ke ./v3/admin/: ' + links.join(','));
  assert(html.includes('class="nav-admin">Pentadbir</a>'), 'butang Pentadbir dalam menu');
  assert(/h==='#\/pentadbir'\|\|h==='#\/admin'\)location\.replace\('\.\/v3\/admin\/'\)/.test(html), 'pintasan #/pentadbir');
});

/* ---------- 2. Tiada pertembungan nama global dengan GAS production ---------- */
function globalsOf(files) {
  const ctx = { console }; vm.createContext(ctx);
  const before = new Set(Object.getOwnPropertyNames(ctx));
  const src = files.map(f => read(f)).join('\n;\n');
  // const/function peringkat atas: kumpul nama melalui analisis ringkas + vm
  vm.runInContext(src, ctx);
  const names = new Set(Object.getOwnPropertyNames(ctx).filter(n => !before.has(n)));
  for (const m of src.matchAll(/^(?:const|let|function)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  return names;
}
test('nama global V3 (kecuali GsV3Main.js) tidak bertembung dengan gas/Code.gs + GsNumbering.gs', () => {
  const prod = globalsOf(['gas/Code.gs', 'gas/GsNumbering.gs']);
  const v3 = globalsOf(['v3/gas/GsV3Schema.js', 'v3/gas/GsV3Domain.js', 'v3/gas/GsV3MemoryStore.js', 'v3/gas/GsV3Service.js', 'v3/gas/GsV3Auth.js', 'v3/gas/GsV3Api.js', 'v3/gas/GsV3SheetStore.js']);
  const clash = [...v3].filter(n => prod.has(n));
  assert.deepEqual(clash, []);
  assert(prod.has('doPost') && prod.has('gsSelfCheckin'), 'sanity: global production dikesan');
});
test('GsV3Main.js (doGet/doPost) ditanda untuk projek staging berasingan sahaja', () => {
  const src = read('v3/gas/GsV3Main.js');
  assert.match(src, /JANGAN tampal ke projek GAS GS26/);
  assert.match(src, /function doPost\(/);
});

/* ---------- 3. Pemetaan legasi GS26 ---------- */
const prodCtx = (() => { const c = { console, Date }; vm.createContext(c); vm.runInContext(read('gas/Code.gs') + '\n;globalThis.__CFG=GS_CFG_;', c); return c; })();
test('sesi legasi V3 sepadan tepat dengan GS_CFG_.sessions production (b1d1, b1d2, b2d1, b2d2)', () => {
  const prodSessions = prodCtx.__CFG.sessions.map(s => [s.key, s.batch, s.day, s.date]);
  const v3 = g.gsv3LegacySessionRecords_().map(s => [s.legacyKey, Number(s.batchId.slice(-2)), s.dayNo, s.date]);
  assert.deepEqual(JSON.parse(JSON.stringify(v3)), JSON.parse(JSON.stringify(prodSessions)));
  assert.equal(prodCtx.__CFG.timezone, 'Asia/Kuala_Lumpur');
});
test('batch legasi meliputi tarikh sesi production dan tidak mencipta kuota/yuran GS26', () => {
  for (const b of g.gsv3LegacyBatchRecords_()) {
    assert.equal(b.source, 'LEGACY_GS26'); assert.equal(b.quota, null); assert.equal(b.feeSen, null); assert.equal(b.status, '');
    const sess = g.gsv3LegacySessionRecords_().filter(s => s.batchId === b.batchId);
    for (const s of sess) assert(b.startAt.slice(0, 10) <= s.date && s.date <= b.endAt.slice(0, 10));
    assert.match(b.legacyRef, /GS26_R####/);
  }
});
test('rekod legasi baca sahaja: tidak boleh disunting, ditukar status atau dipadam melalui V3', () => {
  const store = g.gsv3MemoryStore_({ BATCHES: g.gsv3LegacyBatchRecords_() });
  const c = makeCtx(g, { store });
  throwsCode(() => g.gsv3SvcUpdateBatch_(c, 'GS2026-B01', { name: 'ubah' }, 1, 'GS2026-B01'), 'READ_ONLY');
  throwsCode(() => g.gsv3SvcSetStatus_(c, 'GS2026-B02', 'OPEN', 1, 'GS2026-B02'), 'READ_ONLY');
  throwsCode(() => g.gsv3SvcDeleteBatch_(c, 'GS2026-B01', 1, 'GS2026-B01'), 'READ_ONLY');
  const list = g.gsv3SvcListBatches_(c);
  assert.deepEqual(list.map(b => b.registrationState), ['LEGASI', 'LEGASI']);
  assert.equal(store.writes, 0);
});
test('Batch_ID 2026 baharu tidak bertembung dengan GS2026-B01/B02 legasi', () => {
  const store = g.gsv3MemoryStore_({ BATCHES: g.gsv3LegacyBatchRecords_() });
  const c = makeCtx(g, { store, now: '2026-11-29T09:00' });
  const b = g.gsv3SvcCreateBatch_(c, { name: 'Batch Khas Dis', programmeYear: 2026, programmeType: 'DAY_PROGRAMME', startAt: '2026-12-20T08:00', endAt: '2026-12-20T17:00',
    registrationOpensAt: '2026-11-30T09:00', registrationClosesAt: '2026-12-15T09:00', quota: 10, feeMyr: '10' }, 'req-compat-0000001');
  assert.equal(b.batchId, 'GS2026-B03');
});
test('V3 tidak menyentuh penomboran kekal GS26 (tiada gsn*, GSN_LAST_ISSUED, GS26_R baharu)', () => {
  const all = fs.readdirSync(path.join(ROOT, 'v3/gas')).filter(f => /\.(js|json)$/.test(f)).map(f => read('v3/gas/' + f)).concat([read('v3/gas/dist/GsV3Bundle.gs')]).join('\n');
  assert(!/\bgsn[A-Z]\w*\(/.test(all)); assert(!/GSN_LAST_ISSUED|FREEZE_STATE|gsnOnFormSubmit/.test(all));
  assert(!/['"]GS26_R\d/.test(all), 'tiada nombor resit GS26 dijana');
  assert(!/KEHADIRAN_GS['"]\s*\)/.test(all.replace(/GSV3_FORBIDDEN_SHEETS[^;]+;/, '')), 'tiada akses tab KEHADIRAN_GS');
  // r7 (7 Dis, keputusan Burn): MailApp HANYA dalam gsv3GasMailer_ (dimatikan lalai; GSV3_CERT_EMAIL=on + GO pemilik).
  const noMailer = all.replace(/function gsv3GasMailer_\(\) \{[\s\S]*?\n\}\n/g, '');
  assert(!/ScriptApp\.newTrigger|MailApp|GmailApp|FormApp/.test(noMailer), 'tiada trigger/e-mel/Form di luar penghantar sijil');
  assert(/getProperty\('GSV3_CERT_EMAIL'\) \|\| ''\) !== 'on'\) return null;/.test(all), 'penghantar e-mel dimatikan secara lalai');
});

/* ---------- 4. Kunci production: Sheets & konfigurasi ---------- */
function mockSpreadsheet(id, tabs) {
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
  (tabs || []).forEach(mk);
  return { getId: () => id, getSheetByName: n => sheets[n] || null, insertSheet: n => mk(n), sheets };
}
const STAGING_ID = '1StagingOnlyMockSpreadsheetIdForV3Tests000';
test('stor Sheets enggan spreadsheet GS26 production (ID denylist)', () => {
  throwsCode(() => g.gsv3SheetStore_(mockSpreadsheet('1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc')), 'PRODUCTION_LOCK');
});
test('stor Sheets enggan spreadsheet yang mengandungi tab GS26 (Daftar GS / KEHADIRAN_GS / AutoCrat)', () => {
  for (const t of ['Daftar GS', 'KEHADIRAN_GS', 'DO NOT DELETE - AutoCrat Job Settings'])
    throwsCode(() => g.gsv3SheetStore_(mockSpreadsheet(STAGING_ID, [t])), 'PRODUCTION_LOCK');
});
function mainCtx(props, ss) {
  const writes = [];
  const c = loadV3({
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => { throw new Error('openById DILARANG (skop currentonly)'); } },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID(), computeDigest: (_, s) => Array.from(crypto.createHash('sha256').update(String(s)).digest()), DigestAlgorithm: { SHA_256: 'sha' }, Charset: { UTF_8: 'utf8', US_ASCII: 'ascii' } },
    UrlFetchApp: { fetch: () => { throw new Error('RANGKAIAN DILARANG DALAM UJIAN'); } }
  });
  vm.runInContext(read('v3/gas/GsV3Main.js'), c);
  c.writes = writes; return c;
}
test('gsv3Config_: GSV3_ENV mesti production/staging; ID GS26 ditolak dalam KEDUA-DUA mod; tiada nilai lalai dikodkan keras', () => {
  const ss = mockSpreadsheet(STAGING_ID);
  throwsCode(() => mainCtx({}, ss).gsv3Config_(), 'NOT_CONFIGURED');
  throwsCode(() => mainCtx({ GSV3_ENV: 'prod', GSV3_SPREADSHEET_ID: STAGING_ID }, ss).gsv3Config_(), 'NOT_CONFIGURED');
  assert.equal(mainCtx({ GSV3_ENV: 'production', GSV3_SPREADSHEET_ID: STAGING_ID }, ss).gsv3Config_().env, 'production');
  for (const env of ['staging', 'production'])
    throwsCode(() => mainCtx({ GSV3_ENV: env, GSV3_SPREADSHEET_ID: '1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc' }, ss).gsv3Config_(), 'PRODUCTION_LOCK');
  const cfg = mainCtx({ GSV3_ENV: 'staging', GSV3_SPREADSHEET_ID: STAGING_ID, GSV3_BOOTSTRAP_ADMINS: ' A@x.test , b@y.test' }, ss).gsv3Config_();
  assert.deepEqual(Array.from(cfg.bootstrapAdmins), ['a@x.test', 'b@y.test']); assert.equal(cfg.clientId, '');
});
test('gsv3SetupStaging pada spreadsheet tiruan: 16 tab, header tepat, format teks, legasi disemai, idempoten', () => {
  const ss = mockSpreadsheet(STAGING_ID);
  const c = mainCtx({ GSV3_ENV: 'staging', GSV3_SPREADSHEET_ID: STAGING_ID }, ss);
  c.gsv3SetupStaging(); c.gsv3SetupStaging();
  assert.equal(Object.keys(ss.sheets).length, 16);
  for (const t of Object.values(vm.runInContext('GSV3_TABLES', g))) { assert.deepEqual([...ss.sheets[t.sheet].rows[0]], [...t.columns]); assert.equal(ss.sheets[t.sheet].fmt, '@'); }
  assert.equal(ss.sheets.V3_BATCHES.rows.length, 3); assert.equal(ss.sheets.V3_ATTENDANCE_SESSIONS.rows.length, 5);
  const store = c.gsv3SheetStore_(ss);
  assert.equal(store.getMeta('BATCH_SEQ_2026'), '2');
  assert.equal(store.get('BATCHES', 'GS2026-B02').source, 'LEGACY_GS26');
});
test('stor Sheets: pusingan tulis/baca, suntikan formula disekat, header berubah -> INTEGRITY', () => {
  const ss = mockSpreadsheet(STAGING_ID);
  mainCtx({ GSV3_ENV: 'staging', GSV3_SPREADSHEET_ID: STAGING_ID }, ss).gsv3SetupStaging();
  const store = g.gsv3SheetStore_(ss);
  store.insert('PARTICIPANTS', { participantId: 'PRT-1', fullName: '=IMPORTXML("http://evil")', nameKey: 'X', birthDate: '2015-01-01' });
  assert.equal(ss.sheets.V3_PARTICIPANTS.rows[1][1], "'=IMPORTXML(\"http://evil\")");
  store.update('PARTICIPANTS', 'PRT-1', { participantId: 'PRT-1', fullName: 'Nama Betul', nameKey: 'NAMA BETUL', birthDate: '2015-01-01' });
  assert.equal(store.get('PARTICIPANTS', 'PRT-1').fullName, 'Nama Betul');
  assert.throws(() => store.insert('PARTICIPANTS', { participantId: 'PRT-1' }), /pendua/);
  ss.sheets.V3_BATCHES.rows[0][0] = 'Batch_ID_diubah';
  throwsCode(() => g.gsv3SheetStore_(ss).list('BATCHES'), 'INTEGRITY');
});
test('perkhidmatan penuh di atas stor Sheets tiruan (cipta -> buka -> daftar)', () => {
  const ss = mockSpreadsheet(STAGING_ID);
  mainCtx({ GSV3_ENV: 'staging', GSV3_SPREADSHEET_ID: STAGING_ID }, ss).gsv3SetupStaging();
  const c = makeCtx(g, { store: g.gsv3SheetStore_(ss) });
  const b = g.gsv3SvcCreateBatch_(c, { name: 'Batch Sheets', programmeYear: 2027, programmeType: 'OVERNIGHT_CAMP', startAt: '2027-06-05T08:00', endAt: '2027-06-06T12:00',
    registrationOpensAt: '2027-01-11T09:00', registrationClosesAt: '2027-06-01T09:00', quota: 2, feeMyr: '85.50' }, 'req-sheets-000001');
  const o = g.gsv3SvcSetStatus_(c, b.batchId, 'OPEN', 1, b.batchId);
  c.store.setMeta('PARENT_REG_OPEN', '1');
  c.at('2027-01-12T09:00');
  const p = Object.assign({}, c, { actor: { email: 'ibu@contoh.test', role: 'PARENT', sub: '4040404040' }, slips: g.gsv3MemorySlips_(), parent: { enabled: true, qaOnly: false } });
  const pl = require('./_parent.js').payload(b.batchId, 7, { payment: { paidOn: '2027-01-11' } });
  const r = g.gsv3SvcRegSubmit_(p, pl, 'idem-sheets-00001');
  assert.equal(r.registrationNo, 'GS27-B01-D001');
  const row = ss.sheets.V3_REGISTRATIONS.rows.find(x => x[0] === r.registrationId), hdr = ss.sheets.V3_REGISTRATIONS.rows[0];
  assert.equal(row[hdr.indexOf('emergencyPhone')], '+60198765432'); assert.equal(String(row[hdr.indexOf('consentParticipation')]), 'TRUE');
  const v = g.gsv3SvcGetBatch_(c, b.batchId);
  assert.equal(o.version, 2); assert.equal(v.feeSen, 8550); assert.equal(v.stats.active, 1); assert.equal(v.programmeType, 'OVERNIGHT_CAMP');
});

/* ---------- 5. Tiada kelayakan / sumber UPKK / production dalam V3 ---------- */
test('tiada rahsia, URL /exec GS26/UPKK, client ID atau token UPKK dalam fail V3', () => {
  const files = [];
  const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(d + '/' + e.name) : files.push(d + '/' + e.name));
  walk('v3');
  const all = files.map(f => read(f)).join('\n');
  // Satu-satunya URL /exec yang dibenarkan: web app V3 (projek terikat sheet V3) dalam config Pentadbir dan (6 Dis) portal ibu bapa.
  const V3_EXEC = 'https://script.google.com/macros/s/AKfycbxrgXXgaVRBNVpDUW_48cHySD923iaXudSTL6TIHXA1r8pgHmUL-dKfiUxiw7_9J0wE_A/exec';
  for (const f of files) {
    const hits = read(f).match(/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+/g) || [];
    for (const h of hits) assert(['v3/admin/gsv3-config.js', 'v3/daftar/gsv3-parent-config.js'].includes(f) && 'https://' + h + '/exec' === V3_EXEC, 'URL deployment /exec tidak dibenarkan dalam ' + f + ': ' + h);
  }
  assert(!all.includes('AKfycby5gwUQ3r-MTpGE3SHJCD4EkcnYc6AFLK'), 'ID deployment GS26 production tiada dalam V3');
  assert(!/GOCSPX-|client_secret\s*[:=]\s*['"][^'"]{8,}/.test(all), 'tiada client secret');
  assert(!/\d{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com/.test(all), 'tiada OAuth client ID sebenar');
  assert(!/upkk-admin-v23|UPKK_ADMIN_2027|beginAdminGooglePopupV24/.test(all), 'tiada token/protokol sesi UPKK digunakan semula');
});

done('GS26 compatibility/safety tests passed; NO PRODUCTION ACCESS.');
