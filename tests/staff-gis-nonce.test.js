'use strict';
// Luar talian: log masuk Google urusetia/Pentadbir memilih cubaan ikut nonce dalam token Google.
// Kes sebenar 30 Nov 2026: butang disediakan semula (nonce baharu) semasa tetingkap Google masih terbuka,
// lalu token dengan nonce lama dihantar bersama nonce terkini dan ditolak "tidak sepadan dengan sesi ini".
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.join(__dirname, '..');

function fn(src, name) {
  const m = src.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n {0,2}\\}\\n'));
  assert.ok(m, name + ' tidak dijumpai');
  return m[0];
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const tok = claims => b64({ alg: 'RS256' }) + '.' + b64(claims) + '.sig';
const N = c => c.repeat(64);

let pass = 0, fail = 0;
function test(name, f) { try { f(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }

// --- Kaunter urusetia (assets/gs-v2.js): fungsi peringkat atas menerima objek state ---
const v2 = fs.readFileSync(path.join(root, 'assets/gs-v2.js'), 'utf8');
const ctxV2 = vm.createContext({ atob, Date });
vm.runInContext(['jwtNonce', 'rememberAttempt', 'takeAttempt'].map(n => fn(v2, n)).join('\n') + '\nthis.api={jwtNonce,rememberAttempt,takeAttempt};', ctxV2);
const K = ctxV2.api;

function fresh() {
  const S = { pendingGoogle: null, googleAttempts: [] };
  const later = Date.now() + 500000;
  const A = { nonce: N('a'), tabSecret: 't1', expiresAt: later }, B = { nonce: N('b'), tabSecret: 't2', expiresAt: later };
  S.pendingGoogle = A; K.rememberAttempt(S, A);
  S.pendingGoogle = B; K.rememberAttempt(S, B); // butang disediakan semula
  return { S, A, B };
}

test('kaunter: token dengan nonce lama memilih cubaan lama (bukan nonce terkini)', () => {
  const { S, A, B } = fresh();
  assert.equal(K.takeAttempt(S, tok({ nonce: N('a'), name: 'Ali' })), A);
  assert.equal(S.pendingGoogle, B, 'cubaan terkini kekal untuk klik seterusnya');
});
test('kaunter: token dengan nonce terkini memilih cubaan terkini dan mengosongkan pending', () => {
  const { S, B } = fresh();
  assert.equal(K.takeAttempt(S, tok({ nonce: N('b') })), B);
  assert.equal(S.pendingGoogle, null);
});
test('kaunter: nonce sekali guna, token sama kali kedua ditolak di klien', () => {
  const { S } = fresh();
  assert.ok(K.takeAttempt(S, tok({ nonce: N('a') })));
  assert.equal(K.takeAttempt(S, tok({ nonce: N('a') })), null);
});
test('kaunter: nonce asing atau cubaan tamat tempoh tidak dipilih', () => {
  const { S, A } = fresh();
  assert.equal(K.takeAttempt(S, tok({ nonce: N('c') })), null);
  A.expiresAt = Date.now() - 1;
  assert.equal(K.takeAttempt(S, tok({ nonce: N('a') })), null);
});
test('kaunter: token tidak boleh dibaca -> guna cubaan terkini (pelayan tetap mengesahkan)', () => {
  const { S, B } = fresh();
  assert.equal(K.jwtNonce('bukan.token'), '');
  assert.equal(K.takeAttempt(S, 'xx.@@.yy'), B);
});
test('kaunter: senarai cubaan dihadkan kepada 5 terakhir', () => {
  const S = { pendingGoogle: null, googleAttempts: [] };
  for (let i = 0; i < 8; i++) K.rememberAttempt(S, { nonce: String(i).repeat(64), tabSecret: 't', expiresAt: Date.now() + 1e5 });
  assert.equal(S.googleAttempts.length, 5);
  assert.equal(S.googleAttempts[0].nonce, '3'.repeat(64));
});
test('kaunter: onCredential guna takeAttempt dan tidak lagi bergantung pada pendingGoogle sahaja', () => {
  const body = fn(v2, 'onCredential');
  assert.match(body, /takeAttempt\(S, resp\.credential\)/);
  assert.match(fn(v2, 'prepareGoogleNow'), /rememberAttempt\(S, S\.pendingGoogle\)/);
});

// --- Halaman Pentadbir (v3/admin/gsv3-admin.js): fungsi dalam closure guna S ---
const adm = fs.readFileSync(path.join(root, 'v3/admin/gsv3-admin.js'), 'utf8');
test('pentadbir: logik pemilihan cubaan yang sama', () => {
  const ctx = vm.createContext({ atob, Date, S: { pendingGoogle: null, googleAttempts: [] } });
  vm.runInContext(['jwtNonce', 'rememberAttempt', 'takeAttempt'].map(n => fn(adm, n)).join('\n') + '\nthis.api={rememberAttempt,takeAttempt};', ctx);
  const later = Date.now() + 1e5, A = { nonce: N('a'), expiresAt: later }, B = { nonce: N('b'), expiresAt: later };
  ctx.S.pendingGoogle = A; ctx.api.rememberAttempt(A);
  ctx.S.pendingGoogle = B; ctx.api.rememberAttempt(B);
  assert.equal(ctx.api.takeAttempt(tok({ nonce: N('a') })), A);
  assert.equal(ctx.S.pendingGoogle, B);
  assert.equal(ctx.api.takeAttempt(tok({ nonce: N('a') })), null);
  assert.match(fn(adm, 'onCredential'), /takeAttempt\(resp\.credential\)/);
});

console.log(fail ? `FAILED: ${fail} gagal, ${pass} lulus` : `OK: ${pass} lulus (luar talian, tiada panggilan production)`);
process.exit(fail ? 1 : 0);
