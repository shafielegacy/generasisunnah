/**
 * Generasi Sunnah V3 — Logik domain tulen (tiada panggilan Google).
 * Dikongsi oleh backend GAS staging, ujian Node luar talian dan mod demo pelayar.
 * Semua masa: Asia/Kuala_Lumpur (UTC+08:00 tetap, tiada DST).
 */
const GSV3_MYT_OFFSET_MS = 8 * 3600 * 1000;
const GSV3_LIMITS = Object.freeze({
  nameMin: 3, nameMax: 80, descriptionMax: 1000, venueMax: 120, notesMax: 500,
  yearMin: 2026, yearMax: 2100,
  quotaMin: 1, quotaMax: 999, // r3: nombor 3 digit (D/R/S001–999) per batch
  feeMaxSen: 1000000, // RM10,000.00
  maxProgrammeDays: 14,
  reservationTtlMs: 15 * 60 * 1000
});
const GSV3_TYPE_LABELS = Object.freeze({ DAY_PROGRAMME: 'Program Harian', OVERNIGHT_CAMP: 'Kem Bermalam' });
const GSV3_STATUS_LABELS = Object.freeze({ DRAFT: 'Draf', OPEN: 'Dibuka', CLOSED: 'Ditutup', COMPLETED: 'Selesai', ARCHIVED: 'Arkib' });

/** Peralihan status yang dibenarkan. Status lain ditolak. */
const GSV3_TRANSITIONS = Object.freeze({
  DRAFT: ['OPEN', 'ARCHIVED'],
  OPEN: ['CLOSED'],
  CLOSED: ['OPEN', 'COMPLETED'],
  COMPLETED: ['ARCHIVED'],
  ARCHIVED: []
});

/** Kebenaran berasaskan peranan. Disemak di pelayan untuk SETIAP permintaan. */
const GSV3_PERMISSIONS = Object.freeze({
  'batch.list': ['ADMIN', 'URUSETIA'],
  'batch.read': ['ADMIN', 'URUSETIA'],
  'batch.create': ['ADMIN'],
  'batch.update': ['ADMIN'],
  'batch.status': ['ADMIN'],
  'batch.delete': ['ADMIN'],
  'audit.read': ['ADMIN'],
  'qa.probe': ['ADMIN'],
  'access.manage': ['ADMIN'],
  'registration.listBatch': ['ADMIN', 'URUSETIA'],
  'registration.submit': ['PARENT'],
  'registration.mine': ['PARENT'],
  // r3: Payment Administration — ADMIN sahaja (keputusan pelan: "siapa sahkan bayaran = Admin sahaja").
  'payment.list': ['ADMIN'],
  'payment.read': ['ADMIN'],
  'payment.slip': ['ADMIN'],
  'payment.decide': ['ADMIN'],
  'ops.recover': ['ADMIN'],
  // r3.1: suis global Buka/Tutup pendaftaran ibu bapa (Pentadbir).
  'portal.toggle': ['ADMIN'],
  // r4: tab DAFTAR V3 (AJK), dokumen PDF, sijil.
  'daftar.sync': ['ADMIN'],
  'doc.read': ['ADMIN', 'URUSETIA'],
  'cert.issue': ['ADMIN'],
  'reg.assist': ['ADMIN', 'URUSETIA'],
  // r5: latar templat dokumen lama GS26 (slip/resit/eCert).
  'doc.template': ['ADMIN'],
  // r6: kehadiran V3 (kaunter urusetia). Rekod hari lepas = ADMIN sahaja (disemak dalam servis).
  'attendance.read': ['ADMIN', 'URUSETIA'],
  'attendance.mark': ['ADMIN', 'URUSETIA'],
  // r7: hantar sijil ke e-mel penjaga (perlu GSV3_CERT_EMAIL=on + skop script.send_mail).
  'cert.mail': ['ADMIN']
});

/** Ralat domain dengan kod mesin + mesej BM + ralat medan pilihan. */
function GsV3Error(code, message, fields) {
  const e = new Error(message);
  e.name = 'GsV3Error';
  e.gsv3Code = code;
  if (fields) e.gsv3Fields = fields;
  return e;
}
function gsv3IsError_(e) { return !!(e && e.name === 'GsV3Error' && e.gsv3Code); }

function gsv3Can_(role, action) {
  const allowed = GSV3_PERMISSIONS[action];
  return !!allowed && allowed.indexOf(role) >= 0;
}
function gsv3Require_(actor, action) {
  if (!actor || !actor.role) throw GsV3Error('AUTH', 'Sila log masuk.');
  if (!gsv3Can_(actor.role, action)) throw GsV3Error('FORBIDDEN', 'Akaun anda tidak dibenarkan melakukan tindakan ini.');
}

/* ----------------------------- Masa MYT ----------------------------- */
function gsv3Pad_(n, w) { let s = String(n); while (s.length < (w || 2)) s = '0' + s; return s; }
/**
 * Terima 'YYYY-MM-DDTHH:mm', 'YYYY-MM-DDTHH:mm:ss', pilihan '+08:00'. Offset lain ditolak
 * supaya tiada kekeliruan zon waktu. Pulangkan epoch ms atau null jika tidak sah.
 */
function gsv3ParseMyt_(value) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(\+08:00)?$/.exec(value.trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3], h = +m[4], mi = +m[5], s = m[6] ? +m[6] : 0;
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59) return null;
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (d > dim) return null;
  return Date.UTC(y, mo - 1, d, h, mi, s) - GSV3_MYT_OFFSET_MS;
}
function gsv3FormatMyt_(ms) {
  const t = new Date(ms + GSV3_MYT_OFFSET_MS);
  return t.getUTCFullYear() + '-' + gsv3Pad_(t.getUTCMonth() + 1) + '-' + gsv3Pad_(t.getUTCDate()) + 'T' +
    gsv3Pad_(t.getUTCHours()) + ':' + gsv3Pad_(t.getUTCMinutes()) + ':' + gsv3Pad_(t.getUTCSeconds()) + '+08:00';
}
function gsv3MytDate_(ms) { return gsv3FormatMyt_(ms).slice(0, 10); }
function gsv3MytYear_(ms) { return Number(gsv3FormatMyt_(ms).slice(0, 4)); }

/* ----------------------------- Wang MYR ----------------------------- */
/** 'RM 150', '150', '150.5', '150.50', 150 -> 15000 sen. Pulangkan null jika tidak sah. */
function gsv3ParseFeeSen_(value) {
  let s;
  if (typeof value === 'number') {
    if (!isFinite(value) || value < 0) return null;
    s = String(value);
    if (/e/i.test(s)) return null;
  } else if (typeof value === 'string') {
    s = value.trim().replace(/^RM\s*/i, '').replace(/,/g, '');
  } else return null;
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const sen = Number(m[1]) * 100 + Number(((m[2] || '') + '00').slice(0, 2));
  if (!Number.isSafeInteger(sen) || sen > GSV3_LIMITS.feeMaxSen) return null;
  return sen;
}
function gsv3FormatSen_(sen) {
  if (sen === null || sen === undefined || sen === '') return '—';
  const n = Number(sen);
  return 'RM' + Math.floor(n / 100).toLocaleString('en-US') + '.' + gsv3Pad_(n % 100);
}

/* ----------------------------- Teks ----------------------------- */
function gsv3CleanText_(value, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) return null;
  const s = value.replace(/\s+/g, ' ').trim();
  return s.length > max ? null : s;
}
/** Teks berbilang baris: CRLF -> LF, ruang hujung dibuang, maksimum 3 baris kosong berturut. */
function gsv3CleanMultiline_(value, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const t = value.replace(/\r\n?/g, '\n');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(t)) return null;
  const s = t.split('\n').map(function (l) { return l.replace(/[ \t]+/g, ' ').trim(); }).join('\n').replace(/\n{4,}/g, '\n\n\n').trim();
  return s.length > max ? null : s;
}
/** Kunci nama untuk pengesanan pendua: huruf besar, tanpa tanda baca, ruang tunggal. */
function gsv3NameKey_(name) {
  return String(name || '').toUpperCase().replace(/\bBINTI\b/g, 'BT').replace(/\bBIN\b/g, 'B')
    .replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/* ----------------------------- Batch ----------------------------- */
const GSV3_BATCH_EDITABLE = Object.freeze(['name', 'description', 'programmeYear', 'programmeType', 'startAt', 'endAt',
  'registrationOpensAt', 'registrationClosesAt', 'quota', 'feeMyr', 'venue', 'notes']);

/**
 * Sahkan input batch penuh. Pulangkan {value, errors}. errors kosong = sah.
 * opts.now (ms) diperlukan apabila opts.requireFuture = true (cipta baharu).
 */
function gsv3ValidateBatchInput_(input, opts) {
  opts = opts || {};
  const errors = {};
  const v = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { value: null, errors: { _: 'Data batch tidak sah.' } };
  Object.keys(input).forEach(function (k) {
    if (GSV3_BATCH_EDITABLE.indexOf(k) < 0) errors[k] = 'Medan tidak dibenarkan.';
  });

  const name = gsv3CleanText_(input.name, GSV3_LIMITS.nameMax);
  if (name === null || name.length < GSV3_LIMITS.nameMin) errors.name = name === '' ? 'Nama batch wajib diisi.' : 'Nama batch 3–80 aksara.';
  else v.name = name;

  // Penerangan awam batch: boleh multi-baris (baris baharu dikekalkan), tiada aksara kawalan lain.
  const description = gsv3CleanMultiline_(input.description, GSV3_LIMITS.descriptionMax);
  if (description === null) errors.description = 'Penerangan maksimum 1000 aksara (tanpa aksara kawalan).';
  else v.description = description;

  const year = Number(input.programmeYear);
  if (!Number.isInteger(year) || year < GSV3_LIMITS.yearMin || year > GSV3_LIMITS.yearMax || String(input.programmeYear).trim() !== String(year))
    errors.programmeYear = 'Tahun program tidak sah (2026–2100).';
  else v.programmeYear = year;

  if (GSV3_ENUMS.programmeType.indexOf(input.programmeType) < 0) errors.programmeType = 'Pilih Program Harian atau Kem Bermalam.';
  else v.programmeType = input.programmeType;

  const t = {};
  [['startAt', 'Tarikh/masa mula'], ['endAt', 'Tarikh/masa tamat'], ['registrationOpensAt', 'Pendaftaran dibuka'],
    ['registrationClosesAt', 'Pendaftaran ditutup']].forEach(function (f) {
    const ms = gsv3ParseMyt_(input[f[0]]);
    if (ms === null) errors[f[0]] = (input[f[0]] === undefined || input[f[0]] === null || String(input[f[0]]).trim() === '') ? f[1] + ' wajib diisi.' : f[1] + ' tidak sah (format YYYY-MM-DDTHH:mm, waktu Malaysia).';
    else { t[f[0]] = ms; v[f[0]] = gsv3FormatMyt_(ms); }
  });
  if (t.startAt !== undefined && t.endAt !== undefined) {
    if (t.endAt <= t.startAt) errors.endAt = 'Masa tamat mesti selepas masa mula.';
    else if (t.endAt - t.startAt > GSV3_LIMITS.maxProgrammeDays * 86400000) errors.endAt = 'Tempoh program melebihi 14 hari.';
    else if (v.programmeType === 'OVERNIGHT_CAMP' && gsv3MytDate_(t.endAt) <= gsv3MytDate_(t.startAt))
      errors.endAt = 'Kem Bermalam mesti tamat sekurang-kurangnya pada hari berikutnya.';
  }
  if (t.startAt !== undefined && v.programmeYear !== undefined && gsv3MytYear_(t.startAt) !== v.programmeYear)
    errors.programmeYear = 'Tahun program mesti sama dengan tahun tarikh mula.';
  if (t.registrationOpensAt !== undefined && t.registrationClosesAt !== undefined && t.registrationClosesAt <= t.registrationOpensAt)
    errors.registrationClosesAt = 'Pendaftaran mesti ditutup selepas dibuka.';
  if (t.registrationClosesAt !== undefined && t.startAt !== undefined && t.registrationClosesAt > t.startAt)
    errors.registrationClosesAt = 'Pendaftaran mesti ditutup sebelum atau semasa program bermula.';
  if (opts.requireFuture && t.startAt !== undefined && !(t.startAt > opts.now))
    errors.startAt = 'Tarikh mula mesti pada masa hadapan.';

  const quota = Number(input.quota);
  if (!Number.isInteger(quota) || String(input.quota).trim() !== String(quota) || quota < GSV3_LIMITS.quotaMin || quota > GSV3_LIMITS.quotaMax)
    errors.quota = 'Kuota mesti nombor bulat 1–999.';
  else v.quota = quota;

  const fee = gsv3ParseFeeSen_(input.feeMyr);
  if (fee === null) errors.feeMyr = 'Yuran tidak sah (RM0.00–RM10,000.00, maksimum 2 titik perpuluhan).';
  else v.feeSen = fee;

  const venue = gsv3CleanText_(input.venue, GSV3_LIMITS.venueMax);
  if (venue === null) errors.venue = 'Lokasi maksimum 120 aksara.'; else v.venue = venue;
  const notes = gsv3CleanText_(input.notes, GSV3_LIMITS.notesMax);
  if (notes === null) errors.notes = 'Catatan maksimum 500 aksara.'; else v.notes = notes;

  return { value: v, errors: errors };
}
function gsv3HasErrors_(errors) { return Object.keys(errors || {}).length > 0; }

/** Input borang daripada rekod (untuk kemaskini separa). */
function gsv3BatchToInput_(b) {
  return {
    name: b.name, description: b.description || '', programmeYear: b.programmeYear, programmeType: b.programmeType,
    startAt: String(b.startAt).slice(0, 16), endAt: String(b.endAt).slice(0, 16),
    registrationOpensAt: String(b.registrationOpensAt).slice(0, 16), registrationClosesAt: String(b.registrationClosesAt).slice(0, 16),
    quota: b.quota, feeMyr: (Number(b.feeSen) / 100).toFixed(2), venue: b.venue || '', notes: b.notes || ''
  };
}

/**
 * Statistik kapasiti: confirmed + pending (pendaftaran aktif) + held (tempahan belum tamat).
 * Dikira daripada rekod, bukan disimpan, supaya tidak boleh "lari".
 */
function gsv3BatchStats_(batchId, registrations, reservations, now) {
  let active = 0, confirmed = 0, pending = 0, cancelled = 0, held = 0, rejected = 0;
  (registrations || []).forEach(function (r) {
    if (r.batchId !== batchId) return;
    if (r.status === 'CONFIRMED') { confirmed++; active++; }
    else if (r.status === 'PENDING_PAYMENT') { pending++; active++; }
    // r3: bayaran ditolak masih memegang tempat sehingga tarikh akhir 48 jam (kemudian CANCELLED oleh sapuan).
    else if (r.status === 'PAYMENT_REJECTED') { rejected++; active++; }
    else if (r.status === 'CANCELLED') cancelled++;
  });
  (reservations || []).forEach(function (h) {
    if (h.batchId === batchId && h.status === 'HELD' && gsv3ParseMyt_(String(h.expiresAt)) > now) held++;
  });
  return { active: active, confirmed: confirmed, pending: pending, rejected: rejected, cancelled: cancelled, held: held,
    totalRecords: active + cancelled, used: active + held };
}

/** Keadaan pendaftaran yang dilihat pengguna (dikira, bukan disimpan). */
function gsv3RegistrationState_(batch, stats, now) {
  if (batch.source === 'LEGACY_GS26') return 'LEGASI';
  if (batch.status === 'DRAFT') return 'DRAF';
  if (batch.status === 'ARCHIVED') return 'ARKIB';
  if (batch.status === 'COMPLETED') return 'SELESAI';
  if (batch.status === 'CLOSED') return 'DITUTUP';
  const open = gsv3ParseMyt_(String(batch.registrationOpensAt)), close = gsv3ParseMyt_(String(batch.registrationClosesAt));
  if (now < open) return 'BELUM_DIBUKA';
  if (now >= close) return 'TAMAT_TEMPOH';
  if (stats && stats.used >= Number(batch.quota)) return 'PENUH';
  return 'DIBUKA';
}

function gsv3AssertMutable_(batch) {
  if (!batch || batch.deletedAt) throw GsV3Error('NOT_FOUND', 'Batch tidak dijumpai.');
  if (batch.source === 'LEGACY_GS26') throw GsV3Error('READ_ONLY', 'Rekod sejarah GS26 adalah baca sahaja. Urus Batch 1/2 melalui sistem GS26 asal.');
}

/**
 * Rancang kemaskini batch. Tidak menulis apa-apa.
 * Pulangkan {next, changes, sensitive, reasons}.
 */
function gsv3PlanBatchUpdate_(current, patch, stats, now) {
  gsv3AssertMutable_(current);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw GsV3Error('VALIDATION', 'Data kemaskini tidak sah.');
  if (Object.prototype.hasOwnProperty.call(patch, 'batchId') && patch.batchId !== current.batchId)
    throw GsV3Error('IMMUTABLE', 'Batch_ID tidak boleh diubah.', { batchId: 'Batch_ID kekal dan tidak boleh diubah.' });
  ['status', 'source', 'version', 'createdAt', 'createdBy', 'feeSen', 'legacyRef', 'deletedAt'].forEach(function (k) {
    if (Object.prototype.hasOwnProperty.call(patch, k)) throw GsV3Error('VALIDATION', 'Medan ' + k + ' tidak boleh dikemaskini di sini.', { [k]: 'Tidak dibenarkan.' });
  });
  // Senarai putih SEBELUM gabung: kunci asing (termasuk "__proto__" daripada JSON.parse) ditolak.
  const unknown = Object.keys(patch).filter(function (k) { return k !== 'batchId' && GSV3_BATCH_EDITABLE.indexOf(k) < 0; });
  if (unknown.length) {
    const f = {}; unknown.forEach(function (k) { f[k] = 'Medan tidak dibenarkan.'; });
    throw GsV3Error('VALIDATION', 'Medan tidak dibenarkan dalam kemaskini.', f);
  }
  if (current.status === 'COMPLETED' || current.status === 'ARCHIVED')
    throw GsV3Error('READ_ONLY', 'Batch ' + GSV3_STATUS_LABELS[current.status] + ' adalah baca sahaja.');

  const merged = gsv3BatchToInput_(current);
  Object.keys(patch).forEach(function (k) { if (k !== 'batchId') merged[k] = patch[k]; });
  const res = gsv3ValidateBatchInput_(merged, { now: now });
  const errors = res.errors;
  const startMs = gsv3ParseMyt_(String(current.startAt));
  const started = now >= startMs;
  const v = res.value || {};

  if (!gsv3HasErrors_(errors)) {
    if (stats.totalRecords > 0 && v.programmeType !== current.programmeType)
      errors.programmeType = 'Jenis program tidak boleh ditukar selepas ada pendaftaran.';
    if (v.quota < stats.used)
      errors.quota = 'Kuota tidak boleh kurang daripada tempat yang telah digunakan (' + stats.used + ').';
    if (started && (v.startAt !== current.startAt || v.programmeType !== current.programmeType))
      errors.startAt = 'Program sudah bermula; tarikh mula dan jenis program dikunci.';
    if (current.status !== 'DRAFT' && gsv3ParseMyt_(v.startAt) <= now && v.startAt !== current.startAt)
      errors.startAt = 'Tarikh mula baharu mesti pada masa hadapan.';
  }
  if (gsv3HasErrors_(errors)) throw GsV3Error('VALIDATION', 'Semak semula medan yang ditanda.', errors);

  const fields = ['name', 'description', 'programmeYear', 'programmeType', 'startAt', 'endAt', 'registrationOpensAt', 'registrationClosesAt', 'quota', 'feeSen', 'venue', 'notes'];
  const changes = [];
  const next = Object.assign({}, current);
  fields.forEach(function (f) {
    const from = current[f] === undefined ? '' : current[f];
    const to = v[f];
    if (String(from) !== String(to)) { changes.push({ field: f, from: from, to: to }); next[f] = to; }
  });
  const reasons = [];
  if (changes.some(function (c) { return c.field === 'feeSen'; }) && stats.totalRecords > 0)
    reasons.push('Yuran diubah selepas ada pendaftaran. Pendaftaran sedia ada kekal dengan yuran asal.');
  if (changes.some(function (c) { return c.field === 'quota' && Number(c.to) < Number(c.from); }))
    reasons.push('Kuota dikurangkan.');
  if (current.status === 'OPEN' && changes.some(function (c) { return /^registration|^startAt|^endAt/.test(c.field); }))
    reasons.push('Tarikh batch yang sedang dibuka diubah.');
  return { next: next, changes: changes, sensitive: reasons.length > 0, reasons: reasons };
}

/** Rancang peralihan status. Semua peralihan status dianggap sensitif (perlu pengesahan). */
function gsv3PlanTransition_(batch, to, stats, now) {
  gsv3AssertMutable_(batch);
  if (GSV3_ENUMS.batchStatus.indexOf(to) < 0) throw GsV3Error('VALIDATION', 'Status sasaran tidak sah.');
  const from = batch.status;
  if (from === to) throw GsV3Error('CONFLICT', 'Batch sudah berstatus ' + GSV3_STATUS_LABELS[to] + '.');
  if ((GSV3_TRANSITIONS[from] || []).indexOf(to) < 0)
    throw GsV3Error('TRANSITION', 'Peralihan ' + GSV3_STATUS_LABELS[from] + ' → ' + GSV3_STATUS_LABELS[to] + ' tidak dibenarkan.');
  const close = gsv3ParseMyt_(String(batch.registrationClosesAt)), end = gsv3ParseMyt_(String(batch.endAt));
  if (to === 'OPEN') {
    const check = gsv3ValidateBatchInput_(gsv3BatchToInput_(batch), { now: now });
    if (gsv3HasErrors_(check.errors)) throw GsV3Error('VALIDATION', 'Tetapan batch belum lengkap atau tidak sah.', check.errors);
    if (!(now < close)) throw GsV3Error('TRANSITION', 'Tarikh tutup pendaftaran telah berlalu. Kemas kini tarikh dahulu.');
  }
  if (to === 'COMPLETED' && now < end) throw GsV3Error('TRANSITION', 'Batch hanya boleh ditanda Selesai selepas program tamat.');
  return { from: from, to: to, sensitive: true };
}

/** Padam (lembut) hanya batch DRAF/ARKIB tanpa sebarang rekod peserta. */
function gsv3PlanDelete_(batch, stats) {
  gsv3AssertMutable_(batch);
  if (stats.totalRecords > 0 || stats.held > 0)
    throw GsV3Error('HAS_RECORDS', 'Batch ini mempunyai rekod peserta (' + (stats.totalRecords + stats.held) + ') dan tidak boleh dipadam. Gunakan Arkib.');
  if (batch.status !== 'DRAFT' && batch.status !== 'ARCHIVED')
    throw GsV3Error('TRANSITION', 'Hanya batch Draf atau Arkib boleh dipadam.');
  return { sensitive: true };
}

/** Pengesahan tindakan sensitif: pengguna mesti menaip Batch_ID yang tepat. */
function gsv3CheckConfirm_(batchId, confirm) {
  if (String(confirm || '') !== batchId)
    throw GsV3Error('CONFIRM_REQUIRED', 'Tindakan sensitif. Taip Batch_ID ' + batchId + ' untuk mengesahkan.');
}

/* ----------------------------- ID ----------------------------- */
function gsv3BatchIdFor_(year, seq) { return 'GS' + year + '-B' + gsv3Pad_(seq, 2); }
function gsv3ValidRequestId_(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(id); }

/* r3: pengesahan borang ibu bapa dipindah ke GsV3ParentDomain.js (gsv3ValidateParentRegistration_). */
