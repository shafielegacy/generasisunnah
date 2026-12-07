'use strict';
// r4 (6 Dis 2026) — tab DAFTAR V3 (AJK, sehala), dokumen PDF (slip daftar/resit/sijil), sijil (kelayakan + pengecualian).
// Luar talian: penjana PDF dan sink tab dipalsukan. Data rekaan sahaja.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { loadV3, test, done, throwsCode, ROOT } = require('./_load.js');
const { world, parent, payload } = require('./_parent.js');
const g = loadV3();
const C = n => require('node:vm').runInContext(n, g);

function setup(opts) {
  const w = world(g, opts);
  const sink = { calls: 0, rows: null, at: null };
  w.admin.daftarSink = (rows, at) => { sink.calls++; sink.rows = rows; sink.at = at; };
  w.admin.pdf = (html, name) => ({ name, base64: Buffer.from(html).toString('base64') });
  w.admin.brand = () => ({ logo: 'data:image/png;base64,iVBORw0KGgo=', signature: '', signerName: 'Pengarah Rekaan', signerTitle: 'Pengarah Program' });
  w.sink = sink;
  w.approve = (reg) => {
    const r = w.store.get('REGISTRATIONS', reg.registrationId);
    return g.gsv3SvcPayApprove_(w.admin, reg.registrationId, String(r.currentPaymentId));
  };
  w.html = (ctx, regId, kind) => Buffer.from(g.gsv3SvcDocPdf_(ctx, regId, kind).base64, 'base64').toString('utf8');
  return w;
}

test('DAFTAR V3: header tetap, satu baris per pendaftaran, tiada ID fail/hash/sub Google', () => {
  const w = setup();
  w.submit(1); w.submit(2);
  const rows = g.gsv3DaftarRows_(w.store);
  assert.equal(rows.length, 3);
  assert.equal(JSON.stringify(rows[0]), JSON.stringify(C('GSV3_DAFTAR_HEADER')));
  assert.equal(rows[1][0], 'GS27-B01-D001'); assert.equal(rows[2][0], 'GS27-B01-D002');
  const flat = JSON.stringify(rows);
  for (const bad of ['proofFileId', 'FILE-', 'sha', '2000000000000000000']) assert.ok(!flat.includes(bad), 'bocor: ' + bad);
  const reg = w.store.list('REGISTRATIONS')[0];
  const pay = w.store.get('PAYMENTS', reg.currentPaymentId);
  assert.ok(!flat.includes(String(pay.proofSha256)), 'hash slip tidak didedahkan');
  assert.equal(rows[1][6], '11', 'umur pada hari program (lahir 2016-02-11, program 2027-03-06)');
});
test('DAFTAR V3: suntikan formula dineutralkan (= + - @)', () => {
  assert.equal(g.gsv3SafeCell_('=HYPERLINK("x")'), '\'=HYPERLINK("x")');
  assert.equal(g.gsv3SafeCell_('+6012'), "'+6012");
  assert.equal(g.gsv3SafeCell_('-1'), "'-1");
  assert.equal(g.gsv3SafeCell_('@x'), "'@x");
  assert.equal(g.gsv3SafeCell_('Ali'), 'Ali');
  const w = setup();
  w.submit(3, { health: { allergyHas: 'YA', allergyDetails: '=IMPORTXML("http://x","//a")' } });
  const rows = g.gsv3DaftarRows_(w.store);
  assert.ok(rows.slice(1).every(r => r.every(c => !/^[=+\-@]/.test(String(c)))), 'tiada sel bermula dengan aksara formula');
});
test('DAFTAR V3: ADMIN sahaja boleh segerak; tidak bergantung pada portal; tanpa sink -> NOT_CONFIGURED', () => {
  const w = setup();
  w.submit(1);
  const r = g.gsv3SvcDaftarSync_(w.admin);
  assert.equal(r.rows, 1); assert.equal(w.sink.calls, 2); assert.equal(w.sink.rows.length, 2);
  throwsCode(() => g.gsv3SvcDaftarSync_(w.as({ email: 'u@contoh.test', role: 'URUSETIA', sub: '100000000000000000009' })), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcDaftarSync_(w.as(parent(1))), 'FORBIDDEN');
  const noPortal = Object.assign({}, w.admin, { parent: { enabled: false } });
  assert.equal(g.gsv3SvcDaftarSync_(noPortal).rows, 1, 'berfungsi walaupun portal ditutup');
  throwsCode(() => g.gsv3SvcDaftarSync_(Object.assign({}, w.admin, { daftarSink: null })), 'NOT_CONFIGURED');
});
test('DAFTAR V3: segerak automatik selepas hantar/lulus; kegagalan sink TIDAK menggagalkan mutasi', () => {
  const calls = [];
  const deps = { store: g.gsv3MemoryStore_(), now: () => Date.parse('2027-01-20T02:00:00Z'), logError: e => calls.push(String(e && e.message || e)),
    daftarSink: () => { throw new Error('sheet sibuk'); } };
  g.gsv3DaftarAfterMutate_(deps);
  assert.equal(calls.length, 1, 'ralat dilog, tidak dilempar');
  const src = fs.readFileSync(path.join(ROOT, 'v3/gas/GsV3Api.js'), 'utf8');
  assert.match(src, /GSV3_DAFTAR_TRIGGERS = Object\.freeze\(\['v3\.regSubmit', 'v3\.slipReupload', 'v3\.payApprove', 'v3\.payReject', 'v3\.certIssue', 'v3\.assistSubmit', 'v3\.certBulk'\]\)/);
  assert.match(src, /gsv3DaftarAfterMutate_\(deps\)/);
});
test('GAS: tab DAFTAR V3 hanya dalam spreadsheet terikat (tiada openById), dilindungi amaran, header teks', () => {
  const src = fs.readFileSync(path.join(ROOT, 'v3/gas/GsV3Main.js'), 'utf8');
  const fn = src.slice(src.indexOf('function gsv3GasDaftarSink_'), src.indexOf('function gsv3GasPdf_'));
  assert.match(fn, /gsv3OpenBoundSpreadsheet_\(gsv3Config_\(\)\)/);
  assert.match(fn, /gsv3AssertNotProductionSheet_\(ss\)/);
  assert.match(fn, /setWarningOnly\(true\)/);
  assert.match(fn, /setNumberFormat\('@'\)/);
  assert.ok(!/SpreadsheetApp\.openById\(|\b(DriveApp|MailApp|GmailApp)\./.test(src.replace(/function gsv3GasMailer_\(\) \{[\s\S]*?\n\}\n/, '')), 'tiada openById/DriveApp/e-mel (kecuali penghantar sijil r7, dimatikan lalai)');
  assert.ok(!C('GSV3_FORBIDDEN_SHEETS').includes(C('GSV3_DAFTAR_SHEET')));
});
test('PDF slip daftar: ibu bapa pemilik sahaja (IDOR ditolak); URUSETIA/ADMIN boleh; nilai di-escape', () => {
  const w = setup();
  const a = w.submit(1);
  const html = w.html(w.as(parent(1)), a.registrationId, 'DAFTAR');
  assert.ok(html.includes('GS27-B01-D001')); assert.ok(html.includes('Slip Pendaftaran'));
  const evil = g.gsv3DocHtml_({ kind: 'DAFTAR', registrationNo: 'X', participant: '<script>x</script>', feeSen: 0 }, {});
  assert.ok(!evil.includes('<script>x') && evil.includes('&lt;script&gt;'), 'HTML di-escape');
  throwsCode(() => w.html(w.as(parent(2)), a.registrationId, 'DAFTAR'), 'FORBIDDEN');
  assert.ok(w.html(w.as({ email: 'u@contoh.test', role: 'URUSETIA', sub: '100000000000000000009' }), a.registrationId, 'DAFTAR').includes('GS27-B01-D001'));
  throwsCode(() => w.html(w.admin, a.registrationId, 'LAIN'), 'VALIDATION');
  throwsCode(() => w.html(w.admin, 'REG-TIADA0000', 'DAFTAR'), 'NOT_FOUND');
  throwsCode(() => g.gsv3SvcDocPdf_(Object.assign({}, w.admin, { pdf: null }), a.registrationId, 'DAFTAR'), 'NOT_CONFIGURED');
  assert.ok(w.store.list('AUDIT_LOG').some(x => x.action === 'DOC_DAFTAR'), 'jana dokumen diaudit');
});
test('PDF resit: hanya selepas bayaran disahkan; No. Resit + jumlah + tandatangan', () => {
  const w = setup();
  const a = w.submit(1);
  throwsCode(() => w.html(w.as(parent(1)), a.registrationId, 'RESIT'), 'NOT_READY');
  const ok = w.approve(a);
  const html = w.html(w.as(parent(1)), a.registrationId, 'RESIT');
  assert.ok(html.includes(ok.receiptNo) && ok.receiptNo === 'GS27-B01-R001');
  assert.ok(html.includes('RM100.00')); assert.ok(html.includes('Pengarah Rekaan'));
  assert.ok(html.includes('data:image/png;base64,iVBORw0KGgo='), 'logo data URI dibenarkan');
  const bad = g.gsv3DocHtml_({ kind: 'RESIT', receiptNo: 'X', feeSen: 0 }, { logo: 'javascript:alert(1)' });
  assert.ok(!bad.includes('javascript:'), 'URI imej bukan data:image ditolak');
});
test('Sijil: WAJIB bayaran sah + >=1 hari hadir; pengecualian ADMIN bersebab; No. Sijil kekal & idempoten', () => {
  const w = setup();
  const a = w.submit(1), b = w.submit(2), c = w.submit(3);
  throwsCode(() => g.gsv3SvcCertIssue_(w.admin, a.registrationId, ''), 'NOT_ELIGIBLE'); // belum bayar
  w.approve(a); w.approve(b);
  throwsCode(() => g.gsv3SvcCertIssue_(w.admin, a.registrationId, ''), 'NOT_ELIGIBLE'); // tiada kehadiran
  w.store.insert('ATTENDANCE_RECORDS', { checkinId: 'CHK-1', sessionId: 'S-D1', registrationId: a.registrationId, checkedInAt: '2027-03-06T08:10:00+08:00', method: 'SELF', actor: '', note: '' });
  const s1 = g.gsv3SvcCertIssue_(w.admin, a.registrationId, '');
  assert.equal(s1.certificateNo, 'GS27-B01-S001'); assert.equal(s1.exception, false);
  assert.equal(g.gsv3SvcCertIssue_(w.admin, a.registrationId, '').duplicate, true, 'idempoten');
  throwsCode(() => g.gsv3SvcCertIssue_(w.admin, b.registrationId, 'abc'), 'VALIDATION');
  const s2 = g.gsv3SvcCertIssue_(w.admin, b.registrationId, 'Hadir tetapi tidak sempat imbas QR (disahkan urusetia).');
  assert.equal(s2.certificateNo, 'GS27-B01-S002'); assert.equal(s2.exception, true);
  throwsCode(() => g.gsv3SvcCertIssue_(w.admin, c.registrationId, 'Pengecualian tanpa bayaran tidak dibenarkan'), 'NOT_ELIGIBLE');
  throwsCode(() => g.gsv3SvcCertIssue_(w.as({ email: 'u@contoh.test', role: 'URUSETIA', sub: '100000000000000000009' }), a.registrationId, ''), 'FORBIDDEN');
  assert.ok(w.store.list('AUDIT_LOG').some(x => x.action === 'CERT_ISSUE_EXCEPTION'));
  const html = w.html(w.as(parent(1)), a.registrationId, 'SIJIL');
  assert.ok(html.includes('Sijil Penyertaan') && html.includes('GS27-B01-S001'));
  throwsCode(() => w.html(w.as(parent(3)), c.registrationId, 'SIJIL'), 'NOT_READY');
  const rows = g.gsv3DaftarRows_(w.store);
  assert.equal(rows.find(r => r[0] === a.registrationNo)[26], 'GS27-B01-S001', 'No. Sijil dalam DAFTAR V3');
});
test('Nombor S tidak bertembung dengan D/R dan kaunter berasingan', () => {
  assert.equal(g.gsv3PermanentNo_('GS2027-B01', 'S', 7), 'GS27-B01-S007');
});
test('Kebenaran r4: daftar.sync/cert.issue ADMIN sahaja; doc.read ADMIN+URUSETIA; tindakan dokumen ditutup bila portal mati', () => {
  const P = C('GSV3_PERMISSIONS'), A = C('GSV3_PARENT_ACTIONS');
  assert.deepEqual([...P['daftar.sync']], ['ADMIN']);
  assert.deepEqual([...P['cert.issue']], ['ADMIN']);
  assert.deepEqual([...P['doc.read']], ['ADMIN', 'URUSETIA']);
  assert.ok(A.includes('v3.docPdf') && A.includes('v3.certIssue'));
  assert.ok(!A.includes('v3.daftarSync'), 'tab AJK boleh disegerak walaupun portal ditutup');
  const r = g.gsv3HandleRpc_({ action: 'v3.docPdf', args: ['t', 'REG-X0000', 'DAFTAR'] }, { env: { config: { env: 'staging' } }, store: g.gsv3MemoryStore_(), newId: p => p + '-1' });
  assert.equal(r.code, 'FEATURE_DISABLED');
});
const STAFF = { email: 'urusetia@contoh.test', role: 'URUSETIA', sub: '100000000000000000009' };
function assistPayload(w, n, over) {
  const p = payload(w.b.batchId, n);
  p.guardian.email = 'ibu' + n + '@contoh.test';
  p.payment.method = 'SLIP';
  return Object.assign(p, over || {});
}
test('Urusetia bantu daftar (slip): rekod milik e-mel ibu bapa; dibantu_oleh + audit urusetia; ibu bapa nampak & diikat bila log masuk', () => {
  const w = setup();
  const r = g.gsv3SvcAssistSubmit_(w.as(STAFF), assistPayload(w, 1), w.key());
  assert.equal(r.registrationNo, 'GS27-B01-D001'); assert.equal(r.assisted, true); assert.equal(r.parentEmail, 'ibu1@contoh.test');
  const reg = w.store.get('REGISTRATIONS', r.registrationId);
  assert.equal(reg.assistedBy, 'urusetia@contoh.test');
  const gd = w.store.get('GUARDIANS', reg.guardianId);
  assert.equal(gd.status, 'PENDING_CLAIM'); assert.equal(gd.email, 'ibu1@contoh.test'); assert.equal(String(gd.emailVerified), 'false');
  assert.ok(w.store.list('GUARDIAN_LINKS').some(l => l.method === 'STAFF_ASSIST' && l.verifiedBy === 'urusetia@contoh.test'));
  const aud = w.store.list('AUDIT_LOG').find(x => x.action === 'REG_SUBMIT' && x.entityId === r.registrationId);
  assert.equal(aud.actorEmail, 'urusetia@contoh.test'); assert.equal(aud.actorRole, 'URUSETIA');
  // ibu bapa sebenar log masuk dengan e-mel sama -> nampak rekod
  const mom = { email: 'ibu1@contoh.test', role: 'PARENT', sub: '300000000000000000001' };
  const mine = g.gsv3SvcMyRecords_(w.as(mom), null);
  assert.equal(mine.participants.length, 1); assert.equal(mine.participants[0].registrations[0].registrationNo, 'GS27-B01-D001');
  // e-mel lain TIDAK nampak
  assert.equal(g.gsv3SvcMyRecords_(w.as({ email: 'orang.lain@contoh.test', role: 'PARENT', sub: '300000000000000000002' }), null).participants.length, 0);
  // ibu bapa daftar anak kedua sendiri -> penjaga sama diikat kepada sub sebenar (tiada penjaga pendua)
  g.gsv3SvcRegSubmit_(w.as(mom), payload(w.b.batchId, 7), w.key());
  const gs = w.store.list('GUARDIANS').filter(x => x.email === 'ibu1@contoh.test');
  assert.equal(gs.length, 1); assert.equal(gs[0].status, 'ACTIVE'); assert.equal(String(gs[0].googleSub), '300000000000000000001');
  assert.equal(g.gsv3SvcMyRecords_(w.as(mom), null).participants.length, 2);
});
test('Urusetia bantu daftar (tunai): tiada slip/Drive; bayaran CASH PENDING; hanya ADMIN sahkan -> No. Resit; resit tunjuk tunai', () => {
  const w = setup();
  const p = assistPayload(w, 2); delete p.slip; p.payment = { method: 'CASH', payerName: 'Penjaga Tunai' };
  const r = g.gsv3SvcAssistSubmit_(w.as(STAFF), p, w.key());
  const reg = w.store.get('REGISTRATIONS', r.registrationId), pay = w.store.get('PAYMENTS', reg.currentPaymentId);
  assert.equal(pay.method, 'CASH'); assert.equal(pay.proofFileId, ''); assert.equal(pay.status, 'PENDING');
  assert.match(pay.transactionRef, /^TUNAI-/);
  assert.equal(Object.keys(w.slips._files || {}).length || 0, 0);
  throwsCode(() => g.gsv3SvcPayApprove_(w.as(STAFF), reg.registrationId, pay.paymentId), 'FORBIDDEN');
  const ok = w.approve(r);
  assert.equal(ok.receiptNo, 'GS27-B01-R001');
  assert.ok(w.html(w.admin, r.registrationId, 'RESIT').includes('Tunai (kaunter)'));
  const rows = g.gsv3DaftarRows_(w.store);
  assert.equal(rows.find(x => x[0] === r.registrationNo)[28], 'urusetia@contoh.test', 'Dibantu oleh dalam DAFTAR V3');
});
test('Urusetia bantu daftar: perlindungan sama (pendua, kuota, idempotensi, e-mel sah, peranan)', () => {
  const w = setup({ quota: 2 });
  const k1 = w.key();
  const a = g.gsv3SvcAssistSubmit_(w.as(STAFF), assistPayload(w, 3), k1);
  assert.equal(g.gsv3SvcAssistSubmit_(w.as(STAFF), assistPayload(w, 3), k1).duplicateSubmission, true, 'kunci sama = rekod sama');
  throwsCode(() => g.gsv3SvcAssistSubmit_(w.as(STAFF), assistPayload(w, 3), w.key()), 'DUPLICATE');
  throwsCode(() => g.gsv3SvcAssistSubmit_(w.as(STAFF), Object.assign(assistPayload(w, 4), { guardian: Object.assign(assistPayload(w, 4).guardian, { email: 'bukan-emel' }) }), w.key()), 'VALIDATION');
  throwsCode(() => g.gsv3SvcAssistSubmit_(w.as(STAFF), Object.assign(assistPayload(w, 4), { guardian: Object.assign(assistPayload(w, 4).guardian, { email: 'urusetia@contoh.test' }) }), w.key()), 'VALIDATION');
  throwsCode(() => g.gsv3SvcAssistSubmit_(w.as(parent(9)), assistPayload(w, 5), w.key()), 'FORBIDDEN');
  g.gsv3SvcAssistSubmit_(w.as(STAFF), assistPayload(w, 5), w.key());
  throwsCode(() => g.gsv3SvcAssistSubmit_(w.as(STAFF), assistPayload(w, 6), w.key()), 'QUOTA_FULL');
  assert.ok(a.registrationNo);
  const closed = Object.assign({}, w.admin, { parent: { enabled: false } });
  throwsCode(() => g.gsv3SvcAssistSubmit_(Object.assign(closed, { actor: STAFF }), assistPayload(w, 8), w.key()), 'FEATURE_DISABLED');
});
done('r4 DAFTAR V3 + dokumen PDF + sijil tests passed; PDF/SHEET MOCKED, FICTITIOUS DATA.');
