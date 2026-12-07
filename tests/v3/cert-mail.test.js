'use strict';
// r7 (7 Dis 2026) — hantar sijil ke e-mel penjaga: dimatikan tanpa mailer, taip HANTAR, sekali sahaja, had per tekan, kegagalan boleh diulang.
const assert = require('node:assert/strict');
const { loadV3, test, done, throwsCode } = require('./_load.js');
const { world } = require('./_parent.js');
const g = loadV3();

function setup(n, mailerOpts) {
  const w = world(g, { quota: 40 });
  const regs = [];
  for (let i = 1; i <= n; i++) {
    const reg = w.submit(i);
    const r = w.store.get('REGISTRATIONS', reg.registrationId);
    g.gsv3SvcPayApprove_(w.admin, reg.registrationId, String(r.currentPaymentId));
    regs.push(reg);
  }
  w.admin.at('2027-03-06T09:00');
  regs.forEach(r => g.gsv3SvcAttendMark_(w.admin, r.registrationId, 1));
  g.gsv3SvcCertBulk_(w.admin, w.b.batchId, 'TERBIT');
  w.admin.pdf = (html, name) => ({ name, base64: Buffer.from('%PDF-1.4 ' + name).toString('base64') });
  const sent = [];
  const o = mailerOpts || {};
  w.admin.mailer = { remaining: () => o.quota === undefined ? 100 : o.quota, send: m => { if (o.failTo && m.to === o.failTo) throw new Error('x'); sent.push(m); } };
  w.sent = sent;
  return w;
}

test('Tanpa mailer (lalai) -> FEATURE_DISABLED, tiada hantaran', () => {
  const w = setup(1);
  delete w.admin.mailer;
  throwsCode(() => g.gsv3SvcCertMail_(w.admin, w.b.batchId, 'HANTAR'), 'FEATURE_DISABLED');
});
test('Taip HANTAR wajib; ADMIN sahaja', () => {
  const w = setup(1);
  throwsCode(() => g.gsv3SvcCertMail_(w.admin, w.b.batchId, 'ya'), 'CONFIRM_REQUIRED');
  throwsCode(() => g.gsv3SvcCertMail_(w.as({ email: 'u@contoh.test', role: 'URUSETIA', sub: '100000000000000000009' }), w.b.batchId, 'HANTAR'), 'FORBIDDEN');
  assert.equal(w.sent.length, 0);
});
test('Hantar sekali sahaja dengan lampiran PDF + pautan muat turun; ulang = sudah dihantar', () => {
  const w = setup(2);
  const r = g.gsv3SvcCertMail_(w.admin, w.b.batchId, 'hantar');
  assert.equal(r.sent, 2); assert.equal(w.sent.length, 2);
  assert.equal(w.sent[0].to, 'penjaga1@contoh.test');
  assert.match(w.sent[0].body, /No\. Sijil GS27-B01-S00\d/); assert.match(w.sent[0].body, /v3\/daftar\//);
  assert.match(Buffer.from(w.sent[0].base64, 'base64').toString(), /^%PDF/);
  const again = g.gsv3SvcCertMail_(w.admin, w.b.batchId, 'HANTAR');
  assert.equal(again.sent, 0); assert.equal(again.already, 2); assert.equal(w.sent.length, 2);
  assert.ok(w.store.list('AUDIT_LOG').filter(a => a.action === 'CERT_MAIL').length === 2);
  assert.ok(!JSON.stringify(w.store.list('AUDIT_LOG').filter(a => a.action === 'CERT_MAIL')).includes('penjaga1@contoh.test'), 'e-mel ditopeng dalam audit CERT_MAIL');
  const list = g.gsv3SvcAttendList_(w.admin, w.b.batchId);
  assert.ok(list.rows.every(x => x.certMailedAt));
});
test('Had kuota: hantar setakat baki; selebihnya remaining', () => {
  const w = setup(3, { quota: 2 });
  const r = g.gsv3SvcCertMail_(w.admin, w.b.batchId, 'HANTAR');
  assert.equal(r.sent, 2); assert.equal(r.remaining, 1);
});
test('Kegagalan satu e-mel tidak menghalang yang lain dan boleh diulang', () => {
  const w = setup(2, { failTo: 'penjaga2@contoh.test' });
  const r = g.gsv3SvcCertMail_(w.admin, w.b.batchId, 'HANTAR');
  assert.equal(r.sent, 1); assert.equal(r.failed.length, 1);
  w.admin.mailer = { remaining: () => 100, send: m => w.sent.push(m) };
  const r2 = g.gsv3SvcCertMail_(w.admin, w.b.batchId, 'HANTAR');
  assert.equal(r2.sent, 1); assert.equal(r2.already, 1);
});
done('ujian e-mel sijil r7 lulus');
