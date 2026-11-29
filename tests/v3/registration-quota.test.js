'use strict';
// Pendaftaran: tetingkap tarikh, had kuota, penghantaran berganda, tempahan kuota serentak (simulasi), yuran.
// Data tiruan sahaja. Tiada panggilan Google.
const assert = require('node:assert/strict');
const { loadV3, makeCtx, test, done, throwsCode } = require('./_load.js');
const g = loadV3();

const ADMIN = { email: 'admin@contoh.test', role: 'ADMIN', sub: '100000000000000000001' };
const parent = n => ({ email: 'penjaga' + n + '@contoh.test', role: 'PARENT', sub: String(200000000000000000000n + BigInt(n)) });
let k = 0;
const key = () => 'idem-key-' + String(++k).padStart(10, '0');
const form = (n, over) => Object.assign({ participantName: 'Peserta Ujian ' + n, birthDate: '2015-0' + (1 + n % 9) + '-1' + (n % 10),
  gender: n % 2 ? 'L' : 'P', guardianName: 'Penjaga Ujian ' + n, phone: '012-3456' + String(n % 1000).padStart(3, '0') }, over || {});

/** Satu stor dikongsi + jam dikongsi; pelakon berbeza untuk setiap permintaan. */
function world(opts) {
  opts = opts || {};
  const admin = makeCtx(g, { actor: ADMIN, now: '2027-01-10T09:00' });
  const b0 = g.gsv3SvcCreateBatch_(admin, { name: 'Batch Ujian Kuota', programmeYear: 2027, programmeType: opts.type || 'DAY_PROGRAMME',
    startAt: '2027-03-06T08:00', endAt: '2027-03-07T17:00', registrationOpensAt: '2027-01-15T09:00', registrationClosesAt: '2027-03-01T23:59',
    quota: opts.quota || 5, feeMyr: opts.fee || '100' }, 'req-world-' + String(++k).padStart(8, '0'));
  const b = g.gsv3SvcSetStatus_(admin, b0.batchId, 'OPEN', 1, b0.batchId);
  admin.at(opts.at || '2027-01-20T10:00');
  const as = actor => Object.assign({}, admin, { actor });
  return { admin, b, as, store: admin.store, lock: admin.lock };
}
const submit = (w, n, over, idem) => g.gsv3SvcSubmitRegistration_(w.as(parent(n)), w.b.batchId, form(n, over), idem || key());

/* ---------- Tetingkap tarikh pendaftaran ---------- */
test('sebelum tarikh buka -> REG_CLOSED; dalam tetingkap -> diterima; selepas tutup -> REG_CLOSED', () => {
  const w = world({ at: '2027-01-15T08:59' });
  throwsCode(() => submit(w, 1), 'REG_CLOSED');
  w.admin.at('2027-01-15T09:00'); assert.equal(submit(w, 2).status, 'PENDING_PAYMENT');
  w.admin.at('2027-03-01T23:59'); throwsCode(() => submit(w, 3), 'REG_CLOSED');
});
test('batch DRAF, DITUTUP dan rekod legasi GS26 tidak menerima pendaftaran', () => {
  const w = world();
  const closed = g.gsv3SvcSetStatus_(w.admin, w.b.batchId, 'CLOSED', 2, w.b.batchId);
  assert.equal(closed.registrationState, 'DITUTUP'); throwsCode(() => submit(w, 1), 'REG_CLOSED');
  const d = g.gsv3SvcCreateBatch_(w.admin, { name: 'Draf', programmeYear: 2027, programmeType: 'DAY_PROGRAMME', startAt: '2027-05-01T08:00', endAt: '2027-05-01T17:00',
    registrationOpensAt: '2027-01-01T09:00', registrationClosesAt: '2027-04-01T09:00', quota: 5, feeMyr: '1' }, 'req-draft-00000001');
  throwsCode(() => g.gsv3SvcSubmitRegistration_(w.as(parent(9)), d.batchId, form(9), key()), 'REG_CLOSED');
  g.gsv3LegacyBatchRecords_().forEach(r => w.store.insert('BATCHES', r));
  throwsCode(() => g.gsv3SvcSubmitRegistration_(w.as(parent(9)), 'GS2026-B02', form(9), key()), 'READ_ONLY');
});
test('borang tidak sah ditolak sebelum tempat ditempah', () => {
  const w = world();
  const e = throwsCode(() => submit(w, 1, { phone: '12345', birthDate: '2015-02-30', gender: 'X' }), 'VALIDATION');
  assert.deepEqual(Object.keys(e.gsv3Fields).sort(), ['birthDate', 'gender', 'phone']);
  assert.equal(w.store.list('QUOTA_RESERVATIONS').length, 0);
});

/* ---------- Kuota ---------- */
test('kuota 5: lima diterima, keenam QUOTA_FULL, keadaan PENUH', () => {
  const w = world({ quota: 5 });
  for (let i = 1; i <= 5; i++) submit(w, i);
  throwsCode(() => submit(w, 6), 'QUOTA_FULL');
  const v = g.gsv3SvcGetBatch_(w.admin, w.b.batchId);
  assert.equal(v.stats.active, 5); assert.equal(v.registrationState, 'PENUH');
  assert.equal(w.store.list('REGISTRATIONS').length, 5);
});
test('pembatalan membebaskan tempat', () => {
  const w = world({ quota: 2 }); const r = submit(w, 1); submit(w, 2);
  throwsCode(() => submit(w, 3), 'QUOTA_FULL');
  const reg = w.store.get('REGISTRATIONS', r.registrationId); w.store.update('REGISTRATIONS', reg.registrationId, Object.assign(reg, { status: 'CANCELLED' }));
  assert.equal(submit(w, 3).status, 'PENDING_PAYMENT');
});
test('tempahan HELD dikira; selepas 15 minit tamat dan dibebaskan', () => {
  const w = world({ quota: 1 });
  const h = g.gsv3SvcReserveSeat_(w.as(parent(1)), w.b.batchId, key());
  throwsCode(() => submit(w, 2), 'QUOTA_FULL');
  w.admin.clock.t += 15 * 60 * 1000;
  assert.equal(submit(w, 2).status, 'PENDING_PAYMENT');
  assert.equal(w.store.get('QUOTA_RESERVATIONS', h.reservationId).status, 'RELEASED');
});
test('kuota tidak boleh dikurangkan bawah tempat digunakan; penurunan sah perlu pengesahan', () => {
  const w = world({ quota: 5 }); submit(w, 1); submit(w, 2); submit(w, 3);
  const e = throwsCode(() => g.gsv3SvcUpdateBatch_(w.admin, w.b.batchId, { quota: 2 }, 2, w.b.batchId), 'VALIDATION');
  assert.match(e.gsv3Fields.quota, /3/);
  throwsCode(() => g.gsv3SvcUpdateBatch_(w.admin, w.b.batchId, { quota: 3 }, 2, ''), 'CONFIRM_REQUIRED');
  assert.equal(g.gsv3SvcUpdateBatch_(w.admin, w.b.batchId, { quota: 3 }, 2, w.b.batchId).quota, 3);
  throwsCode(() => submit(w, 4), 'QUOTA_FULL');
});
test('yuran ditukar selepas pendaftaran: perlu pengesahan, pendaftaran lama kekal yuran asal', () => {
  const w = world({ fee: '100' }); const r = submit(w, 1);
  throwsCode(() => g.gsv3SvcUpdateBatch_(w.admin, w.b.batchId, { feeMyr: '150' }, 2, ''), 'CONFIRM_REQUIRED');
  g.gsv3SvcUpdateBatch_(w.admin, w.b.batchId, { feeMyr: '150' }, 2, w.b.batchId);
  const r2 = submit(w, 2);
  assert.equal(Number(w.store.get('REGISTRATIONS', r.registrationId).feeSenAtRegistration), 10000);
  assert.equal(Number(w.store.get('REGISTRATIONS', r2.registrationId).feeSenAtRegistration), 15000);
  assert.equal(Number(w.store.list('PAYMENTS').find(p => p.registrationId === r.registrationId).amountSen), 10000);
});
test('jenis program tidak boleh ditukar selepas ada pendaftaran', () => {
  const w = world({ type: 'OVERNIGHT_CAMP' }); submit(w, 1);
  const e = throwsCode(() => g.gsv3SvcUpdateBatch_(w.admin, w.b.batchId, { programmeType: 'DAY_PROGRAMME' }, 2, w.b.batchId), 'VALIDATION');
  assert(e.gsv3Fields.programmeType);
});

/* ---------- Penghantaran berganda ---------- */
test('kunci idempotensi sama (klik berganda / cuba semula rangkaian) -> satu pendaftaran, satu tempat', () => {
  const w = world({ quota: 3 }); const id = key();
  const a = submit(w, 1, {}, id), b = submit(w, 1, {}, id), c = submit(w, 1, {}, id);
  assert.equal(a.registrationId, b.registrationId); assert.equal(c.duplicateSubmission, true);
  assert.equal(w.store.list('REGISTRATIONS').length, 1); assert.equal(w.store.list('PAYMENTS').length, 1);
  assert.equal(g.gsv3SvcGetBatch_(w.admin, w.b.batchId).stats.used, 1);
});
test('peserta sama (variasi ejaan BIN/B., huruf) dengan kunci berbeza -> DUPLICATE', () => {
  const w = world();
  submit(w, 1, { participantName: 'Muhammad bin Ali', birthDate: '2015-05-05' });
  throwsCode(() => submit(w, 2, { participantName: 'MUHAMMAD  B. ALI', birthDate: '2015-05-05' }), 'DUPLICATE');
  assert.equal(submit(w, 3, { participantName: 'Muhammad bin Ali', birthDate: '2016-05-05' }).status, 'PENDING_PAYMENT', 'tarikh lahir berbeza = peserta lain');
});
test('kunci idempotensi milik penjaga lain tidak boleh digunakan semula', () => {
  const w = world(); const id = key(); submit(w, 1, {}, id);
  throwsCode(() => submit(w, 2, {}, id), 'CONFLICT');
});

/* ---------- Tempahan kuota serentak (simulasi) ---------- */
test('tanpa kunci: semak-kemudian-tulis berselang-seli MENJUAL LEBIH (bukti keperluan kunci)', () => {
  // Simulasi naif: 3 permintaan semak kiraan dahulu, kemudian semua menulis. Ini bukan kod V3.
  const quota = 2, holds = [];
  const checks = [1, 2, 3].map(() => g.gsv3BatchStats_('B', [], holds, 0).used < quota);
  checks.forEach((ok, i) => { if (ok) holds.push({ batchId: 'B', status: 'HELD', expiresAt: '2099-01-01T00:00' }); });
  assert.equal(holds.length, 3, 'model naif terlebih jual');
});
test('V3: setiap tempahan masuk bahagian kritikal yang sama (kunci mengesan kemasukan serentak)', () => {
  const w = world({ quota: 3 });
  let violations = 0;
  // Cuba memasuki semula semasa kunci dipegang: kunci tiruan membaling LOCK VIOLATION.
  w.lock.withLock(() => {
    try { submit(w, 1); } catch (e) { if (/LOCK VIOLATION/.test(e.message)) violations++; }
  });
  assert.equal(violations, 1); assert.equal(w.store.list('REGISTRATIONS').length, 0);
});
test('300 permintaan dalam susunan rawak (pendua, cuba semula, tamat tempoh) tidak pernah melebihi kuota 50', () => {
  let seed = 20261129; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const w = world({ quota: 50 });
  const reqs = [];
  for (let i = 1; i <= 220; i++) reqs.push({ n: i, idem: 'idem-race-' + String(i).padStart(8, '0') });
  for (let i = 0; i < 80; i++) reqs.push(Object.assign({}, reqs[Math.floor(rnd() * 220)])); // cuba semula dengan kunci sama
  for (let i = reqs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [reqs[i], reqs[j]] = [reqs[j], reqs[i]]; }
  const outcome = { ok: 0, dup: 0, full: 0, held: 0 };
  for (const r of reqs) {
    if (rnd() < 0.1) { try { g.gsv3SvcReserveSeat_(w.as(parent(9000 + r.n)), w.b.batchId, 'idem-hold-' + String(r.n).padStart(9, '0') + Math.floor(rnd() * 1e6)); outcome.held++; } catch (e) { if (e.gsv3Code !== 'QUOTA_FULL') throw e; } }
    if (rnd() < 0.05) w.admin.clock.t += 16 * 60 * 1000; // tempahan lama tamat
    try { const x = submit(w, r.n, {}, r.idem); x.duplicateSubmission ? outcome.dup++ : outcome.ok++; }
    catch (e) { if (e.gsv3Code === 'QUOTA_FULL' || e.gsv3Code === 'REG_CLOSED') outcome.full++; else throw e; }
    const s = g.gsv3SvcGetBatch_(w.admin, w.b.batchId).stats;
    assert(s.used <= 50, 'terlebih kuota: ' + s.used);
  }
  const active = w.store.list('REGISTRATIONS').filter(r => r.status !== 'CANCELLED').length;
  assert(active <= 50 && outcome.ok === active, JSON.stringify(outcome) + ' active=' + active);
  const keys = w.store.list('REGISTRATIONS').map(r => r.idempotencyKey);
  assert.equal(new Set(keys).size, keys.length, 'tiada pendaftaran berganda bagi kunci sama');
  console.log('     hasil rawak:', JSON.stringify(outcome), 'aktif=' + active, 'kunci diperoleh=' + w.lock.acquired);
});
// Promise.all: 100 penghantaran async melalui baris gilir kunci. Nota jujur: JavaScript berbenang tunggal;
// ini menguji laluan async/baris gilir, bukan LockService Google sebenar.
(async () => {
  const w = world({ quota: 10 });
  let chain = Promise.resolve();
  const queued = fn => (chain = chain.then(() => new Promise(r => setImmediate(r))).then(fn));
  const results = await Promise.allSettled(Array.from({ length: 100 }, (_, i) => queued(() => submit(w, i + 1))));
  const ok = results.filter(r => r.status === 'fulfilled').length;
  const full = results.filter(r => r.status === 'rejected' && r.reason.gsv3Code === 'QUOTA_FULL').length;
  test('Promise.all 100 penghantaran async: 10 diterima, 90 QUOTA_FULL, 10 rekod', () => {
    assert.equal(ok, 10); assert.equal(full, 90); assert.equal(w.store.list('REGISTRATIONS').length, 10);
  });
  done('registration/quota tests passed; MOCK DATA ONLY, NO GOOGLE CALLS.');
})();
