'use strict';
// Urus akses (V3_ROLE_GRANTS): RBAC ADMIN sahaja, pengesahan input, pendua, admin utama, tarik balik +
// kesan serta-merta pada sesi, larangan tarik akses sendiri, audit berantai, idempotensi, dan laluan RPC penuh.
// Google DIPALSUKAN sepenuhnya (tiada rangkaian).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { loadV3, makeCtx, test, done, throwsCode, sha256Hex } = require('./_load.js');
const g = loadV3();

const admin = { email: 'admin@contoh.test', role: 'ADMIN', sub: '100000000000000000001' };
const urus = { email: 'urus@contoh.test', role: 'URUSETIA', sub: '100000000000000000002' };

/* ---------- Lapisan servis ---------- */
test('RBAC: hanya ADMIN boleh senarai/tambah/tarik balik; URUSETIA dan tanpa sesi ditolak', () => {
  const c = makeCtx(g, { actor: urus });
  throwsCode(() => g.gsv3SvcGrantList_(c, []), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcGrantAdd_(c, 'a@b.test', 'URUSETIA', []), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcGrantRevoke_(c, 'GRT-1', 'a@b.test'), 'FORBIDDEN');
  const n = makeCtx(g, { actor: null });
  throwsCode(() => g.gsv3SvcGrantList_(n, []), 'AUTH');
});
test('tambah: e-mel dinormalkan (huruf kecil, ruang dibuang); peranan hanya ADMIN/URUSETIA; e-mel tidak sah ditolak', () => {
  const c = makeCtx(g, { actor: admin });
  const r = g.gsv3SvcGrantAdd_(c, '  Ali.Urusetia@Gmail.COM ', 'URUSETIA', []);
  assert.equal(r.email, 'ali.urusetia@gmail.com'); assert.equal(r.role, 'URUSETIA'); assert.equal(r.status, 'ACTIVE'); assert.equal(r.grantedBy, admin.email);
  assert.equal(r.pinned, false); assert.equal('googleSub' in r, false, 'googleSub tidak didedahkan');
  for (const bad of ['', 'tiada-at', 'a@b', 'a b@c.test', '=HYPERLINK("x")@a.test', 'x'.repeat(250) + '@a.test', null, 42])
    throwsCode(() => g.gsv3SvcGrantAdd_(c, bad, 'URUSETIA', []), 'VALIDATION');
  for (const role of ['PARENT', 'admin', '', 'OWNER']) throwsCode(() => g.gsv3SvcGrantAdd_(c, 'b@contoh.test', role, []), 'VALIDATION');
});
test('pendua: geran aktif sama -> CONFLICT; peranan lain -> CONFLICT (tarik balik dahulu); admin utama -> CONFLICT', () => {
  const c = makeCtx(g, { actor: admin });
  g.gsv3SvcGrantAdd_(c, 'dup@contoh.test', 'URUSETIA', []);
  assert.match(throwsCode(() => g.gsv3SvcGrantAdd_(c, 'DUP@contoh.test', 'URUSETIA', []), 'CONFLICT').message, /sudah mempunyai akses URUSETIA/);
  assert.match(throwsCode(() => g.gsv3SvcGrantAdd_(c, 'dup@contoh.test', 'ADMIN', []), 'CONFLICT').message, /Tarik balik dahulu/);
  assert.match(throwsCode(() => g.gsv3SvcGrantAdd_(c, 'Boss@Contoh.test', 'ADMIN', ['boss@contoh.test']), 'CONFLICT').message, /admin utama/);
});
test('senarai: aktif dahulu, kemudian ikut e-mel; admin utama dipulangkan berasingan (baca sahaja)', () => {
  const c = makeCtx(g, { actor: admin });
  const z = g.gsv3SvcGrantAdd_(c, 'zed@contoh.test', 'URUSETIA', []);
  g.gsv3SvcGrantAdd_(c, 'amy@contoh.test', 'ADMIN', []);
  g.gsv3SvcGrantRevoke_(c, z.grantId, 'zed@contoh.test');
  g.gsv3SvcGrantAdd_(c, 'bob@contoh.test', 'URUSETIA', []);
  const l = g.gsv3SvcGrantList_(c, [' Boss@Contoh.test ']);
  assert.deepEqual(l.grants.map(x => x.email + ':' + x.status), ['amy@contoh.test:ACTIVE', 'bob@contoh.test:ACTIVE', 'zed@contoh.test:REVOKED']);
  assert.deepEqual(Array.from(l.bootstrap), ['boss@contoh.test']);
});
test('tarik balik: perlu taip e-mel penuh; tidak boleh tarik akses sendiri; bukan aktif -> CONFLICT; tiada -> NOT_FOUND', () => {
  const c = makeCtx(g, { actor: admin });
  const x = g.gsv3SvcGrantAdd_(c, 'x@contoh.test', 'URUSETIA', []);
  throwsCode(() => g.gsv3SvcGrantRevoke_(c, x.grantId, ''), 'CONFIRM_REQUIRED');
  throwsCode(() => g.gsv3SvcGrantRevoke_(c, x.grantId, 'y@contoh.test'), 'CONFIRM_REQUIRED');
  const r = g.gsv3SvcGrantRevoke_(c, x.grantId, ' X@CONTOH.TEST ');
  assert.equal(r.status, 'REVOKED'); assert.equal(r.revokedBy, admin.email); assert.ok(r.revokedAt);
  throwsCode(() => g.gsv3SvcGrantRevoke_(c, x.grantId, 'x@contoh.test'), 'CONFLICT');
  throwsCode(() => g.gsv3SvcGrantRevoke_(c, 'GRT-TIADA', 'x@contoh.test'), 'NOT_FOUND');
  throwsCode(() => g.gsv3SvcGrantRevoke_(c, '../etc', 'x@contoh.test'), 'VALIDATION');
  c.actor = { email: 'boss@contoh.test', role: 'ADMIN', sub: '1000009' };
  const self = g.gsv3SvcGrantAdd_(c, admin.email, 'ADMIN', []);
  c.actor = admin;
  assert.match(throwsCode(() => g.gsv3SvcGrantRevoke_(c, self.grantId, admin.email), 'FORBIDDEN').message, /sendiri/);
  // selepas ditarik balik, e-mel boleh diberi semula
  assert.equal(g.gsv3SvcGrantAdd_(c, 'x@contoh.test', 'ADMIN', []).role, 'ADMIN');
});
test('audit: GRANT_ADD dan GRANT_REVOKE direkod dalam rantaian hash yang sah', () => {
  const c = makeCtx(g, { actor: admin });
  const x = g.gsv3SvcGrantAdd_(c, 'aud@contoh.test', 'URUSETIA', []);
  g.gsv3SvcGrantRevoke_(c, x.grantId, 'aud@contoh.test');
  const rows = c.store.list('AUDIT_LOG');
  assert.deepEqual(rows.map(r => r.action), ['GRANT_ADD', 'GRANT_REVOKE']);
  assert.equal(rows[0].entity, 'ROLE_GRANT'); assert.equal(rows[0].entityId, x.grantId); assert.match(rows[0].afterJson, /aud@contoh\.test/);
  assert.equal(g.gsv3VerifyAuditChain_(rows, sha256Hex).ok, true);
});
test('idempotensi: requestId sama -> geran yang sama, tiada baris atau audit kedua', () => {
  const store = g.gsv3MemoryStore_();
  const c1 = makeCtx(g, { actor: admin, store, idemKey: 'rq0123456789abcdef0123' });
  const a = g.gsv3SvcGrantAdd_(c1, 'idem@contoh.test', 'URUSETIA', []);
  const b = g.gsv3SvcGrantAdd_(c1, 'idem@contoh.test', 'URUSETIA', []);
  assert.equal(b.duplicate, true); assert.equal(b.grantId, a.grantId);
  assert.equal(store.list('ROLE_GRANTS').length, 1); assert.equal(store.list('AUDIT_LOG').length, 1);
  const c2 = makeCtx(g, { actor: admin, store, idemKey: 'rq0123456789abcdef9999' });
  g.gsv3SvcGrantRevoke_(c2, a.grantId, 'idem@contoh.test');
  assert.equal(g.gsv3SvcGrantRevoke_(c2, a.grantId, 'idem@contoh.test').duplicate, true);
  assert.equal(store.list('AUDIT_LOG').length, 2);
});
test('kegagalan tulisan semasa tambah -> WRITE_FAILED tidak pasti + audit GRANT_ADD_FAILED; tiada geran separa', () => {
  const store = g.gsv3MemoryStore_();
  const real = store.insert.bind(store);
  store.insert = (t, r) => { if (t === 'ROLE_GRANTS') throw new Error('Sheets down'); return real(t, r); };
  const c = makeCtx(g, { actor: admin, store });
  const e = throwsCode(() => g.gsv3SvcGrantAdd_(c, 'w@contoh.test', 'URUSETIA', []), 'WRITE_FAILED');
  assert.equal(e.gsv3Uncertain, true);
  assert.equal(store.list('ROLE_GRANTS').length, 0);
  assert.deepEqual(store.list('AUDIT_LOG').map(r => r.action), ['GRANT_ADD', 'GRANT_ADD_FAILED']);
});

/* ---------- Laluan RPC penuh: log masuk, beri akses, akaun baharu masuk, tarik balik tamatkan sesinya ---------- */
const CLIENT = '123456789012-gsv3accessabcdefghijklmnop.apps.googleusercontent.com';
const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function world(bootstrap) {
  const cache = new Map(), issued = new Map(), clock = { t: Date.UTC(2027, 0, 10, 1, 0, 0) };
  const env = {
    config: { clientId: CLIENT, bootstrapAdmins: bootstrap },
    cache: { get: k => { const v = cache.get(k); return v && v.exp > clock.t ? v.v : null; }, put: (k, v, ttl) => cache.set(k, { v, exp: clock.t + ttl * 1000 }), remove: k => cache.delete(k) },
    randomHex: n => crypto.randomBytes(n).toString('hex'), sha256Hex,
    sha256B64Url: s => b64url(crypto.createHash('sha256').update(String(s), 'ascii').digest()),
    verifyIdToken: t => { if (!issued.has(t)) throw g.GsV3Error('AUTH', 'x'); return issued.get(t); }, now: () => clock.t, lock: g.gsv3MemoryLock_()
  };
  let n = 0;
  const deps = { env, store: g.gsv3MemoryStore_(), lock: g.gsv3MemoryLock_(), now: () => clock.t, newId: p => p + '-' + (++n), sha256Hex };
  const rpc = (action, args, requestId) => g.gsv3HandleRpc_({ action, args, requestId }, deps);
  const login = (email, sub) => {
    const tab = crypto.randomBytes(32).toString('hex');
    const b = rpc('v3.authBegin', [env.sha256B64Url(tab), 'STAFF']);
    const t = Math.floor(clock.t / 1000);
    const claims = { iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub, email, email_verified: true, iat: t, exp: t + 600, nonce: b.data.nonce };
    const jwt = b64url('{"alg":"RS256"}') + '.' + b64url(JSON.stringify(claims)) + '.c2ln';
    issued.set(jwt, claims);
    return rpc('v3.authExchange', [b.data.nonce, tab, jwt]);
  };
  return { deps, rpc, login };
}
test('RPC: admin utama beri akses URUSETIA -> akaun itu boleh masuk; tarik balik -> sesi aktifnya tamat serta-merta', () => {
  const w = world(['boss@contoh.test']);
  assert.equal(w.login('baru@contoh.test', '5550001').code, 'FORBIDDEN', 'sebelum geran: ditolak');
  const a = w.login('boss@contoh.test', '5550000'); assert.equal(a.data.role, 'ADMIN');
  const list0 = w.rpc('v3.grantList', [a.data.token]);
  assert.deepEqual(Array.from(list0.data.bootstrap), ['boss@contoh.test']); assert.equal(list0.data.grants.length, 0);
  assert.equal(w.rpc('v3.grantAdd', [a.data.token, 'salah-csrf'.padEnd(32, '0'), 'baru@contoh.test', 'URUSETIA']).code, 'CSRF', 'CSRF wajib');
  const add = w.rpc('v3.grantAdd', [a.data.token, a.data.csrf, 'Baru@Contoh.test', 'URUSETIA'], 'rq00000000000000000001');
  assert.equal(add.ok, true); assert.equal(add.data.email, 'baru@contoh.test');
  const u = w.login('baru@contoh.test', '5550001'); assert.equal(u.data.role, 'URUSETIA');
  assert.equal(w.rpc('v3.batchList', [u.data.token]).ok, true);
  assert.equal(w.rpc('v3.grantList', [u.data.token]).code, 'FORBIDDEN', 'urusetia tidak boleh urus akses');
  assert.equal(w.rpc('v3.grantAdd', [u.data.token, u.data.csrf, 'lain@contoh.test', 'ADMIN']).code, 'FORBIDDEN', 'urusetia tidak boleh menaikkan peranan');
  assert.equal(w.deps.store.list('ROLE_GRANTS')[0].googleSub, '5550001', 'geran dipin pada sub semasa log masuk pertama');
  assert.equal(w.rpc('v3.grantRevoke', [a.data.token, a.data.csrf, add.data.grantId, 'baru@contoh.test']).ok, true);
  assert.equal(w.rpc('v3.batchList', [u.data.token]).code, 'AUTH', 'sesi urusetia ditamatkan selepas tarik balik');
  assert.equal(w.login('baru@contoh.test', '5550001').code, 'FORBIDDEN');
  assert.equal(w.rpc('v3.audit', [a.data.token, 'GS2026-B01']).ok, true);
});
test('RPC: geran dipin pada akaun Google lain (sub berbeza, e-mel sama) -> ditolak', () => {
  const w = world(['boss@contoh.test']);
  const a = w.login('boss@contoh.test', '5550000');
  w.rpc('v3.grantAdd', [a.data.token, a.data.csrf, 'pin@contoh.test', 'URUSETIA']);
  assert.equal(w.login('pin@contoh.test', '7770001').data.role, 'URUSETIA');
  assert.equal(w.login('pin@contoh.test', '7770002').code, 'FORBIDDEN');
});
test('RPC: bilangan argumen salah / tindakan tanpa sesi ditolak sebelum data dibaca', () => {
  const w = world([]);
  assert.equal(w.rpc('v3.grantAdd', ['f'.repeat(64), 'a'.repeat(32), 'x@contoh.test']).code, 'VALIDATION');
  assert.equal(w.rpc('v3.grantList', ['f'.repeat(64)]).code, 'AUTH');
  assert.equal(w.rpc('v3.grantRevoke', ['', '', 'GRT-1', 'x']).code, 'AUTH');
});

done('access management tests passed; GOOGLE MOCKED, NO NETWORK.');
