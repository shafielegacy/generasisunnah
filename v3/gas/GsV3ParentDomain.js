/**
 * Generasi Sunnah V3 — Domain pendaftaran ibu bapa + slip bayaran (r3, 5 Dis 2026).
 * Logik TULEN: tiada panggilan Google. Dikongsi oleh backend GAS, ujian Node dan portal ibu bapa (pengesahan
 * klien = pengesahan pelayan; pelayan tetap berautoriti).
 *
 * Keputusan owner yang dilaksanakan (docs/GS_V3_PENDAFTARAN_IBU_BAPA_PELAN_2026-11-29.md):
 *  - umur diganti tarikh lahir (umur dikira), alahan/kesihatan Ya/Tidak + butiran, kecemasan nama+hubungan+telefon,
 *    kebenaran penyertaan WAJIB, gambar/video Ya/Tidak berasingan, yuran ikut batch (sen), slip JPG/PNG/PDF <= 5 MB.
 *  - nombor kekal per batch: GS27-B03-D001 (daftar), R001 (resit), S001 (sijil). Tiada kitar semula.
 */
const GSV3_PARENT_LIMITS = Object.freeze({
  slipMaxBytes: 5 * 1024 * 1024,
  reservationTtlMs: 15 * 60 * 1000,
  rejectGraceMs: 48 * 3600 * 1000,
  numberMax: 999,
  reasonMin: 5, reasonMax: 300,
  detailsMax: 300,
  maxChildAgeYears: 25,
  paidOnMaxAgeDays: 120
});
const GSV3_GUARDIAN_RELATIONSHIPS = Object.freeze({ IBU: 'Ibu', BAPA: 'Bapa', PENJAGA: 'Penjaga' });
const GSV3_REG_STATUS_LABELS = Object.freeze({
  PENDING_PAYMENT: 'Menunggu pengesahan bayaran', PAYMENT_REJECTED: 'Bayaran ditolak', CONFIRMED: 'Disahkan', CANCELLED: 'Dibatalkan'
});
/** Jenis slip dibenarkan: MIME -> sambungan + tandatangan fail (bait ajaib). Sambungan TIDAK diambil daripada pengguna. */
const GSV3_SLIP_TYPES = Object.freeze({
  'image/jpeg': { ext: 'jpg', head: [0xFF, 0xD8, 0xFF] },
  'image/png': { ext: 'png', head: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] },
  'application/pdf': { ext: 'pdf', head: [0x25, 0x50, 0x44, 0x46, 0x2D] } // %PDF-
});

/* ----------------------------- Telefon / tarikh ----------------------------- */
/** Telefon bimbit Malaysia -> E.164 (+601...). Pulangkan null jika tidak sah. */
function gsv3PhoneE164_(value) {
  if (typeof value !== 'string') return null;
  const p = value.replace(/[\s()-]/g, '');
  if (!/^(\+?60|0)1\d{8,9}$/.test(p)) return null;
  return '+60' + p.replace(/^(\+?60|0)/, '');
}
function gsv3ValidDate_(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return gsv3ParseMyt_(s + 'T00:00') !== null;
}
/** Umur penuh (tahun) pada tarikh rujukan (YYYY-MM-DD). */
function gsv3AgeOn_(birthDate, onDate) {
  const b = birthDate.split('-').map(Number), d = onDate.split('-').map(Number);
  let age = d[0] - b[0];
  if (d[1] < b[1] || (d[1] === b[1] && d[2] < b[2])) age--;
  return age;
}

/* ----------------------------- Nombor kekal ----------------------------- */
/** GS2027-B03 + 'D' + 1 -> GS27-B03-D001. Tiada kedudukan baris terlibat. */
function gsv3PermanentNo_(batchId, kind, seq) {
  const m = /^GS(\d{4})-B(\d{2,3})$/.exec(String(batchId));
  if (!m || ['D', 'R', 'S'].indexOf(kind) < 0 || !Number.isInteger(seq) || seq < 1 || seq > GSV3_PARENT_LIMITS.numberMax)
    throw GsV3Error('INTEGRITY', 'Nombor kekal tidak dapat dijana.');
  return 'GS' + m[1].slice(2) + '-B' + m[2] + '-' + kind + gsv3Pad_(seq, 3);
}

/* ----------------------------- Rujukan transaksi ----------------------------- */
/** Kunci perbandingan pendua: huruf besar + alfanumerik sahaja ("ab 12-3" == "AB123"). */
function gsv3RefKey_(ref) { return String(ref || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

/* ----------------------------- Base64 + tandatangan fail ----------------------------- */
const GSV3_B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Nyahkod base64 (standard) kepada tatasusunan bait. Untuk kepala/ekor fail sahaja (bebas platform). */
function gsv3B64Bytes_(s) {
  const out = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (c === '=') break;
    const v = GSV3_B64.indexOf(c);
    if (v < 0) return null;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}
function gsv3B64DecodedLength_(b64) {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return b64.length / 4 * 3 - pad;
}
function gsv3IndexOfBytes_(hay, needle) {
  outer: for (let i = 0; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}
/**
 * Semak slip TANPA mempercayai pelayar: base64 ketat, saiz sebenar <= 5 MB, MIME dalam senarai putih,
 * bait ajaib sepadan dengan MIME yang diisytiharkan, dan penanda hujung fail wujud (fail terpotong/palsu ditolak).
 * Pulangkan {mime, ext, bytes} atau baling VALIDATION dengan medan 'slip'.
 */
function gsv3InspectSlip_(slip) {
  const bad = function (msg) { return GsV3Error('VALIDATION', msg, { slip: msg }); };
  if (!slip || typeof slip !== 'object' || Array.isArray(slip)) throw bad('Sila muat naik slip bayaran.');
  const type = Object.prototype.hasOwnProperty.call(GSV3_SLIP_TYPES, slip.mime) ? GSV3_SLIP_TYPES[slip.mime] : null;
  if (!type) throw bad('Jenis fail tidak dibenarkan. Gunakan JPG, PNG atau PDF.');
  const b64 = slip.base64;
  if (typeof b64 !== 'string' || b64.length < 16 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw bad('Fail slip rosak (base64 tidak sah).');
  const size = gsv3B64DecodedLength_(b64);
  if (size > GSV3_PARENT_LIMITS.slipMaxBytes) throw bad('Saiz slip melebihi 5 MB.');
  if (size < 64) throw bad('Fail slip terlalu kecil atau kosong.');
  const head = gsv3B64Bytes_(b64.slice(0, 16));
  if (!head || type.head.some(function (x, i) { return head[i] !== x; })) throw bad('Kandungan fail tidak sepadan dengan jenisnya (' + type.ext.toUpperCase() + ').');
  // Ekor: 1368 aksara base64 (~1 KB) terakhir, dijajar pada 4 aksara.
  const tailStart = Math.max(0, b64.length - 1368);
  const tail = gsv3B64Bytes_(b64.slice(tailStart - (tailStart % 4)));
  if (!tail) throw bad('Fail slip rosak (base64 tidak sah).');
  const has = function (arr) { return gsv3IndexOfBytes_(tail, arr) >= 0; };
  if (slip.mime === 'image/jpeg' && !has([0xFF, 0xD9])) throw bad('Fail JPG tidak lengkap atau rosak.');
  if (slip.mime === 'image/png' && !has([0x49, 0x45, 0x4E, 0x44])) throw bad('Fail PNG tidak lengkap atau rosak.');
  if (slip.mime === 'application/pdf' && !has([0x25, 0x25, 0x45, 0x4F, 0x46])) throw bad('Fail PDF tidak lengkap atau rosak.');
  return { mime: slip.mime, ext: type.ext, bytes: size };
}

/* ----------------------------- Borang ibu bapa ----------------------------- */
function gsv3YesNo_(v) { return v === 'YA' || v === 'TIDAK' ? v : null; }
const GSV3_PARENT_KEYS = Object.freeze({
  top: ['batchId', 'holdKey', 'guardian', 'child', 'health', 'emergency', 'consent', 'payment', 'slip'],
  guardian: ['fullName', 'relationship', 'phone'],
  child: ['participantId', 'fullName', 'gender', 'birthDate', 'school'],
  health: ['allergyHas', 'allergyDetails', 'healthHas', 'healthDetails'],
  emergency: ['fullName', 'relationship', 'phone'],
  consent: ['participation', 'media'],
  payment: ['payerName', 'paidOn', 'reference'],
  slip: ['mime', 'base64', 'name']
});
function gsv3StrictObj_(o, keys, errors, field) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) { errors[field] = 'Bahagian ini wajib diisi.'; return {}; }
  Object.keys(o).forEach(function (k) { if (keys.indexOf(k) < 0) errors[field + '.' + k] = 'Medan tidak dibenarkan.'; });
  return o;
}
/** Teks nama orang: huruf (termasuk aksen), ruang dan . ' @ / - sahaja. */
function gsv3PersonName_(v, min, max) {
  const s = gsv3CleanText_(v, max);
  if (s === null || s.length < min || !/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'@/-]*$/.test(s)) return null;
  return s;
}

/** Bahagian pembayaran (dikongsi oleh hantar & muat naik semula). */
function gsv3ValidatePaymentPart_(pay, nowMs, errors) {
  const v = {};
  const payerName = gsv3PersonName_(pay.payerName, 3, 100);
  if (payerName === null) errors['payment.payerName'] = 'Nama pemegang akaun 3–100 huruf.'; else v.payerName = payerName;
  const today = gsv3MytDate_(nowMs);
  if (!gsv3ValidDate_(pay.paidOn) || pay.paidOn > today) errors['payment.paidOn'] = 'Tarikh bayaran tidak sah (tidak boleh selepas hari ini).';
  else if (gsv3ParseMyt_(pay.paidOn + 'T00:00') < nowMs - GSV3_PARENT_LIMITS.paidOnMaxAgeDays * 86400000) errors['payment.paidOn'] = 'Tarikh bayaran terlalu lama.';
  else v.paidOn = pay.paidOn;
  const ref = gsv3CleanText_(pay.reference, 40);
  if (ref === null || !/^[A-Za-z0-9][A-Za-z0-9 ./_-]{3,39}$/.test(ref) || gsv3RefKey_(ref).length < 4) errors['payment.reference'] = 'No. rujukan transaksi 4–40 aksara (huruf/nombor).';
  else { v.reference = ref; v.referenceKey = gsv3RefKey_(ref); }
  return v;
}

/**
 * Sahkan borang pendaftaran ibu bapa (langkah 3–8). batch = rekod batch (untuk umur pada tarikh mula).
 * Pulangkan {value, errors}. Slip disemak berasingan oleh gsv3InspectSlip_.
 */
function gsv3ValidateParentRegistration_(input, batch, nowMs) {
  const errors = {}, v = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { value: null, errors: { _: 'Borang tidak sah.' } };
  Object.keys(input).forEach(function (k) { if (GSV3_PARENT_KEYS.top.indexOf(k) < 0) errors[k] = 'Medan tidak dibenarkan.'; });
  const g = gsv3StrictObj_(input.guardian, GSV3_PARENT_KEYS.guardian, errors, 'guardian');
  const c = gsv3StrictObj_(input.child, GSV3_PARENT_KEYS.child, errors, 'child');
  const h = gsv3StrictObj_(input.health, GSV3_PARENT_KEYS.health, errors, 'health');
  const e = gsv3StrictObj_(input.emergency, GSV3_PARENT_KEYS.emergency, errors, 'emergency');
  const cs = gsv3StrictObj_(input.consent, GSV3_PARENT_KEYS.consent, errors, 'consent');
  const pay = gsv3StrictObj_(input.payment, GSV3_PARENT_KEYS.payment, errors, 'payment');
  if (input.slip !== undefined) gsv3StrictObj_(input.slip, GSV3_PARENT_KEYS.slip, errors, 'slip');

  // 3. Penjaga
  const gName = gsv3PersonName_(g.fullName, 3, 100);
  if (gName === null) errors['guardian.fullName'] = 'Nama penjaga 3–100 huruf.'; else v.guardianName = gName;
  if (!Object.prototype.hasOwnProperty.call(GSV3_GUARDIAN_RELATIONSHIPS, g.relationship)) errors['guardian.relationship'] = 'Pilih hubungan dengan peserta.';
  else v.guardianRelationship = g.relationship;
  const gPhone = gsv3PhoneE164_(g.phone);
  if (!gPhone) errors['guardian.phone'] = 'No. WhatsApp Malaysia tidak sah (cth. 012-345 6789).'; else v.guardianPhone = gPhone;

  // 4. Anak
  if (c.participantId !== undefined && c.participantId !== '' && c.participantId !== null) {
    if (typeof c.participantId !== 'string' || !/^PRT-[A-Za-z0-9-]{4,40}$/.test(c.participantId)) errors['child.participantId'] = 'Rekod anak tidak sah.';
    else v.participantId = c.participantId;
  }
  const cName = gsv3PersonName_(c.fullName, 3, 100);
  if (cName === null) errors['child.fullName'] = 'Nama penuh peserta 3–100 huruf.'; else v.childName = cName;
  if (['L', 'P'].indexOf(c.gender) < 0) errors['child.gender'] = 'Pilih jantina.'; else v.gender = c.gender;
  const today = gsv3MytDate_(nowMs);
  if (!gsv3ValidDate_(c.birthDate) || c.birthDate >= today) errors['child.birthDate'] = 'Tarikh lahir tidak sah.';
  else if (gsv3AgeOn_(c.birthDate, today) > GSV3_PARENT_LIMITS.maxChildAgeYears) errors['child.birthDate'] = 'Semak semula tahun lahir.';
  else {
    v.birthDate = c.birthDate;
    const ref = batch && batch.startAt ? String(batch.startAt).slice(0, 10) : today;
    v.ageAtProgramme = gsv3AgeOn_(c.birthDate, ref);
  }
  const school = gsv3CleanText_(c.school, 120);
  if (school === null || school.length < 2) errors['child.school'] = 'Nama sekolah 2–120 aksara.'; else v.school = school;

  // 5. Kesihatan & alahan: Ya/Tidak dahulu; butiran WAJIB jika Ya, dan dikosongkan jika Tidak.
  [['allergy', 'Alahan'], ['health', 'Masalah kesihatan']].forEach(function (pair) {
    const has = gsv3YesNo_(h[pair[0] + 'Has']);
    if (!has) { errors['health.' + pair[0] + 'Has'] = 'Pilih Ya atau Tidak.'; return; }
    v[pair[0] + 'Has'] = has;
    if (has === 'YA') {
      const d = gsv3CleanMultiline_(h[pair[0] + 'Details'], GSV3_PARENT_LIMITS.detailsMax);
      if (d === null || d.length < 3) errors['health.' + pair[0] + 'Details'] = pair[1] + ': nyatakan butiran (3–300 aksara).';
      else v[pair[0] + 'Details'] = d;
    } else v[pair[0] + 'Details'] = '';
  });

  // 6. Hubungan kecemasan
  const eName = gsv3PersonName_(e.fullName, 3, 100);
  if (eName === null) errors['emergency.fullName'] = 'Nama hubungan kecemasan 3–100 huruf.'; else v.emergencyName = eName;
  const eRel = gsv3CleanText_(e.relationship, 40);
  if (eRel === null || eRel.length < 2 || !/^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ ./-]*$/.test(eRel)) errors['emergency.relationship'] = 'Hubungan 2–40 huruf (cth. Datuk, Ibu saudara).';
  else v.emergencyRelationship = eRel;
  const ePhone = gsv3PhoneE164_(e.phone);
  if (!ePhone) errors['emergency.phone'] = 'No. telefon kecemasan Malaysia tidak sah.'; else v.emergencyPhone = ePhone;

  // 7. Kebenaran
  if (cs.participation !== true) errors['consent.participation'] = 'Kebenaran penyertaan wajib ditanda untuk mendaftar.';
  else v.consentParticipation = true;
  const media = gsv3YesNo_(cs.media);
  if (!media) errors['consent.media'] = 'Pilih Ya atau Tidak untuk gambar/video.'; else v.consentMedia = media;

  // 8. Bayaran
  Object.assign(v, gsv3ValidatePaymentPart_(pay, nowMs, errors));
  return { value: v, errors: errors };
}

/** Kanonik JSON (kunci disusun) untuk hash permintaan idempotensi. */
function gsv3Canonical_(x) {
  if (x === null || typeof x !== 'object') return JSON.stringify(x === undefined ? null : x);
  if (Array.isArray(x)) return '[' + x.map(gsv3Canonical_).join(',') + ']';
  return '{' + Object.keys(x).sort().map(function (k) { return JSON.stringify(k) + ':' + gsv3Canonical_(x[k]); }).join(',') + '}';
}
