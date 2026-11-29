'use strict';
// FASA 3 — UI Admin Batch Manager dalam Chromium (Playwright).
// A) Mod demo (?demo=1): backend V3 sebenar berjalan dalam pelayar di atas stor memori + data rekaan.
// B) Mod "live" dengan SEMUA rangkaian dipintas: GIS dipalsukan, POST /exec dijawab oleh backend V3 dalam Node.
// Tiada panggilan Google sebenar. Jalankan: node tests/v3/admin-ui.test.js  (SHOTS=<folder> untuk tangkapan skrin)
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { chromium, devices } = require('playwright');
const { loadV3, ROOT } = require('./_load.js');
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
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.stack || e).split('\n').slice(0, 4).join('\n     ')); }
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };

async function openPage({ mobile, query = '?demo=1', live } = {}) {
  const ctx = await browser.newContext(mobile ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], external = [], posts = [];
  page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
  page.on('dialog', d => { errors.push('NATIVE DIALOG ' + d.message()); d.dismiss(); });
  await page.route('**/*', async route => {
    const req = route.request(), u = req.url();
    if (u.startsWith(base)) {
      if (live && u.includes('/v3/admin/gsv3-config.js')) return route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript' }, body: `window.GSV3_CONFIG=Object.freeze({env:'staging',endpoint:${JSON.stringify(live.endpoint)}});` });
      return route.continue();
    }
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) return route.abort();
    if (live && u.startsWith('https://accounts.google.com/gsi/client')) return route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript' }, body: live.gis });
    if (live && u === live.endpoint && req.method() === 'POST') {
      posts.push({ url: u, headers: req.headers(), body: req.postData() });
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(live.handle(JSON.parse(req.postData()))) });
    }
    external.push(u); return route.abort();
  });
  await page.goto(base + '/v3/admin/' + query);
  return { ctx, page, errors, external, posts };
}
const loginAs = async (page, who) => { await page.click(`[data-demo-id="${who}"]`); };
const waitDash = page => page.waitForSelector('#dashView:not([hidden]) .bm-card');
const card = (page, id) => page.locator(`.bm-card[data-batch="${id}"]`);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function fillForm(page, v) {
  for (const [k, val] of Object.entries(v)) {
    if (k === 'programmeType') await page.click(`#batchForm .bm-type-opt:has(input[value="${val}"])`); // klik label seperti pengguna
    else await page.fill(`#batchForm [name="${k}"]`, String(val));
  }
}
async function confirmWith(page, id) {
  await page.waitForSelector('#confirmDlg[open]');
  assert.equal(await page.isDisabled('#cOk'), true, 'butang sahkan dilumpuhkan sebelum Batch_ID ditaip');
  await page.fill('#cInput', 'SALAH'); assert.equal(await page.isDisabled('#cOk'), true);
  await page.fill('#cInput', id.toLowerCase()); assert.equal(await page.isDisabled('#cOk'), false);
  await page.click('#cOk');
}
const toastText = page => page.locator('.toast').last().textContent();

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

  await test('demo: dimuat tanpa ralat, reben DEMO dipaparkan, tiada permintaan luar selain fon', async () => {
    const { page, errors, external, ctx } = await openPage();
    await page.waitForSelector('#demoIds:not([hidden])');
    assert.match(await page.textContent('#envText'), /MOD DEMO/);
    await shot(page, 'desktop-01-log-masuk');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    await ctx.close();
  });

  await test('akses: akaun Google tanpa geran ditolak, kekal di skrin log masuk', async () => {
    const { page, ctx } = await openPage();
    await loginAs(page, 'stranger');
    await page.waitForFunction(() => /tidak diluluskan/.test(document.getElementById('loginMsg').textContent));
    assert.equal(await page.isVisible('#dashView'), false);
    await ctx.close();
  });

  await test('akses: URUSETIA melihat senarai baca sahaja (tiada Batch baharu / butang tindakan)', async () => {
    const { page, ctx } = await openPage();
    await loginAs(page, 'urusetia'); await waitDash(page);
    assert.equal(await page.isVisible('#readonlyNote'), true);
    assert.equal(await page.isVisible('#newBtn'), false);
    assert.equal(await page.locator('.bm-actions').count(), 0);
    assert.match(await page.textContent('#userRole'), /URUSETIA/);
    await ctx.close();
  });

  const { page, errors, external, ctx } = await openPage();
  await loginAs(page, 'admin'); await waitDash(page);

  await test('admin: senarai, KPI, lencana status & jenis program, legasi GS26 tanpa tindakan', async () => {
    assert.equal(await page.locator('.bm-card').count(), 5);
    assert.equal(await page.locator('.bm-card.legacy').count(), 2);
    assert.equal(await page.locator('.bm-card.legacy .bm-actions').count(), 0);
    assert.match(await card(page, 'GS2026-B03').textContent(), /Kem Bermalam/);
    assert.match(await card(page, 'GS2026-B04').textContent(), /Kuota penuh/);
    assert.match(await page.textContent('#kpis'), /Peserta aktif\s*39/);
    await shot(page, 'desktop-02-senarai-batch');
  });

  await test('cipta: borang kosong ditolak oleh pengesahan klien (tiada permintaan cipta)', async () => {
    await page.click('#newBtn'); await page.waitForSelector('#formDlg[open]');
    await page.fill('#batchForm [name="programmeYear"]', '');
    await page.click('#formSubmit');
    assert.equal(await page.isVisible('#formErr'), true);
    assert.match(await page.textContent('[data-err="name"]'), /wajib/);
    assert.match(await page.textContent('[data-err="quota"]'), /1–1000/);
    await shot(page, 'desktop-03-borang-ralat');
  });

  await test('cipta: tarikh tidak logik + yuran 3 perpuluhan dipaparkan sebagai ralat medan', async () => {
    await fillForm(page, { name: 'Batch Ujian UI', programmeYear: 2027, programmeType: 'OVERNIGHT_CAMP', startAt: '2027-06-05T08:00', endAt: '2027-06-05T20:00',
      registrationOpensAt: '2027-04-01T09:00', registrationClosesAt: '2027-06-06T09:00', quota: 30, feeMyr: '12.345' });
    await page.click('#formSubmit');
    assert.match(await page.textContent('[data-err="endAt"]'), /hari berikutnya/);
    assert.match(await page.textContent('[data-err="registrationClosesAt"]'), /sebelum/);
    assert.match(await page.textContent('[data-err="feeMyr"]'), /perpuluhan/);
  });

  await test('cipta: input sah -> draf GS2027-B02 dicipta, mesej berjaya, kad baharu', async () => {
    await fillForm(page, { endAt: '2027-06-06T12:00', registrationClosesAt: '2027-06-01T23:59', feeMyr: '180' });
    await page.click('#formSubmit');
    await page.waitForSelector('#formDlg', { state: 'hidden' });
    await page.waitForSelector('.bm-card[data-batch="GS2027-B02"]');
    assert.match(await toastText(page), /GS2027-B02 dicipta/);
    const t = await card(page, 'GS2027-B02').textContent();
    assert.match(t, /Draf/); assert.match(t, /RM180\.00/); assert.match(t, /Kem Bermalam/); assert.match(t, /0 \/ 30/);
  });

  await test('sunting: perubahan biasa disimpan, versi bertambah, Batch_ID kekal dipaparkan', async () => {
    await card(page, 'GS2027-B02').locator('[data-act="edit"]').click();
    await page.waitForSelector('#formDlg[open]');
    assert.match(await page.textContent('#formId'), /GS2027-B02 \(kekal\) · versi 1/);
    await page.fill('#batchForm [name="name"]', 'Batch Ujian UI (Lelaki)');
    await page.click('#formSubmit'); await page.waitForSelector('#formDlg', { state: 'hidden' });
    assert.match(await toastText(page), /versi 2/);
    await page.waitForFunction(() => /Lelaki/.test(document.querySelector('[data-batch="GS2027-B02"]').textContent));
  });

  await test('sunting sensitif: kuota batch DIBUKA dikurangkan -> dialog taip Batch_ID', async () => {
    await card(page, 'GS2026-B03').locator('[data-act="edit"]').click();
    await page.waitForSelector('#formDlg[open]');
    assert.equal(await page.isDisabled('#batchForm input[value="DAY_PROGRAMME"]'), true, 'jenis dikunci selepas ada pendaftaran');
    await page.fill('#batchForm [name="quota"]', '20'); await page.click('#formSubmit');
    await page.waitForFunction(() => /27/.test(document.querySelector('[data-err="quota"]').textContent));
    await page.fill('#batchForm [name="quota"]', '35'); await page.click('#formSubmit');
    await page.waitForSelector('#confirmDlg[open]');
    assert.match(await page.textContent('#cBody'), /Kuota dikurangkan/);
    await shot(page, 'desktop-05-pengesahan-sensitif');
    await confirmWith(page, 'GS2026-B03');
    await page.waitForSelector('#formDlg', { state: 'hidden' });
    await page.waitForFunction(() => /27 \/ 35/.test(document.querySelector('[data-batch="GS2026-B03"]').textContent));
  });

  await test('status: DRAF -> DIBUKA dengan pengesahan; butang tindakan berubah', async () => {
    await card(page, 'GS2027-B02').locator('[data-act="status-OPEN"]').click();
    await confirmWith(page, 'GS2027-B02');
    await page.waitForFunction(() => /Dibuka/.test(document.querySelector('[data-batch="GS2027-B02"] .bm-badges').textContent));
    assert.equal(await card(page, 'GS2027-B02').locator('[data-act="status-CLOSED"]').count(), 1);
    assert.equal(await card(page, 'GS2027-B02').locator('[data-act="delete"]').count(), 0, 'batch dibuka tiada butang padam');
  });

  await test('status dibatalkan (Batal) tidak mengubah apa-apa', async () => {
    await card(page, 'GS2027-B02').locator('[data-act="status-CLOSED"]').click();
    await page.waitForSelector('#confirmDlg[open]'); await page.click('#confirmDlg [data-close]');
    await page.waitForTimeout(400);
    assert.match(await card(page, 'GS2027-B02').locator('.bm-badges').first().textContent(), /Dibuka/);
  });

  await test('padam: batch DRAF kosong boleh dipadam selepas pengesahan; batch berpeserta tiada butang Padam', async () => {
    assert.equal(await card(page, 'GS2026-B03').locator('[data-act="delete"]').count(), 0);
    await card(page, 'GS2027-B01').locator('[data-act="delete"]').click();
    await confirmWith(page, 'GS2027-B01');
    await page.waitForSelector('.bm-card[data-batch="GS2027-B01"]', { state: 'detached' });
    assert.match(await toastText(page), /dipadam/);
  });

  await test('audit: log memaparkan cipta, kemas kini dan status bersama pelaku', async () => {
    await card(page, 'GS2027-B02').locator('[data-act="audit"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#auditList li').length >= 3 && !/Memuatkan/.test(document.getElementById('auditList').textContent));
    const t = await page.textContent('#auditList');
    assert.match(t, /CREATE/); assert.match(t, /UPDATE/); assert.match(t, /STATUS/); assert.match(t, /admin\.demo@contoh\.test/);
    await shot(page, 'desktop-06-audit');
    await page.click('#auditDlg [data-close]');
  });

  await test('penapis & carian', async () => {
    await page.click('#filters [role="radio"]:has-text("Legasi")');
    assert.equal(await page.locator('.bm-card').count(), 2);
    await page.click('#filters [role="radio"]:has-text("Semua")');
    await page.fill('#search', 'hafazan'); assert.equal(await page.locator('.bm-card').count(), 1);
    await page.fill('#search', '');
  });

  await test('log keluar memadam sesi dan kembali ke log masuk; tiada ralat/permintaan luar', async () => {
    await page.click('#logoutBtn');
    await page.waitForSelector('#loginView:not([hidden])');
    assert.match(await page.textContent('#loginMsg'), /log keluar/);
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
  });
  await ctx.close();

  await test('mudah alih (iPhone 13): log masuk, dashboard dan borang tanpa limpahan mendatar', async () => {
    const m = await openPage({ mobile: true });
    assert.equal(await noOverflow(m.page), true, 'log masuk');
    await shot(m.page, 'mobile-01-log-masuk');
    await loginAs(m.page, 'admin'); await waitDash(m.page);
    assert.equal(await noOverflow(m.page), true, 'dashboard');
    await shot(m.page, 'mobile-02-senarai');
    await m.page.click('#newBtn'); await m.page.waitForSelector('#formDlg[open]');
    assert.equal(await noOverflow(m.page), true, 'borang');
    const box = await m.page.locator('#formDlg').boundingBox();
    assert(box.width <= 390 + 1, 'lembaran borang muat skrin');
    await shot(m.page, 'mobile-03-borang');
    assert.deepEqual(m.errors, []);
    await m.ctx.close();
  });

  await test('tanpa endpoint (konfigurasi lalai): butang Google dilumpuhkan, pautan demo, tiada rangkaian', async () => {
    const x = await openPage({ query: '' });
    await x.page.waitForSelector('#configNote:not([hidden])');
    assert.equal(await x.page.isDisabled('#googleBtn'), true);
    await x.page.waitForTimeout(300);
    assert.deepEqual(x.external, []); assert.deepEqual(x.errors, []);
    await x.ctx.close();
  });

  // ---------- B) Mod live dengan rangkaian dipintas: GIS palsu + backend V3 sebenar dalam Node ----------
  await test('live (dipintas): GIS popup -> state/PKCE -> pertukaran di backend -> ADMIN; token tidak dalam URL', async () => {
    const g = loadV3();
    const CLIENT = '123456789012-gsv3uitest.apps.googleusercontent.com';
    const cache = new Map();
    const b64 = b => Buffer.from(b).toString('base64url');
    const env = {
      config: { clientId: CLIENT, clientSecret: 'rahsia-ujian-ui', bootstrapAdmins: [] },
      cache: { get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) },
      randomHex: n => crypto.randomBytes(n).toString('hex'), sha256Hex: s => crypto.createHash('sha256').update(String(s)).digest('hex'),
      sha256B64Url: s => b64(crypto.createHash('sha256').update(String(s), 'ascii').digest()),
      decodeJwtPayload: t => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()),
      exchangeCode: code => { assert.match(code, /^gis-code-/); const t = Math.floor(Date.now() / 1000);
        return { id_token: 'h.' + b64(JSON.stringify({ iss: 'accounts.google.com', aud: CLIENT, sub: '5050505050', email: 'admin.live@contoh.test', email_verified: true, iat: t, exp: t + 600 })) + '.s' }; },
      now: () => Date.now()
    };
    const store = g.gsv3MemoryStore_({ BATCHES: g.gsv3LegacyBatchRecords_() });
    store.insert('ROLE_GRANTS', { grantId: 'GRT-UI', email: 'admin.live@contoh.test', role: 'ADMIN', status: 'ACTIVE' });
    let n = 0;
    const deps = { env, store, lock: g.gsv3MemoryLock_(), now: () => Date.now(), newId: p => p + '-UI' + (++n) };
    const gis = `window.google={accounts:{oauth2:{initCodeClient:function(c){window.__gisCfg={client_id:c.client_id,scope:c.scope,ux_mode:c.ux_mode,state:c.state};
      return {requestCode:function(){setTimeout(function(){c.callback({code:'gis-code-'+Math.random().toString(16).slice(2),state:c.state,scope:'openid email'})},30)}}}}}};`;
    const endpoint = 'https://script.google.com/macros/s/STAGING_UI_TEST_ONLY/exec';
    const L = await openPage({ query: '', live: { endpoint, gis, handle: body => g.gsv3HandleRpc_(body, deps) } });
    await L.page.waitForFunction(() => !document.getElementById('googleBtn').disabled);
    await L.page.click('#googleBtn'); await waitDash(L.page);
    const cfg = await L.page.evaluate(() => window.__gisCfg);
    assert.equal(cfg.client_id, CLIENT); assert.equal(cfg.ux_mode, 'popup'); assert.equal(cfg.scope, 'openid email'); assert.match(cfg.state, /^gsv3-[a-f0-9]{64}$/);
    assert.match(await L.page.textContent('#userEmail'), /admin\.live@contoh\.test/);
    const actions = L.posts.map(p => JSON.parse(p.body).action);
    assert.deepEqual(actions.slice(0, 3), ['v3.authBegin', 'v3.authExchange', 'v3.batchList']);
    for (const p of L.posts) {
      assert.equal(p.url, endpoint, 'tiada parameter/token dalam URL');
      assert.match(p.headers['content-type'], /^text\/plain/);
      assert(!p.headers.cookie, 'tiada kuki dihantar');
    }
    const begin = JSON.parse(L.posts[0].body);
    assert.match(begin.args[0], /^[A-Za-z0-9_-]{43}$/, 'hanya cabaran PKCE dihantar pada langkah 1');
    assert.deepEqual(L.external, []); assert.deepEqual(L.errors, []);
    await L.ctx.close();
  });

  await browser.close(); server.close();
  console.log((failed ? 'FAILED: ' + failed + ' gagal, ' : '') + count + ' admin UI browser tests passed; GOOGLE MOCKED, NO PRODUCTION CALLS.');
  if (failed) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; try { browser && browser.close(); server.close(); } catch (_) {} });
