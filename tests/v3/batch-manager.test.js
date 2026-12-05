'use strict';
// FASA 1 — Admin Batch Manager: cipta, sunting, tarikh, yuran, kuota, jenis program, status, padam, audit.
// Data tiruan sahaja. Tiada panggilan Google.
const assert = require('node:assert/strict');
const { loadV3, makeCtx, test, done, throwsCode } = require('./_load.js');
const g = loadV3();

const base = () => ({ name: 'Generasi Sunnah 2027 · Batch 3', programmeYear: 2027, programmeType: 'DAY_PROGRAMME',
  startAt: '2027-03-06T08:00', endAt: '2027-03-07T17:00', registrationOpensAt: '2027-01-15T09:00',
  registrationClosesAt: '2027-03-01T23:59', quota: 60, feeMyr: '120.00', venue: 'Surau Jabal Nur', notes: '' });
let rq = 0;
const rid = () => 'req-batch-' + String(++rq).padStart(8, '0');
const create = (ctx, over) => g.gsv3SvcCreateBatch_(ctx, Object.assign(base(), over || {}), rid());
const fields = e => Object.keys(e.gsv3Fields || {});

/* ---------- Cipta ---------- */
test('cipta batch: Batch_ID GS2027-B01, status DRAF, yuran dalam sen, masa +08:00', () => {
  const c = makeCtx(g); const b = create(c);
  assert.equal(b.batchId, 'GS2027-B01'); assert.equal(b.status, 'DRAFT'); assert.equal(b.feeSen, 12000);
  assert.equal(b.startAt, '2027-03-06T08:00:00+08:00'); assert.equal(b.version, 1); assert.equal(b.registrationState, 'DRAF');
});
test('Batch_ID berturutan per tahun dan tahun lain bermula semula', () => {
  const c = makeCtx(g); create(c); const b2 = create(c);
  const y28 = create(c, { programmeYear: 2028, startAt: '2028-03-04T08:00', endAt: '2028-03-05T17:00', registrationOpensAt: '2028-01-01T09:00', registrationClosesAt: '2028-03-01T09:00' });
  assert.equal(b2.batchId, 'GS2027-B02'); assert.equal(y28.batchId, 'GS2028-B01');
});
test('klik berganda (requestId sama) tidak mencipta batch kedua', () => {
  const c = makeCtx(g); const id = rid();
  const a = g.gsv3SvcCreateBatch_(c, base(), id), b = g.gsv3SvcCreateBatch_(c, base(), id);
  assert.equal(a.batchId, b.batchId); assert.equal(b.duplicate, true); assert.equal(c.store.list('BATCHES').length, 1);
});
test('tiada nilai GS26 dikodkan keras: tarikh/yuran/kuota datang daripada input sahaja', () => {
  const c = makeCtx(g); const b = create(c, { quota: 7, feeMyr: '0', startAt: '2027-08-01T09:00', endAt: '2027-08-01T17:00', registrationClosesAt: '2027-07-01T09:00' });
  assert.equal(b.quota, 7); assert.equal(b.feeSen, 0); assert.equal(b.startAt, '2027-08-01T09:00:00+08:00');
});
test('URUSETIA tidak boleh mencipta batch; PARENT tidak boleh melihat senarai', () => {
  const u = makeCtx(g, { actor: { email: 'u@contoh.test', role: 'URUSETIA', sub: '1000001' } });
  throwsCode(() => create(u), 'FORBIDDEN');
  const p = makeCtx(g, { actor: { email: 'p@contoh.test', role: 'PARENT', sub: '1000002' } });
  throwsCode(() => g.gsv3SvcListBatches_(p), 'FORBIDDEN');
  throwsCode(() => create(makeCtx(g, { actor: null })), 'AUTH');
});

/* ---------- Pengesahan tarikh ---------- */
test('tarikh mustahil (30 Feb, 31 Apr, jam 24) ditolak', () => {
  for (const bad of ['2027-02-30T08:00', '2027-04-31T08:00', '2027-03-06T24:00', '2027-3-6T08:00', '06/03/2027 08:00', '2027-03-06T08:00Z', '2027-03-06T08:00+07:00'])
    assert.equal(g.gsv3ParseMyt_(bad), null, bad);
  assert.equal(g.gsv3ParseMyt_('2028-02-29T08:00') !== null, true, 'tahun lompat sah');
});
test('masa MYT disimpan tepat (UTC+8, tiada DST)', () => {
  const ms = g.gsv3ParseMyt_('2027-03-06T08:00');
  assert.equal(new Date(ms).toISOString(), '2027-03-06T00:00:00.000Z');
  assert.equal(g.gsv3FormatMyt_(ms), '2027-03-06T08:00:00+08:00');
});
test('tamat sebelum mula ditolak', () => { const e = throwsCode(() => create(makeCtx(g), { endAt: '2027-03-06T07:00' }), 'VALIDATION'); assert(fields(e).includes('endAt')); });
test('pendaftaran ditutup selepas program bermula ditolak', () => { const e = throwsCode(() => create(makeCtx(g), { registrationClosesAt: '2027-03-06T09:00' }), 'VALIDATION'); assert(fields(e).includes('registrationClosesAt')); });
test('pendaftaran tutup sebelum dibuka ditolak', () => { const e = throwsCode(() => create(makeCtx(g), { registrationOpensAt: '2027-03-02T09:00' }), 'VALIDATION'); assert(fields(e).includes('registrationClosesAt')); });
test('program pada masa lampau tidak boleh dicipta', () => { const e = throwsCode(() => create(makeCtx(g, { now: '2027-04-01T09:00' })), 'VALIDATION'); assert(fields(e).includes('startAt')); });
test('tahun program mesti sepadan tarikh mula', () => { const e = throwsCode(() => create(makeCtx(g), { programmeYear: 2028 }), 'VALIDATION'); assert(fields(e).includes('programmeYear')); });
test('tempoh lebih 14 hari ditolak', () => { const e = throwsCode(() => create(makeCtx(g), { endAt: '2027-03-21T09:00' }), 'VALIDATION'); assert(fields(e).includes('endAt')); });

/* ---------- Yuran ---------- */
test('yuran sah: 0, 50, 99.9, RM 1,250.50, 10000', () => {
  assert.equal(g.gsv3ParseFeeSen_('0'), 0); assert.equal(g.gsv3ParseFeeSen_(50), 5000); assert.equal(g.gsv3ParseFeeSen_('99.9'), 9990);
  assert.equal(g.gsv3ParseFeeSen_('RM 1,250.50'), 125050); assert.equal(g.gsv3ParseFeeSen_('10000'), 1000000);
});
test('yuran tidak sah: negatif, 3 perpuluhan, 1e3, teks, >RM10k, NaN, Infinity, null', () => {
  for (const bad of ['-1', -5, '12.345', '1e3', 1e21, 'seratus', '10000.01', NaN, Infinity, null, undefined, '', '.5', '5.'])
    assert.equal(g.gsv3ParseFeeSen_(bad), null, String(bad));
  const e = throwsCode(() => create(makeCtx(g), { feeMyr: '-10' }), 'VALIDATION'); assert(fields(e).includes('feeMyr'));
});
test('yuran 0.1+0.2 tidak menghasilkan ralat titik terapung', () => { assert.equal(g.gsv3ParseFeeSen_(String(0.1 + 0.2).slice(0, 4)), 30); assert.equal(g.gsv3FormatSen_(12005), 'RM120.05'); });

/* ---------- Kuota ---------- */
test('kuota mesti integer 1–999 (r3: nombor 3 digit per batch)', () => {
  for (const bad of [0, -1, 1.5, '10a', 1000, 1001, '', null, '1e2']) { const e = throwsCode(() => create(makeCtx(g), { quota: bad }), 'VALIDATION'); assert(fields(e).includes('quota'), String(bad)); }
  assert.equal(create(makeCtx(g), { quota: '999' }).quota, 999);
});

/* ---------- Jenis program ---------- */
test('jenis program: hanya DAY_PROGRAMME / OVERNIGHT_CAMP', () => {
  const e = throwsCode(() => create(makeCtx(g), { programmeType: 'WEEKEND' }), 'VALIDATION'); assert(fields(e).includes('programmeType'));
  assert.equal(create(makeCtx(g), { programmeType: 'OVERNIGHT_CAMP' }).programmeType, 'OVERNIGHT_CAMP');
});
test('Kem Bermalam mesti merentas sekurang-kurangnya satu malam', () => {
  const e = throwsCode(() => create(makeCtx(g), { programmeType: 'OVERNIGHT_CAMP', endAt: '2027-03-06T22:00' }), 'VALIDATION'); assert(fields(e).includes('endAt'));
  assert.equal(create(makeCtx(g), { programmeType: 'DAY_PROGRAMME', endAt: '2027-03-06T17:00' }).programmeType, 'DAY_PROGRAMME');
});
test('medan asing (cth status/feeSen/batchId) dalam input cipta ditolak', () => {
  const e = throwsCode(() => g.gsv3SvcCreateBatch_(makeCtx(g), Object.assign(base(), { status: 'OPEN', batchId: 'GS2027-B99' }), rid()), 'VALIDATION');
  assert(fields(e).includes('status') && fields(e).includes('batchId'));
});

/* ---------- Sunting ---------- */
test('sunting: versi bertambah, audit merekod perubahan, Batch_ID kekal', () => {
  const c = makeCtx(g); const b = create(c);
  const u = g.gsv3SvcUpdateBatch_(c, b.batchId, { name: 'Batch 3 (Lelaki)', quota: 80 }, 1, '');
  assert.equal(u.version, 2); assert.equal(u.name, 'Batch 3 (Lelaki)'); assert.equal(u.batchId, b.batchId);
  const log = g.gsv3SvcAudit_(c, b.batchId);
  assert.equal(log[0].action, 'BATCH_UPDATE'); assert.match(log[0].afterJson, /Batch 3 \(Lelaki\)/); assert.equal(log[0].actorEmail, 'admin@contoh.test');
});
test('Batch_ID tidak boleh diubah', () => {
  const c = makeCtx(g); const b = create(c);
  throwsCode(() => g.gsv3SvcUpdateBatch_(c, b.batchId, { batchId: 'GS2027-B09' }, 1, ''), 'IMMUTABLE');
  throwsCode(() => g.gsv3SvcUpdateBatch_(c, b.batchId, { status: 'OPEN' }, 1, ''), 'VALIDATION');
});
test('versi lapuk (dua admin serentak) ditolak STALE', () => {
  const c = makeCtx(g); const b = create(c);
  g.gsv3SvcUpdateBatch_(c, b.batchId, { name: 'Admin A' }, 1, '');
  throwsCode(() => g.gsv3SvcUpdateBatch_(c, b.batchId, { name: 'Admin B' }, 1, ''), 'STALE');
});
test('sunting tidak sah tidak mengubah stor (atomik)', () => {
  const c = makeCtx(g); const b = create(c); const before = JSON.stringify(c.store.list('BATCHES'));
  throwsCode(() => g.gsv3SvcUpdateBatch_(c, b.batchId, { feeMyr: 'abc', name: 'X baharu' }, 1, ''), 'VALIDATION');
  assert.equal(JSON.stringify(c.store.list('BATCHES')), before);
});
test('tiada perubahan -> tiada versi baharu, tiada audit', () => {
  const c = makeCtx(g); const b = create(c); const n = c.store.list('AUDIT_LOG').length;
  const u = g.gsv3SvcUpdateBatch_(c, b.batchId, { name: b.name }, 1, '');
  assert.equal(u.unchanged, true); assert.equal(u.version, 1); assert.equal(c.store.list('AUDIT_LOG').length, n);
});

/* ---------- Status ---------- */
const open = (c, b) => g.gsv3SvcSetStatus_(c, b.batchId, 'OPEN', b.version, b.batchId);
test('DRAF -> DIBUKA memerlukan pengesahan Batch_ID', () => {
  const c = makeCtx(g); const b = create(c);
  throwsCode(() => g.gsv3SvcSetStatus_(c, b.batchId, 'OPEN', 1, ''), 'CONFIRM_REQUIRED');
  throwsCode(() => g.gsv3SvcSetStatus_(c, b.batchId, 'OPEN', 1, 'GS2027-B02'), 'CONFIRM_REQUIRED');
  const o = open(c, b); assert.equal(o.status, 'OPEN'); assert.equal(o.registrationState, 'BELUM_DIBUKA');
  c.at('2027-01-20T10:00'); assert.equal(g.gsv3SvcGetBatch_(c, b.batchId).registrationState, 'DIBUKA');
});
test('jadual peralihan: dibenarkan vs ditolak', () => {
  const allowed = { DRAFT: ['OPEN', 'ARCHIVED'], OPEN: ['CLOSED'], CLOSED: ['OPEN', 'COMPLETED'], COMPLETED: ['ARCHIVED'], ARCHIVED: [] };
  const all = ['DRAFT', 'OPEN', 'CLOSED', 'COMPLETED', 'ARCHIVED'];
  for (const from of all) for (const to of all) {
    if (from === to) continue;
    const b = { batchId: 'GS2027-B01', status: from, source: 'V3', ...Object.fromEntries(Object.entries(g.gsv3BatchToInput_({ ...base(), feeSen: 12000 }))) };
    b.feeSen = 12000; b.startAt = '2027-03-06T08:00:00+08:00'; b.endAt = '2027-03-07T17:00:00+08:00';
    b.registrationOpensAt = '2027-01-15T09:00:00+08:00'; b.registrationClosesAt = '2027-03-01T23:59:00+08:00';
    const now = g.gsv3ParseMyt_(to === 'COMPLETED' ? '2027-03-08T09:00' : '2027-02-01T09:00');
    let ok = true; try { g.gsv3PlanTransition_(b, to, { totalRecords: 0, held: 0, used: 0 }, now); } catch (e) { ok = false; assert.equal(e.gsv3Code, 'TRANSITION', from + '->' + to); }
    assert.equal(ok, allowed[from].includes(to), from + '->' + to);
  }
});
test('DIBUKA ditolak jika tarikh tutup pendaftaran sudah berlalu', () => {
  const c = makeCtx(g); const b = create(c); c.at('2027-03-02T09:00');
  throwsCode(() => open(c, b), 'TRANSITION');
});
test('SELESAI hanya selepas program tamat; ARKIB kemudian baca sahaja', () => {
  const c = makeCtx(g); let b = create(c); b = open(c, b);
  b = g.gsv3SvcSetStatus_(c, b.batchId, 'CLOSED', b.version, b.batchId);
  c.at('2027-03-07T10:00'); throwsCode(() => g.gsv3SvcSetStatus_(c, b.batchId, 'COMPLETED', b.version, b.batchId), 'TRANSITION');
  c.at('2027-03-07T17:00'); b = g.gsv3SvcSetStatus_(c, b.batchId, 'COMPLETED', b.version, b.batchId);
  throwsCode(() => g.gsv3SvcUpdateBatch_(c, b.batchId, { name: 'Ubah selepas tamat' }, b.version, b.batchId), 'READ_ONLY');
  b = g.gsv3SvcSetStatus_(c, b.batchId, 'ARCHIVED', b.version, b.batchId); assert.equal(b.status, 'ARCHIVED');
  throwsCode(() => g.gsv3SvcSetStatus_(c, b.batchId, 'OPEN', b.version, b.batchId), 'TRANSITION');
});
test('setiap peralihan direkod dalam audit (dari -> ke)', () => {
  const c = makeCtx(g); const b = create(c); open(c, b);
  const a = g.gsv3SvcAudit_(c, b.batchId).find(x => x.action === 'BATCH_STATUS');
  assert.match(a.afterJson, /"status":"OPEN"/);
});

/* ---------- Padam ---------- */
test('padam batch DRAF kosong: padam lembut, ID tidak dikitar semula', () => {
  const c = makeCtx(g); const b = create(c);
  throwsCode(() => g.gsv3SvcDeleteBatch_(c, b.batchId, 1, ''), 'CONFIRM_REQUIRED');
  assert.equal(g.gsv3SvcDeleteBatch_(c, b.batchId, 1, b.batchId).deleted, true);
  assert.equal(g.gsv3SvcListBatches_(c).length, 0);
  assert.equal(create(c).batchId, 'GS2027-B02', 'B01 tidak digunakan semula');
  assert.equal(c.store.get('BATCHES', b.batchId).deletedBy, 'admin@contoh.test');
});
test('batch yang mempunyai rekod peserta TIDAK boleh dipadam (walaupun dibatalkan/arkib)', () => {
  const c = makeCtx(g); let b = create(c);
  c.store.insert('REGISTRATIONS', { registrationId: 'REG-X', batchId: b.batchId, participantId: 'PRT-X', guardianId: 'GRD-X', status: 'CANCELLED' });
  b = g.gsv3SvcSetStatus_(c, b.batchId, 'ARCHIVED', b.version, b.batchId);
  throwsCode(() => g.gsv3SvcDeleteBatch_(c, b.batchId, b.version, b.batchId), 'HAS_RECORDS');
  assert.equal(c.store.get('BATCHES', b.batchId).deletedAt, '');
});
test('batch DIBUKA tidak boleh dipadam', () => {
  const c = makeCtx(g); const b = open(c, create(c));
  throwsCode(() => g.gsv3SvcDeleteBatch_(c, b.batchId, b.version, b.batchId), 'TRANSITION');
});
test('batch dengan sesi kehadiran/penginapan tidak boleh dipadam', () => {
  const c = makeCtx(g); const b = create(c);
  c.store.insert('ACCOMMODATION', { accommodationId: 'ACC-1', batchId: b.batchId, registrationId: 'REG-Z' });
  throwsCode(() => g.gsv3SvcDeleteBatch_(c, b.batchId, 1, b.batchId), 'HAS_RECORDS');
});

/* ---------- Kunci ---------- */
test('semua mutasi berjalan di bawah kunci; kunci sibuk -> BUSY tanpa tulisan', () => {
  const c = makeCtx(g); create(c); assert.equal(c.lock.acquired, 1);
  const w = c.store.writes; c.lock.refuseNext = true;
  throwsCode(() => create(c), 'BUSY'); assert.equal(c.store.writes, w);
});

done('batch manager tests passed; MOCK DATA ONLY, NO GOOGLE CALLS.');
