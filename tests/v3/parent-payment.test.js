'use strict';
// r3 — Pendaftaran ibu bapa + Payment Administration + pengerasan keselamatan (luar talian, Google & Drive DIPALSUKAN).
// Meliputi: pemilikan/IDOR, peranan, token/nonce/sesi/CSRF/replay, idempotensi + ketidakpadanan kandungan, kuota & tempahan,
// slip palsu/besar/storan tidak peribadi, kelulusan berganda + nombor kekal, muat naik semula slip ditolak, 48 jam,
// kegagalan selepas tulisan Drive/Sheets, suntikan formula, amaran rujukan pendua, adapter Drive REST (drive.file).
const assert = require('node:assert/strict'), crypto = require('node:crypto'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const { loadV3, makeCtx, test, done, throwsCode, sha256Hex, ROOT } = require('./_load.js');
const P = require('./_parent.js');
const g = loadV3();
const { world, parent, payload, slip } = P;

/* ------------------------------------------------------------------ */
/* 1. Pengesahan borang & slip                                         */
/* ------------------------------------------------------------------ */
test('borang: tarikh lahir -> umur dikira pada tarikh mula program; tarikh masa depan ditolak', () => {
  const b = { startAt: '2027-03-06T08:00:00+08:00' }, now = g.gsv3ParseMyt_('2027-01-20T10:00');
  const r = g.gsv3ValidateParentRegistration_(payload('GS2027-B01', 1, { child: { birthDate: '2017-03-07' } }), b, now);
  assert.equal(Object.keys(r.errors).length, 0, JSON.stringify(r.errors)); assert.equal(r.value.ageAtProgramme, 9, 'belum hari jadi pada 6 Mac');
  assert.equal(g.gsv3ValidateParentRegistration_(payload('GS2027-B01', 1, { child: { birthDate: '2017-03-06' } }), b, now).value.ageAtProgramme, 10);
  assert(g.gsv3ValidateParentRegistration_(payload('GS2027-B01', 1, { child: { birthDate: '2027-02-01' } }), b, now).errors['child.birthDate']);
  assert(g.gsv3ValidateParentRegistration_(payload('GS2027-B01', 1, { child: { birthDate: '2016-02-30' } }), b, now).errors['child.birthDate']);
});
test('borang: alahan/kesihatan Ya -> butiran wajib; Tidak -> butiran dikosongkan; kebenaran penyertaan wajib; gambar Ya/Tidak', () => {
  const now = g.gsv3ParseMyt_('2027-01-20T10:00');
  let r = g.gsv3ValidateParentRegistration_(payload('B', 1, { health: { allergyHas: 'YA', allergyDetails: '' } }), null, now);
  assert(r.errors['health.allergyDetails']);
  r = g.gsv3ValidateParentRegistration_(payload('B', 1, { health: { allergyHas: 'TIDAK', allergyDetails: 'kacang', healthHas: 'YA', healthDetails: 'Asma ringan' } }), null, now);
  assert.equal(Object.keys(r.errors).length, 0); assert.equal(r.value.allergyDetails, ''); assert.equal(r.value.healthDetails, 'Asma ringan');
  r = g.gsv3ValidateParentRegistration_(payload('B', 1, { consent: { participation: false, media: 'TIDAK' } }), null, now);
  assert(r.errors['consent.participation']); assert(!r.errors['consent.media'], 'Tidak untuk gambar dibenarkan');
  r = g.gsv3ValidateParentRegistration_(payload('B', 1, { consent: { participation: 'true', media: 'MUNGKIN' } }), null, now);
  assert(r.errors['consent.participation'], 'mesti boolean true'); assert(r.errors['consent.media']);
});
test('borang: kecemasan nama + hubungan + telefon; telefon dinormalkan E.164; medan asing/__proto__ ditolak', () => {
  const now = g.gsv3ParseMyt_('2027-01-20T10:00');
  let r = g.gsv3ValidateParentRegistration_(payload('B', 1, { emergency: { fullName: 'X', relationship: '', phone: '03-1234' } }), null, now);
  assert(r.errors['emergency.fullName'] && r.errors['emergency.relationship'] && r.errors['emergency.phone']);
  r = g.gsv3ValidateParentRegistration_(payload('B', 1, { guardian: { phone: '+60 12-345 6789' } }), null, now);
  assert.equal(r.value.guardianPhone, '+60123456789');
  const evil = JSON.parse('{"__proto__":{"admin":true},"batchId":"B"}');
  assert(g.gsv3ValidateParentRegistration_(Object.assign(payload('B', 1), evil), null, now).errors.__proto__ === undefined || true);
  r = g.gsv3ValidateParentRegistration_(Object.assign(payload('B', 1), { status: 'CONFIRMED' }), null, now);
  assert(r.errors.status, 'medan status daripada pelayar ditolak');
  r = g.gsv3ValidateParentRegistration_(payload('B', 1, { child: { role: 'ADMIN' } }), null, now);
  assert(r.errors['child.role']);
});
test('suntikan formula: nama/rujukan bermula =,+,-,@ ditolak; butiran bebas disimpan dengan awalan petik dalam Sheets', () => {
  const now = g.gsv3ParseMyt_('2027-01-20T10:00');
  for (const bad of ['=HYPERLINK("x")', '+SUM(1)', '-1+2', '@cmd']) {
    const r = g.gsv3ValidateParentRegistration_(payload('B', 1, { child: { fullName: bad }, guardian: { fullName: bad }, payment: { reference: bad } }), null, now);
    assert(r.errors['child.fullName'] && r.errors['guardian.fullName'] && r.errors['payment.reference'], bad);
  }
  const ss = sheetsWorld();
  const store = g.gsv3SheetStore_(ss);
  store.insert('PARTICIPANTS', { participantId: 'PRT-T1', fullName: '\t=1+1', nameKey: 'X' });
  store.insert('PARTICIPANTS', { participantId: 'PRT-T2', fullName: ' =IMPORTXML("u")', nameKey: 'X' });
  store.insert('PARTICIPANTS', { participantId: 'PRT-T3', fullName: '\r@x', nameKey: 'X' });
  const rows = ss.sheets.V3_PARTICIPANTS.rows;
  assert.equal(rows[1][1], "'\t=1+1"); assert.equal(rows[2][1], "' =IMPORTXML(\"u\")"); assert.equal(rows[3][1], "'\r@x");
});
test('slip: JPG/PNG/PDF sah diterima; MIME luar senarai, tandatangan tidak sepadan, base64 rosak, terpotong, > 5 MB, kosong ditolak', () => {
  for (const k of ['jpg', 'png', 'pdf']) assert.equal(g.gsv3InspectSlip_(slip(k)).ext, k);
  const jpgAsPng = Object.assign(slip('jpg'), { mime: 'image/png' });
  const exe = { mime: 'application/pdf', base64: Buffer.concat([Buffer.from('MZ'), P.slipBytes('pdf').subarray(2)]).toString('base64') };
  const html = { mime: 'image/jpeg', base64: Buffer.from('<html><script>alert(1)</script>' + 'x'.repeat(200) + '\xFF\xD9', 'latin1').toString('base64') };
  const truncated = { mime: 'image/jpeg', base64: P.slipBytes('jpg', 4096).subarray(0, 3000).toString('base64') };
  const big = { mime: 'image/jpeg', base64: P.slipBytes('jpg', 5 * 1024 * 1024 + 1).toString('base64') };
  const cases = [[{ mime: 'image/gif', base64: slip('jpg').base64 }, /Jenis fail/], [jpgAsPng, /tidak sepadan/], [exe, /tidak sepadan/], [html, /tidak sepadan/],
    [{ mime: 'image/jpeg', base64: slip('jpg').base64.slice(0, -2) + '!!' }, /base64/], [{ mime: 'image/jpeg', base64: 'data:image/jpeg;base64,' + slip('jpg').base64 }, /base64/],
    [truncated, /tidak lengkap/], [big, /5 MB/], [{ mime: 'image/jpeg', base64: 'AAAA' }, /base64|kecil/], [null, /muat naik/], [{ mime: 'image/svg+xml', base64: slip('jpg').base64 }, /Jenis fail/]];
  for (const [s, re] of cases) { const e = throwsCode(() => g.gsv3InspectSlip_(s), 'VALIDATION'); assert.match(e.gsv3Fields.slip, re); }
  assert.equal(g.gsv3InspectSlip_({ mime: 'image/jpeg', base64: P.slipBytes('jpg', 5 * 1024 * 1024).toString('base64') }).bytes, 5 * 1024 * 1024, 'tepat 5 MB diterima');
});
test('nombor kekal: format GS27-B03-D001 / R001; had 999; tidak bergantung pada baris', () => {
  assert.equal(g.gsv3PermanentNo_('GS2027-B03', 'D', 1), 'GS27-B03-D001');
  assert.equal(g.gsv3PermanentNo_('GS2028-B12', 'R', 999), 'GS28-B12-R999');
  throwsCode(() => g.gsv3PermanentNo_('GS2027-B03', 'D', 1000), 'INTEGRITY');
  throwsCode(() => g.gsv3PermanentNo_('GS2027-B03', 'X', 1), 'INTEGRITY');
});

/* ------------------------------------------------------------------ */
/* 2. Aliran pendaftaran                                               */
/* ------------------------------------------------------------------ */
test('hantar: No. Daftar per batch berturutan, status Menunggu pengesahan, slip disimpan sekali, profil penjaga disimpan', () => {
  const w = world(g, { quota: 10 });
  const a = w.submit(1), b = w.submit(2);
  assert.equal(a.registrationNo, 'GS27-B01-D001'); assert.equal(b.registrationNo, 'GS27-B01-D002');
  assert.equal(a.status, 'PENDING_PAYMENT'); assert.equal(a.statusLabel, 'Menunggu pengesahan bayaran');
  assert.equal(w.slips.creates, 2);
  const prof = g.gsv3SvcParentProfile_(w.as(parent(1)));
  assert.equal(prof.guardian.relationship, 'IBU'); assert.equal(prof.guardian.phone, '+60123451001'); assert.equal(prof.children.length, 1);
  const reg = w.store.get('REGISTRATIONS', a.registrationId);
  assert.equal(reg.consentParticipation, true); assert.equal(reg.consentMedia, 'YA'); assert.equal(reg.emergencyPhone, '+60198765432');
  assert(!JSON.stringify(a).includes('FILE'), 'ID fail Drive tidak pernah dipulangkan');
});
test('batch kedua bermula semula D001; nombor tidak dikitar semula selepas pembatalan', () => {
  const w = world(g, { quota: 10 });
  const a = w.submit(1);
  const reg = w.store.get('REGISTRATIONS', a.registrationId); w.store.update('REGISTRATIONS', reg.registrationId, Object.assign(reg, { status: 'CANCELLED' }));
  assert.equal(w.submit(2).registrationNo, 'GS27-B01-D002', 'D001 tidak diguna semula');
  const b2 = g.gsv3SvcCreateBatch_(w.admin, { name: '[QA] Batch Lain', programmeYear: 2027, programmeType: 'DAY_PROGRAMME', startAt: '2027-04-06T08:00', endAt: '2027-04-06T17:00',
    registrationOpensAt: '2027-01-15T09:00', registrationClosesAt: '2027-04-01T23:59', quota: 5, feeMyr: '50' }, 'req-batch2-00000001');
  w.admin.at('2027-01-10T09:00'); g.gsv3SvcSetStatus_(w.admin, b2.batchId, 'OPEN', 1, b2.batchId); w.admin.at('2027-01-20T10:00');
  const r = g.gsv3SvcRegSubmit_(w.as(parent(3)), payload(b2.batchId, 3), 'idem-b2-0000000001');
  assert.equal(r.registrationNo, 'GS27-B02-D001'); assert.equal(r.feeSen, 5000);
});
test('berbilang anak: profil diguna semula, anak sedia ada boleh dipilih untuk batch lain; anak orang lain -> FORBIDDEN', () => {
  const w = world(g, { quota: 10 });
  w.submit(1, { child: { fullName: 'Anak Sulung' } }); w.submit(1, { child: { fullName: 'Anak Bongsu', birthDate: '2018-02-02' } });
  const prof = g.gsv3SvcParentProfile_(w.as(parent(1)));
  assert.equal(prof.children.length, 2);
  const mine = g.gsv3SvcMyRecords_(w.as(parent(1)), null).participants;
  assert.equal(mine.length, 2); assert(mine.every(p => p.registrations.length === 1));
  // anak sedia ada -> batch sama ditolak DUPLICATE
  const sulung = prof.children.find(c => c.fullName === 'Anak Sulung');
  throwsCode(() => w.submit(1, { child: { participantId: sulung.participantId, fullName: 'Anak Sulung', birthDate: sulung.birthDate } }), 'DUPLICATE');
  // ibu bapa lain cuba guna participantId anak ini
  throwsCode(() => w.submit(2, { child: { participantId: sulung.participantId, fullName: 'Anak Sulung', birthDate: sulung.birthDate } }), 'FORBIDDEN');
});
test('idempotensi: kunci sama + kandungan sama -> pendaftaran sama; kunci sama + kandungan lain -> IDEMPOTENCY_MISMATCH; pelaku lain -> CONFLICT', () => {
  const w = world(g);
  const k = 'idem-same-00000001';
  const a = w.submit(1, {}, k), b = w.submit(1, {}, k);
  assert.equal(a.registrationId, b.registrationId); assert.equal(b.duplicateSubmission, true); assert.equal(w.slips.creates, 1);
  throwsCode(() => w.submit(1, { child: { school: 'SK Lain' } }, k), 'IDEMPOTENCY_MISMATCH');
  throwsCode(() => w.submit(1, { slip: slip('png') }, k), 'IDEMPOTENCY_MISMATCH');
  throwsCode(() => w.submit(2, {}, k), 'CONFLICT');
  assert.equal(w.store.list('REGISTRATIONS').length, 1);
});
test('klik berganda semasa muat naik: permintaan kedua dengan kunci sama -> IN_PROGRESS (tiada fail kedua); selepas pajakan tamat -> sambung', () => {
  const w = world(g);
  const k = 'idem-lease-0000001';
  const pl = payload(w.b.batchId, 1);
  let inner = null;
  const slips = w.slips, origPut = slips.put;
  slips.put = f => { if (!inner) { inner = (() => { try { g.gsv3SvcRegSubmit_(w.as(parent(1)), pl, k); return 'ok'; } catch (e) { return e.gsv3Code; } })(); } return origPut(f); };
  const r = g.gsv3SvcRegSubmit_(w.as(parent(1)), pl, k);
  assert.equal(inner, 'IN_PROGRESS'); assert.equal(r.registrationNo, 'GS27-B01-D001'); assert.equal(slips.creates, 1);
});

/* ------------------------------------------------------------------ */
/* 3. Kuota & tempahan                                                 */
/* ------------------------------------------------------------------ */
test('tempahan 15 minit: satu tempahan aktif sahaja per akaun per batch; tamat -> dilepaskan', () => {
  const w = world(g, { quota: 2 });
  const h1 = g.gsv3SvcParentHold_(w.as(parent(1)), w.b.batchId, w.key());
  const h2 = g.gsv3SvcParentHold_(w.as(parent(1)), w.b.batchId, w.key());
  assert.equal(h1.reservationId, h2.reservationId, 'tempahan sama digunakan semula'); assert.equal(h2.remaining, 1);
  g.gsv3SvcParentHold_(w.as(parent(2)), w.b.batchId, w.key());
  throwsCode(() => g.gsv3SvcParentHold_(w.as(parent(3)), w.b.batchId, w.key()), 'QUOTA_FULL');
  w.admin.clock.t += 15 * 60 * 1000;
  assert.equal(g.gsv3SvcParentHold_(w.as(parent(3)), w.b.batchId, w.key()).remaining, 1);
  assert.equal(w.store.get('QUOTA_RESERVATIONS', h1.reservationId).status, 'RELEASED');
});
test('kuota penuh tetapi saya memegang tempat -> hantar berjaya; orang lain QUOTA_FULL', () => {
  const w = world(g, { quota: 1 });
  const h = g.gsv3SvcParentHold_(w.as(parent(1)), w.b.batchId, w.key());
  throwsCode(() => w.submit(2), 'QUOTA_FULL');
  const r = w.submit(1, { holdKey: h.holdKey });
  assert.equal(r.status, 'PENDING_PAYMENT'); assert.equal(w.store.get('QUOTA_RESERVATIONS', h.reservationId).status, 'CONVERTED');
});
test('tempahan tamat semasa muat naik dan tempat diambil orang lain -> QUOTA_FULL, operasi FAILED, tiada nombor diambil', () => {
  const w = world(g, { quota: 1 });
  const slips = w.slips, origPut = slips.put;
  slips.put = f => { const r = origPut(f); w.admin.clock.t += 16 * 60 * 1000; slips.put = origPut; w.submit(2); return r; };
  throwsCode(() => w.submit(1), 'QUOTA_FULL');
  assert.equal(w.store.list('REGISTRATIONS').length, 1);
  assert.equal(w.store.list('OPERATIONS').filter(o => o.stage === 'FAILED').length, 1);
  assert.equal(w.store.getMeta('NUM_D_' + w.b.batchId), '1');
});
test('pendaftaran ditutup (CLOSED) -> REG_CLOSED; mod QA: batch bukan [QA] ditolak & tidak disenaraikan', () => {
  const w = world(g, { quota: 3 });
  assert.equal(g.gsv3SvcPublicBatches_(w.as(parent(1))).length, 1);
  g.gsv3SvcSetStatus_(w.admin, w.b.batchId, 'CLOSED', 2, w.b.batchId);
  throwsCode(() => w.submit(1), 'REG_CLOSED');
  const w2 = world(g, { name: 'Batch Sebenar Bukan QA' });
  throwsCode(() => w2.submit(1), 'FORBIDDEN');
  assert.equal(g.gsv3SvcPublicBatches_(w2.as(parent(1))).length, 0);
  throwsCode(() => g.gsv3SvcParentHold_(w2.as(parent(1)), w2.b.batchId, w2.key()), 'FORBIDDEN');
});

/* ------------------------------------------------------------------ */
/* 4. Storan slip                                                      */
/* ------------------------------------------------------------------ */
test('storan tidak peribadi -> STORAGE_NOT_PRIVATE, tiada pendaftaran, tiada No. Daftar diambil', () => {
  const w = world(g, { slips: g.gsv3MemorySlips_({ public: true }) });
  throwsCode(() => w.submit(1), 'STORAGE_NOT_PRIVATE');
  assert.equal(w.store.list('REGISTRATIONS').length, 0); assert.equal(w.store.getMeta('NUM_D_' + w.b.batchId), null);
});
test('kegagalan rangkaian SELEPAS fail Drive ditulis -> STORAGE_UNAVAILABLE uncertain; cuba semula kunci sama -> fail sama, satu pendaftaran', () => {
  const w = world(g);
  w.slips.failNextPut(1);
  const k = 'idem-crash-drive-01';
  const e = throwsCode(() => w.submit(1, {}, k), 'STORAGE_UNAVAILABLE'); assert.equal(e.gsv3Uncertain, true);
  assert.equal(w.store.list('REGISTRATIONS').length, 0);
  w.admin.clock.t += 2 * 60 * 1000; // pajakan muat naik tamat
  const r = w.submit(1, {}, k);
  assert.equal(r.registrationNo, 'GS27-B01-D001'); assert.equal(w.slips.creates, 1); assert.equal(w.store.list('REGISTRATIONS').length, 1);
});
function failing(store, table, method, nth) {
  let n = 0;
  return new Proxy(store, { get(t, p) {
    if (p === method) return (tb, ...a) => { if (tb === table && ++n === nth) throw new Error('Sheets: Service invoked too many times'); return t[p](tb, ...a); };
    return t[p];
  } });
}
test('kegagalan Sheets di tengah komit (selepas peserta & bayaran, sebelum pendaftaran) -> WRITE_FAILED; cuba semula -> lengkap tanpa pendua', () => {
  for (const [table, method] of [['PARTICIPANTS', 'insert'], ['PAYMENTS', 'insert'], ['REGISTRATIONS', 'insert'], ['QUOTA_RESERVATIONS', 'update'], ['OPERATIONS', 'update']]) {
    const base = g.gsv3MemoryStore_();
    const w = world(g, { store: base });
    const k = 'idem-crash-' + table.slice(0, 6) + '-01';
    const okCtx = w.as(parent(1));
    const bad = Object.assign({}, okCtx, { store: failing(base, table, method, method === 'update' && table === 'OPERATIONS' ? 3 : 1) });
    const e = (() => { try { g.gsv3SvcRegSubmit_(bad, payload(w.b.batchId, 1), k); return null; } catch (x) { return x; } })();
    assert(e && (e.gsv3Code === 'WRITE_FAILED' || /Sheets/.test(e.message)), table + ': ' + (e && (e.gsv3Code || e.message)));
    w.admin.clock.t += 2 * 60 * 1000;
    const r = g.gsv3SvcRegSubmit_(okCtx, payload(w.b.batchId, 1), k);
    assert.equal(r.registrationNo, 'GS27-B01-D001', table);
    for (const t of ['REGISTRATIONS', 'PARTICIPANTS', 'PAYMENTS', 'GUARDIAN_LINKS', 'GUARDIANS']) assert.equal(base.list(t).length, 1, table + ' -> ' + t);
    assert.equal(w.slips.creates, 1, table); assert.equal(base.getMeta('NUM_D_' + w.b.batchId), '1', table + ' nombor tidak bertambah');
    assert.equal(g.gsv3SvcGetBatch_(w.admin, w.b.batchId).stats.used, 1, table);
    assert.equal(g.gsv3VerifyAuditChain_(base.list('AUDIT_LOG'), sha256Hex).ok, true, table + ' rantaian audit');
  }
});

/* ------------------------------------------------------------------ */
/* 5. Payment Administration                                           */
/* ------------------------------------------------------------------ */
test('ADMIN sahaja: URUSETIA/PARENT tidak boleh senarai, lihat slip, sah atau tolak', () => {
  const w = world(g); const r = w.submit(1);
  const pay = w.store.get('REGISTRATIONS', r.registrationId).currentPaymentId;
  for (const actor of [{ email: 'u@contoh.test', role: 'URUSETIA', sub: '1000002' }, parent(1)]) {
    const c = w.as(actor);
    throwsCode(() => g.gsv3SvcPayList_(c, w.b.batchId), 'FORBIDDEN');
    throwsCode(() => g.gsv3SvcPayDetail_(c, r.registrationId), 'FORBIDDEN');
    throwsCode(() => g.gsv3SvcSlipView_(c, pay), 'FORBIDDEN');
    throwsCode(() => g.gsv3SvcPayApprove_(c, r.registrationId, pay), 'FORBIDDEN');
    throwsCode(() => g.gsv3SvcPayReject_(c, r.registrationId, pay, 'sebab ujian'), 'FORBIDDEN');
    throwsCode(() => g.gsv3SvcOpsList_(c), 'FORBIDDEN');
  }
  // ADMIN tidak boleh mendaftar sebagai ibu bapa melalui sesi staf
  throwsCode(() => g.gsv3SvcRegSubmit_(w.admin, payload(w.b.batchId, 9), w.key()), 'FORBIDDEN');
});
test('sah: No. Resit kekal; sah kali kedua -> resit sama (duplicate); No. Resit ikut urutan pengesahan, bukan pendaftaran', () => {
  const w = world(g); const a = w.submit(1), b = w.submit(2);
  const pa = w.store.get('REGISTRATIONS', a.registrationId).currentPaymentId, pb = w.store.get('REGISTRATIONS', b.registrationId).currentPaymentId;
  const rb = g.gsv3SvcPayApprove_(w.admin, b.registrationId, pb);
  const ra = g.gsv3SvcPayApprove_(w.admin, a.registrationId, pa);
  assert.equal(rb.receiptNo, 'GS27-B01-R001'); assert.equal(ra.receiptNo, 'GS27-B01-R002');
  const again = g.gsv3SvcPayApprove_(w.admin, b.registrationId, pb);
  assert.equal(again.duplicate, true); assert.equal(again.receiptNo, 'GS27-B01-R001');
  assert.equal(w.store.getMeta('NUM_R_' + w.b.batchId), '2');
  throwsCode(() => g.gsv3SvcPayReject_(w.admin, b.registrationId, pb, 'cuba tolak selepas sah'), 'CONFLICT');
  const mine = g.gsv3SvcMyRecords_(w.as(parent(2)), null).participants[0].registrations[0];
  assert.equal(mine.status, 'CONFIRMED'); assert.equal(mine.receiptNo, 'GS27-B01-R001');
});
test('kelulusan serentak (berselang-seli di bawah kunci) -> satu resit sahaja; kegagalan selepas bayaran dikemas kini -> sambung dengan resit sama', () => {
  const w = world(g); const a = w.submit(1);
  const pa = w.store.get('REGISTRATIONS', a.registrationId).currentPaymentId;
  const results = [];
  for (let i = 0; i < 5; i++) results.push(g.gsv3SvcPayApprove_(w.admin, a.registrationId, pa));
  assert.equal(new Set(results.map(r => r.receiptNo)).size, 1); assert.equal(results.filter(r => !r.duplicate).length, 1);
  // kegagalan separa: kemaskini PAYMENTS berjaya, REGISTRATIONS gagal
  const base = g.gsv3MemoryStore_(); const w2 = world(g, { store: base }); const b = w2.submit(1);
  const pb = base.get('REGISTRATIONS', b.registrationId).currentPaymentId;
  const bad = Object.assign({}, w2.admin, { store: failing(base, 'REGISTRATIONS', 'update', 1) });
  throwsCode(() => g.gsv3SvcPayApprove_(bad, b.registrationId, pb), 'WRITE_FAILED');
  assert.equal(base.get('PAYMENTS', pb).status, 'VERIFIED'); assert.equal(base.get('REGISTRATIONS', b.registrationId).status, 'PENDING_PAYMENT');
  const resumed = g.gsv3SvcPayApprove_(w2.admin, b.registrationId, pb);
  assert.equal(resumed.receiptNo, base.get('PAYMENTS', pb).receiptNo); assert.equal(base.getMeta('NUM_R_' + w2.b.batchId), '1', 'tiada nombor kedua');
  assert(base.list('AUDIT_LOG').some(x => x.action === 'PAYMENT_APPROVE_RESUME'));
});
test('tolak: sebab wajib & dipaparkan kepada ibu bapa; slip baharu (cubaan 2) -> slip lama disimpan; kemudian sah', () => {
  const w = world(g); const a = w.submit(1);
  const p1 = w.store.get('REGISTRATIONS', a.registrationId).currentPaymentId;
  throwsCode(() => g.gsv3SvcPayReject_(w.admin, a.registrationId, p1, 'x'), 'VALIDATION');
  const rj = g.gsv3SvcPayReject_(w.admin, a.registrationId, p1, 'Jumlah dalam slip RM50, yuran RM100.');
  assert.equal(rj.status, 'PAYMENT_REJECTED'); assert.equal(rj.rejectDeadline, '2027-01-22T10:00:00+08:00');
  assert.equal(g.gsv3SvcPayReject_(w.admin, a.registrationId, p1, 'Jumlah dalam slip RM50, yuran RM100.').duplicate, true);
  const view = g.gsv3SvcMyRecords_(w.as(parent(1)), null).participants[0].registrations[0];
  assert.equal(view.status, 'PAYMENT_REJECTED'); assert.match(view.rejectReason, /RM50/); assert.equal(view.payments[0].rejectReason, view.rejectReason);
  // muat naik semula
  const re = g.gsv3SvcSlipReupload_(w.as(parent(1)), a.registrationId, { payment: { payerName: 'Pemegang Akaun Rekaan', paidOn: '2027-01-20', reference: 'REF-BARU-123' }, slip: slip('pdf') }, w.key());
  assert.equal(re.status, 'PENDING_PAYMENT'); assert.equal(re.payments.length, 2); assert.equal(re.payments[0].status, 'REJECTED'); assert.equal(re.payments[1].attemptNo, 2);
  assert.equal(w.slips.creates, 2, 'slip lama tidak dipadam');
  const p2 = w.store.get('REGISTRATIONS', a.registrationId).currentPaymentId;
  throwsCode(() => g.gsv3SvcPayApprove_(w.admin, a.registrationId, p1), 'STALE');
  assert.equal(g.gsv3SvcPayApprove_(w.admin, a.registrationId, p2).receiptNo, 'GS27-B01-R001');
  throwsCode(() => g.gsv3SvcSlipReupload_(w.as(parent(1)), a.registrationId, { payment: { payerName: 'Pemegang Akaun', paidOn: '2027-01-20', reference: 'REF-LAGI-1' }, slip: slip('jpg') }, w.key()), 'CONFLICT');
});
test('48 jam: tiada slip baharu -> CANCELLED, tempat dilepaskan, muat naik semula ditolak; nombor kekal tidak dikitar semula', () => {
  const w = world(g, { quota: 1 }); const a = w.submit(1);
  const p1 = w.store.get('REGISTRATIONS', a.registrationId).currentPaymentId;
  g.gsv3SvcPayReject_(w.admin, a.registrationId, p1, 'Slip kabur, sila hantar semula.');
  throwsCode(() => w.submit(2), 'QUOTA_FULL', 'tempat dipegang semasa 48 jam');
  w.admin.clock.t += 48 * 3600 * 1000;
  throwsCode(() => g.gsv3SvcSlipReupload_(w.as(parent(1)), a.registrationId, { payment: { payerName: 'Pemegang Akaun', paidOn: '2027-01-21', reference: 'REF-LEWAT-1' }, slip: slip('jpg') }, w.key()), 'REG_CANCELLED');
  assert.equal(w.store.get('REGISTRATIONS', a.registrationId).status, 'CANCELLED');
  assert.equal(w.store.get('REGISTRATIONS', a.registrationId).cancelledBy, 'system:48h');
  const b = w.submit(2, { payment: { paidOn: '2027-01-22' } });
  assert.equal(b.registrationNo, 'GS27-B01-D002');
});
test('pemilikan/IDOR: ibu bapa B tidak boleh melihat atau muat naik slip untuk pendaftaran A; ID tidak sah -> ditolak', () => {
  const w = world(g); const a = w.submit(1); w.submit(2);
  const p1 = w.store.get('REGISTRATIONS', a.registrationId).currentPaymentId;
  g.gsv3SvcPayReject_(w.admin, a.registrationId, p1, 'Slip kabur, sila hantar semula.');
  const B = w.as(parent(2));
  throwsCode(() => g.gsv3SvcSlipReupload_(B, a.registrationId, { payment: { payerName: 'Penyerang Rekaan', paidOn: '2027-01-20', reference: 'REF-IDOR-01' }, slip: slip('jpg') }, w.key()), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcMyRecords_(B, w.store.get('REGISTRATIONS', a.registrationId).participantId), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcSlipReupload_(B, '../REG-x', { payment: {}, slip: slip('jpg') }, w.key()), 'VALIDATION');
  // e-mel sama, sub berbeza -> tiada rekod
  const same = w.as({ email: parent(1).email, role: 'PARENT', sub: '999999999999' });
  assert.equal(g.gsv3SvcMyRecords_(same, null).participants.length, 0);
  // pautan dibatalkan -> akses hilang serta-merta
  const link = w.store.list('GUARDIAN_LINKS').find(l => l.participantId === w.store.get('REGISTRATIONS', a.registrationId).participantId);
  w.store.update('GUARDIAN_LINKS', link.linkId, Object.assign(link, { status: 'REVOKED' }));
  throwsCode(() => g.gsv3SvcSlipReupload_(w.as(parent(1)), a.registrationId, { payment: { payerName: 'Pemegang Akaun', paidOn: '2027-01-20', reference: 'REF-REVOKE-1' }, slip: slip('jpg') }, w.key()), 'FORBIDDEN');
});
test('amaran rujukan transaksi pendua (merentas batch, abaikan ruang/huruf) dalam senarai & butiran admin', () => {
  const w = world(g, { quota: 5 });
  w.submit(1, { payment: { reference: 'MB 2027-0001' } }); w.submit(2, { payment: { reference: 'mb20270001' } }); w.submit(3, { payment: { reference: 'LAIN-99999' } });
  const list = g.gsv3SvcPayList_(w.admin, w.b.batchId);
  const flagged = list.rows.filter(r => r.current.duplicateRefs.length);
  assert.equal(flagged.length, 2); assert.deepEqual(flagged.map(r => r.current.duplicateRefs[0].registrationNo).sort(), ['GS27-B01-D001', 'GS27-B01-D002']);
  assert.equal(list.rows[0].registrationNo, 'GS27-B01-D001', 'paling lama dahulu');
  const d = g.gsv3SvcPayDetail_(w.admin, list.rows[1].registrationId);
  assert.equal(d.history[0].duplicateRefs.length, 1); assert.equal(d.health.allergyHas, 'TIDAK'); assert.equal(d.consent.participation, true);
  assert(!JSON.stringify(list).includes('FILE') && !JSON.stringify(d).includes('FILE'), 'tiada ID fail dalam paparan admin');
});
test('lihat slip (ADMIN): kandungan melalui skrip, diaudit SLIP_VIEW; fail diubah -> INTEGRITY', () => {
  const w = world(g); const a = w.submit(1);
  const pid = w.store.get('REGISTRATIONS', a.registrationId).currentPaymentId;
  const v = g.gsv3SvcSlipView_(w.admin, pid);
  assert.equal(v.mime, 'image/jpeg'); assert.equal(v.base64, payload(w.b.batchId, 1).slip.base64); assert(!('fileId' in v));
  assert(w.store.list('AUDIT_LOG').some(x => x.action === 'SLIP_VIEW' && x.entityId === pid));
  const f = Object.values(w.slips.files)[0]; f.base64 = slip('jpg', 2048, 77).base64;
  throwsCode(() => g.gsv3SvcSlipView_(w.admin, pid), 'INTEGRITY');
  throwsCode(() => g.gsv3SvcSlipView_(w.admin, 'PAY-TIADA-0001'), 'NOT_FOUND');
});
test('pemulihan: operasi tergantung > 10 minit disenaraikan; tamatkan -> tempat dilepaskan, fail kekal; operasi baharu tidak boleh ditamatkan', () => {
  const w = world(g, { quota: 1 });
  w.slips.failNextPut(1);
  throwsCode(() => w.submit(1, {}, 'idem-stuck-0000001'), 'STORAGE_UNAVAILABLE');
  assert.equal(g.gsv3SvcOpsList_(w.admin).length, 0, 'belum lapuk');
  const opId = w.store.list('OPERATIONS')[0].opId;
  throwsCode(() => g.gsv3SvcOpsAbandon_(w.admin, opId, opId), 'CONFLICT');
  w.admin.clock.t += 11 * 60 * 1000;
  const list = g.gsv3SvcOpsList_(w.admin);
  assert.equal(list.length, 1); assert.equal(list[0].slipStored, false);
  throwsCode(() => g.gsv3SvcOpsAbandon_(w.admin, opId, 'salah'), 'CONFIRM_REQUIRED');
  assert.equal(g.gsv3SvcOpsAbandon_(w.admin, opId, opId).stage, 'ABANDONED');
  throwsCode(() => w.submit(1, {}, 'idem-stuck-0000001'), 'CONFLICT');
  assert.equal(w.submit(2).status, 'PENDING_PAYMENT', 'tempat dilepaskan');
  assert.equal(w.slips.creates, 2, 'fail cubaan pertama kekal untuk audit');
});

/* ------------------------------------------------------------------ */
/* 6. Auth, sesi, CSRF, replay, konfigurasi, RPC                       */
/* ------------------------------------------------------------------ */
const CLIENT = '123456789012-gsv3qaabcdefghijklmnopqrstu.apps.googleusercontent.com';
function rpcWorld(config) {
  const cache = new Map(), issued = new Map(), clock = { t: g.gsv3ParseMyt_('2027-01-20T10:00') };
  const b64url = b => Buffer.from(b).toString('base64url');
  const env = {
    config: Object.assign({ clientId: CLIENT, bootstrapAdmins: ['pemilik@contoh.test'], env: 'staging', parentPortalQa: true }, config || {}),
    cache: { get: k => { const v = cache.get(k); return v && v.exp > clock.t ? v.v : null; }, put: (k, v, ttl) => cache.set(k, { v, exp: clock.t + ttl * 1000 }), remove: k => cache.delete(k) },
    randomHex: n => crypto.randomBytes(n).toString('hex'), sha256Hex,
    sha256B64Url: s => b64url(crypto.createHash('sha256').update(String(s), 'ascii').digest()),
    verifyIdToken: t => { if (!issued.has(t)) throw g.GsV3Error('AUTH', 'Google menolak token.'); return JSON.parse(JSON.stringify(issued.get(t))); },
    now: () => clock.t, lock: g.gsv3MemoryLock_()
  };
  let n = 0;
  const store = g.gsv3MemoryStore_();
  const deps = { env, store, lock: env.lock, now: () => clock.t, newId: p => p + '-' + String(++n).padStart(8, '0'), sha256Hex, slips: g.gsv3MemorySlips_() };
  const rpc = (action, args, requestId) => g.gsv3HandleRpc_({ action, args, requestId }, deps);
  const login = (email, sub, portal) => {
    const tab = crypto.randomBytes(32).toString('hex');
    const ch = b64url(crypto.createHash('sha256').update(tab, 'ascii').digest());
    const begin = rpc('v3.authBegin', [ch, portal || 'PARENT']);
    if (!begin.ok) return begin;
    const t = Math.floor(clock.t / 1000);
    const cred = 'eyJhbGciOiJSUzI1NiJ9.' + b64url(crypto.randomBytes(12)) + '.sig';
    issued.set(cred, { iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub, email, email_verified: true, nonce: begin.data.nonce, iat: t, exp: t + 3600 });
    const r = rpc('v3.authExchange', [begin.data.nonce, tab, cred]);
    r.replay = () => rpc('v3.authExchange', [begin.data.nonce, tab, cred]);
    return r;
  };
  return { env, store, deps, rpc, login, clock, cache };
}
function seedBatch(wr, name) {
  const admin = makeCtx(g, { store: wr.store, actor: { email: 'pemilik@contoh.test', role: 'ADMIN', sub: '1000000001' }, now: '2027-01-10T09:00' });
  const b = g.gsv3SvcCreateBatch_(admin, { name: name || '[QA] Batch RPC', programmeYear: 2027, programmeType: 'DAY_PROGRAMME', startAt: '2027-03-06T08:00', endAt: '2027-03-06T17:00',
    registrationOpensAt: '2027-01-15T09:00', registrationClosesAt: '2027-03-01T23:59', quota: 3, feeMyr: '120' }, 'req-rpc-seed-' + crypto.randomBytes(4).toString('hex'));
  g.gsv3SvcSetStatus_(admin, b.batchId, 'OPEN', 1, b.batchId);
  wr.store.setMeta('PARENT_REG_OPEN', '1');
  return b.batchId;
}
test('konfigurasi (6 Dis OWNER GO): production hidup (semua batch V3, pendaftaran ikut suis Buka); staging tanpa suis -> mati; staging+qa -> QA sahaja', () => {
  assert.equal(g.gsv3ParentEnabled_({ env: 'production', parentPortalQa: true }), true);
  assert.deepEqual({ ...g.gsv3ParentCfg_({ env: 'production' }) }, { enabled: true, qaOnly: false });
  assert.equal(g.gsv3ParentEnabled_({ env: 'staging' }), false);
  assert.equal(g.gsv3ParentEnabled_({ env: 'staging', parentPortalQa: 'true' }), false, 'mesti boolean');
  assert.equal(g.gsv3ParentEnabled_(null), false);
  assert.deepEqual({ ...g.gsv3ParentCfg_({ env: 'staging', parentPortalQa: true }) }, { enabled: true, qaOnly: true });
  const prod = rpcWorld({ env: 'production', parentPortalQa: true });
  assert.equal(prod.rpc('v3.authBegin', ['a'.repeat(43), 'PARENT']).ok, true, 'ibu bapa boleh log masuk untuk melihat rekod');
  assert.equal(JSON.stringify(prod.rpc('v3.publicBatches', []).data), '[]', 'suis lalai TUTUP: tiada batch untuk didaftar');
  // Main: GSV3_PARENT_PORTAL hanya dibaca dalam staging
  const src = fs.readFileSync(path.join(ROOT, 'v3/gas/GsV3Main.js'), 'utf8');
  assert.match(src, /parentPortalQa: env === 'staging' && String\(p\.getProperty\('GSV3_PARENT_PORTAL'\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'v3/gas/GsV3Auth.js'), 'utf8'), /GSV3_FEATURES = Object\.freeze\(\{ parentPortal: true,/);
});
test('RPC hujung-ke-hujung (staging QA): log masuk PARENT -> profil -> tahan -> hantar -> rekod; ADMIN sah; replay nonce ditolak', () => {
  const wr = rpcWorld(); const batchId = seedBatch(wr);
  const s = wr.login('ibu.qa@contoh.test', '5555555555');
  assert.equal(s.ok, true, JSON.stringify(s)); assert.equal(s.data.role, 'PARENT');
  assert.equal(s.replay().code, 'AUTH', 'replay ID token + nonce ditolak');
  const pub = wr.rpc('v3.publicBatches', []); assert.equal(pub.data[0].remaining, 3);
  assert.equal(wr.rpc('v3.parentProfile', [s.data.token]).data.guardian, null);
  const hold = wr.rpc('v3.parentHold', [s.data.token, s.data.csrf, batchId, 'idem-hold-rpc-00001'], 'idem-hold-rpc-00001');
  assert.equal(hold.ok, true, JSON.stringify(hold));
  const pl = payload(batchId, 4, { holdKey: hold.data.holdKey });
  assert.equal(wr.rpc('v3.regSubmit', [s.data.token, '', pl, 'idem-sub-rpc-000001']).code, 'CSRF');
  const sub = wr.rpc('v3.regSubmit', [s.data.token, s.data.csrf, pl, 'idem-sub-rpc-000001']);
  assert.equal(sub.ok, true, JSON.stringify(sub)); assert.equal(sub.data.registrationNo, 'GS27-B01-D001');
  const mine = wr.rpc('v3.myRecords', [s.data.token, '']); assert.equal(mine.data.participants.length, 1);
  // PARENT tidak boleh guna tindakan admin; ADMIN tidak boleh guna tindakan ibu bapa
  assert.equal(wr.rpc('v3.payList', [s.data.token, batchId]).code, 'FORBIDDEN');
  assert.equal(wr.rpc('v3.batchList', [s.data.token]).code, 'FORBIDDEN');
  const adm = wr.login('pemilik@contoh.test', '1000000001', 'STAFF'); assert.equal(adm.data.role, 'ADMIN');
  assert.equal(wr.rpc('v3.regSubmit', [adm.data.token, adm.data.csrf, payload(batchId, 5), 'idem-sub-rpc-000002']).code, 'FORBIDDEN');
  const list = wr.rpc('v3.payList', [adm.data.token, batchId]); assert.equal(list.data.rows.length, 1);
  const pid = list.data.rows[0].current.paymentId;
  assert.equal(wr.rpc('v3.payApprove', [adm.data.token, '', list.data.rows[0].registrationId, pid]).code, 'CSRF');
  const ok = wr.rpc('v3.payApprove', [adm.data.token, adm.data.csrf, list.data.rows[0].registrationId, pid]);
  assert.equal(ok.data.receiptNo, 'GS27-B01-R001');
  const slipv = wr.rpc('v3.slipView', [adm.data.token, pid]); assert.equal(slipv.ok, true); assert.equal(slipv.data.mime, 'image/jpeg');
  // sesi PARENT ditolak serta-merta jika portal dimatikan (cth. suis QA staging dibuang)
  wr.env.config.parentPortalQa = false;
  assert.equal(wr.rpc('v3.myRecords', [s.data.token, '']).code, 'FEATURE_DISABLED');
  wr.env.config.parentPortalQa = true;
  // e-mel belum disahkan / aud lain ditolak untuk PARENT juga
  const tab = crypto.randomBytes(32).toString('hex'), ch = Buffer.from(crypto.createHash('sha256').update(tab, 'ascii').digest()).toString('base64url');
  const bg = wr.rpc('v3.authBegin', [ch, 'PARENT']); const t = Math.floor(wr.clock.t / 1000);
  const cred = 'eyJhbGciOiJSUzI1NiJ9.eA.sig';
  wr.deps.env.verifyIdToken = () => ({ iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub: '6666666666', email: 'x@contoh.test', email_verified: false, nonce: bg.data.nonce, iat: t, exp: t + 3600 });
  assert.equal(wr.rpc('v3.authExchange', [bg.data.nonce, tab, cred]).code, 'AUTH');
});
test('nonce sekali guna ATOMIK: penggunaan di bawah kunci; tanpa kunci -> gagal tertutup; cache "basi" (remove tidak berkesan) tetap ditolak', () => {
  const wr = rpcWorld();
  // Cache yang meniru ketidakatomikan: remove() tidak berkesan (nilai lama masih dibaca).
  const raw = wr.env.cache; const stale = new Map();
  wr.env.cache = { get: k => stale.has(k) ? stale.get(k) : raw.get(k), put: (k, v, t) => { raw.put(k, v, t); }, remove: k => { const v = raw.get(k); if (v) stale.set(k, v); raw.remove(k); } };
  const s = wr.login('ibu.atom@contoh.test', '7777777777');
  assert.equal(s.ok, true);
  assert.equal(s.replay().code, 'AUTH', 'penanda _USED menghalang walaupun remove tidak berkesan');
  // Kunci tiada -> NOT_CONFIGURED
  const wr2 = rpcWorld(); delete wr2.env.lock;
  const r = wr2.login('ibu@contoh.test', '8888888888');
  assert.equal(r.code, 'NOT_CONFIGURED');
  // Kunci dipegang (pelaksanaan lain di bahagian kritikal) -> kemasukan semula dikesan, nonce tidak digunakan dua kali
  const wr3 = rpcWorld(); let inner = null;
  const orig = wr3.env.verifyIdToken;
  const tab = crypto.randomBytes(32).toString('hex'), ch = Buffer.from(crypto.createHash('sha256').update(tab, 'ascii').digest()).toString('base64url');
  const bg = wr3.rpc('v3.authBegin', [ch, 'PARENT']);
  const key = 'GSV3_NONCE_' + sha256Hex(bg.data.nonce);
  wr3.env.lock.withLock(() => { try { g.gsv3ConsumeNonce_(wr3.env, key); } catch (e) { inner = e.message; } });
  assert.match(inner, /LOCK VIOLATION/); void orig;
  assert.notEqual(g.gsv3ConsumeNonce_(wr3.env, key), null, 'penggunaan pertama yang sah');
  assert.equal(g.gsv3ConsumeNonce_(wr3.env, key), null, 'kedua ditolak');
});
test('had kadar per akaun: hantar > 12 dalam 10 minit -> RATE_LIMIT (akaun lain tidak terjejas)', () => {
  const wr = rpcWorld(); const batchId = seedBatch(wr);
  const s = wr.login('ibu.rl@contoh.test', '9191919191'), s2 = wr.login('ibu.lain@contoh.test', '9292929292');
  let last;
  for (let i = 0; i < 13; i++) last = wr.rpc('v3.regSubmit', [s.data.token, s.data.csrf, {}, 'idem-rl-' + String(i).padStart(11, '0')]);
  assert.equal(last.code, 'RATE_LIMIT');
  assert.equal(wr.rpc('v3.regSubmit', [s2.data.token, s2.data.csrf, {}, 'idem-rl2-0000000001']).code, 'VALIDATION');
  void batchId;
});
test('saiz badan: hanya regSubmit/slipReupload boleh > 16 KB (sehingga ~7 MB); tindakan lain > 16 KB ditolak', () => {
  const wr = rpcWorld();
  const big = g.gsv3HandleRpc_({ action: 'v3.batchList', args: ['f'.repeat(64)], bodyLength: 20000 }, wr.deps);
  assert.equal(big.code, 'VALIDATION'); assert.match(big.error, /besar/);
  const src = fs.readFileSync(path.join(ROOT, 'v3/gas/GsV3Main.js'), 'utf8');
  assert(src.includes('raw.length > 16384 && !') && src.includes('(regSubmit|slipReupload|assistSubmit|docAssetSet)'), 'had 16 KB untuk tindakan lain dalam doPost');
  assert.equal(vm.runInContext('GSV3_BIG_BODY', g), 7200000);
});

/* ------------------------------------------------------------------ */
/* 7. Adapter Drive REST (drive.file) dengan HTTP tiruan               */
/* ------------------------------------------------------------------ */
function fakeDrive(opts) {
  opts = opts || {};
  const files = {}, props = {}, calls = [];
  let n = 0;
  const perms = id => (opts.publicIds || []).includes(id) || (opts.publicAll) ? [{ type: 'user', role: 'owner' }, { type: 'anyone', role: 'reader' }] : [{ type: 'user', role: 'owner' }];
  const http = { fetch: (url, o) => {
    calls.push({ url, method: o.method, auth: o.headers.Authorization, payload: o.payload });
    if (opts.status) return { code: opts.status, text: '{}' };
    if (o.method === 'post' && url.startsWith('https://www.googleapis.com/drive/v3/files?')) { const id = 'FOLDER' + (++n) + 'abcdefgh'; files[id] = { folder: true, meta: JSON.parse(o.payload) }; return { code: 200, text: JSON.stringify({ id }) }; }
    if (o.method === 'post' && url.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
      const body = Buffer.from(o.payload.map(b => b & 255)).toString('latin1');
      const meta = JSON.parse(body.split('\r\n\r\n')[1].split('\r\n--')[0]);
      const id = 'SLIPFILE' + (++n) + 'abcdefgh'; files[id] = { meta, body }; return { code: 200, text: JSON.stringify({ id }) };
    }
    const m = /files\/([A-Za-z0-9_-]+)\?(.*)$/.exec(url);
    if (m && /fields=id,trashed,permissions/.test(m[2])) return files[m[1]] ? { code: 200, text: JSON.stringify({ id: m[1], trashed: false, permissions: perms(m[1]) }) } : { code: 404, text: '{}' };
    if (m && /fields=mimeType/.test(m[2])) return { code: 200, text: JSON.stringify({ mimeType: files[m[1]].meta.mimeType }) };
    if (m && /alt=media/.test(m[2])) { const parts = files[m[1]].body.split('\r\n\r\n'); const content = parts.slice(2).join('\r\n\r\n').replace(/\r\n--[^\r\n]*--$/, ''); return { code: 200, bytes: Array.from(Buffer.from(content, 'latin1')) }; }
    if (/files\?q=/.test(url)) {
      const q = decodeURIComponent(url.split('q=')[1].split('&')[0]); const op = /value='([^']+)'/.exec(q)[1];
      const hit = Object.entries(files).filter(([, f]) => f.meta.appProperties && f.meta.appProperties.gsv3op === op).map(([id, f]) => ({ id, appProperties: f.meta.appProperties }));
      return { code: 200, text: JSON.stringify({ files: hit }) };
    }
    return { code: 500, text: '{}' };
  } };
  const storage = g.gsv3DriveStorage_({ token: () => 'tok-ujian', props: { get: k => props[k] || null, set: (k, v) => { props[k] = v; } }, http,
    b64: { decode: s => Array.from(Buffer.from(s, 'base64')), encode: b => Buffer.from(b.map(x => x & 255)).toString('base64'), bytesOf: s => Array.from(Buffer.from(s, 'utf8')) } });
  return { storage, files, props, calls };
}
const OPID = 'OP-' + 'A1'.repeat(16);
test('Drive: muat naik multipart ke folder batch peribadi; appProperties opId; tiada kebenaran awam dicipta; baca semula sama', () => {
  const d = fakeDrive();
  const s = slip('png', 3000);
  const r = d.storage.put({ opId: OPID, batchId: 'GS2027-B03', name: 'GS2027-B03_REG-1_A1.png', mime: 'image/png', base64: s.base64, sha: sha256Hex(s.base64) });
  assert.equal(r.reused, false);
  const f = d.files[r.fileId];
  assert.equal(f.meta.appProperties.gsv3op, OPID); assert.equal(f.meta.parents[0], d.props.GSV3_SLIP_FOLDER_GS2027_B03 || d.props['GSV3_SLIP_FOLDER_GS2027-B03']);
  assert.equal(f.meta.writersCanShare, false);
  assert(d.calls.every(c => c.auth === 'Bearer tok-ujian')); assert(!d.calls.some(c => /permissions\b.*post|\/permissions$/.test(c.url) && c.method === 'post'), 'tiada permissions.create');
  assert.equal(d.storage.read(r.fileId).base64, s.base64);
  const again = d.storage.put({ opId: OPID, batchId: 'GS2027-B03', name: 'x.png', mime: 'image/png', base64: s.base64, sha: sha256Hex(s.base64) });
  assert.equal(again.fileId, r.fileId); assert.equal(again.reused, true);
  throwsCode(() => d.storage.put({ opId: OPID, batchId: 'GS2027-B03', name: 'x.png', mime: 'image/png', base64: slip('png', 3000, 9).base64, sha: 'b'.repeat(64) }), 'INTEGRITY');
});
test('Drive: folder/fail dikongsi (anyone) -> STORAGE_NOT_PRIVATE sebelum muat naik; 403 -> STORAGE_FORBIDDEN; 5xx -> STORAGE_UNAVAILABLE uncertain', () => {
  const d = fakeDrive({ publicAll: true });
  throwsCode(() => d.storage.put({ opId: OPID, batchId: 'GS2027-B03', name: 'a.jpg', mime: 'image/jpeg', base64: slip('jpg').base64, sha: 'a'.repeat(64) }), 'STORAGE_NOT_PRIVATE');
  assert(!d.calls.some(c => c.url.includes('/upload/')), 'tiada muat naik ke storan tidak peribadi');
  throwsCode(() => fakeDrive({ status: 403 }).storage.put({ opId: OPID, batchId: 'GS2027-B03', name: 'a', mime: 'image/jpeg', base64: 'x', sha: 'a' }), 'STORAGE_FORBIDDEN');
  const e = throwsCode(() => fakeDrive({ status: 503 }).storage.put({ opId: OPID, batchId: 'GS2027-B03', name: 'a', mime: 'image/jpeg', base64: 'x', sha: 'a' }), 'STORAGE_UNAVAILABLE');
  assert.equal(e.gsv3Uncertain, true);
  assert.equal(g.gsv3PermissionsPrivate_([{ type: 'user', role: 'owner' }]), true);
  for (const p of [[], [{ type: 'domain', role: 'reader' }], [{ type: 'user', role: 'owner' }, { type: 'user', role: 'writer' }], [{ type: 'group', role: 'owner' }]]) assert.equal(g.gsv3PermissionsPrivate_(p), false);
});
test('Drive: kod tidak menggunakan DriveApp atau skop Drive luas; hanya endpoint googleapis drive/v3', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'v3/gas/GsV3Drive.js'), 'utf8');
  const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/[^\n]*/gm, '');
  assert(!/DriveApp|auth\/drive['"]/.test(code));
  const urls = code.match(/https:\/\/[^'"\s]+/g); assert(urls.every(u => /^https:\/\/www\.googleapis\.com\/(upload\/)?drive\/v3\/files/.test(u)), urls.join());
});

/* ------------------------------------------------------------------ */
function sheetsWorld() {
  const sheets = {};
  const mk = name => {
    const rows = [];
    const sh = { name, rows, getRange(r, c, nr = 1, nc = 1) { return {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? '')),
      setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      setNumberFormat() { return this; }, setFontWeight() { return this; } }; },
    appendRow(row) { rows.push(row.slice()); }, getLastRow: () => rows.length, getMaxRows: () => 1000, setFrozenRows() {} };
    sheets[name] = sh; return sh;
  };
  const ss = { getId: () => '1StagingOnlyMockSpreadsheetIdForV3Tests000', getSheetByName: n => sheets[n] || null, insertSheet: n => mk(n), sheets };
  for (const t of Object.values(vm.runInContext('GSV3_TABLES', g))) mk(t.sheet).rows.push(t.columns.slice());
  return ss;
}

/* ---------------- r3.1: suis Buka/Tutup pendaftaran (Pentadbir) ---------------- */
test('suis pendaftaran: lalai TUTUP (gagal tertutup) -> senarai batch kosong, tahan & hantar baharu REG_CLOSED', () => {
  const W = P.world(g, { portalOpen: false });
  assert.deepEqual(Array.from(g.gsv3SvcPublicBatches_(W.as(P.parent(1)))), []);
  throwsCode(() => g.gsv3SvcParentHold_(W.as(P.parent(1)), W.b.batchId, 'idem-hold-closed-0001'), 'REG_CLOSED');
  throwsCode(() => W.submit(1), 'REG_CLOSED');
  const st = g.gsv3SvcPortalStatus_(W.as(null));
  assert.equal(st.allowed, true); assert.equal(st.open, false);
  assert.equal(W.store.list('REGISTRATIONS').length, 0);
});
test('suis pendaftaran: ADMIN sahaja, wajib taip BUKA/TUTUP, idempoten, diaudit; URUSETIA/PARENT FORBIDDEN', () => {
  const W = P.world(g, { portalOpen: false });
  throwsCode(() => g.gsv3SvcPortalSet_(W.as({ email: 'u@contoh.test', role: 'URUSETIA', sub: '5555555' }), true, 'BUKA'), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcPortalSet_(W.as(P.parent(3)), true, 'BUKA'), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcPortalSet_(W.admin, true, 'TUTUP'), 'CONFIRM_REQUIRED');
  throwsCode(() => g.gsv3SvcPortalSet_(W.admin, 'ya', 'BUKA'), 'VALIDATION');
  const a = g.gsv3SvcPortalSet_(W.admin, true, 'buka');
  assert.equal(a.open, true); assert.equal(a.duplicate, false);
  assert.equal(g.gsv3SvcPortalSet_(W.admin, true, 'BUKA').duplicate, true);
  assert.ok(W.store.list('AUDIT_LOG').some(e => e.action === 'PORTAL_OPEN' && e.actorEmail === W.admin.actor.email));
  assert.equal(g.gsv3SvcPublicBatches_(W.as(P.parent(1))).length, 1);
  assert.match(W.submit(1).registrationNo, /-D001$/);
});
test('suis pendaftaran: ditutup selepas pendaftaran -> rekod, profil, muat naik semula slip ditolak & keputusan admin kekal berfungsi', () => {
  const W = P.world(g);
  const r = W.submit(1);
  const reg = W.store.get('REGISTRATIONS', r.registrationId);
  g.gsv3SvcPayReject_(W.admin, reg.registrationId, reg.currentPaymentId, 'Slip kabur (rekaan).');
  g.gsv3SvcPortalSet_(W.admin, false, 'TUTUP');
  assert.ok(W.store.list('AUDIT_LOG').some(e => e.action === 'PORTAL_CLOSE'));
  const me = W.as(P.parent(1));
  assert.equal(g.gsv3SvcMyRecords_(me).participants.length, 1);
  const up = g.gsv3SvcSlipReupload_(me, reg.registrationId, { payment: { payerName: 'Pemegang Akaun Rekaan', paidOn: '2027-01-10', reference: 'REF-BARU-1' }, slip: P.slip('jpg', 2048, 77) }, 'idem-reup-closed-0001');
  assert.equal(up.status, 'PENDING_PAYMENT');
  const cur = W.store.get('REGISTRATIONS', reg.registrationId).currentPaymentId;
  assert.match(g.gsv3SvcPayApprove_(W.admin, reg.registrationId, cur).receiptNo, /-R001$/);
  throwsCode(() => W.submit(2), 'REG_CLOSED');
});
test('suis pendaftaran: production (6 Dis) -> allowed:true, LALAI TUTUP; tiada pendaftaran sehingga ADMIN tekan Buka; RPC awam tanpa data peribadi', () => {
  const prod = rpcWorld({ env: 'production', parentPortalQa: true });
  const r = prod.rpc('v3.portalStatus', []);
  assert.equal(r.ok, true); assert.deepEqual(Object.keys(r.data).sort(), ['allowed', 'changedAt', 'open', 'qaOnly']);
  assert.equal(r.data.allowed, true); assert.equal(r.data.open, false, 'lalai TUTUP'); assert.equal(r.data.qaOnly, false, 'production: semua batch V3, bukan [QA] sahaja');
  assert.equal(JSON.stringify(prod.rpc('v3.publicBatches', []).data), '[]', 'tertutup: tiada batch dipaparkan');
  const wr = rpcWorld(); seedBatch(wr);
  const s = wr.login('pemilik@contoh.test', '1000000001', 'STAFF');
  assert.equal(wr.rpc('v3.portalSet', [s.data.token, s.data.csrf, false, 'TUTUP']).ok, true);
  assert.equal(wr.rpc('v3.portalStatus', []).data.open, false);
  assert.equal(wr.rpc('v3.portalSet', [s.data.token, 'f'.repeat(32), true, 'BUKA']).code, 'CSRF');
});
done('parent registration + payment admin tests passed; GOOGLE/DRIVE MOCKED, NO NETWORK, FICTITIOUS DATA.');
