'use strict';
// r3 — UI portal ibu bapa (/v3/daftar/) dalam Chromium (Playwright), mod demo (?demo=1, localhost).
// Backend V3 SEBENAR berjalan dalam pelayar di atas stor memori + storan slip tiruan; Google dipalsukan.
// Semua rangkaian luar disekat dan direkod. Tiada data sebenar.
// Jalankan: node tests/v3/parent-ui.test.js  (SHOTS=<folder> untuk tangkapan skrin)
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { chromium, devices } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.env.SHOTS || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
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
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };

/* PNG sah sebenar (dijana di sini, warna rata) supaya createImageBitmap boleh membacanya. */
function png(w, h) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 200; raw[o + 1] = (x * 3) & 255; raw[o + 2] = (y * 5) & 255; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PDF = Buffer.from('%PDF-1.4\n% slip ujian rekaan\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n');

const TEST_NOW = '2026-12-05T10:00:00+08:00';
async function openPage({ device = 'desktop', query = '?demo=1', config } = {}) {
  const opts = device === 'iphone' ? { ...devices['iPhone 13'] } : device === 'ipad' ? { ...devices['iPad (gen 7)'] } : { viewport: { width: 1280, height: 900 } };
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(TEST_NOW) }); await page.clock.resume();
  page.setDefaultTimeout(10000);
  const errors = [], external = [];
  page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) errors.push('CSP ' + m.text()); });
  page.on('dialog', d => { errors.push('NATIVE DIALOG ' + d.message()); d.dismiss(); });
  await page.route('**/*', async route => {
    const u = route.request().url();
    if (u.startsWith(base)) {
      if (config !== undefined && u.includes('/v3/daftar/gsv3-parent-config.js')) return route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript' }, body: config });
      return route.continue();
    }
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) return route.abort();
    external.push(u); return route.abort();
  });
  await page.goto(base + '/v3/daftar/' + query);
  // Kira panggilan RPC demo (untuk ujian klik berganda).
  if (query.includes('demo=1')) await page.waitForFunction(() => window.GSV3_DEMO);
  await page.evaluate(() => {
    if (!window.GSV3_DEMO) return;
    window.__calls = [];
    const orig = window.GSV3_DEMO.rpc;
    Object.defineProperty(window, 'GSV3_DEMO', { value: Object.freeze(Object.assign({}, window.GSV3_DEMO, { rpc: b => { window.__calls.push(b.action); return orig(b); } })) });
  });
  return { ctx, page, errors, external };
}
const step = page => page.evaluate(() => Number(document.querySelector('.pr-step:not([hidden])')?.dataset.step || 0));
const waitStep = (page, n) => page.waitForFunction(k => Number(document.querySelector('.pr-step:not([hidden])')?.dataset.step) === k, n);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const pick = (page, name, value) => page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
async function login(page, who) {
  await page.waitForSelector(`[data-demo-id="${who}"]:not([disabled])`);
  await page.click(`[data-demo-id="${who}"]`);
}
async function next(page) { await page.click('#nextBtn'); }
async function fillToReview(page, { allergy = 'TIDAK', slip = png(1200, 900), slipName = 'slip.png', slipMime = 'image/png' } = {}) {
  await page.click('.pr-batch:not([aria-disabled="true"])'); await waitStep(page, 3);
  await page.fill('#gName', 'Aminah binti Rekaan'); await pick(page, 'guardian.relationship', 'IBU'); await page.fill('#gPhone', '012-345 6789');
  await next(page); await waitStep(page, 4);
  await page.fill('#cName', 'Ahmad bin Rekaan'); await pick(page, 'child.gender', 'L'); await page.fill('#cDob', '2016-03-14'); await page.fill('#cSchool', 'SK Rekaan');
  await next(page); await waitStep(page, 5);
  await pick(page, 'health.allergyHas', allergy); if (allergy === 'YA') await page.fill('#hAllergy', 'Alahan kacang tanah');
  await pick(page, 'health.healthHas', 'TIDAK');
  await next(page); await waitStep(page, 6);
  await page.fill('#eName', 'Ali bin Rekaan'); await page.fill('#eRel', 'Datuk'); await page.fill('#ePhone', '019-876 5432');
  await next(page); await waitStep(page, 7);
  await page.locator('label.pr-consent').click(); await pick(page, 'consent.media', 'TIDAK');
  await next(page); await waitStep(page, 8);
  await page.fill('#pName', 'Aminah binti Rekaan'); await page.fill('#pRef', 'MBB-UJI-7781');
  await page.setInputFiles('#pFile', { name: slipName, mimeType: slipMime, buffer: slip });
  await page.waitForSelector(slipMime === 'application/pdf' ? '#slipPreview .pr-file' : '#slipPreview img');
  await next(page); await waitStep(page, 9);
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();

  await test('Desktop: aliran penuh langkah 1→10, No. Daftar kekal, rekod PENDING, tiada rangkaian luar', async () => {
    const { ctx, page, errors, external } = await openPage();
    assert.equal(await step(page), 1);
    await shot(page, 'parent-01-login-desktop');
    await login(page, 'ibu'); await waitStep(page, 2);
    await page.waitForSelector('.pr-batch');
    assert.equal(await page.locator('.pr-batch[aria-disabled="true"]').count(), 1, 'batch penuh tidak boleh dipilih');
    await shot(page, 'parent-02-batch-desktop');
    await fillToReview(page, { allergy: 'YA' });
    assert.match(await page.locator('#holdLeft').innerText(), /^1[45]:\d\d$/);
    const rv = await page.locator('#review').innerText();
    assert.ok(rv.includes('Ahmad bin Rekaan') && rv.includes('Alahan kacang tanah') && rv.includes('MBB-UJI-7781') && rv.includes('RM150.00'), rv);
    assert.ok(rv.includes('+60123456789') === false, 'semakan memaparkan input asal (pelayan menormalkan)');
    await shot(page, 'parent-09-review-desktop');
    await next(page);
    await page.waitForSelector('#doneDlg[open]');
    const no = await page.locator('#doneNo').innerText();
    assert.match(no, /^GS27-B\d\d-D\d{3}$/);
    await shot(page, 'parent-done-desktop');
    await page.click('#doneRecords'); await waitStep(page, 10);
    await page.waitForSelector(`.pr-reg[data-reg="${no}"]`);
    const rec = await page.locator(`.pr-reg[data-reg="${no}"]`).innerText();
    assert.ok(/Menunggu/i.test(rec), rec);
    assert.equal(await page.locator('.pr-kid').count(), 1, 'hanya anak sendiri');
    await shot(page, 'parent-10-records-desktop');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
    await ctx.close();
  });

  await test('Pengesahan per langkah: medan kosong ditanda, tidak maju; input kekal; Ya memerlukan butiran', async () => {
    const { ctx, page, errors } = await openPage();
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
    await page.click('.pr-batch:not([aria-disabled="true"])'); await waitStep(page, 3);
    await page.fill('#gName', 'Aminah binti Rekaan');
    await next(page);
    assert.equal(await step(page), 3);
    assert.equal(await page.locator('[data-err="guardian.phone"]').isVisible(), true);
    assert.equal(await page.inputValue('#gName'), 'Aminah binti Rekaan');
    await page.fill('#gName', 'Aminah 123'); await next(page);
    assert.equal(await page.locator('[data-err="guardian.fullName"]').isVisible(), true, 'nama dengan digit ditolak');
    await page.fill('#gName', 'Aminah binti Rekaan'); await pick(page, 'guardian.relationship', 'IBU'); await page.fill('#gPhone', '0123456789');
    await next(page); await waitStep(page, 4);
    await page.fill('#cName', 'Ahmad'); await pick(page, 'child.gender', 'L'); await page.fill('#cDob', '2016-03-14'); await page.fill('#cSchool', 'SK Rekaan');
    assert.match(await page.locator('#ageOut').innerText(), /^10 tahun$/, 'umur dikira daripada tarikh lahir pada tarikh program');
    await next(page); await waitStep(page, 5);
    assert.equal(await page.locator('#hAllergy').isVisible(), false);
    await pick(page, 'health.allergyHas', 'YA');
    assert.equal(await page.locator('#hAllergy').isVisible(), true);
    await pick(page, 'health.healthHas', 'TIDAK');
    await next(page);
    assert.equal(await step(page), 5);
    assert.equal(await page.locator('[data-err="health.allergyDetails"]').isVisible(), true);
    await page.click('#backBtn'); await waitStep(page, 4);
    assert.equal(await page.inputValue('#cName'), 'Ahmad', 'kembali tidak memadam input');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Kebenaran penyertaan wajib; media pilihan berasingan (Tidak dibenarkan)', async () => {
    const { ctx, page } = await openPage();
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
    await page.evaluate(() => 0);
    await page.click('.pr-batch:not([aria-disabled="true"])'); await waitStep(page, 3);
    await page.fill('#gName', 'Aminah binti Rekaan'); await pick(page, 'guardian.relationship', 'IBU'); await page.fill('#gPhone', '0123456789'); await next(page); await waitStep(page, 4);
    await page.fill('#cName', 'Ahmad'); await pick(page, 'child.gender', 'L'); await page.fill('#cDob', '2016-03-14'); await page.fill('#cSchool', 'SK Rekaan'); await next(page); await waitStep(page, 5);
    await pick(page, 'health.allergyHas', 'TIDAK'); await pick(page, 'health.healthHas', 'TIDAK'); await next(page); await waitStep(page, 6);
    await page.fill('#eName', 'Ali'); await page.fill('#eRel', 'Datuk'); await page.fill('#ePhone', '0198765432'); await next(page); await waitStep(page, 7);
    await pick(page, 'consent.media', 'TIDAK'); await next(page);
    assert.equal(await step(page), 7);
    assert.equal(await page.locator('[data-err="consent.participation"]').isVisible(), true);
    await page.locator('label.pr-consent').click(); await next(page); await waitStep(page, 8);
    await ctx.close();
  });

  await test('Slip: fail palsu (teks bernama .png) ditolak dalam pelayar; PDF sah diterima tanpa mampatan', async () => {
    const { ctx, page, errors } = await openPage();
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
    await page.click('.pr-batch:not([aria-disabled="true"])'); await waitStep(page, 3);
    await page.evaluate(() => { document.querySelectorAll('.pr-step').forEach(s => { s.hidden = s.dataset.step !== '8'; }); });
    await page.setInputFiles('#pFile', { name: 'palsu.png', mimeType: 'image/png', buffer: Buffer.from('bukan gambar sebenar') });
    await page.waitForFunction(() => !document.querySelector('[data-err="slip"]').hidden);
    assert.match(await page.locator('[data-err="slip"]').innerText(), /tidak dapat dibaca/i);
    await page.setInputFiles('#pFile', { name: 'dokumen.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
    await page.waitForFunction(() => /tidak dibenarkan/i.test(document.querySelector('[data-err="slip"]').textContent));
    await page.setInputFiles('#pFile', { name: 'slip.pdf', mimeType: 'application/pdf', buffer: PDF });
    await page.waitForSelector('#slipPreview .pr-file');
    assert.equal(await page.locator('[data-err="slip"]').isVisible(), false);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Klik berganda "Hantar" → tepat SATU v3.regSubmit; satu No. Daftar', async () => {
    const { ctx, page, errors } = await openPage();
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
    await fillToReview(page);
    await page.locator('#nextBtn').dblclick();
    await page.click('#nextBtn', { force: true, timeout: 500 }).catch(() => {});
    await page.waitForSelector('#doneDlg[open]');
    const n = await page.evaluate(() => window.__calls.filter(a => a === 'v3.regSubmit').length);
    assert.equal(n, 1);
    await page.click('#doneRecords'); await waitStep(page, 10); await page.waitForSelector('.pr-reg');
    assert.equal(await page.locator('.pr-reg').count(), 1);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Ralat rangkaian semasa hantar: input kekal, cuba semula guna kunci SAMA, tiada pendua', async () => {
    const { ctx, page, errors } = await openPage();
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
    await fillToReview(page);
    // Respons pertama "hilang" selepas pelayan memproses (keadaan paling berisiko untuk pendua).
    await page.evaluate(() => {
      const d = window.GSV3_DEMO; let once = true; window.__keys = [];
      Object.defineProperty(window, 'GSV3_DEMO', { value: Object.freeze(Object.assign({}, d, { rpc: b => {
        if (b.action === 'v3.regSubmit') window.__keys.push(b.args[3]);
        return d.rpc(b).then(r => (b.action === 'v3.regSubmit' && once) ? (once = false, { ok: false, code: 'NETWORK', uncertain: true, error: 'Sambungan terputus.' }) : r);
      } })) });
    });
    await next(page);
    await page.waitForSelector('#submitErr:not([hidden])');
    assert.match(await page.locator('#submitErr').innerText(), /selamat/i);
    assert.equal(await step(page), 9);
    await next(page);
    await page.waitForSelector('#doneDlg[open]');
    const keys = await page.evaluate(() => window.__keys);
    assert.equal(keys.length, 2); assert.equal(keys[0], keys[1], 'kunci idempotensi sama');
    await page.click('#doneRecords'); await waitStep(page, 10); await page.waitForSelector('.pr-reg');
    assert.equal(await page.locator('.pr-reg').count(), 1, 'tiada pendaftaran berganda');
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Slip ditolak: sebab dipaparkan; hantar slip baharu → Menunggu semakan; sejarah slip dikekalkan', async () => {
    const { ctx, page, errors } = await openPage();
    await login(page, 'ibuRekod'); await waitStep(page, 10);
    await page.waitForSelector('.pr-reg');
    const reg = page.locator('.pr-reg').first();
    assert.match(await reg.innerText(), /Sebab ditolak: Jumlah dalam slip/);
    await shot(page, 'parent-10-rejected-desktop');
    await reg.locator('[data-act="reupload"]').click();
    await page.waitForSelector('#reupDlg[open]');
    await page.click('#reupSubmit');
    await page.waitForFunction(() => !document.querySelector('[data-rerr="slip"]').hidden);
    await page.fill('#rName', 'Penjaga Rekaan Satu'); await page.fill('#rRef', 'MBB-UJI-BARU-01');
    await page.setInputFiles('#rFile', { name: 'slip2.png', mimeType: 'image/png', buffer: png(800, 600) });
    await page.waitForSelector('#rPreview img');
    await shot(page, 'parent-reupload-desktop');
    await page.click('#reupSubmit');
    await page.waitForFunction(() => !document.querySelector('#reupDlg').open);
    await page.waitForFunction(() => /Sejarah slip: #1 ditolak, #2 menunggu/.test(document.querySelector('#records').innerText));
    assert.equal(await page.locator('[data-act="reupload"]').count(), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Profil penjaga disimpan & diisi semula; daftar anak kedua (pilih anak sedia ada)', async () => {
    const { ctx, page, errors } = await openPage();
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
    await fillToReview(page); await next(page); await page.waitForSelector('#doneDlg[open]');
    await page.click('#doneAnother'); await waitStep(page, 2);
    await page.waitForSelector('.pr-batch');
    // Batch sama, anak sama → DUPLICATE dari pelayan; anak lain → berjaya.
    await page.click('.pr-batch:not([aria-disabled="true"])'); await waitStep(page, 3);
    assert.equal(await page.inputValue('#gName'), 'Aminah binti Rekaan', 'profil penjaga diisi semula');
    await next(page); await waitStep(page, 4);
    assert.equal(await page.locator('#kidPickBox').isVisible(), true);
    await page.fill('#cName', 'Fatimah binti Rekaan'); await pick(page, 'child.gender', 'P'); await page.fill('#cDob', '2018-07-01'); await page.fill('#cSchool', 'SK Rekaan');
    await next(page); await waitStep(page, 5);
    await pick(page, 'health.allergyHas', 'TIDAK'); await pick(page, 'health.healthHas', 'TIDAK'); await next(page); await waitStep(page, 6);
    await page.fill('#eName', 'Ali'); await page.fill('#eRel', 'Datuk'); await page.fill('#ePhone', '0198765432'); await next(page); await waitStep(page, 7);
    await page.locator('label.pr-consent').click(); await pick(page, 'consent.media', 'YA'); await next(page); await waitStep(page, 8);
    await page.fill('#pName', 'Aminah binti Rekaan'); await page.fill('#pRef', 'MBB-UJI-7782');
    await page.setInputFiles('#pFile', { name: 's.png', mimeType: 'image/png', buffer: png(300, 300) }); await page.waitForSelector('#slipPreview img');
    await next(page); await waitStep(page, 9); await next(page);
    await page.waitForSelector('#doneDlg[open]');
    await page.click('#doneRecords'); await waitStep(page, 10);
    await page.waitForFunction(() => document.querySelectorAll('.pr-kid').length === 2);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  for (const device of ['iphone', 'ipad']) {
    await test(`${device}: tiada limpahan mendatar pada setiap langkah; aliran lengkap; dialog muat skrin`, async () => {
      const { ctx, page, errors, external } = await openPage({ device });
      assert.ok(await noOverflow(page), 'langkah 1');
      await shot(page, `parent-01-login-${device}`);
      await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
      assert.ok(await noOverflow(page), 'langkah 2');
      await shot(page, `parent-02-batch-${device}`);
      await fillToReview(page);
      assert.ok(await noOverflow(page), 'langkah 9');
      await shot(page, `parent-09-review-${device}`);
      await next(page); await page.waitForSelector('#doneDlg[open]');
      const box = await page.locator('#doneDlg').boundingBox(), vw = page.viewportSize().width;
      assert.ok(box.x >= 0 && box.x + box.width <= vw + 1, 'dialog dalam skrin');
      await shot(page, `parent-done-${device}`);
      await page.click('#doneRecords'); await waitStep(page, 10); await page.waitForSelector('.pr-reg');
      assert.ok(await noOverflow(page), 'langkah 10');
      await shot(page, `parent-10-records-${device}`);
      assert.deepEqual(errors, []); assert.deepEqual(external, []);
      await ctx.close();
    });
  }

  await test('6 Dis: butang yang memanggil pelayan papar pemutar + bar muat dan dikunci sehingga jawapan tiba', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await page.goto(base + '/v3/daftar/?demo=1');
    await page.waitForFunction(() => window.GSV3_DEMO);
    await page.evaluate(() => {
      const orig = window.GSV3_DEMO.rpc;
      Object.defineProperty(window, 'GSV3_DEMO', { value: Object.freeze(Object.assign({}, window.GSV3_DEMO, { rpc: b => new Promise(res => setTimeout(() => res(orig(b)), 800)) })) });
    });
    const btn = page.locator('[data-demo-id]').first();
    await btn.waitFor(); await page.waitForSelector('[data-demo-id]:not([disabled])');
    await btn.click();
    await page.waitForSelector('html.gs-loading');
    const busy = await page.evaluate(() => { const b = document.querySelector('.gs-auto-busy, .is-busy'); return b ? { dis: b.disabled, aria: b.getAttribute('aria-busy') } : null; });
    assert.ok(busy, 'butang tidak ditanda sibuk');
    assert.equal(busy.dis, true);
    await page.waitForFunction(() => !document.documentElement.classList.contains('gs-loading'), null, { timeout: 8000 });
    assert.equal(await page.locator('.gs-spin').count(), 0);
    await ctx.close();
  });
  await test('Tiada endpoint & bukan demo: portal dikunci, tiada panggilan rangkaian; ?demo=1 tidak memuat Google', async () => {
    const { ctx, page, errors, external } = await openPage({ query: '', config: 'window.GSV3_PARENT_CONFIG=Object.freeze({env:"staging",endpoint:""});' });
    await page.waitForSelector('#configNote:not([hidden])');
    assert.match(await page.locator('#configNote').innerText(), /belum dibuka/);
    assert.equal(await page.locator('#demoIds').isVisible(), false);
    assert.deepEqual(external, []); assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('Endpoint bukan /exec Apps Script diabaikan (konfigurasi tercemar tidak menghantar data)', async () => {
    const { ctx, page, external } = await openPage({ query: '', config: 'window.GSV3_PARENT_CONFIG=Object.freeze({env:"staging",endpoint:"https://jahat.example/exec"});' });
    await page.waitForSelector('#configNote:not([hidden])');
    assert.deepEqual(external, []);
    await ctx.close();
  });

  await test('6 Dis animasi: Seterusnya dari kanan / Kembali dari kiri; salinan lama dibuang; medan bersyarat kekal nilai; tanda selesai pada rel', async () => {
    const { ctx, page, errors } = await openPage();
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch.pr-stagger');
    await page.click('.pr-batch:not([aria-disabled="true"])'); await waitStep(page, 3);
    assert.equal(await page.evaluate(() => document.querySelector('.pr-step[data-step="3"]').classList.contains('pr-in-fwd')), true);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.pr-ghost').length), 1, 'salinan langkah lama semasa peralihan');
    assert.equal(await page.evaluate(() => document.querySelector('.pr-ghost').inert && document.querySelector('.pr-ghost').getAttribute('aria-hidden')), 'true');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.pr-ghost [id], .pr-ghost [name], .pr-ghost [data-f]').length), 0);
    await page.waitForFunction(() => !document.querySelector('.pr-ghost'), null, { timeout: 2000 });
    assert.equal(await page.evaluate(() => document.querySelector('#rail li[data-rail="2"]').classList.contains('done') && /selesai/.test(document.querySelector('#rail li[data-rail="2"]').textContent)), true);
    // Ralat: fokus ke medan pertama
    await next(page); await page.waitForSelector('[data-err="guardian.fullName"]:not([hidden])');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'gName');
    await page.fill('#gName', 'Aminah binti Rekaan'); await pick(page, 'guardian.relationship', 'IBU'); await page.fill('#gPhone', '012-345 6789');
    await next(page); await waitStep(page, 4);
    await page.click('#backBtn'); await waitStep(page, 3);
    assert.equal(await page.evaluate(() => document.querySelector('.pr-step[data-step="3"]').classList.contains('pr-in-back')), true);
    assert.equal(await page.inputValue('#gName'), 'Aminah binti Rekaan');
    assert.equal(await page.evaluate(() => document.querySelector('input[name="guardian.relationship"][value="IBU"]').checked), true, 'radio asal kekal (salinan tidak mencuri pilihan)');
    await next(page); await waitStep(page, 4);
    await page.fill('#cName', 'Ahmad bin Rekaan'); await pick(page, 'child.gender', 'L'); await page.fill('#cDob', '2016-03-14'); await page.fill('#cSchool', 'SK Rekaan');
    await next(page); await waitStep(page, 5);
    await pick(page, 'health.allergyHas', 'YA'); await page.waitForSelector('#hAllergy', { state: 'visible' });
    await page.fill('#hAllergy', 'Kacang'); await pick(page, 'health.allergyHas', 'TIDAK');
    await page.waitForFunction(() => document.querySelector('[data-when="health.allergyHas=YA"]').hidden, null, { timeout: 2000 });
    await pick(page, 'health.allergyHas', 'YA'); await page.waitForSelector('#hAllergy', { state: 'visible' });
    assert.equal(await page.inputValue('#hAllergy'), 'Kacang');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  await test('Pergerakan dikurangkan: animasi dimatikan; papan kekunci boleh mencapai butang Seterusnya', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await page.goto(base + '/v3/daftar/?demo=1');
    await login(page, 'ibu'); await page.waitForSelector('.pr-batch');
    const dur = await page.evaluate(() => getComputedStyle(document.querySelector('.pr-batch')).transitionDuration);
    assert.ok(dur.split(',').every(d => parseFloat(d) <= 0.01), dur);
    await page.locator('.pr-batch:not([aria-disabled="true"])').focus(); await page.keyboard.press('Enter'); await waitStep(page, 3);
    assert.equal(await page.evaluate(() => document.querySelectorAll('.pr-ghost').length), 0, 'tiada salinan peralihan bila pergerakan dikurangkan');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.pr-step[data-step="3"]')).animationName), 'none');
    await ctx.close();
  });

  await browser.close(); server.close();
  console.log(`\n${count} lulus, ${failed} gagal`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
