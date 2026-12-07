'use strict';
// r3 — UI "Semak bayaran" (ADMIN) dalam Pengurus Batch, mod demo (?demo=1, localhost), Chromium (Playwright).
// Backend V3 sebenar dalam pelayar; slip rekaan dalam storan memori; rangkaian luar disekat.
// Jalankan: node tests/v3/admin-payment-ui.test.js  (SHOTS=<folder> untuk tangkapan skrin)
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium, devices } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.env.SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(fs.readFileSync(p));
});
let browser, base, count = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); count++; console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.stack || e).split('\n').slice(0, 5).join('\n     ')); }
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

async function openPage({ device = 'desktop' } = {}) {
  const ctx = await browser.newContext(device === 'iphone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date('2026-12-05T10:00:00+08:00') }); await page.clock.resume();
  page.setDefaultTimeout(10000);
  const errors = [], external = [];
  page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
  page.on('dialog', d => { errors.push('NATIVE DIALOG ' + d.message()); d.dismiss(); });
  await page.route('**/*', async route => {
    const u = route.request().url();
    if (u.startsWith(base) || u.startsWith('blob:')) {
      if (u.includes('/v3/admin/gsv3-config.js')) return route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript' }, body: 'window.GSV3_CONFIG=Object.freeze({env:"staging",endpoint:""});' });
      return route.continue();
    }
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) return route.abort();
    external.push(u); return route.abort();
  });
  await page.goto(base + '/v3/admin/?demo=1');
  await page.waitForFunction(() => window.GSV3_DEMO);
  await page.evaluate(() => {
    window.__calls = [];
    const d = window.GSV3_DEMO;
    Object.defineProperty(window, 'GSV3_DEMO', { value: Object.freeze(Object.assign({}, d, { rpc: b => { window.__calls.push(b.action); return d.rpc(b); } })) });
  });
  return { ctx, page, errors, external };
}
async function loginAs(page, who) {
  await page.waitForSelector(`[data-demo-id="${who}"]:not([disabled])`);
  await page.click(`[data-demo-id="${who}"]`);
  await page.waitForSelector('#dashView:not([hidden]) .bm-card');
}
const payBtn = page => page.locator('.bm-card [data-act="payments"]').first();
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();

  await test('ADMIN: senarai menunggu, amaran rujukan pendua, slip dipapar melalui blob: (tiada URL Drive)', async () => {
    const { ctx, page, errors, external } = await openPage();
    await loginAs(page, 'admin');
    assert.match(await payBtn(page).innerText(), /Semak bayaran \(7\)/);
    await payBtn(page).click();
    await page.waitForSelector('#payDlg[open] .pay-row');
    assert.equal(await page.locator('.pay-row').count(), 7, '7 menunggu (27 − 18 disahkan − 2 ditolak)');
    assert.equal(await page.locator('.pay-row .pay-dup').count(), 2, 'dua pendaftaran berkongsi MBB-DEMO-0003');
    await page.locator('.pay-row:has(.pay-dup)').first().click();
    await page.waitForSelector('#payDetail .pay-dup.big');
    await page.click('[data-act="slip"]');
    const src = await page.locator('#paySlip img').getAttribute('src');
    assert.match(src, /^blob:http:\/\/127\.0\.0\.1/);
    const html = await page.locator('#payDlg').innerHTML();
    assert.ok(!/drive\.google|googleusercontent|proofFileId|fileId/i.test(html), 'tiada URL/ID fail Drive dalam DOM');
    await shot(page, 'admin-pay-01-detail-desktop');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    await ctx.close();
  });

  await test('ADMIN: sahkan → No. Resit kekal GS27-Bxx-R019; klik berganda = satu panggilan, satu resit', async () => {
    const { ctx, page, errors } = await openPage();
    await loginAs(page, 'admin');
    await payBtn(page).click(); await page.waitForSelector('.pay-row');
    await page.locator('.pay-row').first().click();
    await page.waitForSelector('[data-act="approve"]');
    await page.locator('[data-act="approve"]').dblclick();
    await page.waitForSelector('#payDetail .pay-receipt');
    const receipt = await page.locator('#payDetail .pay-receipt b').innerText();
    assert.match(receipt, /^GS27-B\d\d-R019$/);
    assert.equal(await page.evaluate(() => window.__calls.filter(a => a === 'v3.payApprove').length), 1);
    assert.equal(await page.locator('.pay-row').count(), 6, 'senarai menunggu berkurang');
    await page.locator('[data-pf="CONFIRMED"]').click();
    assert.equal(await page.locator('.pay-row').count(), 19);
    await shot(page, 'admin-pay-02-approved-desktop');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('ADMIN: tolak memerlukan sebab (≥5 aksara); sebab cepat; status Ditolak + tarikh akhir 48 jam', async () => {
    const { ctx, page, errors } = await openPage();
    await loginAs(page, 'admin');
    await payBtn(page).click(); await page.waitForSelector('.pay-row');
    await page.locator('.pay-row').first().click();
    await page.click('[data-act="reject"]');
    await page.waitForSelector('#rejectDlg[open]');
    await page.fill('#rejReason', 'abc'); await page.click('#rejOk');
    assert.equal(await page.locator('#rejectForm [data-err="reason"]').isVisible(), true);
    assert.equal(await page.evaluate(() => window.__calls.filter(a => a === 'v3.payReject').length), 0, 'sebab pendek tidak dihantar');
    await page.locator('#rejQuick .chip').first().click();
    await shot(page, 'admin-pay-03-reject-desktop');
    await page.click('#rejOk');
    await page.waitForFunction(() => !document.querySelector('#rejectDlg').open);
    await page.waitForSelector('#payDetail .badge.bad');
    assert.match(await page.locator('#payDetail').innerText(), /Jumlah dalam slip tidak sama[\s\S]*Tarikh akhir slip baharu/);
    assert.equal(await page.evaluate(() => window.__calls.filter(a => a === 'v3.payReject').length), 1);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('r4 ADMIN: PDF slip/resit dimuat turun; sijil pengecualian melalui dialog bernombor (sebab wajib); tab DAFTAR V3 disegerak', async () => {
    const { ctx, page, errors } = await openPage();
    await loginAs(page, 'admin');
    await page.click('#daftarSyncBtn');
    await page.waitForFunction(() => window.GSV3_DEMO_DAFTAR && window.GSV3_DEMO_DAFTAR.rows.length > 1);
    const head = await page.evaluate(() => window.GSV3_DEMO_DAFTAR.rows[0].slice(0, 3));
    assert.deepEqual(head, ['No. Daftar', 'Batch', 'Status']);
    await payBtn(page).click(); await page.waitForSelector('.pay-row');
    await page.locator('.pay-row').first().click();
    await page.waitForSelector('[data-act="approve"]');
    await page.locator('[data-act="approve"]').click();
    await page.waitForSelector('#payDetail [data-doc="RESIT"]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#payDetail [data-doc="RESIT"]')]);
    assert.match(dl.suggestedFilename(), /^GS27-B\d\d-R\d{3}\.pdf$/);
    const buf = fs.readFileSync(await dl.path()); assert.equal(buf.slice(0, 5).toString(), '%PDF-');
    await page.click('#payDetail [data-act="cert"]');
    await page.waitForSelector('#certDlg[open]');
    await page.click('#certOk');
    assert.equal(await page.isVisible('#certDlg [data-err="reason"]'), true, 'sebab wajib');
    await page.fill('#certReason', 'Hadir hari pertama tetapi tidak sempat imbas (sah urusetia).');
    await page.click('#certOk');
    await page.waitForSelector('#payDetail [data-doc="SIJIL"]');
    assert.match(await page.locator('#payDetail [data-doc="SIJIL"]').innerText(), /GS27-B\d\d-S001/);
    assert.equal(await page.evaluate(() => window.__calls.filter(a => a === 'v3.certIssue').length), 1);
    await shot(page, 'admin-pay-r4-docs-desktop');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  await test('r5 ADMIN: Templat dokumen — muat naik latar PNG (ditukar JPEG), simpan, pratonton PDF; resit guna latar', async () => {
    const { ctx, page, errors, external } = await openPage();
    await loginAs(page, 'admin');
    await page.click('#tplBtn');
    await page.waitForSelector('#tplDlg[open] .tpl-row');
    assert.equal(await page.locator('#tplDlg .bm-step').count(), 3);
    const row = page.locator('#tplDlg .tpl-row').filter({ hasText: 'Resit' });
    await row.locator('input[type=file]').setInputFiles({ name: 'resit.png', mimeType: 'image/png', buffer: fs.readFileSync(require('node:path').join(__dirname, '..', '..', 'logo-generasi-sunnah.png')) });
    await row.locator('button', { hasText: 'Simpan' }).click();
    await row.locator('.badge.ok').waitFor();
    await row.locator('button', { hasText: 'Pratonton' }).click();
    await page.locator('#tplDlg .doc-note a').first().waitFor();
    const href = await page.locator('#tplDlg .doc-note a').first().getAttribute('href');
    assert.match(href, /^blob:/);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    await ctx.close();
  });
  await test('r6 Kehadiran & sijil: hari program (hari ini), Hadir di kaunter, terbit sijil pukal (taip TERBIT)', async () => {
    const { ctx, page, errors } = await openPage();
    await page.clock.setSystemTime(new Date(await page.evaluate(() => Date.now()) + 32 * 86400000 + 3600000)); // hari pertama kem demo (data dibenih semasa muat)
    await page.click('[data-demo-id="admin"]'); // nonce lama tamat selepas lompatan masa -> butang disediakan semula
    await page.waitForSelector('text=Sesi log masuk tamat');
    await loginAs(page, 'admin');
    const card = page.locator('.bm-card', { hasText: 'Kem Bermalam' }).first();
    await card.locator('[data-act="attend"]').click();
    await page.waitForSelector('#attDlg[open] .att-row');
    assert.match(await page.locator('#attDays .att-day.on').innerText(), /Hari 1 \(hari ini\)/);
    const before = await page.locator('#attRows .att-ok').count();
    await page.locator('#attRows button', { hasText: 'Hadir' }).first().click();
    await page.waitForFunction(n => document.querySelectorAll('#attRows .att-ok').length === n + 1, before);
    await page.click('#attCertBtn');
    assert.match(await page.locator('#attCertOut').innerText(), /Taip TERBIT/);
    await page.fill('#attCertWord', 'terbit'); await page.click('#attCertBtn');
    await page.waitForFunction(() => /sijil diterbitkan/.test(document.querySelector('#attCertOut').textContent));
    await shot(page, 'admin-r6-kehadiran');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  await test('r4 URUSETIA bantu daftar: borang bernombor 1–8; tunai -> No. Daftar; ADMIN nampak bayaran tunai menunggu (tiada slip)', async () => {
    const { ctx, page, errors } = await openPage();
    await loginAs(page, 'urusetia');
    const btn = page.locator('.bm-card [data-act="assist"]').first();
    await btn.click();
    await page.waitForSelector('#assistDlg[open]');
    assert.equal(await page.locator('#assistDlg .bm-step-n').count(), 8, 'langkah bernombor 1–8');
    await page.click('#asOk');
    assert.equal(await page.isVisible('#assistDlg [data-err="asConsent"]'), true, 'kebenaran wajib');
    await page.fill('#asEmail', 'ibu.kaunter@contoh.test');
    await page.fill('#asGName', 'Puan Rekaan Kaunter'); await page.fill('#asGPhone', '012-345 6789');
    await page.fill('#asCName', 'Anak Rekaan Kaunter'); await page.selectOption('#asCGender', 'P'); await page.fill('#asCBirth', '2016-05-05'); await page.fill('#asCSchool', 'SK Rekaan');
    await page.fill('#asEName', 'Datuk Rekaan'); await page.fill('#asERel', 'Datuk'); await page.fill('#asEPhone', '019-876 5432');
    await page.check('#asConsent');
    await page.check('#assistForm input[name="asPay"][value="CASH"]');
    assert.equal(await page.isVisible('#asSlip'), false, 'tunai: tiada muat naik slip');
    await page.locator('#asOk').dblclick();
    await page.waitForSelector('#asResult.ok');
    assert.match(await page.locator('#asResult').innerText(), /GS27-B\d\d-D\d{3}.*ibu\.kaunter@contoh\.test.*tunai/);
    assert.equal(await page.evaluate(() => window.__calls.filter(a => a === 'v3.assistSubmit').length), 1, 'klik berganda = satu panggilan');
    await shot(page, 'admin-assist-cash-desktop');
    await page.click('#assistDlg [data-close]');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  await test('URUSETIA: tiada butang Semak bayaran; panggilan terus v3.payList ditolak FORBIDDEN', async () => {
    const { ctx, page } = await openPage();
    await loginAs(page, 'urusetia');
    assert.equal(await page.locator('[data-act="payments"]').count(), 0);
    const r = await page.evaluate(async () => {
      // Guna sesi urusetia sebenar dalam demo: log masuk semula melalui RPC untuk mendapatkan token.
      const d = window.GSV3_DEMO, secret = 'a'.repeat(64);
      const dig = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
      const ch = btoa(String.fromCharCode(...dig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const b = await d.rpc({ action: 'v3.authBegin', args: [ch, 'STAFF'], requestId: 'rqtest00000001' });
      const cred = await d.googleCredential(b.data.nonce, 'urusetia');
      const s = await d.rpc({ action: 'v3.authExchange', args: [b.data.nonce, secret, cred], requestId: 'rqtest00000002' });
      return d.rpc({ action: 'v3.payList', args: [s.data.token, 'GS2027-B01'], requestId: 'rqtest00000003' });
    });
    assert.equal(r.ok, false); assert.equal(r.code, 'FORBIDDEN');
    await ctx.close();
  });

  await test('Pemulihan operasi: bahagian lanjutan dipaparkan (tiada operasi tergantung dalam demo)', async () => {
    const { ctx, page } = await openPage();
    await loginAs(page, 'admin');
    await payBtn(page).click(); await page.waitForSelector('.pay-row');
    await page.waitForFunction(() => /\(0\)/.test(document.querySelector('#payOps summary').textContent));
    await page.click('#payOps summary');
    assert.match(await page.locator('#opsList').innerText(), /Tiada operasi tergantung/);
    await ctx.close();
  });

  await test('iPhone: dialog semak bayaran tanpa limpahan; senarai & butiran bertindan', async () => {
    const { ctx, page, errors } = await openPage({ device: 'iphone' });
    await loginAs(page, 'admin');
    await payBtn(page).click(); await page.waitForSelector('.pay-row');
    assert.ok(await noOverflow(page));
    await page.locator('.pay-row').first().click(); await page.click('[data-act="slip"]'); await page.waitForSelector('#paySlip img');
    const w = await page.evaluate(() => { const d = document.querySelector('#payDlg > div'); return d.scrollWidth <= d.clientWidth + 1; });
    assert.ok(w, 'tiada limpahan dalam dialog');
    await shot(page, 'admin-pay-04-mobile');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Suis pendaftaran ibu bapa (ADMIN): DIBUKA -> taip TUTUP -> DITUTUP; diaudit; URUSETIA tiada panel', async () => {
    const { ctx, page, errors } = await openPage();
    await loginAs(page, 'admin');
    await page.waitForFunction(() => document.querySelector('#portalBadge').textContent === 'DIBUKA');
    await shot(page, 'admin-portal-01-open');
    await page.click('#portalBtn');
    await page.waitForSelector('#confirmDlg[open]');
    assert.equal(await page.isDisabled('#cOk'), true);
    await page.fill('#cInput', 'BUKA'); assert.equal(await page.isDisabled('#cOk'), true, 'perkataan salah');
    await page.fill('#cInput', 'tutup'); assert.equal(await page.isDisabled('#cOk'), false);
    await shot(page, 'admin-portal-02-confirm');
    await page.click('#cOk');
    await page.waitForFunction(() => document.querySelector('#portalBadge').textContent === 'DITUTUP');
    assert.match(await page.locator('#portalBtn').innerText(), /Buka pendaftaran/);
    assert.equal(await page.evaluate(() => window.__calls.filter(a => a === 'v3.portalSet').length), 1);
    await shot(page, 'admin-portal-03-closed');
    assert.deepEqual(errors, []);
    await ctx.close();
    const u = await openPage();
    await loginAs(u.page, 'urusetia');
    assert.equal(await u.page.locator('#portalBox').isVisible(), false);
    await u.ctx.close();
  });

  await browser.close(); server.close();
  console.log(`\n${count} lulus, ${failed} gagal`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
