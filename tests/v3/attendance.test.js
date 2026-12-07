'use strict';
// r6 (7 Dis 2026) — kehadiran V3: check-in kendiri (No. Daftar + 4 digit), kawalan tarikh pelayan, kaunter urusetia, sijil pukal,
// salinan lajur asal Daftar GS. Data rekaan sahaja.
const assert = require('node:assert/strict');
const { loadV3, test, done, throwsCode } = require('./_load.js');
const { world } = require('./_parent.js');
const g = loadV3();
const C = n => require('node:vm').runInContext(n, g);
const URUSETIA = { email: 'u@contoh.test', role: 'URUSETIA', sub: '100000000000000000009' };

function setup() {
  const w = world(g);
  const cache = new Map();
  w.admin.cache = { get: k => cache.has(k) ? cache.get(k) : null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) };
  w.pub = () => Object.assign({}, w.admin, { actor: null });
  w.confirm = n => {
    const reg = w.submit(n);
    const r = w.store.get('REGISTRATIONS', reg.registrationId);
    g.gsv3SvcPayApprove_(w.admin, reg.registrationId, String(r.currentPaymentId));
    return w.store.get('REGISTRATIONS', reg.registrationId);
  };
  return w;
}

test('Hari program diterbitkan daripada startAt..endAt', () => {
  const days = g.gsv3BatchDays_({ startAt: '2027-03-06T08:00:00+08:00', endAt: '2027-03-07T17:00:00+08:00' });
  assert.equal(JSON.stringify(days), JSON.stringify([{ dayNo: 1, date: '2027-03-06' }, { dayNo: 2, date: '2027-03-07' }]));
});
test('Check-in kendiri: No. penuh/ringkas + 4 digit, sekali sehari, idempoten', () => {
  const w = setup();
  const r1 = w.confirm(1);
  w.admin.at('2027-03-06T07:45');
  const a = g.gsv3SvcCheckinSelf_(w.pub(), r1.registrationNo, '1001');
  assert.equal(a.already, false); assert.equal(a.dayNo, 1); assert.ok(a.name.includes('Rekaan'));
  const b = g.gsv3SvcCheckinSelf_(w.pub(), 'd001', '1001');
  assert.equal(b.already, true);
  assert.equal(w.store.list('ATTENDANCE_RECORDS').length, 1);
  assert.ok(w.store.get('ATTENDANCE_SESSIONS', w.b.batchId + '-D1'));
  w.admin.at('2027-03-07T08:00');
  assert.equal(g.gsv3SvcCheckinSelf_(w.pub(), '1', '1001').dayNo, 2);
  assert.ok(w.store.list('AUDIT_LOG').some(x => x.action === 'CHECKIN_SELF'));
});
test('Kawalan tarikh pelayan: sebelum/selepas hari program ditolak', () => {
  const w = setup();
  const r1 = w.confirm(1);
  w.admin.at('2027-03-05T23:59');
  throwsCode(() => g.gsv3SvcCheckinSelf_(w.pub(), r1.registrationNo, '1001'), 'NOT_TODAY');
  w.admin.at('2027-03-08T00:00');
  throwsCode(() => g.gsv3SvcCheckinSelf_(w.pub(), r1.registrationNo, '1001'), 'NOT_TODAY');
  assert.equal(w.store.list('ATTENDANCE_RECORDS').length, 0);
});
test('Telefon salah -> NO_MATCH; 8 kali -> RATE_LIMIT walaupun betul', () => {
  const w = setup();
  const r1 = w.confirm(1);
  w.admin.at('2027-03-06T09:00');
  for (let i = 0; i < 8; i++) throwsCode(() => g.gsv3SvcCheckinSelf_(w.pub(), r1.registrationNo, '9999'), 'NO_MATCH');
  throwsCode(() => g.gsv3SvcCheckinSelf_(w.pub(), r1.registrationNo, '1001'), 'RATE_LIMIT');
  w.admin.at('2027-03-06T09:20');
  assert.equal(g.gsv3SvcCheckinSelf_(w.pub(), r1.registrationNo, '1001').already, false);
});
test('Bayaran belum disahkan -> ke kaunter; urusetia boleh rekod hari ini sahaja', () => {
  const w = setup();
  const reg = w.submit(2);
  const other = w.confirm(3);
  w.admin.at('2027-03-06T09:00');
  throwsCode(() => g.gsv3SvcCheckinSelf_(w.pub(), reg.registrationNo, '1002'), 'NOT_ELIGIBLE');
  const u = w.as(URUSETIA);
  assert.equal(g.gsv3SvcAttendMark_(u, reg.registrationId, 1).method, 'STAFF');
  assert.equal(g.gsv3SvcAttendMark_(u, reg.registrationId, 1).already, true);
  throwsCode(() => g.gsv3SvcAttendMark_(u, reg.registrationId, 2), 'NOT_TODAY');
  w.admin.at('2027-03-07T09:00');
  throwsCode(() => g.gsv3SvcAttendMark_(u, other.registrationId, 1), 'FORBIDDEN');
  assert.equal(g.gsv3SvcAttendMark_(w.admin, other.registrationId, 1).method, 'STAFF_BACKFILL');
  const list = g.gsv3SvcAttendList_(u, w.b.batchId);
  assert.equal(list.days.length, 2); assert.equal(list.days[0].count, 2); assert.equal(list.days[1].isToday, true);
  assert.equal(list.canBackfill, false);
  throwsCode(() => g.gsv3SvcAttendList_(w.as({ email: 'p@contoh.test', role: 'PARENT', sub: '200000000000000000001' }), w.b.batchId), 'FORBIDDEN');
});
test('Sijil pukal: hanya bayaran disahkan + hadir; ulang tidak menggandakan', () => {
  const w = setup();
  const a = w.confirm(1), b = w.confirm(2);
  const c = w.submit(3);
  w.admin.at('2027-03-06T09:00');
  g.gsv3SvcCheckinSelf_(w.pub(), a.registrationNo, '1001');
  g.gsv3SvcAttendMark_(w.admin, c.registrationId, 1);
  throwsCode(() => g.gsv3SvcCertBulk_(w.admin, w.b.batchId, 'ya'), 'CONFIRM_REQUIRED');
  throwsCode(() => g.gsv3SvcCertBulk_(w.as(URUSETIA), w.b.batchId, 'TERBIT'), 'FORBIDDEN');
  const r = g.gsv3SvcCertBulk_(w.admin, w.b.batchId, 'TERBIT');
  assert.equal(r.issued, 1); assert.equal(r.noAttendance, 1); assert.equal(r.unpaid, 1);
  assert.equal(r.list[0].registrationNo, a.registrationNo); assert.match(r.list[0].certificateNo, /-S001$/);
  const again = g.gsv3SvcCertBulk_(w.admin, w.b.batchId, 'TERBIT');
  assert.equal(again.issued, 0); assert.equal(again.already, 1);
  assert.equal(b.status, 'CONFIRMED');
});
test('Daftar GS (V3): lajur asal GS26 + No_Daftar, AutoCrat kosong, tiada formula', () => {
  const w = setup();
  w.confirm(1);
  const rows = g.gsv3DaftarGsRows_(w.store);
  const H = C('GSV3_DAFTAR_GS_HEADER');
  assert.equal(H.length, 20 + 16 + 2);
  assert.equal(H[0], 'Timestamp'); assert.equal(H[18], 'No_Resit'); assert.equal(H[19], 'No_Sijil'); assert.equal(H[36], 'No_Daftar');
  assert.equal(rows.length, 2); assert.equal(rows[1].length, H.length);
  assert.equal(rows[1][14], 'Slip (Drive peribadi V3)');
  assert.match(rows[1][18], /-R001$/);
  assert.ok(rows[1].slice(20, 36).every(x => x === ''));
  assert.ok(rows[1].every(c => !/^[=+\-@]/.test(String(c))));
});
test('API: checkinSelf awam (tanpa sesi), attendMark perlukan sesi', () => {
  const acts = C('GSV3_ACTIONS');
  assert.equal(acts['v3.checkinSelf'][1], 'public'); assert.equal(acts['v3.attendMark'][1], 'mutate'); assert.equal(acts['v3.certBulk'][1], 'mutate');
  assert.ok(C('GSV3_PARENT_ACTIONS').includes('v3.checkinSelf'));
});
done('ujian kehadiran r6 lulus');
