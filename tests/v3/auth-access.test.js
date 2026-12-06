'use strict';
// FASA 4 (r2) — Google Sign-In aliran ID token + nonce sekali guna, pengikat tab, tuntutan token, senarai
// diluluskan, sesi, CSRF, portal penjaga DIMATIKAN, pengasingan data penjaga (lapisan servis), penghala RPC.
// Google DIPALSUKAN sepenuhnya (tiada rangkaian): verifyIdToken tiruan hanya menerima token yang "dikeluarkan".
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadV3, makeCtx, test, done, throwsCode, sha256Hex } = require('./_load.js');
const g = loadV3();

const CLIENT = '123456789012-gsv3stagingabcdefghijklmnop.apps.googleusercontent.com';
const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = claims => [b64url(JSON.stringify({ alg: 'RS256' })), b64url(JSON.stringify(claims)), b64url('tandatangan-palsu')].join('.');

function makeEnv(opts) {
  opts = opts || {};
  const cache = new Map();
  const clock = { t: Date.UTC(2027, 0, 10, 1, 0, 0) };
  const issued = new Map(); // jwt -> claims (Google tiruan; seperti tokeninfo: tandatangan sah = dikeluarkan oleh Google)
  const env = {
    config: { clientId: CLIENT, bootstrapAdmins: opts.bootstrap || [] },
    cache: { get: k => { const v = cache.get(k); return v && v.exp > clock.t ? v.v : null; }, put: (k, v, ttl) => cache.set(k, { v, exp: clock.t + ttl * 1000 }), remove: k => cache.delete(k) },
    randomHex: n => crypto.randomBytes(n).toString('hex'),
    sha256Hex,
    sha256B64Url: s => b64url(crypto.createHash('sha256').update(String(s), 'ascii').digest()),
    verifyIdToken: t => { env.verifications++; if (!issued.has(t)) throw g.GsV3Error('AUTH', 'Google menolak token log masuk.'); return JSON.parse(JSON.stringify(issued.get(t))); },
    now: () => clock.t, verifications: 0, lock: g.gsv3MemoryLock_()
  };
  return { env, cache, clock, issued };
}
const claimsFor = (w, email, sub, nonce, over) => Object.assign({ iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub, email, email_verified: 'true',
  iat: String(Math.floor(w.clock.t / 1000)), exp: String(Math.floor(w.clock.t / 1000) + 3600), name: 'Ujian', nonce }, over || {});
/** Google tiruan mengeluarkan ID token untuk nonce yang diberi (seperti GIS callback). */
const googleIssue = (w, email, sub, nonce, over) => { const t = jwt(claimsFor(w, email, sub, nonce, over)); w.issued.set(t, claimsFor(w, email, sub, nonce, over)); return t; };
/** Aliran penuh seperti pelayar: rahsia tab -> cabaran -> begin(nonce) -> Google(ID token) -> exchange. */
function signIn(w, store, portal, email, sub, over, tamper) {
  const tabSecret = crypto.randomBytes(32).toString('hex');
  const begin = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(tabSecret), portal);
  const cred = googleIssue(w, email, sub, begin.nonce, over);
  const t = Object.assign({ nonce: begin.nonce, tabSecret, cred }, tamper ? tamper(begin, tabSecret, cred) : {});
  return g.gsv3AuthExchange_(w.env, store, t.nonce, t.tabSecret, t.cred);
}
const grant = (store, email, role, over) => store.insert('ROLE_GRANTS', Object.assign({ grantId: 'GRT-' + email + role, email, googleSub: '', role, status: 'ACTIVE', grantedBy: 'owner', grantedAt: '2027-01-01T00:00:00+08:00' }, over || {}));
const freshStore = () => g.gsv3MemoryStore_();

/* ---------- Konfigurasi ---------- */
test('tanpa client ID -> NOT_CONFIGURED (gagal tertutup); tiada client secret diperlukan langsung', () => {
  const w = makeEnv(); w.env.config = { clientId: '' };
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF'), 'NOT_CONFIGURED');
  w.env.config = { clientId: CLIENT };
  assert.ok(g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF').nonce, 'client ID awam sahaja mencukupi');
});
test('begin: cabaran base64url 43 aksara; nonce 256-bit; TTL 10 minit; nonce mentah tidak disimpan', () => {
  const w = makeEnv();
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'pendek', 'STAFF'), 'VALIDATION');
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'ADMIN'), 'VALIDATION');
  const r = g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF');
  assert.match(r.nonce, /^[a-f0-9]{64}$/); assert.equal(r.clientId, CLIENT); assert.equal(r.expiresIn, 600);
  assert(!JSON.stringify([...w.cache.entries()]).includes(r.nonce), 'nonce mentah tidak disimpan');
});
test('portal PARENT (6 Dis OWNER GO: hidup di production); staging tanpa suis QA -> FEATURE_DISABLED; bendera beku', () => {
  const w = makeEnv();
  const F = require('node:vm').runInContext('GSV3_FEATURES', g);
  assert.equal(F.parentPortal, true);
  assert(Object.isFrozen(F), 'tidak boleh diubah pada runtime');
  // persekitaran ujian makeEnv = staging tanpa GSV3_PARENT_PORTAL=qa -> masih ditutup
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'PARENT'), 'FEATURE_DISABLED');
  throwsCode(() => g.gsv3ResolveRole_(w.env, freshStore(), 'PARENT', { email: 'x@contoh.test', sub: '12345678' }), 'FEATURE_DISABLED');
  assert.equal(g.gsv3ParentEnabled_({ env: 'production' }), true);
});
test('had kadar: lebih 30 authBegin seminit ditolak RATE_LIMIT; pulih minit berikutnya', () => {
  const w = makeEnv();
  w.clock.t = Math.floor(w.clock.t / 60000) * 60000; // mula minit baharu
  for (let i = 0; i < 30; i++) g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF');
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF'), 'RATE_LIMIT');
  w.clock.t += 60000;
  assert.ok(g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF').nonce);
});

/* ---------- Kebenaran: Google sahaja TIDAK memberi admin ---------- */
test('akaun Google sah tanpa geran -> FORBIDDEN di portal STAFF', () => {
  const w = makeEnv(); const s = freshStore();
  throwsCode(() => signIn(w, s, 'STAFF', 'orang.awam@gmail.com', '1111111111'), 'FORBIDDEN');
});
test('geran ADMIN aktif -> ADMIN; geran URUSETIA -> URUSETIA; geran dibatalkan -> FORBIDDEN', () => {
  const w = makeEnv(); const s = freshStore();
  grant(s, 'admin@contoh.test', 'ADMIN'); grant(s, 'staf@contoh.test', 'URUSETIA'); grant(s, 'lama@contoh.test', 'ADMIN', { status: 'REVOKED' });
  assert.equal(signIn(w, s, 'STAFF', 'Admin@Contoh.test', '2222222222').role, 'ADMIN');
  assert.equal(signIn(w, s, 'STAFF', 'staf@contoh.test', '3333333333').role, 'URUSETIA');
  throwsCode(() => signIn(w, s, 'STAFF', 'lama@contoh.test', '4444444444'), 'FORBIDDEN');
});
test('geran dipin pada Google sub semasa log masuk pertama; sub lain dengan e-mel sama ditolak', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  signIn(w, s, 'STAFF', 'admin@contoh.test', '5555555555');
  assert.equal(s.list('ROLE_GRANTS')[0].googleSub, '5555555555');
  throwsCode(() => signIn(w, s, 'STAFF', 'admin@contoh.test', '6666666666'), 'FORBIDDEN');
});
test('e-mel bootstrap (Script Properties) -> ADMIN; selain itu tidak', () => {
  const w = makeEnv({ bootstrap: ['pemilik@contoh.test'] }); const s = freshStore();
  assert.equal(signIn(w, s, 'STAFF', 'pemilik@contoh.test', '7777777777').role, 'ADMIN');
  throwsCode(() => signIn(w, s, 'STAFF', 'pemilik2@contoh.test', '7777777778'), 'FORBIDDEN');
});

/* ---------- Pengesahan token & aliran ---------- */
test('tuntutan ID token: iss/aud(tunggal)/azp/exp/iat/email_verified/sub/email/nonce disemak', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const now = Math.floor(w.clock.t / 1000);
  for (const bad of [{ iss: 'https://evil.example' }, { aud: '999-lain.apps.googleusercontent.com' }, { aud: [CLIENT, 'lain'] }, { azp: 'lain' },
    { exp: String(now - 600) }, { email_verified: 'false' }, { iat: String(now + 3600) }, { sub: 'bukan-nombor' }, { email: 'tanpa-at' },
    { nonce: 'f'.repeat(64) }, { nonce: undefined }])
    throwsCode(() => signIn(w, s, 'STAFF', 'admin@contoh.test', '9999999999', bad), 'AUTH');
});
test('token tidak dikeluarkan Google (tandatangan palsu / diubah) ditolak oleh pengesah', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  throwsCode(() => signIn(w, s, 'STAFF', 'admin@contoh.test', '1010101010', {}, (b) => ({ cred: jwt(claimsFor(w, 'admin@contoh.test', '1010101010', b.nonce)) + 'x' })), 'AUTH');
  throwsCode(() => signIn(w, s, 'STAFF', 'admin@contoh.test', '1010101010', {}, (b) => ({ cred: 'bukan.jwt' })), 'AUTH');
});
test('main semula (replay): ID token sah yang sama ditolak kali kedua kerana nonce telah digunakan', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const tab = crypto.randomBytes(32).toString('hex');
  const begin = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(tab), 'STAFF');
  const cred = googleIssue(w, 'admin@contoh.test', '1212121212', begin.nonce);
  assert.equal(g.gsv3AuthExchange_(w.env, s, begin.nonce, tab, cred).role, 'ADMIN');
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, begin.nonce, tab, cred), 'AUTH');
  // token yang sama dengan nonce BAHARU juga ditolak (nonce dalam token tidak sepadan)
  const begin2 = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(tab), 'STAFF');
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, begin2.nonce, tab, cred), 'AUTH');
});
test('pengikat tab tidak sepadan ditolak SEBELUM token dihantar kepada Google; nonce tetap dibakar', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const tab = crypto.randomBytes(32).toString('hex');
  const begin = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(tab), 'STAFF');
  const cred = googleIssue(w, 'admin@contoh.test', '1313131313', begin.nonce);
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, begin.nonce, crypto.randomBytes(32).toString('hex'), cred), 'AUTH');
  assert.equal(w.env.verifications, 0);
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, begin.nonce, tab, cred), 'AUTH');
});
test('nonce tamat selepas 10 minit', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const tab = crypto.randomBytes(32).toString('hex');
  const begin = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(tab), 'STAFF');
  w.clock.t += 601 * 1000;
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, begin.nonce, tab, googleIssue(w, 'admin@contoh.test', '1414141414', begin.nonce)), 'AUTH');
});
test('nonce dipalsukan / format salah / token terlalu panjang ditolak', () => {
  const w = makeEnv(); const s = freshStore();
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, 'f'.repeat(64), 'v'.repeat(64), 'a.b.c'), 'AUTH');
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, 'upkk-admin-v23-' + 'a'.repeat(64), 'v'.repeat(64), 'a.b.c'), 'AUTH');
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, 'f'.repeat(64), 'v'.repeat(64), 'a.' + 'b'.repeat(5000) + '.c'), 'AUTH');
});

/* ---------- Sesi & CSRF ---------- */
test('sesi: token 256-bit, hanya hash disimpan; CSRF wajib untuk mutasi', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const sess = signIn(w, s, 'STAFF', 'admin@contoh.test', '1515151515');
  assert.match(sess.token, /^[a-f0-9]{64}$/); assert.match(sess.csrf, /^[a-f0-9]{32}$/);
  const dump = JSON.stringify([...w.cache.entries()]);
  assert(!dump.includes(sess.token) && !dump.includes(sess.csrf), 'token/CSRF mentah tidak disimpan');
  assert.equal(g.gsv3SessionRead_(w.env, s, sess.token, {}).role, 'ADMIN');
  throwsCode(() => g.gsv3SessionRead_(w.env, s, sess.token, { mutate: true }), 'CSRF');
  throwsCode(() => g.gsv3SessionRead_(w.env, s, sess.token, { mutate: true, csrf: 'a'.repeat(32) }), 'CSRF');
  assert.equal(g.gsv3SessionRead_(w.env, s, sess.token, { mutate: true, csrf: sess.csrf }).email, 'admin@contoh.test');
});
test('sesi tamat selepas 30 minit tidak aktif; had mutlak 4 jam walaupun aktif', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const a = signIn(w, s, 'STAFF', 'admin@contoh.test', '1616161616');
  w.clock.t += 1801 * 1000; throwsCode(() => g.gsv3SessionRead_(w.env, s, a.token), 'AUTH');
  const b = signIn(w, s, 'STAFF', 'admin@contoh.test', '1616161616');
  for (let i = 0; i < 8; i++) { w.clock.t += 29 * 60 * 1000; g.gsv3SessionRead_(w.env, s, b.token); }
  w.clock.t += 29 * 60 * 1000; throwsCode(() => g.gsv3SessionRead_(w.env, s, b.token), 'AUTH');
});
test('geran dibatalkan semasa sesi aktif -> permintaan seterusnya ditolak serta-merta', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'staf@contoh.test', 'URUSETIA');
  const a = signIn(w, s, 'STAFF', 'staf@contoh.test', '1717171717');
  const gr = s.list('ROLE_GRANTS')[0]; s.update('ROLE_GRANTS', gr.grantId, Object.assign(gr, { status: 'REVOKED' }));
  throwsCode(() => g.gsv3SessionRead_(w.env, s, a.token), 'AUTH');
});
test('log keluar membatalkan token di pelayan; sesi PARENT lama ditolak semasa portal dimatikan', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const a = signIn(w, s, 'STAFF', 'admin@contoh.test', '1818181818');
  g.gsv3SessionDestroy_(w.env, a.token); throwsCode(() => g.gsv3SessionRead_(w.env, s, a.token), 'AUTH');
  const p = g.gsv3SessionCreate_(w.env, { email: 'ibu@contoh.test', sub: '1919191919' }, 'PARENT');
  throwsCode(() => g.gsv3SessionRead_(w.env, s, p.token), 'AUTH');
});

/* ---------- Penghala RPC ---------- */
function rpcWorld() {
  const w = makeEnv(); const ctx = makeCtx(g, { now: '2027-01-10T09:00' });
  grant(ctx.store, 'admin@contoh.test', 'ADMIN'); grant(ctx.store, 'staf@contoh.test', 'URUSETIA');
  w.clock.t = ctx.now();
  let n = 0;
  const deps = { env: w.env, store: ctx.store, lock: ctx.lock, now: () => w.clock.t, newId: p => p + '-R' + String(++n).padStart(6, '0'), sha256Hex, qaMode: false };
  const rpc = (action, ...args) => g.gsv3HandleRpc_({ action, args }, deps);
  const rpcId = (requestId, action, ...args) => g.gsv3HandleRpc_({ action, args, requestId }, deps);
  return { w, ctx, deps, rpc, rpcId };
}
const input = () => ({ name: 'Batch RPC', programmeYear: 2027, programmeType: 'DAY_PROGRAMME', startAt: '2027-03-06T08:00', endAt: '2027-03-06T17:00',
  registrationOpensAt: '2027-01-11T09:00', registrationClosesAt: '2027-03-01T09:00', quota: 3, feeMyr: '50' });
test('RPC: tindakan tidak dikenali / bilangan argumen salah ditolak', () => {
  const { rpc } = rpcWorld();
  assert.equal(rpc('gsSelfCheckin', {}).code, 'VALIDATION', 'tindakan GS26 tidak wujud dalam V3');
  assert.equal(rpc('v3.batchList').code, 'VALIDATION');
  assert.equal(rpc('__proto__').code, 'VALIDATION');
  assert.equal(g.gsv3HandleRpc_(null, {}).ok, false);
});
test('RPC: matriks akses ADMIN / URUSETIA / tanpa log masuk / CSRF', () => {
  const { w, ctx, rpc } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2020202020');
  const staf = signIn(w, ctx.store, 'STAFF', 'staf@contoh.test', '2121212121');
  const created = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-00000001');
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(rpc('v3.batchList', staf.token).ok, true, 'urusetia boleh baca');
  assert.equal(rpc('v3.batchCreate', staf.token, staf.csrf, input(), 'req-rpc-00000002').code, 'FORBIDDEN');
  assert.equal(rpc('v3.batchStatus', staf.token, staf.csrf, created.data.batchId, 'OPEN', 1, created.data.batchId).code, 'FORBIDDEN');
  assert.equal(rpc('v3.batchDelete', staf.token, staf.csrf, created.data.batchId, 1, created.data.batchId).code, 'FORBIDDEN');
  assert.equal(rpc('v3.audit', staf.token, created.data.batchId).code, 'FORBIDDEN');
  assert.equal(rpc('v3.auditVerify', staf.token).code, 'FORBIDDEN');
  assert.equal(rpc('v3.batchList', 'f'.repeat(64)).code, 'AUTH');
  assert.equal(rpc('v3.batchCreate', admin.token, '', input(), 'req-rpc-00000003').code, 'CSRF', 'mutasi tanpa CSRF');
  assert.equal(rpc('v3.batchCreate', admin.token, staf.csrf, input(), 'req-rpc-00000003').code, 'CSRF', 'CSRF sesi lain');
  assert.equal(rpc('v3.logout', admin.token, '').code, 'CSRF', 'log keluar juga perlukan CSRF');
  assert.equal(ctx.store.list('BATCHES').length, 1);
});
test('RPC: semua tindakan portal penjaga ditolak FEATURE_DISABLED sebelum sebarang bacaan data', () => {
  const { rpc, deps } = rpcWorld();
  let reads = 0; const list = deps.store.list; deps.store.list = t => { reads++; return list(t); };
  assert.equal(rpc('v3.publicBatches').code, 'FEATURE_DISABLED');
  assert.equal(rpc('v3.regSubmit', 'f'.repeat(64), 'a'.repeat(32), {}, 'idem-0000000000001').code, 'FEATURE_DISABLED');
  assert.equal(rpc('v3.myRecords', 'f'.repeat(64), '').code, 'FEATURE_DISABLED');
  // r3: semua tindakan ibu bapa + Payment Administration juga gagal tertutup apabila portal dimatikan (production).
  for (const [a, args] of [['v3.parentProfile', ['f'.repeat(64)]], ['v3.parentHold', ['f'.repeat(64), 'a'.repeat(32), 'GS2027-B01', 'idem-0000000000002']],
    ['v3.slipReupload', ['f'.repeat(64), 'a'.repeat(32), 'REG-1234', {}, 'idem-0000000000003']], ['v3.payList', ['f'.repeat(64), 'GS2027-B01']],
    ['v3.payDetail', ['f'.repeat(64), 'REG-1234']], ['v3.slipView', ['f'.repeat(64), 'PAY-1234']], ['v3.payApprove', ['f'.repeat(64), 'a'.repeat(32), 'REG-1234', 'PAY-1234']],
    ['v3.payReject', ['f'.repeat(64), 'a'.repeat(32), 'REG-1234', 'PAY-1234', 'sebab ujian']], ['v3.opsList', ['f'.repeat(64)]], ['v3.opsAbandon', ['f'.repeat(64), 'a'.repeat(32), 'OP-X', 'OP-X']]])
    assert.equal(rpc(a, ...args).code, 'FEATURE_DISABLED', a);
  assert.equal(rpc('v3.registrationSubmit', 'f'.repeat(64), 'a'.repeat(32), 'GS2027-B01', {}, 'idem-0000000000001').code, 'VALIDATION', 'tindakan r2 lama dibuang');
  assert.equal(rpc('v3.authBegin', 'a'.repeat(43), 'PARENT').code, 'FEATURE_DISABLED');
  assert.equal(reads, 0);
});
test('RPC: ralat medan dipulangkan untuk UI; ralat dalaman tidak didedahkan dan ditanda uncertain', () => {
  const { w, ctx, rpc, deps } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2323232323');
  const bad = rpc('v3.batchCreate', admin.token, admin.csrf, Object.assign(input(), { quota: 0, feeMyr: '-1' }), 'req-rpc-00000004');
  assert.equal(bad.code, 'VALIDATION'); assert(bad.fields.quota && bad.fields.feeMyr);
  const orig = deps.store.insert;
  deps.store.insert = () => { throw new Error('Service Spreadsheets failed: rahsia dalaman'); };
  const boom = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-00000005');
  assert.equal(boom.uncertain, true); assert(!/rahsia dalaman/.test(boom.error)); assert(['INTERNAL', 'WRITE_FAILED'].includes(boom.code));
  deps.store.insert = orig;
});
test('RPC: kunci __proto__ / medan asing dalam data batch ditolak (cipta dan kemaskini)', () => {
  const { w, ctx, rpc } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2626262626');
  const evil = JSON.parse(JSON.stringify(input()).replace('{', '{"__proto__":{"status":"OPEN"},"status":"OPEN",'));
  const c = rpc('v3.batchCreate', admin.token, admin.csrf, evil, 'req-rpc-00000010');
  assert.equal(c.code, 'VALIDATION'); assert(c.fields.__proto__ !== undefined || Object.prototype.hasOwnProperty.call(c.fields, '__proto__')); assert(c.fields.status);
  const ok = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-00000011').data;
  const u = rpc('v3.batchUpdate', admin.token, admin.csrf, ok.batchId, JSON.parse('{"__proto__":{"name":"X"},"quota":5}'), 1, '');
  assert.equal(u.code, 'VALIDATION');
  assert.equal(rpc('v3.batchUpdate', admin.token, admin.csrf, ok.batchId, { createdBy: 'penyerang' }, 1, '').code, 'VALIDATION');
  assert.equal(ctx.store.get('BATCHES', ok.batchId).version, 1);
});
test('RPC: requestId klien yang sama untuk batchUpdate/batchStatus tidak menggandakan perubahan', () => {
  const { w, ctx, rpcId } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2727272727');
  const b = rpcId('req-rpc-c0000001', 'v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-c0000001').data;
  const u1 = rpcId('req-rpc-u0000001', 'v3.batchUpdate', admin.token, admin.csrf, b.batchId, { quota: 9 }, 1, '');
  const u2 = rpcId('req-rpc-u0000001', 'v3.batchUpdate', admin.token, admin.csrf, b.batchId, { quota: 9 }, 1, '');
  assert.equal(u1.ok, true); assert.equal(u2.ok, true); assert.equal(u2.data.duplicate, true); assert.equal(u2.data.version, 2);
  const s1 = rpcId('req-rpc-s0000001', 'v3.batchStatus', admin.token, admin.csrf, b.batchId, 'OPEN', 2, b.batchId);
  const s2 = rpcId('req-rpc-s0000001', 'v3.batchStatus', admin.token, admin.csrf, b.batchId, 'OPEN', 2, b.batchId);
  assert.equal(s1.data.status, 'OPEN'); assert.equal(s2.data.duplicate, true); assert.equal(s2.data.version, 3);
  assert.equal(ctx.store.list('AUDIT_LOG').filter(a => a.entityId === b.batchId).length, 3, 'satu audit setiap perubahan sebenar');
});
test('RPC: probe QA hanya ADMIN + GSV3_QA_MODE + batch berlabel [QA]', () => {
  const { w, ctx, rpc, deps } = rpcWorld();
  let admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2828282828');
  const b = rpc('v3.batchCreate', admin.token, admin.csrf, Object.assign(input(), { name: '[QA] ujian' }), 'req-rpc-q0000001').data;
  const n = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-q0000002').data;
  rpc('v3.batchStatus', admin.token, admin.csrf, b.batchId, 'OPEN', 1, b.batchId);
  rpc('v3.batchStatus', admin.token, admin.csrf, n.batchId, 'OPEN', 1, n.batchId);
  w.clock.t = g.gsv3ParseMyt_('2027-01-12T09:00'); // sesi lama tamat (tidak aktif > 30 minit): log masuk semula
  admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2828282828');
  const staf = signIn(w, ctx.store, 'STAFF', 'staf@contoh.test', '2929292929');
  assert.equal(rpc('v3.qaReserve', admin.token, admin.csrf, b.batchId, 'qa-key-000000000001').code, 'FEATURE_DISABLED');
  deps.qaMode = true;
  assert.equal(rpc('v3.qaReserve', staf.token, staf.csrf, b.batchId, 'qa-key-000000000002').code, 'FORBIDDEN');
  assert.equal(rpc('v3.qaReserve', admin.token, admin.csrf, n.batchId, 'qa-key-000000000003').code, 'FORBIDDEN', 'bukan batch [QA]');
  const ok = rpc('v3.qaReserve', admin.token, admin.csrf, b.batchId, 'qa-key-000000000004');
  assert.equal(ok.ok, true); assert.ok(ok.data.timing.lockedAt >= ok.data.timing.startedAt);
  for (let i = 0; i < 2; i++) rpc('v3.qaReserve', admin.token, admin.csrf, b.batchId, 'qa-key-00000000010' + i);
  const full = rpc('v3.qaReserve', admin.token, admin.csrf, b.batchId, 'qa-key-000000000020');
  assert.equal(full.code, 'QUOTA_FULL'); assert.ok(JSON.parse(full.fields._timing).finishedAt);
});

/* ---------- Penjaga: rekod sendiri sahaja (lapisan servis; RPC dimatikan) ---------- */
test('servis: penjaga hanya melihat peserta yang dipaut kepada Google sub mereka; ID peserta orang lain -> FORBIDDEN', () => {
  const ctx = makeCtx(g, { now: '2027-01-10T09:00' });
  const b = g.gsv3SvcCreateBatch_(ctx, input(), 'req-svc-00000007');
  g.gsv3SvcSetStatus_(ctx, b.batchId, 'OPEN', 1, b.batchId);
  ctx.store.setMeta('PARENT_REG_OPEN', '1');
  ctx.at('2027-01-12T09:00');
  const slips = g.gsv3MemorySlips_();
  const as = (email, sub) => Object.assign({}, ctx, { actor: { email, sub, role: 'PARENT' }, slips, parent: { enabled: true, qaOnly: false } });
  const A = as('ibu.a@contoh.test', '3030303030'), B = as('ibu.b@contoh.test', '3131313131');
  const P = require('./_parent.js');
  g.gsv3SvcRegSubmit_(A, P.payload(b.batchId, 1, { child: { fullName: 'Anak Satu' }, payment: { paidOn: '2027-01-11' } }), 'idem-svc-a-000001');
  g.gsv3SvcRegSubmit_(B, P.payload(b.batchId, 2, { child: { fullName: 'Anak Dua' }, payment: { paidOn: '2027-01-11' } }), 'idem-svc-b-000001');
  const mineA = g.gsv3SvcMyRecords_(A, null).participants;
  assert.equal(mineA.length, 1); assert.equal(mineA[0].fullName, 'Anak Satu');
  const otherId = g.gsv3SvcMyRecords_(B, null).participants[0].participantId;
  throwsCode(() => g.gsv3SvcMyRecords_(A, otherId), 'FORBIDDEN');
  assert.equal(g.gsv3SvcMyRecords_(as('ibu.a@contoh.test', '3939393939'), null).participants.length, 0, 'e-mel sama, sub lain');
  const link = ctx.store.list('GUARDIAN_LINKS')[0]; ctx.store.update('GUARDIAN_LINKS', link.linkId, Object.assign(link, { status: 'REVOKED' }));
  assert.equal(g.gsv3SvcMyRecords_(A, null).participants.length, 0);
  throwsCode(() => g.gsv3SvcGetBatch_(A, b.batchId), 'FORBIDDEN');
});

done('auth/access tests passed; GOOGLE MOCKED, NO NETWORK CALLS.');
