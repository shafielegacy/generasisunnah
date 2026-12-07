'use strict';
// r6 — halaman /v3/checkin/ (Chromium). Pelayan dipalsukan melalui route; tiada rangkaian luar.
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
async function openPage(reply) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const sent = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const u = route.request().url();
    if (u.startsWith(base)) return route.continue();
    if (u.startsWith('https://script.google.com/')) {
      const body = JSON.parse(route.request().postData());
      sent.push(body);
      await new Promise(r => setTimeout(r, 150));
      return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify(reply(body, sent.length)) });
    }
    return route.abort();
  });
  await page.goto(base + '/v3/checkin/');
  return { ctx, page, sent, errors };
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();
  await test('Langkah 1–3 bernombor; check-in berjaya; ulang = sudah direkod', async () => {
    const ok = already => ({ ok: true, data: { name: 'Anak Rekaan', batchName: 'Batch 3', dayNo: 1, registrationNo: 'GS26-B03-D001', checkedInAt: '2026-12-26T08:05:00+08:00', already } });
    const { ctx, page, sent, errors } = await openPage((b, n) => ok(n > 1));
    assert.deepEqual(await page.locator('.ci-n').allInnerTexts(), ['1', '2', '3']);
    await page.fill('#ciNo', 'd001'); await page.fill('#ciPhone', '45a67');
    assert.equal(await page.inputValue('#ciPhone'), '4567');
    await page.click('#ciBtn');
    await page.waitForSelector('#ciBtn[aria-busy="true"] .ci-spin');
    await page.waitForSelector('.ci-out.ok');
    assert.match(await page.innerText('#ciOut'), /Check-in berjaya[\s\S]*Anak Rekaan[\s\S]*Hari 1[\s\S]*08:05/);
    assert.deepEqual(sent[0].action, 'v3.checkinSelf'); assert.deepEqual(sent[0].args, ['D001', '4567']);
    await page.fill('#ciPhone', '4567'); await page.click('#ciBtn');
    await page.waitForSelector('.ci-out.warn');
    assert.match(await page.innerText('#ciOut'), /sudah direkod/i);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'checkin-v3.png') });
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  await test('Ralat pelayan dipapar (merah) + pengesahan input sebelum hantar', async () => {
    const { ctx, page, sent } = await openPage(() => ({ ok: false, code: 'NOT_TODAY', error: 'Tiada program Generasi Sunnah hari ini.' }));
    await page.click('#ciBtn');
    assert.match(await page.innerText('#ciOut'), /No\. Daftar/);
    await page.fill('#ciNo', 'GS26-B03-D001'); await page.click('#ciBtn');
    assert.match(await page.innerText('#ciOut'), /4 digit/);
    assert.equal(sent.length, 0);
    await page.fill('#ciPhone', '1234'); await page.click('#ciBtn');
    await page.waitForSelector('.ci-out.err >> text=Tiada program');
    await ctx.close();
  });
  await browser.close(); server.close();
  console.log((failed ? 'FAILED: ' + failed + ' gagal, ' : '') + count + ' ujian UI check-in r6 lulus');
  if (failed) process.exitCode = 1;
})();
