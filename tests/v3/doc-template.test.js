'use strict';
// r5 — templat lama GS26: penjana PDF (latar JPEG + teks), simpan latar (ADMIN sahaja), pratonton, fallback HTML.
const assert = require('node:assert/strict');
const { loadV3, makeCtx, test, done, throwsCode } = require('./_load.js');
const g = loadV3();
// JPEG minimum sah untuk pengepala SOF0 (300×200, 3 komponen) — cukup untuk gsv3JpegInfo_.
const JPEG = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x04, 0x4A, 0x46, 0xFF, 0xC0, 0x00, 0x11, 0x08, 0x00, 0xC8, 0x01, 0x2C, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xFF, 0xD9];
const b64 = Buffer.from(JPEG.concat(new Array(200).fill(0))).toString('base64');
function assets() {
  const m = {};
  return { decode: s => [...Buffer.from(s, 'base64')], meta: k => m[k] ? m[k].meta : null,
    put: (k, s, info) => { m[k] = { s, meta: info }; return info; }, get: k => m[k] ? [...Buffer.from(m[k].s, 'base64')] : null };
}
const pdfBytes = (bytes, name) => ({ name, base64: Buffer.from(bytes).toString('base64') });

test('gsv3JpegInfo_ membaca saiz SOF; bukan JPEG -> null', () => {
  assert.equal(JSON.stringify(g.gsv3JpegInfo_(JPEG)), JSON.stringify({ h: 200, w: 300, comps: 3 }));
  assert.equal(g.gsv3JpegInfo_([0x89, 0x50, 0x4E, 0x47]), null);
});
test('PDF sah: pengepala, xref, imej DCTDecode, teks hex; nama panjang dikecilkan', () => {
  const spec = g.gsv3TplSpec_('SIJIL', g.gsv3TplSample_('SIJIL'), JPEG);
  const pdf = Buffer.from(g.gsv3PdfMake_(spec)).toString('latin1');
  assert.match(pdf, /^%PDF-1\.4/); assert.match(pdf, /\/Filter \/DCTDecode/); assert.match(pdf, /startxref\n\d+\n%%EOF\n$/);
  const xref = Number(/startxref\n(\d+)/.exec(pdf)[1]); assert.equal(pdf.slice(xref, xref + 4), 'xref');
  const name = Buffer.from('Muhammad Ali bin Abdullah', 'latin1').toString('hex');
  assert(pdf.includes('<' + name + '>'), 'nama peserta dalam PDF');
  const long = g.gsv3TplSpec_('SIJIL', Object.assign(g.gsv3TplSample_('SIJIL'), { participant: 'A'.repeat(90) }), JPEG);
  const p2 = Buffer.from(g.gsv3PdfMake_(long)).toString('latin1');
  const sizes = [...p2.matchAll(/\/F2 ([\d.]+) Tf/g)].map(m => Number(m[1]));
  assert(Math.min(...sizes) < 25.5, 'nama panjang dikecilkan');
});
test('Nilai templat: umur, jumlah dalam perkataan, Tunai untuk CASH DI TANGAN', () => {
  const v = g.gsv3TplValues_(g.gsv3TplSample_('RESIT'));
  assert.equal(v.Umur, '11'); assert.equal(v.Jumlah, 'RM50.00'); assert.equal(v.Jumlah_Perkataan, 'Ringgit Malaysia Lima Puluh Sahaja'); assert.equal(v.Kaedah, 'Tunai');
  assert.equal(g.gsv3AmountWords_(12550), 'Ringgit Malaysia Seratus Dua Puluh Lima Dan Lima Puluh Sen Sahaja');
  assert.equal(g.gsv3WordsMs_(1011), 'seribu sebelas');
});
test('docAssetSet: ADMIN sahaja; JPEG sah disimpan; pratonton guna latar', () => {
  const ctx = makeCtx(g); ctx.docAssets = assets(); ctx.pdfBytes = pdfBytes;
  throwsCode(() => g.gsv3SvcDocPreview_(ctx, 'SIJIL'), 'NOT_READY');
  throwsCode(() => g.gsv3SvcDocAssetSet_(ctx, 'SIJIL', Buffer.from('bukan gambar'.repeat(20)).toString('base64')), 'VALIDATION');
  throwsCode(() => g.gsv3SvcDocAssetSet_(ctx, 'LAIN', b64), 'VALIDATION');
  const r = g.gsv3SvcDocAssetSet_(ctx, 'SIJIL', b64);
  assert.equal(r.meta.w, 300);
  assert.equal(g.gsv3SvcDocAssetStatus_(ctx).SIJIL.w, 300); assert.equal(g.gsv3SvcDocAssetStatus_(ctx).RESIT, null);
  const p = g.gsv3SvcDocPreview_(ctx, 'SIJIL');
  assert.match(Buffer.from(p.base64, 'base64').toString('latin1'), /^%PDF/);
  const u = makeCtx(g, { actor: { email: 'u@contoh.test', role: 'URUSETIA', sub: '2' } }); u.docAssets = ctx.docAssets; u.pdfBytes = pdfBytes;
  throwsCode(() => g.gsv3SvcDocAssetSet_(u, 'SIJIL', b64), 'FORBIDDEN');
  throwsCode(() => g.gsv3SvcDocPreview_(u, 'SIJIL'), 'FORBIDDEN');
});
done('doc template (r5) tests');
