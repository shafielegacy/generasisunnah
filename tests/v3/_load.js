'use strict';
// Muat fail V3 GAS ke dalam satu konteks vm (seperti satu projek Apps Script). Tiada panggilan Google.
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), crypto = require('node:crypto');
const sha256Hex = s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const ROOT = path.join(__dirname, '..', '..');
const FILES = ['GsV3Schema.js', 'GsV3Domain.js', 'GsV3ParentDomain.js', 'GsV3MemoryStore.js', 'GsV3Service.js', 'GsV3Parent.js', 'GsV3Pdf.js', 'GsV3Docs.js', 'GsV3Attendance.js', 'GsV3Auth.js', 'GsV3Api.js', 'GsV3SheetStore.js', 'GsV3Drive.js', 'GsV3QaSelfTest.js'];
function loadV3(extra) {
  const ctx = Object.assign({ console, Date, JSON, Math }, extra || {});
  vm.createContext(ctx);
  for (const f of FILES) {
    const p = path.join(ROOT, 'v3', 'gas', f);
    if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: f });
  }
  return ctx;
}
/** Konteks perkhidmatan dengan jam terkawal, ID berturutan dan kunci tiruan. */
function makeCtx(g, opts) {
  opts = opts || {};
  let seq = 0;
  const clock = { t: g.gsv3ParseMyt_(opts.now || '2027-01-10T09:00') };
  const store = opts.store || g.gsv3MemoryStore_(opts.seed);
  const lock = opts.lock || g.gsv3MemoryLock_();
  const ctx = { store, lock, now: () => clock.t, newId: p => p + '-' + String(++seq).padStart(6, '0'), sha256Hex, idemKey: opts.idemKey || '',
    actor: ('actor' in opts) ? opts.actor : { email: 'admin@contoh.test', role: 'ADMIN', sub: '100000000000000000001' }, requestId: 'req-test' };
  ctx.clock = clock;
  ctx.at = s => { clock.t = g.gsv3ParseMyt_(s); };
  return ctx;
}
let count = 0, failed = 0;
function test(name, fn) {
  try { fn(); count++; console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e).split('\n').slice(0, 3).join('\n     ')); }
}
function done(label) {
  console.log((failed ? 'FAILED: ' + failed + ' gagal, ' : '') + count + ' ' + label);
  if (failed) process.exitCode = 1;
}
function throwsCode(fn, code) {
  try { fn(); } catch (e) {
    if (e && e.gsv3Code === code) return e;
    throw new Error('Jangkaan kod ' + code + ' tetapi dapat ' + (e && (e.gsv3Code || e.message)));
  }
  throw new Error('Jangkaan ralat ' + code + ' tetapi tiada ralat');
}
module.exports = { loadV3, makeCtx, test, done, throwsCode, ROOT, sha256Hex };
