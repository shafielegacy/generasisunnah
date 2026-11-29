'use strict';
// FASA 4 — Google Sign-In + kawalan akses: state/PKCE, tuntutan token, senarai diluluskan, sesi, CSRF,
// akses penjaga kepada rekod sendiri sahaja, dan penghala RPC. Google DIPALSUKAN sepenuhnya (tiada rangkaian).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadV3, makeCtx, test, done, throwsCode } = require('./_load.js');
const g = loadV3();

const CLIENT = '123456789012-gsv3stagingabcdefghijklmnop.apps.googleusercontent.com';
const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = claims => [b64url(JSON.stringify({ alg: 'RS256' })), b64url(JSON.stringify(claims)), 'tandatangan-palsu'].join('.');

function makeEnv(opts) {
  opts = opts || {};
  const cache = new Map();
  const clock = { t: Date.UTC(2027, 0, 10, 1, 0, 0) };
  const google = new Map(); // code -> claims (Google tiruan)
  const env = {
    config: { clientId: CLIENT, clientSecret: 'rahsia-ujian-bukan-sebenar', bootstrapAdmins: opts.bootstrap || [] },
    cache: { get: k => { const v = cache.get(k); return v && v.exp > clock.t ? v.v : null; }, put: (k, v, ttl) => cache.set(k, { v, exp: clock.t + ttl * 1000 }), remove: k => cache.delete(k) },
    randomHex: n => crypto.randomBytes(n).toString('hex'),
    sha256Hex: s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex'),
    sha256B64Url: s => b64url(crypto.createHash('sha256').update(String(s), 'ascii').digest()),
    decodeJwtPayload: t => JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString('utf8')),
    exchangeCode: (code, c) => { env.exchanges++; assert.equal(c.clientSecret, 'rahsia-ujian-bukan-sebenar'); if (!google.has(code)) throw g.GsV3Error('AUTH', 'Google menolak kod log masuk.'); const cl = google.get(code); google.delete(code); return { id_token: jwt(cl) }; },
    now: () => clock.t, exchanges: 0
  };
  return { env, cache, clock, google };
}
const claimsFor = (w, email, sub, over) => Object.assign({ iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub, email, email_verified: true,
  iat: Math.floor(w.clock.t / 1000), exp: Math.floor(w.clock.t / 1000) + 3600, name: 'Ujian' }, over || {});
/** Aliran penuh seperti pelayar: verifier -> cabaran -> begin -> Google -> exchange. */
function signIn(w, store, portal, email, sub, over, tamper) {
  const verifier = crypto.randomBytes(32).toString('hex');
  const begin = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(verifier), portal);
  const code = 'kod-google-' + crypto.randomBytes(8).toString('hex');
  w.google.set(code, claimsFor(w, email, sub, over));
  const t = Object.assign({ state: begin.state, verifier, code }, tamper ? tamper(begin, verifier, code) : {});
  return g.gsv3AuthExchange_(w.env, store, t.state, t.verifier, t.code);
}
const grant = (store, email, role, over) => store.insert('ROLE_GRANTS', Object.assign({ grantId: 'GRT-' + email + role, email, googleSub: '', role, status: 'ACTIVE', grantedBy: 'owner', grantedAt: '2027-01-01T00:00:00+08:00' }, over || {}));
const freshStore = () => g.gsv3MemoryStore_();

/* ---------- Konfigurasi ---------- */
test('tanpa client ID/secret -> NOT_CONFIGURED (gagal tertutup, tiada nilai lalai)', () => {
  const w = makeEnv(); w.env.config = { clientId: '', clientSecret: '' };
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF'), 'NOT_CONFIGURED');
});
test('begin: hanya cabaran base64url 43 aksara dan portal STAFF/PARENT diterima', () => {
  const w = makeEnv();
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'pendek', 'STAFF'), 'VALIDATION');
  throwsCode(() => g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'ADMIN'), 'VALIDATION');
  const r = g.gsv3AuthBegin_(w.env, 'a'.repeat(43), 'STAFF');
  assert.match(r.state, /^gsv3-[a-f0-9]{64}$/); assert.equal(r.clientId, CLIENT); assert.equal(r.expiresIn, 300);
  assert(![...w.cache.keys()].some(k => k.includes(r.state)), 'state mentah tidak disimpan sebagai kunci');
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
test('admin yang log masuk melalui portal PARENT hanya mendapat peranan PARENT', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  assert.equal(signIn(w, s, 'PARENT', 'admin@contoh.test', '8888888888').role, 'PARENT');
});

/* ---------- Pengesahan token & aliran ---------- */
test('tuntutan id_token: iss/aud/azp/exp/email_verified/sub disemak', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const now = Math.floor(w.clock.t / 1000);
  for (const bad of [{ iss: 'https://evil.example' }, { aud: '999-lain.apps.googleusercontent.com' }, { azp: 'lain' }, { exp: now - 600 },
    { email_verified: false }, { iat: now + 3600 }, { sub: 'bukan-nombor' }, { email: 'tanpa-at' }])
    throwsCode(() => signIn(w, s, 'STAFF', 'admin@contoh.test', '9999999999', bad), 'AUTH');
});
test('state sekali guna: ulang guna ditolak walaupun verifier/kod betul', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const verifier = crypto.randomBytes(32).toString('hex');
  const begin = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(verifier), 'STAFF');
  w.google.set('kod-satu-kali-1', claimsFor(w, 'admin@contoh.test', '1212121212')); w.google.set('kod-satu-kali-2', claimsFor(w, 'admin@contoh.test', '1212121212'));
  g.gsv3AuthExchange_(w.env, s, begin.state, verifier, 'kod-satu-kali-1');
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, begin.state, verifier, 'kod-satu-kali-2'), 'AUTH');
});
test('verifier tidak sepadan (tab lain / penyerang) ditolak SEBELUM kod ditukar dengan Google', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  throwsCode(() => signIn(w, s, 'STAFF', 'admin@contoh.test', '1313131313', {}, () => ({ verifier: crypto.randomBytes(32).toString('hex') })), 'AUTH');
  assert.equal(w.env.exchanges, 0);
});
test('state tamat selepas 5 minit', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const verifier = crypto.randomBytes(32).toString('hex');
  const begin = g.gsv3AuthBegin_(w.env, w.env.sha256B64Url(verifier), 'STAFF');
  w.clock.t += 301 * 1000; w.google.set('kod-lewat-000001', claimsFor(w, 'admin@contoh.test', '1414141414'));
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, begin.state, verifier, 'kod-lewat-000001'), 'AUTH');
});
test('state dipalsukan / format salah ditolak', () => {
  const w = makeEnv(); const s = freshStore();
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, 'gsv3-' + 'f'.repeat(64), 'v'.repeat(64), 'kod-apa-apa-123'), 'AUTH');
  throwsCode(() => g.gsv3AuthExchange_(w.env, s, 'upkk-admin-v23-' + 'a'.repeat(64), 'v'.repeat(64), 'kod-apa-apa-123'), 'AUTH');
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
test('log keluar membatalkan token di pelayan', () => {
  const w = makeEnv(); const s = freshStore(); grant(s, 'admin@contoh.test', 'ADMIN');
  const a = signIn(w, s, 'STAFF', 'admin@contoh.test', '1818181818');
  g.gsv3SessionDestroy_(w.env, a.token); throwsCode(() => g.gsv3SessionRead_(w.env, s, a.token), 'AUTH');
});

/* ---------- Penghala RPC ---------- */
function rpcWorld() {
  const w = makeEnv(); const ctx = makeCtx(g, { now: '2027-01-10T09:00' });
  grant(ctx.store, 'admin@contoh.test', 'ADMIN'); grant(ctx.store, 'staf@contoh.test', 'URUSETIA');
  w.clock.t = ctx.now();
  let n = 0;
  const deps = { env: w.env, store: ctx.store, lock: ctx.lock, now: () => w.clock.t, newId: p => p + '-R' + String(++n).padStart(6, '0') };
  const rpc = (action, ...args) => g.gsv3HandleRpc_({ action, args }, deps);
  return { w, ctx, deps, rpc };
}
const input = () => ({ name: 'Batch RPC', programmeYear: 2027, programmeType: 'DAY_PROGRAMME', startAt: '2027-03-06T08:00', endAt: '2027-03-06T17:00',
  registrationOpensAt: '2027-01-11T09:00', registrationClosesAt: '2027-03-01T09:00', quota: 3, feeMyr: '50' });
test('RPC: tindakan tidak dikenali / bilangan argumen salah ditolak', () => {
  const { rpc } = rpcWorld();
  assert.equal(rpc('gsSelfCheckin', {}).code, 'VALIDATION', 'tindakan GS26 tidak wujud dalam V3');
  assert.equal(rpc('v3.batchList').code, 'VALIDATION');
  assert.equal(g.gsv3HandleRpc_(null, {}).ok, false);
});
test('RPC: matriks akses ADMIN / URUSETIA / PARENT / tanpa log masuk', () => {
  const { w, ctx, rpc } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2020202020');
  const staf = signIn(w, ctx.store, 'STAFF', 'staf@contoh.test', '2121212121');
  const ibu = signIn(w, ctx.store, 'PARENT', 'ibu@contoh.test', '2222222223');
  const created = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-00000001');
  assert.equal(created.ok, true, JSON.stringify(created));
  assert.equal(rpc('v3.batchList', staf.token).ok, true, 'urusetia boleh baca');
  assert.equal(rpc('v3.batchCreate', staf.token, staf.csrf, input(), 'req-rpc-00000002').code, 'FORBIDDEN');
  assert.equal(rpc('v3.batchStatus', staf.token, staf.csrf, created.data.batchId, 'OPEN', 1, created.data.batchId).code, 'FORBIDDEN');
  assert.equal(rpc('v3.batchList', ibu.token).code, 'FORBIDDEN');
  assert.equal(rpc('v3.batchDelete', ibu.token, ibu.csrf, created.data.batchId, 1, created.data.batchId).code, 'FORBIDDEN');
  assert.equal(rpc('v3.audit', staf.token, created.data.batchId).code, 'FORBIDDEN');
  assert.equal(rpc('v3.batchList', 'f'.repeat(64)).code, 'AUTH');
  assert.equal(rpc('v3.batchCreate', admin.token, '', input(), 'req-rpc-00000003').code, 'CSRF', 'mutasi tanpa CSRF');
  assert.equal(ctx.store.list('BATCHES').length, 1);
});
test('RPC: ralat medan dipulangkan untuk UI; ralat dalaman tidak didedahkan dan ditanda uncertain', () => {
  const { w, ctx, rpc, deps } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2323232323');
  const bad = rpc('v3.batchCreate', admin.token, admin.csrf, Object.assign(input(), { quota: 0, feeMyr: '-1' }), 'req-rpc-00000004');
  assert.equal(bad.code, 'VALIDATION'); assert(bad.fields.quota && bad.fields.feeMyr);
  deps.store.insert = () => { throw new Error('Service Spreadsheets failed: rahsia dalaman'); };
  const boom = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-00000005');
  assert.equal(boom.code, 'INTERNAL'); assert.equal(boom.uncertain, true); assert(!/rahsia dalaman/.test(boom.error));
});
test('RPC awam publicBatches tidak mendedahkan data peribadi', () => {
  const { w, ctx, rpc } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2424242424');
  const b = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-00000006').data;
  rpc('v3.batchStatus', admin.token, admin.csrf, b.batchId, 'OPEN', 1, b.batchId);
  const pub = rpc('v3.publicBatches');
  assert.equal(pub.ok, true); assert.equal(pub.data.length, 1);
  assert.deepEqual(Object.keys(pub.data[0]).sort(), ['batchId', 'endAt', 'feeSen', 'name', 'programmeType', 'registrationClosesAt', 'registrationOpensAt', 'registrationState', 'remaining', 'startAt']);
});

/* ---------- Penjaga: rekod sendiri sahaja ---------- */
test('penjaga hanya melihat peserta yang dipaut kepada Google sub mereka; ID peserta orang lain -> FORBIDDEN', () => {
  const { w, ctx, rpc } = rpcWorld();
  const admin = signIn(w, ctx.store, 'STAFF', 'admin@contoh.test', '2525252525');
  const b = rpc('v3.batchCreate', admin.token, admin.csrf, input(), 'req-rpc-00000007').data;
  rpc('v3.batchStatus', admin.token, admin.csrf, b.batchId, 'OPEN', 1, b.batchId);
  w.clock.t = g.gsv3ParseMyt_('2027-01-12T09:00');
  const ibuA = signIn(w, ctx.store, 'PARENT', 'ibu.a@contoh.test', '3030303030');
  const ibuB = signIn(w, ctx.store, 'PARENT', 'ibu.b@contoh.test', '3131313131');
  const f = n => ({ participantName: 'Anak ' + n, birthDate: '2016-01-0' + n, gender: 'L', guardianName: 'Penjaga ' + n, phone: '0123456789' });
  assert.equal(rpc('v3.registrationSubmit', ibuA.token, ibuA.csrf, b.batchId, f(1), 'idem-rpc-a-000001').ok, true);
  assert.equal(rpc('v3.registrationSubmit', ibuB.token, ibuB.csrf, b.batchId, f(2), 'idem-rpc-b-000001').ok, true);
  const mineA = rpc('v3.myRecords', ibuA.token, '').data.participants;
  assert.equal(mineA.length, 1); assert.equal(mineA[0].fullName, 'Anak 1');
  const otherId = rpc('v3.myRecords', ibuB.token, '').data.participants[0].participantId;
  assert.equal(rpc('v3.myRecords', ibuA.token, otherId).code, 'FORBIDDEN');
  // e-mel sama tetapi identiti Google (sub) berbeza tidak mewarisi rekod
  const palsu = signIn(w, ctx.store, 'PARENT', 'ibu.a@contoh.test', '3939393939');
  assert.equal(rpc('v3.myRecords', palsu.token, '').data.participants.length, 0);
  // pautan dibatalkan -> tiada akses
  const link = ctx.store.list('GUARDIAN_LINKS')[0]; ctx.store.update('GUARDIAN_LINKS', link.linkId, Object.assign(link, { status: 'REVOKED' }));
  assert.equal(rpc('v3.myRecords', ibuA.token, '').data.participants.length, 0);
  // penjaga tidak boleh memanggil fungsi admin
  assert.equal(rpc('v3.batchGet', ibuA.token, b.batchId).code, 'FORBIDDEN');
});

done('auth/access tests passed; GOOGLE MOCKED, NO NETWORK CALLS.');
