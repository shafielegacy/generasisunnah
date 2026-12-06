/**
 * Generasi Sunnah V3 — penjana PDF ringkas (r5, 6 Dis 2026).
 * Satu halaman: gambar latar JPEG (DCTDecode) + teks Helvetica/Arial (fon standard PDF, tiada fon dibenam).
 * Digunakan untuk templat lama GS26 (slip daftar, resit, eCert): latar PNG dari Slides + teks pada kedudukan asal.
 * JS tulen (tiada API Google) supaya boleh diuji luar talian dan dalam mod demo.
 */
/* Lebar aksara (1/1000 em) Arial/Helvetica, kod 32–126 kemudian 160–255 (WinAnsi = Latin-1). Sumber: metrik Liberation Sans. */
const GSV3_PDF_W = Object.freeze({
  R: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,537,333,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,549,611,556,556,556,556,500,556,500],
  B: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,552,400,549,333,333,333,576,556,333,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,549,611,611,611,611,611,556,611,556]
});
/** Teks -> kod WinAnsi (Latin-1). Aksara lain diganti dengan padanan ASCII atau '?'. */
function gsv3PdfCodes_(s) {
  const map = { 0x2018: 39, 0x2019: 39, 0x201C: 34, 0x201D: 34, 0x2013: 45, 0x2014: 45, 0x2026: 46, 0x00A0: 32 };
  const out = [];
  String(s === null || s === undefined ? '' : s).replace(/[\r\n\t\v]+/g, ' ').split('').forEach(function (ch) {
    const c = ch.charCodeAt(0);
    if ((c >= 32 && c <= 126) || (c >= 161 && c <= 255)) out.push(c);
    else if (map[c] !== undefined) out.push(map[c]);
    else out.push(63);
  });
  return out;
}
function gsv3PdfWidth_(codes, bold, size) {
  const t = bold ? GSV3_PDF_W.B : GSV3_PDF_W.R;
  let w = 0;
  codes.forEach(function (c) { w += c <= 126 ? t[c - 32] : t[c - 160 + 95]; });
  return w * size / 1000;
}
/** Saiz JPEG daripada penanda SOF. bytes = nombor 0–255. Pulang {w,h,comps} atau null. */
function gsv3JpegInfo_(bytes) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xFF) { i++; continue; }
    const m = bytes[i + 1];
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { h: (bytes[i + 5] << 8) | bytes[i + 6], w: (bytes[i + 7] << 8) | bytes[i + 8], comps: bytes[i + 9] };
    }
    i += 2 + len;
  }
  return null;
}
/**
 * spec = { w, h (pt), image: { bytes: number[] JPEG } | null,
 *          items: [{ lines: [string], x, y, w, h (pt, asal kiri-atas), size, bold, font: 'sans'|'serif', color: '#RRGGBB', align: 'L'|'C', dy, minSize }] }
 * Pulang tatasusunan bait (0–255).
 */
function gsv3PdfMake_(spec) {
  const H = spec.h, INSET = 7.2, f2 = function (n) { return (Math.round(n * 100) / 100).toString(); };
  const hex = function (codes) { return '<' + codes.map(function (c) { return (c < 16 ? '0' : '') + c.toString(16); }).join('') + '>'; };
  let cs = '';
  const img = spec.image && spec.image.bytes ? gsv3JpegInfo_(spec.image.bytes) : null;
  if (img) cs += 'q ' + f2(spec.w) + ' 0 0 ' + f2(H) + ' 0 0 cm /Im0 Do Q\n';
  (spec.items || []).forEach(function (it) {
    const lines = (it.lines || []).map(gsv3PdfCodes_);
    if (!lines.some(function (l) { return l.length; })) return;
    const avail = Math.max(10, it.w - 2 * INSET);
    let size = it.size;
    const widest = function (s) { return Math.max.apply(null, lines.map(function (l) { return gsv3PdfWidth_(l, it.bold, s); })); };
    const floor = it.minSize === undefined ? it.size * 0.55 : it.minSize;
    while (widest(size) > avail && size * 0.96 >= floor) size = size * 0.96;
    const lh = size * 1.15, n = lines.length;
    const col = /^#([0-9a-f]{6})$/i.exec(it.color || '#000000');
    const rgb = col ? [0, 2, 4].map(function (k) { return f2(parseInt(col[1].substr(k, 2), 16) / 255); }).join(' ') : '0 0 0';
    const font = it.font === 'serif' ? (it.bold ? '/F4' : '/F3') : (it.bold ? '/F2' : '/F1');
    lines.forEach(function (codes, k) {
      if (!codes.length) return;
      const tw = gsv3PdfWidth_(codes, it.bold, size);
      const x = it.align === 'C' ? it.x + (it.w - tw) / 2 : it.x + INSET;
      const cy = it.y + it.h / 2 + (it.dy || 0) + (k - (n - 1) / 2) * lh;
      const base = cy + 0.3465 * size;
      cs += 'BT ' + font + ' ' + f2(size) + ' Tf ' + rgb + ' rg ' + f2(x) + ' ' + f2(H - base) + ' Td ' + hex(codes) + ' Tj ET\n';
    });
  });
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  objs[3] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f2(spec.w) + ' ' + f2(H) + '] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R /F4 8 0 R >>' +
    (img ? ' /XObject << /Im0 9 0 R >>' : '') + ' >> >>';
  objs[4] = { dict: '<< /Length ' + cs.length + ' >>', data: null, text: cs };
  objs[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[6] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objs[7] = '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>';
  objs[8] = '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>';
  if (img) objs[9] = { dict: '<< /Type /XObject /Subtype /Image /Width ' + img.w + ' /Height ' + img.h + ' /ColorSpace ' + (img.comps === 1 ? '/DeviceGray' : img.comps === 4 ? '/DeviceCMYK' : '/DeviceRGB') +
    ' /BitsPerComponent 8 /Filter /DCTDecode /Length ' + spec.image.bytes.length + ' >>', data: spec.image.bytes };
  const out = [];
  const push = function (s) { for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 255); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offs = [];
  for (let n = 1; n < objs.length; n++) {
    if (!objs[n]) continue;
    offs[n] = out.length;
    const o = objs[n];
    if (typeof o === 'string') push(n + ' 0 obj\n' + o + '\nendobj\n');
    else {
      push(n + ' 0 obj\n' + o.dict + '\nstream\n');
      if (o.data) for (let i = 0; i < o.data.length; i++) out.push(o.data[i] & 255); else push(o.text);
      push('\nendstream\nendobj\n');
    }
  }
  const xref = out.length, count = objs.length;
  let x = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
  for (let n = 1; n < count; n++) x += offs[n] === undefined ? '0000000000 65535 f \n' : ('0000000000' + offs[n]).slice(-10) + ' 00000 n \n';
  push(x + 'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return out;
}
