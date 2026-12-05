'use strict';
// r3 — Ujian KONKURENSI BERTINDIH SEBENAR merentas PROSES OS berasingan (bukan ujian berurutan).
// Setiap pekerja ialah proses Node tersendiri yang memuat kod GAS V3 yang SAMA dan memanggil gsv3HandleRpc_.
// Keadaan dikongsi melalui fail:
//   - stor jadual  : satu fail JSON; dibaca semula pada setiap akses; ditulis hanya semasa memegang kunci
//   - kunci        : mkdir atomik (meniru LockService.getScriptLock; tidak masuk semula)
//   - cache        : satu fail per kunci; get/put/remove SENGAJA tidak atomik (meniru CacheService)
//   - storan slip  : satu fail per opId, cipta 'wx' (meniru carian appProperties gsv3op Drive)
// Semua pekerja menunggu satu "tembakan permulaan" (masa yang sama) supaya permintaan benar-benar bertindih;
// bukti pertindihan (selang masa setiap panggilan + bilangan serentak maksimum) dicetak.
// BATASAN: ini BUKAN Apps Script/Sheets/Drive sebenar. Ia membuktikan logik kunci/idempotensi/nonce di bawah
// pertindihan sebenar; ujian di GAS staging masih diperlukan (lihat laporan QA).
// Jalankan: node tests/v3/concurrency-multiprocess.test.js
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { fork } = require('node:child_process');
const { loadV3 } = require('./_load.js');

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const sha256Hex = s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const CLIENT = '000000000000-ujian.apps.googleusercontent.com';

/* ------------------------------ Persekitaran berasaskan fail ------------------------------ */
function makeDeps(g, dir, stats) {
  const DB = path.join(dir, 'db.json'), LOCK = path.join(dir, 'lock'), CACHE = path.join(dir, 'cache'), SLIPS = path.join(dir, 'slips');
  let held = false, state = null;
  const load = () => JSON.parse(fs.readFileSync(DB, 'utf8'));
  const save = s => { const t = DB + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(s)); fs.renameSync(t, DB); };
  const lock = {
    withLock(fn) {
      if (held) throw new Error('LOCK VIOLATION: masuk semula');
      const t0 = Date.now();
      for (;;) {
        try { fs.mkdirSync(LOCK); break; } catch (e) {
          if (e.code !== 'EEXIST') throw e;
          if (Date.now() - t0 > 30000) throw g.GsV3Error('BUSY', 'Sistem sedang sibuk.');
          sleep(2 + Math.floor(Math.random() * 4));
        }
      }
      held = true; state = load(); stats.lockWaitMs += Date.now() - t0; stats.locks++;
      try { return fn(); } finally { try { save(state); } finally { state = null; held = false; fs.rmdirSync(LOCK); } }
    }
  };
  const cur = () => held ? state : load();
  const TABLES = require('node:vm').runInContext('GSV3_TABLES', g);
  const def = t => { const d = TABLES[t]; if (!d) throw new Error('jadual ' + t); return d; };
  const clean = (d, r) => { const o = {}; d.columns.forEach(c => { o[c] = r[c] === undefined ? '' : r[c]; }); return o; };
  const write = fn => { if (held) return fn(state); stats.unlockedWrites++; return lock.withLock(() => fn(state)); };
  const store = {
    kind: 'file',
    list: t => { def(t); return JSON.parse(JSON.stringify(cur().tables[t] || [])); },
    get: (t, id) => { const d = def(t); const r = (cur().tables[t] || []).find(x => x[d.key] === id); return r ? JSON.parse(JSON.stringify(r)) : null; },
    insert: (t, r) => write(s => { const d = def(t); const rows = s.tables[t] = s.tables[t] || []; if (rows.some(x => x[d.key] === r[d.key])) throw new Error('Kunci pendua: ' + r[d.key]); const c = clean(d, r); rows.push(c); return JSON.parse(JSON.stringify(c)); }),
    update: (t, id, r) => write(s => { const d = def(t); const rows = s.tables[t] || []; const i = rows.findIndex(x => x[d.key] === id); if (i < 0) throw new Error('tiada ' + id); rows[i] = clean(d, r); return JSON.parse(JSON.stringify(rows[i])); }),
    getMeta: k => { const m = cur().meta; return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setMeta: (k, v) => write(s => { s.meta[k] = String(v); })
  };
  const cf = k => path.join(CACHE, sha256Hex(k));
  const cache = {
    get: k => { try { const v = JSON.parse(fs.readFileSync(cf(k), 'utf8')); return v.exp > Date.now() ? v.v : null; } catch (_) { return null; } },
    put: (k, v, ttl) => { const t = cf(k) + '.' + process.pid + crypto.randomBytes(3).toString('hex'); fs.writeFileSync(t, JSON.stringify({ v, exp: Date.now() + ttl * 1000 })); fs.renameSync(t, cf(k)); },
    remove: k => { try { fs.unlinkSync(cf(k)); } catch (_) { /* tiada */ } }
  };
  const slips = {
    kind: 'file',
    put(file) {
      const p = path.join(SLIPS, file.opId + '.json');
      let reused = false;
      try { fs.writeFileSync(p, JSON.stringify({ fileId: 'F' + sha256Hex(file.opId).slice(0, 20), mime: file.mime, base64: file.base64 }), { flag: 'wx' }); stats.slipCreates++; }
      catch (e) { if (e.code !== 'EEXIST') throw e; reused = true; }
      const f = JSON.parse(fs.readFileSync(p, 'utf8'));
      return { fileId: f.fileId, reused };
    },
    read(fileId) {
      for (const n of fs.readdirSync(SLIPS)) { const f = JSON.parse(fs.readFileSync(path.join(SLIPS, n), 'utf8')); if (f.fileId === fileId) return { mime: f.mime, base64: f.base64 }; }
      throw g.GsV3Error('NOT_FOUND', 'tiada');
    }
  };
  const env = {
    config: { clientId: CLIENT, bootstrapAdmins: ['admin@contoh.test'], env: 'staging', parentPortalQa: true },
    cache, lock, now: () => Date.now(),
    randomHex: n => crypto.randomBytes(n).toString('hex'), sha256Hex,
    sha256B64Url: s => b64url(crypto.createHash('sha256').update(String(s)).digest()),
    // "tokeninfo" ujian: token ialah JWT tanpa tandatangan yang dijana oleh ujian ini sahaja.
    verifyIdToken: t => JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString('utf8'))
  };
  const newId = p => p + '-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  return { env, store, lock, now: () => Date.now(), newId, sha256Hex, slips, logError: e => console.error('[logError]', e && e.stack || e) };
}
function initDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsv3-mp-'));
  fs.mkdirSync(path.join(dir, 'cache')); fs.mkdirSync(path.join(dir, 'slips'));
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ tables: {}, meta: {} }));
  return dir;
}
function credential(nonce, n) {
  const t = Math.floor(Date.now() / 1000);
  const c = { iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub: n === 'admin' ? '100000000000000000001' : String(300000000000000000000n + BigInt(n)),
    email: n === 'admin' ? 'admin@contoh.test' : 'penjaga' + n + '@contoh.test', email_verified: true, name: 'Ujian', nonce, iat: t, exp: t + 3600 };
  return b64url('{"alg":"none"}') + '.' + b64url(JSON.stringify(c)) + '.' + b64url('ujian');
}
function login(g, deps, who) {
  const secret = crypto.randomBytes(32).toString('hex');
  const b = g.gsv3HandleRpc_({ action: 'v3.authBegin', args: [deps.env.sha256B64Url(secret), who === 'admin' ? 'STAFF' : 'PARENT'], requestId: 'rq' + crypto.randomBytes(8).toString('hex') }, deps);
  if (!b.ok) throw new Error('authBegin ' + b.error);
  const x = g.gsv3HandleRpc_({ action: 'v3.authExchange', args: [b.data.nonce, secret, credential(b.data.nonce, who)], requestId: 'rq' + crypto.randomBytes(8).toString('hex') }, deps);
  if (!x.ok) throw new Error('authExchange ' + x.error);
  return x.data;
}
function slipB64(n) {
  const b = Buffer.alloc(3000); b.set([0xFF, 0xD8, 0xFF, 0xE0]); for (let i = 4; i < 2998; i++) b[i] = (i * 13 + n) % 256; b[2998] = 0xFF; b[2999] = 0xD9;
  return b.toString('base64');
}
const word = n => { let s = '', x = n; do { s = String.fromCharCode(65 + (x % 26)) + s; x = Math.floor(x / 26); } while (x > 0); return s.charAt(0) + s.slice(1).toLowerCase() + 'an'; };
function regPayload(batchId, holdKey, n, ref) {
  return { batchId, holdKey,
    guardian: { fullName: 'Penjaga ' + word(n), relationship: 'IBU', phone: '0123' + String(400000 + n) },
    child: { fullName: 'Anak ' + word(n), gender: 'L', birthDate: '2016-04-1' + (n % 10), school: 'SK Rekaan' },
    health: { allergyHas: 'TIDAK', allergyDetails: '', healthHas: 'TIDAK', healthDetails: '' },
    emergency: { fullName: 'Kecemasan Rekaan', relationship: 'Datuk', phone: '0198765432' },
    consent: { participation: true, media: 'TIDAK' },
    payment: { payerName: 'Pemegang Akaun', paidOn: g0.gsv3MytDate_(Date.now()), reference: ref || 'REF-MP-' + n },
    slip: { mime: 'image/jpeg', base64: slipB64(n) } };
}
let g0;

/* ------------------------------ Proses pekerja ------------------------------ */
if (process.argv[2] === 'worker') {
  const g = g0 = loadV3();
  const job = JSON.parse(process.argv[3]);
  const stats = { locks: 0, lockWaitMs: 0, unlockedWrites: 0, slipCreates: 0 };
  const deps = makeDeps(g, job.dir, stats);
  const rpc = (action, args, rid) => {
    const t0 = Date.now(); const r = g.gsv3HandleRpc_({ action, args, requestId: rid || 'rq' + crypto.randomBytes(8).toString('hex') }, deps);
    return { r, t0, t1: Date.now() };
  };
  while (Date.now() < job.startAt) sleep(1); // tembakan permulaan serentak
  const out = { pid: process.pid, calls: [], stats };
  const rec = (name, x) => { out.calls.push({ name, t0: x.t0, t1: x.t1, ok: x.r.ok, code: x.r.code || '', data: x.r.data }); return x.r; };
  if (job.kind === 'register') {
    const k = 'hold' + crypto.randomBytes(10).toString('hex');
    const h = rec('hold', rpc('v3.parentHold', [job.token, job.csrf, job.batchId, k], k));
    if (h.ok) {
      const sk = 'sub' + crypto.randomBytes(10).toString('hex');
      rec('submit', rpc('v3.regSubmit', [job.token, job.csrf, regPayload(job.batchId, h.data.holdKey, job.n), sk], sk));
    }
  } else if (job.kind === 'nonceReplay') {
    rec('exchange', rpc('v3.authExchange', [job.nonce, job.secret, job.cred]));
  } else if (job.kind === 'sameKey') {
    rec('submit', rpc('v3.regSubmit', [job.token, job.csrf, regPayload(job.batchId, job.holdKey, job.n, job.ref), job.key], job.key));
  } else if (job.kind === 'approve') {
    rec('approve', rpc('v3.payApprove', [job.token, job.csrf, job.registrationId, job.paymentId], job.key));
  }
  process.send(out);
  process.exit(0);
}

/* ------------------------------ Penyelaras ------------------------------ */
const g = g0 = loadV3();
let count = 0, failed = 0;
const evidence = [];
async function test(name, fn) {
  try { await fn(); count++; console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.stack || e).split('\n').slice(0, 4).join('\n     ')); }
}
function runWorkers(jobs) {
  const startAt = Date.now() + 1500; // semua proses sudah dimuat sebelum tembakan
  return Promise.all(jobs.map(j => new Promise((res, rej) => {
    const c = fork(__filename, ['worker', JSON.stringify(Object.assign({ startAt }, j))], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    let got = null; c.on('message', m => { got = m; }); c.on('exit', code => code === 0 && got ? res(got) : rej(new Error('pekerja gagal ' + code)));
  })));
}
function overlap(results, name) {
  const iv = results.flatMap(r => r.calls.filter(c => !name || c.name === name).map(c => [c.t0, c.t1, r.pid]));
  let pairs = 0;
  for (let i = 0; i < iv.length; i++) for (let j = i + 1; j < iv.length; j++) if (iv[i][2] !== iv[j][2] && iv[i][0] < iv[j][1] && iv[j][0] < iv[i][1]) pairs++;
  const ev = iv.flatMap(([a, b]) => [[a, 1], [b, -1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0, max = 0; for (const [, d] of ev) { cur += d; max = Math.max(max, cur); }
  const starts = iv.map(x => x[0]);
  return { calls: iv.length, processes: new Set(iv.map(x => x[2])).size, overlappingPairs: pairs, maxInFlight: max, startSpreadMs: Math.max(...starts) - Math.min(...starts) };
}
function setup(quota) {
  const dir = initDir();
  const stats = { locks: 0, lockWaitMs: 0, unlockedWrites: 0, slipCreates: 0 };
  const deps = makeDeps(g, dir, stats);
  const admin = login(g, deps, 'admin');
  const at = d => g.gsv3FormatMyt_(Date.now() + d * 86400000).slice(0, 16);
  const c = g.gsv3HandleRpc_({ action: 'v3.batchCreate', args: [admin.token, admin.csrf, { name: '[QA] Ujian serentak berbilang proses', programmeYear: 2027, programmeType: 'DAY_PROGRAMME',
    startAt: at(60), endAt: at(61), registrationOpensAt: at(-1), registrationClosesAt: at(50), quota, feeMyr: '100', venue: '', notes: '', description: '' }, 'rq-setup-batch-0001'], requestId: 'rq-setup-batch-0001' }, deps);
  if (!c.ok) throw new Error('batchCreate ' + c.error);
  const o = g.gsv3HandleRpc_({ action: 'v3.batchStatus', args: [admin.token, admin.csrf, c.data.batchId, 'OPEN', c.data.version, c.data.batchId], requestId: 'rq-setup-open-00001' }, deps);
  if (!o.ok) throw new Error('open ' + o.error + ' ' + JSON.stringify(o));
  const ps = g.gsv3HandleRpc_({ action: 'v3.portalSet', args: [admin.token, admin.csrf, true, 'BUKA'], requestId: 'rq-setup-portal-0001' }, deps);
  if (!ps.ok) throw new Error('portalSet ' + ps.error);
  return { dir, deps, admin, batchId: c.data.batchId, stats };
}

(async () => {
  const assert = require('node:assert/strict');

  await test('16 proses berebut 5 tempat (hold → hantar dengan slip): tepat 5 berjaya, No. Daftar D001–D005 unik, tiada lebihan kuota', async () => {
    const W = setup(5);
    const parents = Array.from({ length: 16 }, (_, i) => Object.assign(login(g, W.deps, i + 1), { n: i + 1 }));
    const res = await runWorkers(parents.map(p => ({ kind: 'register', dir: W.dir, token: p.token, csrf: p.csrf, batchId: W.batchId, n: p.n })));
    const holds = res.flatMap(r => r.calls.filter(c => c.name === 'hold'));
    const subs = res.flatMap(r => r.calls.filter(c => c.name === 'submit'));
    const okHolds = holds.filter(c => c.ok).length, okSubs = subs.filter(c => c.ok);
    const nos = okSubs.map(c => c.data.registrationNo).sort();
    const regs = W.deps.store.list('REGISTRATIONS').filter(r => r.batchId === W.batchId && r.status !== 'CANCELLED');
    const ov = overlap(res, 'hold');
    evidence.push({ scenario: 'quota-contention', workers: 16, quota: 5, okHolds, okSubmits: okSubs.length, codes: holds.filter(c => !c.ok).map(c => c.code), registrationNos: nos, overlap: ov,
      lockAcquisitions: res.reduce((n, r) => n + r.stats.locks, 0), unlockedWrites: res.reduce((n, r) => n + r.stats.unlockedWrites, 0) });
    assert.equal(okHolds, 5); assert.equal(okSubs.length, 5); assert.equal(regs.length, 5);
    assert.ok(holds.filter(c => !c.ok).every(c => c.code === 'QUOTA_FULL'), JSON.stringify(holds.map(c => c.code)));
    assert.deepEqual(nos.map(x => x.slice(-4)), ['D001', 'D002', 'D003', 'D004', 'D005']);
    assert.ok(ov.overlappingPairs > 0 && ov.maxInFlight >= 4, 'panggilan mesti benar-benar bertindih: ' + JSON.stringify(ov));
    assert.equal(res.reduce((n, r) => n + r.stats.unlockedWrites, 0), 0, 'tiada tulisan stor di luar kunci dalam laluan ibu bapa');
  });

  await test('12 proses memainkan semula NONCE + token Google yang sama serentak: tepat 1 sesi, 11 AUTH', async () => {
    const W = setup(5);
    const secret = crypto.randomBytes(32).toString('hex');
    const b = g.gsv3HandleRpc_({ action: 'v3.authBegin', args: [W.deps.env.sha256B64Url(secret), 'PARENT'], requestId: 'rq-nonce-begin-001' }, W.deps);
    const cred = credential(b.data.nonce, 77);
    const res = await runWorkers(Array.from({ length: 12 }, () => ({ kind: 'nonceReplay', dir: W.dir, nonce: b.data.nonce, secret, cred })));
    const calls = res.flatMap(r => r.calls), ok = calls.filter(c => c.ok);
    const ov = overlap(res);
    evidence.push({ scenario: 'nonce-replay', workers: 12, sessions: ok.length, codes: calls.filter(c => !c.ok).map(c => c.code), overlap: ov });
    assert.equal(ok.length, 1);
    assert.ok(calls.filter(c => !c.ok).every(c => c.code === 'AUTH'));
    assert.ok(ov.overlappingPairs > 0, JSON.stringify(ov));
  });

  await test('8 proses menghantar SEMULA kunci idempotensi + kandungan sama serentak: satu pendaftaran, satu fail slip, semua No. Daftar sama', async () => {
    const W = setup(5);
    const p = login(g, W.deps, 41);
    const k = 'hold' + crypto.randomBytes(10).toString('hex');
    const h = g.gsv3HandleRpc_({ action: 'v3.parentHold', args: [p.token, p.csrf, W.batchId, k], requestId: k }, W.deps);
    assert.ok(h.ok, h.error);
    const key = 'sub' + crypto.randomBytes(10).toString('hex');
    const res = await runWorkers(Array.from({ length: 8 }, () => ({ kind: 'sameKey', dir: W.dir, token: p.token, csrf: p.csrf, batchId: W.batchId, holdKey: h.data.holdKey, n: 41, key })));
    const calls = res.flatMap(r => r.calls);
    const nos = new Set(calls.filter(c => c.ok).map(c => c.data.registrationNo));
    const regs = W.deps.store.list('REGISTRATIONS').filter(r => r.batchId === W.batchId);
    const slipFiles = fs.readdirSync(path.join(W.dir, 'slips')).length;
    const ov = overlap(res);
    evidence.push({ scenario: 'same-key-retry', workers: 8, ok: calls.filter(c => c.ok).length, codes: calls.filter(c => !c.ok).map(c => c.code), distinctNos: [...nos], registrations: regs.length, slipFiles, overlap: ov });
    assert.equal(regs.length, 1); assert.equal(slipFiles, 1);
    assert.ok(nos.size <= 1);
    // Yang tidak berjaya mesti IN_PROGRESS (pelanggan cuba semula); tiada kod lain.
    assert.ok(calls.every(c => c.ok || c.code === 'IN_PROGRESS'), JSON.stringify(calls.map(c => c.code)));
    assert.ok(calls.some(c => c.ok));
    assert.ok(ov.overlappingPairs > 0, JSON.stringify(ov));
  });

  await test('Kunci sama, kandungan BERBEZA serentak (4 + 4 proses): tiada pendaftaran berganda; yang berbeza IDEMPOTENCY_MISMATCH/IN_PROGRESS', async () => {
    const W = setup(5);
    const p = login(g, W.deps, 42);
    const k = 'hold' + crypto.randomBytes(10).toString('hex');
    const h = g.gsv3HandleRpc_({ action: 'v3.parentHold', args: [p.token, p.csrf, W.batchId, k], requestId: k }, W.deps);
    const key = 'sub' + crypto.randomBytes(10).toString('hex');
    const res = await runWorkers([...Array.from({ length: 4 }, () => ({ kind: 'sameKey', dir: W.dir, token: p.token, csrf: p.csrf, batchId: W.batchId, holdKey: h.data.holdKey, n: 42, key, ref: 'REF-A' })),
      ...Array.from({ length: 4 }, () => ({ kind: 'sameKey', dir: W.dir, token: p.token, csrf: p.csrf, batchId: W.batchId, holdKey: h.data.holdKey, n: 42, key, ref: 'REF-B' }))]);
    const calls = res.flatMap(r => r.calls);
    const regs = W.deps.store.list('REGISTRATIONS').filter(r => r.batchId === W.batchId);
    evidence.push({ scenario: 'same-key-different-payload', workers: 8, codes: calls.map(c => c.ok ? 'OK' : c.code), registrations: regs.length, overlap: overlap(res) });
    assert.ok(regs.length <= 1);
    const okRefs = new Set(calls.filter(c => c.ok).map(c => c.data.registrationNo));
    assert.ok(okRefs.size <= 1);
    assert.ok(calls.every(c => c.ok || ['IN_PROGRESS', 'IDEMPOTENCY_MISMATCH'].includes(c.code)), JSON.stringify(calls.map(c => c.code)));
  });

  await test('6 proses ADMIN mengesahkan bayaran yang sama serentak: satu No. Resit sahaja (R001), semua memulangkan nombor sama', async () => {
    const W = setup(5);
    const p = login(g, W.deps, 43);
    const k = 'hold' + crypto.randomBytes(10).toString('hex');
    const h = g.gsv3HandleRpc_({ action: 'v3.parentHold', args: [p.token, p.csrf, W.batchId, k], requestId: k }, W.deps);
    const sk = 'sub' + crypto.randomBytes(10).toString('hex');
    const s = g.gsv3HandleRpc_({ action: 'v3.regSubmit', args: [p.token, p.csrf, regPayload(W.batchId, h.data.holdKey, 43), sk], requestId: sk }, W.deps);
    assert.ok(s.ok, s.error);
    const reg = W.deps.store.list('REGISTRATIONS').find(r => r.batchId === W.batchId);
    const res = await runWorkers(Array.from({ length: 6 }, (_, i) => ({ kind: 'approve', dir: W.dir, token: W.admin.token, csrf: W.admin.csrf, registrationId: reg.registrationId, paymentId: reg.currentPaymentId, key: 'apv' + crypto.randomBytes(8).toString('hex') + i })));
    const calls = res.flatMap(r => r.calls);
    const receipts = new Set(calls.filter(c => c.ok).map(c => c.data.receiptNo));
    const after = W.deps.store.get('REGISTRATIONS', reg.registrationId);
    evidence.push({ scenario: 'concurrent-approve', workers: 6, ok: calls.filter(c => c.ok).length, firstTime: calls.filter(c => c.ok && !c.data.duplicate).length, receipts: [...receipts], overlap: overlap(res) });
    assert.equal(calls.filter(c => c.ok).length, 6);
    assert.equal(calls.filter(c => c.ok && !c.data.duplicate).length, 1);
    assert.equal(receipts.size, 1); assert.match([...receipts][0], /-R001$/);
    assert.equal(after.receiptNo, [...receipts][0]);
  });

  const outDir = process.env.EVIDENCE;
  console.log('\nBUKTI KONKURENSI (proses OS berasingan, BUKAN GAS):\n' + JSON.stringify(evidence, null, 1));
  if (outDir) fs.writeFileSync(path.join(outDir, 'concurrency-multiprocess-evidence.json'), JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, cpus: os.cpus().length, note: 'Proses OS berasingan + stor fail + kunci mkdir. Bukan Apps Script.', evidence }, null, 1));
  console.log(`\n${count} lulus, ${failed} gagal`);
  process.exitCode = failed ? 1 : 0;
})();
