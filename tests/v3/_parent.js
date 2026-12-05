'use strict';
// Pembantu ujian r3: slip tiruan (bait sebenar JPG/PNG/PDF minimum), borang ibu bapa sah, dunia ujian dengan batch dibuka.
// SEMUA data rekaan. Tiada data peserta/kesihatan/slip sebenar.
const { makeCtx } = require('./_load.js');

function slipBytes(kind, size) {
  size = size || 2048;
  let head, tail;
  if (kind === 'png') { head = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]; tail = [0, 0, 0, 0, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82]; }
  else if (kind === 'pdf') { head = Array.from(Buffer.from('%PDF-1.4\n')); tail = Array.from(Buffer.from('\n%%EOF\n')); }
  else { head = [0xFF, 0xD8, 0xFF, 0xE0]; tail = [0xFF, 0xD9]; }
  const mid = Array.from({ length: Math.max(0, size - head.length - tail.length) }, (_, i) => (i * 37 + 11) % 256);
  return Buffer.from(head.concat(mid, tail));
}
const MIME = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };
function slip(kind, size, salt) {
  const b = slipBytes(kind || 'jpg', size);
  if (salt) b[20] = salt % 256;
  return { mime: MIME[kind || 'jpg'], base64: b.toString('base64'), name: 'slip.' + (kind || 'jpg') };
}
/** Nombor -> huruf (nama orang tidak boleh mengandungi digit): 1 -> 'B', 27 -> 'BB'. */
const word = n => { let s = '', x = Math.abs(n); do { s = String.fromCharCode(65 + (x % 26)) + s; x = Math.floor(x / 26); } while (x > 0); return s.charAt(0) + s.slice(1).toLowerCase() + 'an'; };
function payload(batchId, n, over) {
  const p = {
    batchId,
    guardian: { fullName: 'Penjaga ' + word(n), relationship: 'IBU', phone: '012-345 ' + String(1000 + (n % 9000)) },
    child: { fullName: 'Anak ' + word(n) + ' Rekaan', gender: n % 2 ? 'L' : 'P', birthDate: '2016-0' + (1 + n % 9) + '-1' + (n % 10), school: 'SK Rekaan' },
    health: { allergyHas: 'TIDAK', allergyDetails: '', healthHas: 'TIDAK', healthDetails: '' },
    emergency: { fullName: 'Kecemasan Rekaan', relationship: 'Datuk', phone: '019-876 5432' },
    consent: { participation: true, media: 'YA' },
    payment: { payerName: 'Pemegang Akaun Rekaan', paidOn: '2027-01-10', reference: 'REF' + String(100000 + n) },
    slip: slip('jpg', 2048, n)
  };
  return deepMerge(p, over || {});
}
function deepMerge(a, b) {
  for (const k of Object.keys(b)) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepMerge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
const ADMIN = { email: 'admin@contoh.test', role: 'ADMIN', sub: '100000000000000000001' };
const parent = n => ({ email: 'penjaga' + n + '@contoh.test', role: 'PARENT', sub: String(200000000000000000000n + BigInt(n)) });

/** Satu stor + jam + kunci + storan slip dikongsi; pelakon berbeza setiap permintaan. */
function world(g, opts) {
  opts = opts || {};
  const admin = makeCtx(g, { actor: ADMIN, now: '2027-01-10T09:00', store: opts.store });
  admin.slips = opts.slips || g.gsv3MemorySlips_();
  admin.parent = { enabled: true, qaOnly: opts.qaOnly === undefined ? true : opts.qaOnly };
  const b0 = g.gsv3SvcCreateBatch_(admin, { name: opts.name || '[QA] Batch Ujian Ibu Bapa', programmeYear: 2027, programmeType: 'DAY_PROGRAMME',
    startAt: '2027-03-06T08:00', endAt: '2027-03-07T17:00', registrationOpensAt: '2027-01-15T09:00', registrationClosesAt: '2027-03-01T23:59',
    quota: opts.quota || 5, feeMyr: opts.fee || '100' }, 'req-world-' + Math.random().toString(36).slice(2, 12).padEnd(10, '0'));
  const b = g.gsv3SvcSetStatus_(admin, b0.batchId, 'OPEN', 1, b0.batchId);
  if (opts.portalOpen !== false) admin.store.setMeta('PARENT_REG_OPEN', '1'); // r3.1: suis admin (lalai TUTUP)
  admin.at(opts.at || '2027-01-20T10:00');
  const as = actor => Object.assign({}, admin, { actor });
  let k = 0;
  const key = () => 'idem-key-' + String(++k).padStart(10, '0') + Math.random().toString(36).slice(2, 6);
  const submit = (n, over, idem) => g.gsv3SvcRegSubmit_(as(parent(n)), payload(b.batchId, n, over), idem || key());
  return { admin, b, as, store: admin.store, lock: admin.lock, slips: admin.slips, submit, key };
}
module.exports = { word, slip, slipBytes, payload, world, parent, ADMIN, MIME };
