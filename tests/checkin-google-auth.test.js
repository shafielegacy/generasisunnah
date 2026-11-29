'use strict';
// Offline QA (30 Nov 2026): urusetia access to the GS26 counter is Google-only via the V3 auth service.
// UrlFetchApp, CacheService and the sheet are MOCKED. No network, no production access.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), crypto = require('node:crypto');
const gs = fs.readFileSync(path.resolve(__dirname, '..', 'gas/Code.gs'), 'utf8');
const V3 = 'https://script.google.com/macros/s/AKfycbxrgXXgaVRBNVpDUW_48cHySD923iaXudSTL6TIHXA1r8pgHmUL-dKfiUxiw7_9J0wE_A/exec';
const TOKEN = 'e'.repeat(64);
let n = 0; function test(label, fn) { fn(); console.log('PASS', label); n++; }

function fresh(v3) {
  const store = {}, puts = [], fetches = [], rows = [];
  const c = { Date, console, JSON }; vm.createContext(c); vm.runInContext(gs, c);
  Object.assign(c, {
    CacheService: { getScriptCache: () => ({ get: k => store[k] === undefined ? null : store[k], put: (k, v, t) => { store[k] = v; puts.push([k, v, t]); }, remove: k => { delete store[k]; } }) },
    Utilities: { getUuid: () => 'uuid', computeDigest: (_, s) => Array.from(crypto.createHash('sha256').update(String(s)).digest()), DigestAlgorithm: { SHA_256: 1 } },
    UrlFetchApp: { fetch: (url, opt) => { fetches.push({ url, opt }); return v3(JSON.parse(opt.payload), url, opt); } },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { flush() {}, openById: () => ({}) },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
  });
  vm.runInContext("gsAttendance_=()=>({getLastRow:()=>rows.length+1,getRange:()=>({getDisplayValues:()=>rows.map(r=>[r[0],r[1],r[2]])}),appendRow(r){rows.push(r);}});" +
    "gsRoster_=()=>[{receipt:'GS26_R0144',batch:1,phoneDigits:'0123456789',name:'QA'}];gsOpen_=()=>true;gsDay_=()=>'2026-11-29';", Object.assign(c, { rows }));
  return { c, store, puts, fetches, rows };
}
const reply = (code, body) => ({ getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body) });
const okAs = (role, email = 'Urus@Contoh.test') => () => reply(200, { ok: true, data: { email, role, name: 'Urus' } });

test('shared-key login is disabled: gsStaffLogin throws, doPost answers ok:false with the Google message', () => {
  const { c, fetches } = fresh(okAs('URUSETIA'));
  assert.throws(() => c.gsStaffLogin('kunci-lama-123'), /telah dimatikan.*Google/);
  const out = JSON.parse(c.doPost({ postData: { contents: JSON.stringify({ action: 'gsStaffLogin', args: ['kunci-lama-123'] }) } }).t);
  assert.equal(out.ok, false); assert.match(out.error, /log masuk dengan Google/);
  assert.equal(fetches.length, 0);
});
test('malformed tokens (old 72-char key session, empty, non-hex) are rejected before any network call', () => {
  const { c, fetches } = fresh(okAs('URUSETIA'));
  for (const t of ['a'.repeat(72), '', 'E'.repeat(64), 'z'.repeat(64), null, 42]) assert.throws(() => c.gsStaff_(t), /Sila login/);
  assert.equal(fetches.length, 0);
});
test('valid V3 session (URUSETIA/ADMIN) -> access; exact request to the V3 URL; result cached 60 s', () => {
  for (const role of ['URUSETIA', 'ADMIN']) {
    const { c, fetches, puts } = fresh(okAs(role));
    const who = c.gsStaff_(TOKEN);
    assert.deepEqual({ ...who }, { email: 'urus@contoh.test', role });
    assert.equal(fetches.length, 1); assert.equal(fetches[0].url, V3);
    assert.deepEqual(JSON.parse(fetches[0].opt.payload), { action: 'v3.session', args: [TOKEN] });
    assert.equal(fetches[0].opt.method, 'post'); assert.equal(fetches[0].opt.muteHttpExceptions, true);
    c.gsStaff_(TOKEN); assert.equal(fetches.length, 1, 'second call within TTL uses the cache');
    assert.equal(puts[0][2], 60); assert.ok(!puts[0][0].includes(TOKEN), 'cache key is a hash, not the token');
  }
});
test('V3 says AUTH / FORBIDDEN (signed out or grant revoked) -> "Sesi tamat" and cache cleared', () => {
  for (const code of ['AUTH', 'FORBIDDEN']) {
    let revoked = false;
    const { c, store } = fresh(() => revoked ? reply(200, { ok: false, code, error: 'x' }) : reply(200, { ok: true, data: { email: 'a@b.test', role: 'URUSETIA' } }));
    c.gsStaff_(TOKEN); revoked = true;
    for (const k of Object.keys(store)) delete store[k]; // TTL lapsed
    assert.throws(() => c.gsStaff_(TOKEN), /Sesi tamat/);
    assert.equal(Object.keys(store).length, 0);
  }
});
test('non-staff role or missing email from V3 -> "Sesi tamat" (no access)', () => {
  for (const data of [{ email: 'p@b.test', role: 'PARENT' }, { email: '', role: 'ADMIN' }, { email: 'x@b.test' }]) {
    const { c, store } = fresh(() => reply(200, { ok: true, data }));
    assert.throws(() => c.gsStaff_(TOKEN), /Sesi tamat/); assert.equal(Object.keys(store).length, 0);
  }
});
test('V3 unreachable / HTTP 500 / not JSON -> retryable error (NOT "Sesi tamat"), nothing cached', () => {
  for (const v3 of [() => { throw new Error('DNS'); }, () => reply(500, 'oops'), () => reply(200, '<html>'), () => reply(200, { ok: false, code: 'INTERNAL', error: 'x' })]) {
    const { c, store } = fresh(v3);
    assert.throws(() => c.gsStaff_(TOKEN), e => /tidak dapat dibuat/.test(e.message) && !/Sesi tamat/.test(e.message));
    assert.equal(Object.keys(store).length, 0);
  }
});
test('staff check-in records the signed-in Google email in Direkod_Oleh (plus desk name)', () => {
  const { c, rows } = fresh(okAs('URUSETIA', 'Urus@Contoh.test'));
  const r = c.gsStaffCheckin(TOKEN, 'b1d2', 'GS26_R0144', 'Meja 1');
  assert.equal(r.ok, true); assert.equal(rows.length, 1);
  assert.ok(rows[0].includes('URUS SETIA · urus@contoh.test · Meja 1'), JSON.stringify(rows[0]));
});
test('staff functions refuse a missing session before reading the sheet', () => {
  const { c, rows, fetches } = fresh(okAs('URUSETIA'));
  assert.throws(() => c.gsStaffCheckin('', 'b1d2', 'GS26_R0144', ''), /Sila login/);
  assert.throws(() => c.gsStaffSetOpen('', 'b1d2', true), /Sila login/);
  assert.throws(() => c.gsStaffSnapshot('', 'b1d2', ''), /Sila login/);
  assert.equal(rows.length, 0); assert.equal(fetches.length, 0);
});
test('logout clears only the local verification cache (no network)', () => {
  const { c, store, fetches } = fresh(okAs('URUSETIA'));
  c.gsStaff_(TOKEN); assert.equal(Object.keys(store).length, 1);
  assert.equal(c.gsStaffLogout(TOKEN), true); assert.equal(Object.keys(store).length, 0); assert.equal(fetches.length, 1);
  assert.equal(c.gsStaffLogout('junk'), true);
});
test('no shared staff key remains in the code path', () => {
  assert.doesNotMatch(gs, /getProperty\('GS_STAFF_KEY'\)/);
  assert.doesNotMatch(gs, /GS_STAFF_SESSION_/);
});
console.log(`\n${n} Google staff-auth tests passed; V3 AUTH MOCKED, NO NETWORK.`);
