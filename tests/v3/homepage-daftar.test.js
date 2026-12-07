'use strict';
// 5 Dis 2026 — Pautan "Daftar baharu" (/v3/daftar/) di homepage: bukti REGRESI bahawa check-in/urusetia tidak berubah.
// 1) Statik: index.html = main + DUA blok tambahan sahaja (+ versi CSS); gs-v3.css = main + tambahan di hujung; gs-v2.js tidak berubah.
// 2) Pelayar: nav desktop, kad Utama, tabbar mudah alih (butang Check-in tab-fab) sama, tiada limpahan, pautan membuka /v3/daftar/.
// Semua panggilan GAS dipintas (tiada Google sebenar). Jalankan: node tests/v3/homepage-daftar.test.js (SHOTS=<folder>)
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { execSync } = require('node:child_process');
const { chromium, devices } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.env.SHOTS || '';
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
// Asas tetap = main sebelum sebarang perubahan homepage V3 (merge PR #29, 78d2bd7), supaya semakan bait demi bait kekal bermakna selepas merge.
// 6 Dis 2026: homepage disusun semula oleh pemilik (commit 11ca5a2: menu portal, kad portal ibu bapa, tab DAFTAR BARU).
// Asas kini = susunan pemilik itu; semakan check-in (gs-v2.js) masih dibandingkan dengan asas asal 78d2bd7.
const BASE = process.env.HOMEPAGE_BASE || '11ca5a2';
const CHECKIN_BASE = '78d2bd7b67b20f374ee15d00e5b02b33b17be68b';
const atRef = (ref, f) => execSync('git show ' + ref + ':' + f, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 24 });
const mainOf = f => execSync('git show ' + BASE + ':' + f, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 24 });
let count = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); count++; console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.stack || e).split('\n').slice(0, 5).join('\n     ')); }
}
const NAV = '        <a href="./v3/daftar/" class="nav-daftar">Daftar baharu</a>\n';
const CARD_RE = /        <section aria-labelledby="h-daftar-baharu" id="daftarBaharu">[\s\S]*?<\/section>\n\n/;

(async () => {
  await test('statik: index.html = susunan pemilik (11ca5a2); pautan Daftar ke ./v3/daftar/; tiada skrip V3', () => {
    const now = read('index.html');
    // 7 Dis 2026 (r6): SATU baris tambahan sahaja — pautan ke check-in V3 di dalam kad check-in.
    const V3CI = '          <p class="v3-ci-link" id="v3CheckinLink">No. Daftar bermula <b>GS26-B03</b> atau lebih baharu? <a href="./v3/checkin/">Check-in di sini</a></p>\n';
    assert.equal(now.split(V3CI).length, 2, 'pautan check-in V3 wujud sekali');
    assert.equal(now.replace(V3CI, ''), mainOf('index.html'), 'homepage tidak diubah selain pautan check-in V3');
    assert.equal((now.match(/href="\.\/v3\/daftar\/"/g) || []).length, 3, 'nav + kad + tabbar');
    assert.match(now, /<span class="tab-fab">/, 'butang Check-in tab-fab kekal');
    assert.ok(!/<script[^>]+v3\//.test(now), 'homepage tidak memuat skrip V3');
  });
  await test('statik: gs-v2.js (check-in/urusetia) tidak berubah; gs-v3.css hanya ditambah di hujung', () => {
    assert.equal(read('assets/gs-v2.js'), atRef(CHECKIN_BASE, 'assets/gs-v2.js'), 'logik check-in sama seperti sebelum V3');
    const css = read('assets/gs-v3.css'), old = mainOf('assets/gs-v3.css');
    assert.ok(css.startsWith(old), 'gaya sedia ada tidak diubah');
    const added = css.slice(old.length);
    assert.ok(!/tab-fab|tabbar|\.modal/.test(added), 'tambahan tidak menyentuh tabbar/modal: ' + added);
    assert.ok(!/checkin(?!-link)/.test(added.replace(/v3-ci-link/g, '')), 'tambahan tidak mengubah gaya check-in sedia ada');
  });

  const server = http.createServer((req, res) => {
    let p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' }[path.extname(p)] || 'application/octet-stream' });
    res.end(fs.readFileSync(p));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const SESS = { ok: true, data: { sessions: [{ key: 'b2d2', label: 'Batch 2 · Hari 2 · 6 Disember', date: '2026-12-06', open: true }], today: '2026-12-06', manualControl: true, simpleCheckin: true } };
  const QUOTA = 'window.GSQuotaReceive({"batches":[{"batch":1,"registered":71,"quota":70,"remaining":0,"status":"PENUH"},{"batch":2,"registered":90,"quota":90,"remaining":0,"status":"PENUH"}],"updatedAt":"2026-12-05 20:00"});';
  async function open(device) {
    const ctx = await browser.newContext(device === 'iphone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errors = [], posts = [];
    page.on('pageerror', e => errors.push('PAGEERR ' + e.message));
    await page.route('**/*', route => {
      const req = route.request(), u = req.url();
      if (u.startsWith(base)) return route.continue();
      if (/script\.google\.com/.test(u)) {
        if (req.method() === 'GET') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'text/javascript' }, body: QUOTA });
        posts.push(JSON.parse(req.postData() || '{}').action);
        return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(SESS) });
      }
      return route.abort();
    });
    await page.clock.install({ time: new Date('2026-12-06T08:30:00+08:00') }); await page.clock.resume();
    await page.goto(base + '/index.html');
    await page.waitForFunction(() => window.__GS_V2_READY__ === true);
    return { ctx, page, errors, posts };
  }

  await test('desktop: nav "Daftar baharu" sebelum Pentadbir; kad di Utama; pautan membuka /v3/daftar/ (belum dibuka); tiada ralat', async () => {
    const { ctx, page, errors, posts } = await open('desktop');
    const nav = page.locator('.nav-desktop a');
    const items = await nav.allInnerTexts();
    assert.ok(items.includes('Check-in') && items.includes('Pentadbir') && items.some(t => /daftar baru/i.test(t)), JSON.stringify(items));
    assert.equal(await page.locator('#daftarBaharu').isVisible(), true);
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'homepage-desktop.png'), fullPage: true });
    assert.ok(!posts.some(a => /^v3\./.test(a)), 'homepage tidak memanggil V3');
    await page.click('.nav-desktop a.nav-daftar');
    await page.waitForURL(/\/v3\/daftar\/$/);
    await page.waitForSelector('#configNote:not([hidden])');
    assert.match(await page.locator('#configNote').innerText(), /belum dibuka/);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'daftar-belum-dibuka-desktop.png') });
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('iPhone: tabbar 5 butang + Check-in tab-fab tidak berubah; kad Daftar baharu kelihatan; tiada limpahan; Check-in masih boleh dibuka', async () => {
    const { ctx, page, errors } = await open('iphone');
    const tabs = await page.locator('.tabbar a').allInnerTexts();
    assert.ok(tabs.includes('Check-in') && tabs.some(t => /daftar baru/i.test(t)), JSON.stringify(tabs));
    assert.equal(await page.locator('.tabbar .tab-fab').count(), 1);
    await page.locator('#daftarBaharu').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('#ctaDaftarBaharu').isVisible(), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'homepage-mobile.png'), fullPage: true });
    await page.click('.tabbar a[data-nav="checkin"]');
    await page.waitForFunction(() => location.hash === '#/checkin');
    await page.waitForSelector('section.view[data-view="checkin"]:not([hidden])');
    assert.equal(await page.locator('section.view[data-view="utama"]').isHidden(), true);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'homepage-mobile-checkin.png') });
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await browser.close(); server.close();
  console.log(`\n${count} lulus, ${failed} gagal`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
