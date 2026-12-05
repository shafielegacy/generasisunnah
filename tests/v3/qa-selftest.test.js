'use strict';
// r3 — Teras ujian kendiri QA (gsv3QaSelfTestCore_) diuji luar talian dengan stor memori + storan slip tiruan,
// supaya fungsi yang OWNER jalankan pada Google sebenar tidak gagal kerana pepijat kod. Bukan bukti Google sebenar.
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const { loadV3, test, done } = require('./_load.js');
const g = loadV3();
const sha256Hex = s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
function deps(over) {
  const cache = new Map();
  const env = Object.assign({ config: { clientId: 'x.apps.googleusercontent.com', bootstrapAdmins: ['admin@contoh.test'], env: 'staging', parentPortalQa: true },
    cache: { get: k => { const v = cache.get(k); return v && v.e > Date.now() ? v.v : null; }, put: (k, v, t) => cache.set(k, { v, e: Date.now() + t * 1000 }), remove: k => cache.delete(k) },
    randomHex: n => crypto.randomBytes(n).toString('hex'), sha256Hex, sha256B64Url: s => crypto.createHash('sha256').update(String(s)).digest('base64url'),
    verifyIdToken: () => { throw new Error('tidak digunakan'); }, now: () => Date.now(), lock: g.gsv3MemoryLock_() }, over || {});
  const d = { env, store: g.gsv3MemoryStore_(), lock: env.lock, now: () => Date.now(), sha256Hex, slips: g.gsv3MemorySlips_(), newId: p => p + '-' + crypto.randomBytes(6).toString('hex').toUpperCase(), logError: e => { throw e; } };
  return d;
}

test('teras ujian kendiri: semua semakan PASS dengan backend memori (fetchAll → gsv3HandleRpc_)', () => {
  const d = deps();
  const r = g.gsv3QaSelfTestCore_(d, { admin: 'admin@contoh.test', fetchAll: bodies => bodies.map(b => g.gsv3HandleRpc_(JSON.parse(JSON.stringify(b)), d)) });
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.checks.filter(c => !c.pass)));
  assert.ok(r.checks.length >= 10);
  // Batch ujian ditutup di akhir; bernama [QA].
  const bs = d.store.list('BATCHES').filter(b => b.name.startsWith('[QA] Ujian'));
  assert.equal(bs.length, 3); assert.ok(bs.every(b => b.status === 'CLOSED'));
});
test('tanpa URL /exec: semakan konkurensi ditanda GAGAL (bukan PASS palsu)', () => {
  const r = g.gsv3QaSelfTestCore_(deps(), { admin: 'admin@contoh.test', fetchAll: null });
  assert.equal(r.verdict, 'GAGAL');
  assert.ok(r.checks.find(c => /konkurensi/.test(c.name) && !c.pass));
});
test('production / portal mati: ujian kendiri enggan berjalan', () => {
  const d = deps(); d.env.config = Object.assign({}, d.env.config, { env: 'production' });
  assert.throws(() => g.gsv3QaSelfTestCore_(d, { admin: 'a@contoh.test', fetchAll: null }), /tidak hidup/);
});
test('storan slip tidak peribadi: ujian kendiri GAGAL tertutup', () => {
  const d = deps(); d.slips = g.gsv3MemorySlips_({ public: true });
  const r = g.gsv3QaSelfTestCore_(d, { admin: 'admin@contoh.test', fetchAll: null });
  assert.equal(r.verdict, 'GAGAL');
  assert.ok(JSON.stringify(r.checks).includes('STORAGE_NOT_PRIVATE'));
});
done('ujian teras ujian kendiri QA');
