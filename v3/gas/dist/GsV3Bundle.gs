/* Generasi Sunnah V3 STAGING — himpunan pelayan (dijana, JANGAN sunting terus; sunting v3/gas/*.js).
 * Tampal ke: spreadsheet "GS V3 STAGING" > Extensions > Apps Script (projek TERIKAT). BUKAN projek GS26.
 * Kandungan sha256/16: eff38bf6f3a3c9df
 */
// ===== GsV3Schema.js =====
/**
 * Generasi Sunnah V3 — Model data multi-batch (FASA 2).
 *
 * STAGING SAHAJA. Fail ini hanya mentakrif struktur jadual untuk spreadsheet V3 yang BAHARU
 * dan berasingan. Ia TIDAK menyentuh `Daftar GS`, `KEHADIRAN_GS`, `KEHADIRAN_PEMBETULAN`,
 * `DASHBOARD KUOTA`, AutoCrat atau penomboran kekal GS26 (Seksyen 12).
 *
 * Prinsip:
 *  - Setiap entiti mempunyai ID kekal (tidak bergantung kedudukan baris; pelajaran 29 Nov).
 *  - Wang disimpan sebagai integer SEN (MYR x 100) — tiada nombor perpuluhan terapung.
 *  - Masa disimpan sebagai ISO 8601 dengan offset +08:00 (Asia/Kuala_Lumpur, tiada DST).
 *  - Rekod tidak dipadam secara fizikal; status/Deleted_At digunakan supaya ID tidak dikitar semula.
 *  - Sejarah GS26 (Batch 1/2) diwakili sebagai rekod LEGACY baca-sahaja yang menunjuk
 *    kepada sumber asal; tiada migrasi data live dalam fasa ini.
 */
const GSV3_SCHEMA_VERSION = 'gsv3-schema-2026-11-29-r2';

const GSV3_TABLES = Object.freeze({
  PROGRAMMES: {
    sheet: 'V3_PROGRAMMES', key: 'programmeId',
    columns: ['programmeId', 'name', 'description', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy']
  },
  BATCHES: {
    sheet: 'V3_BATCHES', key: 'batchId',
    columns: ['batchId', 'programmeId', 'name', 'description', 'programmeYear', 'programmeType', 'startAt', 'endAt',
      'registrationOpensAt', 'registrationClosesAt', 'quota', 'feeSen', 'currency', 'venue', 'notes',
      'status', 'source', 'legacyRef', 'version', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'deletedAt', 'deletedBy']
  },
  GUARDIANS: {
    sheet: 'V3_GUARDIANS', key: 'guardianId',
    // googleSub ialah pengecam Google yang stabil (iss+sub); e-mel BUKAN kebenaran akses.
    columns: ['guardianId', 'googleSub', 'email', 'emailVerified', 'fullName', 'phoneE164', 'status', 'createdAt', 'updatedAt']
  },
  PARTICIPANTS: {
    sheet: 'V3_PARTICIPANTS', key: 'participantId',
    columns: ['participantId', 'fullName', 'nameKey', 'birthDate', 'gender', 'medicalNotes', 'createdAt', 'createdBy', 'updatedAt']
  },
  GUARDIAN_LINKS: {
    sheet: 'V3_GUARDIAN_LINKS', key: 'linkId',
    // Akses penjaga hanya melalui pautan VERIFIED. Pautan dicipta pelayan, tidak dipercayai daripada pelayar.
    columns: ['linkId', 'guardianId', 'participantId', 'relationship', 'status', 'method', 'verifiedAt', 'verifiedBy', 'revokedAt', 'revokedBy']
  },
  REGISTRATIONS: {
    sheet: 'V3_REGISTRATIONS', key: 'registrationId',
    columns: ['registrationId', 'batchId', 'participantId', 'guardianId', 'status', 'receiptNo', 'feeSenAtRegistration',
      'reservationId', 'idempotencyKey', 'createdAt', 'updatedAt', 'cancelledAt', 'cancelledBy', 'legacyRef']
  },
  QUOTA_RESERVATIONS: {
    sheet: 'V3_QUOTA_RESERVATIONS', key: 'reservationId',
    columns: ['reservationId', 'batchId', 'idempotencyKey', 'status', 'expiresAt', 'registrationId', 'createdAt', 'updatedAt']
  },
  PAYMENTS: {
    sheet: 'V3_PAYMENTS', key: 'paymentId',
    columns: ['paymentId', 'registrationId', 'amountSen', 'currency', 'method', 'proofFileId', 'status', 'verifiedAt', 'verifiedBy', 'createdAt', 'updatedAt']
  },
  ATTENDANCE_SESSIONS: {
    sheet: 'V3_ATTENDANCE_SESSIONS', key: 'sessionId',
    // legacyKey memetakan sesi GS26 (b1d1, b1d2, b2d1, b2d2) tanpa menyalin rekod KEHADIRAN_GS.
    columns: ['sessionId', 'batchId', 'dayNo', 'date', 'opensAt', 'closesAt', 'label', 'legacyKey', 'status']
  },
  ATTENDANCE_RECORDS: {
    sheet: 'V3_ATTENDANCE_RECORDS', key: 'checkinId',
    columns: ['checkinId', 'sessionId', 'registrationId', 'checkedInAt', 'method', 'actor', 'note']
  },
  ACCOMMODATION: {
    sheet: 'V3_ACCOMMODATION', key: 'accommodationId',
    // Hanya untuk OVERNIGHT_CAMP. Ditolak oleh domain bagi DAY_PROGRAMME.
    columns: ['accommodationId', 'batchId', 'registrationId', 'block', 'room', 'bed', 'zone', 'checkInAt', 'checkOutAt', 'notes', 'createdAt', 'updatedAt']
  },
  CERTIFICATES: {
    sheet: 'V3_CERTIFICATES', key: 'certificateId',
    columns: ['certificateId', 'registrationId', 'certificateNo', 'templateVersion', 'fileId', 'status', 'issuedAt', 'issuedBy', 'legacyRef']
  },
  ROLE_GRANTS: {
    sheet: 'V3_ROLE_GRANTS', key: 'grantId',
    // Senarai akaun diluluskan untuk ADMIN/URUSETIA. Log masuk Google sahaja tidak memberi peranan.
    columns: ['grantId', 'email', 'googleSub', 'role', 'status', 'grantedBy', 'grantedAt', 'revokedBy', 'revokedAt']
  },
  AUDIT_LOG: {
    sheet: 'V3_AUDIT_LOG', key: 'auditId',
    // Rantaian hash: hash = SHA-256(prevHash + medan kanonik). Suntingan/padam baris dikesan oleh v3.auditVerify.
    columns: ['auditId', 'seq', 'at', 'actorEmail', 'actorRole', 'action', 'entity', 'entityId', 'beforeJson', 'afterJson', 'requestId', 'prevHash', 'hash']
  },
  META: {
    sheet: 'V3_META', key: 'metaKey',
    columns: ['metaKey', 'value', 'updatedAt']
  }
});

const GSV3_ENUMS = Object.freeze({
  programmeType: ['DAY_PROGRAMME', 'OVERNIGHT_CAMP'],
  batchStatus: ['DRAFT', 'OPEN', 'CLOSED', 'COMPLETED', 'ARCHIVED'],
  batchSource: ['V3', 'LEGACY_GS26'],
  registrationStatus: ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED'],
  reservationStatus: ['HELD', 'CONVERTED', 'RELEASED'],
  paymentStatus: ['PENDING', 'VERIFIED', 'REJECTED', 'REFUNDED'],
  linkStatus: ['PENDING', 'VERIFIED', 'REVOKED'],
  grantStatus: ['ACTIVE', 'REVOKED'],
  role: ['ADMIN', 'URUSETIA', 'PARENT'],
  certificateStatus: ['DRAFT', 'ISSUED', 'REVOKED']
});

/** Tab GS26 production yang TIDAK BOLEH wujud dalam spreadsheet V3 staging (pengesan salah sasaran). */
const GSV3_FORBIDDEN_SHEETS = Object.freeze(['Daftar GS', 'KEHADIRAN_GS', 'KEHADIRAN_PEMBETULAN', 'DASHBOARD KUOTA',
  'DO NOT DELETE - AutoCrat Job Settings', 'GS26_NUMBERING_QA']);

/**
 * Rekod LEGACY GS26: hanya rujukan sejarah. Tarikh sesi disalin daripada GS_CFG_.sessions
 * (gas/Code.gs) — ujian keserasian membandingkannya secara automatik.
 * Kuota/yuran GS26 TIDAK dicipta semula di sini; sumber kebenaran kekal tab DASHBOARD KUOTA
 * dan Google Form asal (nilai null = "rujuk sumber GS26").
 */
const GSV3_LEGACY_GS26 = Object.freeze([
  { batchId: 'GS2026-B01', name: 'Generasi Sunnah 2026 · Batch 1', programmeYear: 2026, programmeType: 'DAY_PROGRAMME',
    startAt: '2026-11-28T00:00:00+08:00', endAt: '2026-11-29T23:59:00+08:00', sessions: [['b1d1', 1, '2026-11-28'], ['b1d2', 2, '2026-11-29']],
    legacyRef: 'GS26:Daftar GS:Pilihan Batch Program=Batch 1;receipt=GS26_R####;attendance=KEHADIRAN_GS' },
  { batchId: 'GS2026-B02', name: 'Generasi Sunnah 2026 · Batch 2', programmeYear: 2026, programmeType: 'DAY_PROGRAMME',
    startAt: '2026-12-05T00:00:00+08:00', endAt: '2026-12-06T23:59:00+08:00', sessions: [['b2d1', 1, '2026-12-05'], ['b2d2', 2, '2026-12-06']],
    legacyRef: 'GS26:Daftar GS:Pilihan Batch Program=Batch 2;receipt=GS26_R####;attendance=KEHADIRAN_GS' }
]);

/** Rekod BATCHES baca-sahaja untuk sejarah GS26 (tiada kuota/yuran dicipta). */
function gsv3LegacyBatchRecords_() {
  return GSV3_LEGACY_GS26.map(function (b) {
    return {
      batchId: b.batchId, programmeId: 'GS', name: b.name, description: '', programmeYear: b.programmeYear, programmeType: b.programmeType,
      startAt: b.startAt, endAt: b.endAt, registrationOpensAt: '', registrationClosesAt: '', quota: null, feeSen: null,
      currency: 'MYR', venue: 'Surau Jabal Nur', notes: 'Rekod sejarah GS26 — baca sahaja. Data rasmi kekal dalam spreadsheet GS26.',
      // Status operasi GS26 diurus oleh sistem asal (suis sesi GAS V10), bukan oleh V3.
      status: '', source: 'LEGACY_GS26', legacyRef: b.legacyRef, version: 1,
      createdAt: '2026-11-29T00:00:00+08:00', createdBy: 'system:legacy-map', updatedAt: '2026-11-29T00:00:00+08:00', updatedBy: 'system:legacy-map',
      deletedAt: '', deletedBy: ''
    };
  });
}
function gsv3LegacySessionRecords_() {
  const out = [];
  GSV3_LEGACY_GS26.forEach(function (b) {
    b.sessions.forEach(function (s) {
      out.push({ sessionId: b.batchId + '-D' + s[1], batchId: b.batchId, dayNo: s[1], date: s[2], opensAt: '', closesAt: '',
        label: b.name + ' · Hari ' + s[1], legacyKey: s[0], status: 'LEGACY' });
    });
  });
  return out;
}

// ===== GsV3Domain.js =====
/**
 * Generasi Sunnah V3 — Logik domain tulen (tiada panggilan Google).
 * Dikongsi oleh backend GAS staging, ujian Node luar talian dan mod demo pelayar.
 * Semua masa: Asia/Kuala_Lumpur (UTC+08:00 tetap, tiada DST).
 */
const GSV3_MYT_OFFSET_MS = 8 * 3600 * 1000;
const GSV3_LIMITS = Object.freeze({
  nameMin: 3, nameMax: 80, descriptionMax: 1000, venueMax: 120, notesMax: 500,
  yearMin: 2026, yearMax: 2100,
  quotaMin: 1, quotaMax: 1000,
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
  'registration.mine': ['PARENT']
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
    errors.quota = 'Kuota mesti nombor bulat 1–1000.';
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
  let active = 0, confirmed = 0, pending = 0, cancelled = 0, held = 0;
  (registrations || []).forEach(function (r) {
    if (r.batchId !== batchId) return;
    if (r.status === 'CONFIRMED') { confirmed++; active++; }
    else if (r.status === 'PENDING_PAYMENT') { pending++; active++; }
    else if (r.status === 'CANCELLED') cancelled++;
  });
  (reservations || []).forEach(function (h) {
    if (h.batchId === batchId && h.status === 'HELD' && gsv3ParseMyt_(String(h.expiresAt)) > now) held++;
  });
  return { active: active, confirmed: confirmed, pending: pending, cancelled: cancelled, held: held,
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

/* ----------------------------- Pendaftaran ----------------------------- */
/** Sahkan borang pendaftaran penjaga (staging; tiada data sebenar). */
function gsv3ValidateRegistrationForm_(form) {
  const errors = {}, v = {};
  if (!form || typeof form !== 'object') return { value: null, errors: { _: 'Borang tidak sah.' } };
  const name = gsv3CleanText_(form.participantName, 100);
  if (name === null || name.length < 3) errors.participantName = 'Nama peserta 3–100 aksara.'; else v.participantName = name;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(form.birthDate || '')) || gsv3ParseMyt_(form.birthDate + 'T00:00') === null)
    errors.birthDate = 'Tarikh lahir tidak sah.'; else v.birthDate = form.birthDate;
  if (['L', 'P'].indexOf(form.gender) < 0) errors.gender = 'Pilih jantina.'; else v.gender = form.gender;
  const guardian = gsv3CleanText_(form.guardianName, 100);
  if (guardian === null || guardian.length < 3) errors.guardianName = 'Nama penjaga 3–100 aksara.'; else v.guardianName = guardian;
  const phone = String(form.phone || '').replace(/[\s-]/g, '');
  if (!/^(\+?6?0)1\d{8,9}$/.test(phone)) errors.phone = 'Nombor telefon Malaysia tidak sah.';
  else v.phoneE164 = '+6' + phone.replace(/^\+?6?/, '');
  return { value: v, errors: errors };
}

// ===== GsV3Service.js =====
/**
 * Generasi Sunnah V3 — Lapisan perkhidmatan (FASA 1: Admin Batch Manager + asas pendaftaran).
 *
 * ctx = { store, lock, now:()=>ms, newId:(prefix)=>string, sha256Hex:(s)=>hex, actor:{email, role, sub}, requestId,
 *         idemKey: requestId daripada klien (kosong jika tiada) }
 * Tiada panggilan Google terus di sini; GAS menyuntik stor Sheets + LockService, ujian menyuntik stor memori.
 * Setiap mutasi: (1) semak kebenaran, (2) di bawah kunci, (3) rancang & sahkan (tiada tulisan),
 * (4) log audit DAHULU (write-ahead, berantai hash), (5) tulis data. Jika (5) gagal: rekod audit *_FAILED
 * (cuba terbaik) dan WRITE_FAILED + uncertain dipulangkan supaya UI memuat semula sebelum mencuba lagi.
 * Oleh itu tiada perubahan data tanpa rekod audit yang mendahuluinya.
 */

function gsv3Now_(ctx) { return gsv3FormatMyt_(ctx.now()); }

const GSV3_AUDIT_GENESIS = 'GSV3-AUDIT-GENESIS';
const GSV3_AUDIT_FIELDS = ['auditId', 'seq', 'at', 'actorEmail', 'actorRole', 'action', 'entity', 'entityId', 'beforeJson', 'afterJson', 'requestId', 'prevHash'];
function gsv3AuditHash_(sha256Hex, e) {
  return sha256Hex(GSV3_AUDIT_FIELDS.map(function (f) { return String(e[f] === undefined || e[f] === null ? '' : e[f]); }).join('\u001f'));
}
/** Kepala rantaian = baris dengan seq tertinggi (dibaca daripada log itu sendiri, bukan kaunter berasingan). */
function gsv3AuditHead_(rows) {
  let head = { seq: 0, hash: GSV3_AUDIT_GENESIS };
  rows.forEach(function (r) { const n = Number(r.seq); if (n > head.seq) head = { seq: n, hash: String(r.hash) }; });
  return head;
}
function gsv3Audit_(ctx, action, entity, entityId, before, after) {
  if (typeof ctx.sha256Hex !== 'function') throw GsV3Error('INTEGRITY', 'Fungsi hash audit tiada. Tiada perubahan dibuat.');
  const trim = function (x) {
    if (x === undefined || x === null) return '';
    const s = JSON.stringify(x);
    return s.length > 4000 ? s.slice(0, 3990) + '…[potong]' : s;
  };
  const head = gsv3AuditHead_(ctx.store.list('AUDIT_LOG'));
  const entry = {
    auditId: ctx.newId('AUD'), seq: head.seq + 1, at: gsv3Now_(ctx), actorEmail: ctx.actor ? ctx.actor.email : 'system',
    actorRole: ctx.actor ? ctx.actor.role : 'SYSTEM', action: action, entity: entity, entityId: entityId,
    beforeJson: trim(before), afterJson: trim(after), requestId: ctx.requestId || '', prevHash: head.hash
  };
  entry.hash = gsv3AuditHash_(ctx.sha256Hex, entry);
  ctx.store.insert('AUDIT_LOG', entry);
  return entry;
}
/**
 * Write-ahead: audit dahulu, kemudian tulisan data. Kegagalan tulisan -> audit *_FAILED + WRITE_FAILED.
 * Ralat semasa menulis audit pertama tidak mengubah data (tulisan data belum bermula).
 */
function gsv3Commit_(ctx, action, entity, entityId, before, after, write) {
  const entry = gsv3Audit_(ctx, action, entity, entityId, before, after);
  try { return write(); } catch (e) {
    try { gsv3Audit_(ctx, action + '_FAILED', entity, entityId, null, { auditRef: entry.auditId, code: gsv3IsError_(e) ? e.gsv3Code : 'STORE_WRITE' }); } catch (_) { /* cuba terbaik */ }
    const err = GsV3Error('WRITE_FAILED', 'Simpanan tidak lengkap. Senarai akan dimuat semula; semak keadaan batch sebelum mencuba lagi.');
    err.gsv3Uncertain = true;
    throw err;
  }
}
/** Sahkan rantaian audit: setiap baris mesti memaut hash baris sebelumnya dan seq berturutan tanpa jurang. */
function gsv3VerifyAuditChain_(rows, sha256Hex) {
  const sorted = rows.slice().sort(function (a, b) { return Number(a.seq) - Number(b.seq); });
  let prev = GSV3_AUDIT_GENESIS;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    if (Number(r.seq) !== i + 1) return { ok: false, count: sorted.length, brokenAt: i + 1, reason: 'Jujukan audit terputus atau berganda.' };
    if (String(r.prevHash) !== prev) return { ok: false, count: sorted.length, brokenAt: i + 1, reason: 'Pautan hash tidak sepadan.' };
    if (gsv3AuditHash_(sha256Hex, r) !== String(r.hash)) return { ok: false, count: sorted.length, brokenAt: i + 1, reason: 'Kandungan baris audit telah diubah.' };
    prev = String(r.hash);
  }
  return { ok: true, count: sorted.length, head: prev.slice(0, 12) };
}
/** Idempotensi mutasi selain cipta: requestId klien yang sama untuk tindakan + batch sama -> pulangkan keadaan semasa. */
function gsv3IdemKey_(ctx, action, batchId) {
  return ctx.idemKey && gsv3ValidRequestId_(ctx.idemKey) ? 'REQ_' + action + '_' + ctx.idemKey : '';
}
function gsv3IdemPrior_(ctx, key, batchId) {
  if (!key) return false;
  const prior = ctx.store.getMeta(key);
  if (!prior) return false;
  if (String(prior) !== batchId) throw GsV3Error('CONFLICT', 'ID permintaan telah digunakan untuk batch lain.');
  return true;
}
function gsv3IdemMark_(ctx, key, batchId) {
  if (!key) return;
  try { ctx.store.setMeta(key, batchId); } catch (_) { /* penanda UX sahaja; semakan versi tetap menghalang ulangan */ }
}

function gsv3ActiveBatch_(ctx, batchId) {
  if (typeof batchId !== 'string' || !/^GS\d{4}-B\d{2,3}$/.test(batchId)) throw GsV3Error('VALIDATION', 'Batch_ID tidak sah.');
  const b = ctx.store.get('BATCHES', batchId);
  if (!b || b.deletedAt) throw GsV3Error('NOT_FOUND', 'Batch tidak dijumpai.');
  return b;
}
function gsv3StatsFor_(ctx, batchId) {
  return gsv3BatchStats_(batchId, ctx.store.list('REGISTRATIONS'), ctx.store.list('QUOTA_RESERVATIONS'), ctx.now());
}
function gsv3CheckVersion_(batch, version) {
  if (Number(version) !== Number(batch.version))
    throw GsV3Error('STALE', 'Batch telah dikemas kini oleh pengguna lain. Muat semula dan cuba lagi.');
}
function gsv3PublicBatchView_(b, stats, now) {
  return {
    batchId: b.batchId, name: b.name, description: b.description || '', programmeYear: Number(b.programmeYear), programmeType: b.programmeType,
    startAt: b.startAt, endAt: b.endAt, registrationOpensAt: b.registrationOpensAt, registrationClosesAt: b.registrationClosesAt,
    quota: b.quota === '' || b.quota === null ? null : Number(b.quota), feeSen: b.feeSen === '' || b.feeSen === null ? null : Number(b.feeSen),
    venue: b.venue, notes: b.notes, status: b.status, source: b.source, version: Number(b.version),
    updatedAt: b.updatedAt, updatedBy: b.updatedBy, createdAt: b.createdAt,
    stats: stats, registrationState: gsv3RegistrationState_(b, stats, now)
  };
}

/* ------------------------------ Baca ------------------------------ */
function gsv3SvcListBatches_(ctx) {
  gsv3Require_(ctx.actor, 'batch.list');
  const now = ctx.now();
  const regs = ctx.store.list('REGISTRATIONS'), holds = ctx.store.list('QUOTA_RESERVATIONS');
  return ctx.store.list('BATCHES').filter(function (b) { return !b.deletedAt; }).map(function (b) {
    return gsv3PublicBatchView_(b, gsv3BatchStats_(b.batchId, regs, holds, now), now);
  }).sort(function (a, b) { return String(b.startAt).localeCompare(String(a.startAt)); });
}
function gsv3SvcGetBatch_(ctx, batchId) {
  gsv3Require_(ctx.actor, 'batch.read');
  const b = gsv3ActiveBatch_(ctx, batchId);
  return gsv3PublicBatchView_(b, gsv3StatsFor_(ctx, batchId), ctx.now());
}
function gsv3SvcAudit_(ctx, entityId, limit) {
  gsv3Require_(ctx.actor, 'audit.read');
  const n = Math.min(Math.max(Number(limit) || 20, 1), 100);
  return ctx.store.list('AUDIT_LOG').filter(function (a) { return !entityId || a.entityId === entityId; })
    .sort(function (a, b) { return String(b.at).localeCompare(String(a.at)) || String(b.auditId).localeCompare(String(a.auditId)); })
    .slice(0, n).map(function (a) {
      return { seq: Number(a.seq), at: a.at, actorEmail: a.actorEmail, actorRole: a.actorRole, action: a.action, entityId: a.entityId, afterJson: a.afterJson };
    });
}
function gsv3SvcAuditVerify_(ctx) {
  gsv3Require_(ctx.actor, 'audit.read');
  return gsv3VerifyAuditChain_(ctx.store.list('AUDIT_LOG'), ctx.sha256Hex);
}

/* ------------------------------ Cipta ------------------------------ */
/**
 * Cipta batch DRAF dengan Batch_ID kekal GS{tahun}-B{nn}. Kaunter per tahun ialah high-water
 * (tidak pernah dikitar semula walaupun batch dipadam). requestId menjadikan klik berganda idempoten.
 */
function gsv3SvcCreateBatch_(ctx, input, requestId) {
  gsv3Require_(ctx.actor, 'batch.create');
  if (!gsv3ValidRequestId_(requestId)) throw GsV3Error('VALIDATION', 'ID permintaan tidak sah.');
  return ctx.lock.withLock(function () {
    const reqKey = 'REQ_CREATE_' + requestId;
    const prior = ctx.store.getMeta(reqKey);
    let batchId = null;
    if (prior) {
      const existing = ctx.store.get('BATCHES', String(prior));
      if (existing && !existing.deletedAt) return Object.assign(gsv3SvcGetBatchUnlocked_(ctx, String(prior)), { duplicate: true });
      if (existing) throw GsV3Error('CONFLICT', 'Batch daripada permintaan ini telah dipadam.');
      batchId = String(prior); // percubaan terdahulu gagal selepas menempah ID: guna semula ID yang sama
    }
    const now = ctx.now();
    const res = gsv3ValidateBatchInput_(input, { now: now, requireFuture: true });
    if (gsv3HasErrors_(res.errors)) throw GsV3Error('VALIDATION', 'Semak semula medan yang ditanda.', res.errors);
    const v = res.value;
    if (batchId && batchId.slice(2, 6) !== String(v.programmeYear)) throw GsV3Error('CONFLICT', 'ID permintaan telah digunakan untuk tahun program lain.');
    if (!batchId) {
      const counterKey = 'BATCH_SEQ_' + v.programmeYear;
      let seq = Number(ctx.store.getMeta(counterKey) || 0);
      if (!Number.isInteger(seq) || seq < 0) throw GsV3Error('INTEGRITY', 'Kaunter Batch_ID rosak. Tiada batch dicipta.');
      do { seq++; batchId = gsv3BatchIdFor_(v.programmeYear, seq); } while (ctx.store.get('BATCHES', batchId));
      if (seq > 999) throw GsV3Error('INTEGRITY', 'Had Batch_ID tahunan dicapai.');
      // Urutan: high-water -> penanda permintaan -> audit -> rekod. Kegagalan di mana-mana titik tidak mengitar
      // semula ID dan cubaan semula dengan requestId sama menyambung dengan Batch_ID yang sama (tiada pendua).
      ctx.store.setMeta(counterKey, seq);
      ctx.store.setMeta(reqKey, batchId);
    }
    const stamp = gsv3Now_(ctx);
    const record = Object.assign({ batchId: batchId, programmeId: 'GS', currency: 'MYR', status: 'DRAFT', source: 'V3', legacyRef: '',
      version: 1, createdAt: stamp, createdBy: ctx.actor.email, updatedAt: stamp, updatedBy: ctx.actor.email, deletedAt: '', deletedBy: '' }, v);
    gsv3Commit_(ctx, 'BATCH_CREATE', 'BATCH', batchId, null, record, function () { ctx.store.insert('BATCHES', record); });
    return gsv3PublicBatchView_(record, gsv3StatsFor_(ctx, batchId), now);
  });
}
function gsv3SvcGetBatchUnlocked_(ctx, batchId) {
  const b = gsv3ActiveBatch_(ctx, batchId);
  return gsv3PublicBatchView_(b, gsv3StatsFor_(ctx, batchId), ctx.now());
}

/* ------------------------------ Kemas kini ------------------------------ */
function gsv3SvcUpdateBatch_(ctx, batchId, patch, version, confirm) {
  gsv3Require_(ctx.actor, 'batch.update');
  return ctx.lock.withLock(function () {
    const idem = gsv3IdemKey_(ctx, 'UPDATE', batchId);
    if (gsv3IdemPrior_(ctx, idem, batchId)) return Object.assign(gsv3SvcGetBatchUnlocked_(ctx, batchId), { duplicate: true });
    const current = gsv3ActiveBatch_(ctx, batchId);
    gsv3AssertMutable_(current);
    gsv3CheckVersion_(current, version);
    const plan = gsv3PlanBatchUpdate_(current, patch, gsv3StatsFor_(ctx, batchId), ctx.now());
    if (!plan.changes.length) return Object.assign(gsv3SvcGetBatchUnlocked_(ctx, batchId), { unchanged: true });
    if (plan.sensitive) {
      try { gsv3CheckConfirm_(batchId, confirm); }
      catch (e) { e.gsv3Fields = { _confirm: plan.reasons.join(' ') }; throw e; }
    }
    const next = Object.assign({}, plan.next, { version: Number(current.version) + 1, updatedAt: gsv3Now_(ctx), updatedBy: ctx.actor.email });
    gsv3Commit_(ctx, 'BATCH_UPDATE', 'BATCH', batchId, { version: current.version, changes: plan.changes.map(function (c) { return [c.field, c.from]; }) },
      { version: next.version, changes: plan.changes.map(function (c) { return [c.field, c.to]; }), sensitive: plan.reasons },
      function () { ctx.store.update('BATCHES', batchId, next); });
    gsv3IdemMark_(ctx, idem, batchId);
    return Object.assign(gsv3SvcGetBatchUnlocked_(ctx, batchId), { changed: plan.changes.map(function (c) { return c.field; }) });
  });
}

function gsv3SvcSetStatus_(ctx, batchId, to, version, confirm) {
  gsv3Require_(ctx.actor, 'batch.status');
  return ctx.lock.withLock(function () {
    const idem = gsv3IdemKey_(ctx, 'STATUS', batchId);
    if (gsv3IdemPrior_(ctx, idem, batchId)) return Object.assign(gsv3SvcGetBatchUnlocked_(ctx, batchId), { duplicate: true });
    const current = gsv3ActiveBatch_(ctx, batchId);
    gsv3AssertMutable_(current);
    gsv3CheckVersion_(current, version);
    const plan = gsv3PlanTransition_(current, to, gsv3StatsFor_(ctx, batchId), ctx.now());
    gsv3CheckConfirm_(batchId, confirm);
    const next = Object.assign({}, current, { status: to, version: Number(current.version) + 1, updatedAt: gsv3Now_(ctx), updatedBy: ctx.actor.email });
    gsv3Commit_(ctx, 'BATCH_STATUS', 'BATCH', batchId, { status: plan.from, version: current.version }, { status: plan.to, version: next.version },
      function () { ctx.store.update('BATCHES', batchId, next); });
    gsv3IdemMark_(ctx, idem, batchId);
    return gsv3SvcGetBatchUnlocked_(ctx, batchId);
  });
}

function gsv3SvcDeleteBatch_(ctx, batchId, version, confirm) {
  gsv3Require_(ctx.actor, 'batch.delete');
  return ctx.lock.withLock(function () {
    const idem = gsv3IdemKey_(ctx, 'DELETE', batchId);
    if (gsv3IdemPrior_(ctx, idem, batchId)) return { batchId: batchId, deleted: true, duplicate: true };
    const current = gsv3ActiveBatch_(ctx, batchId);
    gsv3AssertMutable_(current);
    gsv3CheckVersion_(current, version);
    // Semak SEMUA jadual yang merujuk batch, bukan hanya pendaftaran.
    const stats = gsv3StatsFor_(ctx, batchId);
    const linked = ['ATTENDANCE_SESSIONS', 'ACCOMMODATION'].reduce(function (n, t) {
      return n + ctx.store.list(t).filter(function (r) { return r.batchId === batchId; }).length;
    }, 0);
    if (linked > 0) throw GsV3Error('HAS_RECORDS', 'Batch mempunyai sesi kehadiran/penginapan dan tidak boleh dipadam. Gunakan Arkib.');
    gsv3PlanDelete_(current, stats);
    gsv3CheckConfirm_(batchId, confirm);
    const stamp = gsv3Now_(ctx);
    const next = Object.assign({}, current, { deletedAt: stamp, deletedBy: ctx.actor.email, version: Number(current.version) + 1, updatedAt: stamp, updatedBy: ctx.actor.email });
    // padam lembut: Batch_ID tidak dikitar semula
    gsv3Commit_(ctx, 'BATCH_DELETE', 'BATCH', batchId, current, { deletedAt: stamp }, function () { ctx.store.update('BATCHES', batchId, next); });
    gsv3IdemMark_(ctx, idem, batchId);
    return { batchId: batchId, deleted: true };
  });
}

/* ------------------------------ Kuota & pendaftaran ------------------------------ */
/**
 * Tempah satu tempat (HELD) di bawah kunci. Idempoten mengikut idempotencyKey.
 * Kiraan = aktif (CONFIRMED + PENDING_PAYMENT) + HELD belum tamat < kuota.
 * Tempahan tamat tempoh dikeluarkan (RELEASED) sebelum dikira.
 */
function gsv3ReserveSeatUnlocked_(ctx, batch, key) {
  const now = ctx.now();
  const holds = ctx.store.list('QUOTA_RESERVATIONS');
  const mine = holds.find(function (h) { return h.batchId === batch.batchId && h.idempotencyKey === key; });
  if (mine && (mine.status === 'CONVERTED' || (mine.status === 'HELD' && gsv3ParseMyt_(String(mine.expiresAt)) > now)))
    return { reservation: mine, reused: true };
  holds.forEach(function (h) {
    if (h.status === 'HELD' && gsv3ParseMyt_(String(h.expiresAt)) <= now)
      ctx.store.update('QUOTA_RESERVATIONS', h.reservationId, Object.assign({}, h, { status: 'RELEASED', updatedAt: gsv3Now_(ctx) }));
  });
  const stats = gsv3StatsFor_(ctx, batch.batchId);
  const state = gsv3RegistrationState_(batch, stats, now);
  if (state === 'PENUH') throw GsV3Error('QUOTA_FULL', 'Maaf, kuota batch ini telah penuh.');
  if (state !== 'DIBUKA') throw GsV3Error('REG_CLOSED', 'Pendaftaran batch ini tidak dibuka sekarang.');
  if (mine) throw GsV3Error('CONFLICT', 'Tempahan ini telah tamat tempoh. Mulakan pendaftaran baharu.');
  const rec = { reservationId: ctx.newId('RSV'), batchId: batch.batchId, idempotencyKey: key, status: 'HELD',
    expiresAt: gsv3FormatMyt_(now + GSV3_LIMITS.reservationTtlMs), registrationId: '', createdAt: gsv3Now_(ctx), updatedAt: gsv3Now_(ctx) };
  ctx.store.insert('QUOTA_RESERVATIONS', rec);
  return { reservation: rec, reused: false };
}
function gsv3SvcReserveSeat_(ctx, batchId, key) {
  gsv3Require_(ctx.actor, 'registration.submit');
  if (!gsv3ValidRequestId_(key)) throw GsV3Error('VALIDATION', 'Kunci idempotensi tidak sah.');
  return ctx.lock.withLock(function () {
    const r = gsv3ReserveSeatUnlocked_(ctx, gsv3ActiveBatch_(ctx, batchId), key);
    return { reservationId: r.reservation.reservationId, expiresAt: r.reservation.expiresAt, reused: r.reused };
  });
}

/** Penjaga dikenal pasti oleh googleSub yang disahkan pelayan, bukan e-mel daripada pelayar. */
function gsv3GuardianFor_(ctx, create, form) {
  const sub = ctx.actor.sub;
  if (!/^\d{5,64}$/.test(String(sub || ''))) throw GsV3Error('AUTH', 'Identiti Google tidak sah.');
  let g = ctx.store.list('GUARDIANS').find(function (x) { return x.googleSub === sub; });
  if (!g && create) {
    g = { guardianId: ctx.newId('GRD'), googleSub: sub, email: ctx.actor.email, emailVerified: true,
      fullName: form.guardianName, phoneE164: form.phoneE164, status: 'ACTIVE', createdAt: gsv3Now_(ctx), updatedAt: gsv3Now_(ctx) };
    ctx.store.insert('GUARDIANS', g);
  }
  return g || null;
}

/**
 * Hantar pendaftaran (penjaga). Idempoten: idempotencyKey yang sama memulangkan pendaftaran sama.
 * Pendua: peserta yang sama (nama ternormal + tarikh lahir) pada batch yang sama ditolak.
 */
function gsv3SvcSubmitRegistration_(ctx, batchId, form, key) {
  gsv3Require_(ctx.actor, 'registration.submit');
  if (!gsv3ValidRequestId_(key)) throw GsV3Error('VALIDATION', 'Kunci idempotensi tidak sah.');
  const res = gsv3ValidateRegistrationForm_(form);
  if (gsv3HasErrors_(res.errors)) throw GsV3Error('VALIDATION', 'Semak semula borang.', res.errors);
  const f = res.value;
  return ctx.lock.withLock(function () {
    const prior = ctx.store.list('REGISTRATIONS').find(function (r) { return r.idempotencyKey === key; });
    if (prior) {
      const g0 = gsv3GuardianFor_(ctx, false);
      if (!g0 || prior.guardianId !== g0.guardianId) throw GsV3Error('CONFLICT', 'Kunci permintaan telah digunakan.');
      return { registrationId: prior.registrationId, status: prior.status, duplicateSubmission: true };
    }
    const batch = gsv3ActiveBatch_(ctx, batchId);
    if (batch.source === 'LEGACY_GS26') throw GsV3Error('READ_ONLY', 'Pendaftaran GS26 diurus oleh borang asal.');
    const nameKey = gsv3NameKey_(f.participantName);
    const participants = ctx.store.list('PARTICIPANTS').filter(function (p) { return p.nameKey === nameKey && p.birthDate === f.birthDate; });
    const ids = participants.map(function (p) { return p.participantId; });
    const dup = ctx.store.list('REGISTRATIONS').some(function (r) {
      return r.batchId === batchId && r.status !== 'CANCELLED' && ids.indexOf(r.participantId) >= 0;
    });
    if (dup) throw GsV3Error('DUPLICATE', 'Peserta ini sudah berdaftar untuk batch ini.');

    const hold = gsv3ReserveSeatUnlocked_(ctx, batch, key).reservation; // menolak jika penuh/ditutup
    const guardian = gsv3GuardianFor_(ctx, true, f);
    const stamp = gsv3Now_(ctx);
    const participant = { participantId: ctx.newId('PRT'), fullName: f.participantName, nameKey: nameKey, birthDate: f.birthDate,
      gender: f.gender, medicalNotes: '', createdAt: stamp, createdBy: 'guardian:' + guardian.guardianId, updatedAt: stamp };
    ctx.store.insert('PARTICIPANTS', participant);
    ctx.store.insert('GUARDIAN_LINKS', { linkId: ctx.newId('LNK'), guardianId: guardian.guardianId, participantId: participant.participantId,
      relationship: 'PENJAGA', status: 'VERIFIED', method: 'SELF_REGISTERED_GOOGLE', verifiedAt: stamp, verifiedBy: 'system', revokedAt: '', revokedBy: '' });
    const reg = { registrationId: ctx.newId('REG'), batchId: batchId, participantId: participant.participantId, guardianId: guardian.guardianId,
      status: 'PENDING_PAYMENT', receiptNo: '', feeSenAtRegistration: Number(batch.feeSen), reservationId: hold.reservationId,
      idempotencyKey: key, createdAt: stamp, updatedAt: stamp, cancelledAt: '', cancelledBy: '', legacyRef: '' };
    ctx.store.insert('REGISTRATIONS', reg);
    ctx.store.update('QUOTA_RESERVATIONS', hold.reservationId, Object.assign({}, hold, { status: 'CONVERTED', registrationId: reg.registrationId, updatedAt: stamp }));
    ctx.store.insert('PAYMENTS', { paymentId: ctx.newId('PAY'), registrationId: reg.registrationId, amountSen: Number(batch.feeSen), currency: 'MYR',
      method: '', proofFileId: '', status: 'PENDING', verifiedAt: '', verifiedBy: '', createdAt: stamp, updatedAt: stamp });
    gsv3Audit_(ctx, 'REGISTRATION_SUBMIT', 'REGISTRATION', reg.registrationId, null, { batchId: batchId, guardianId: guardian.guardianId });
    return { registrationId: reg.registrationId, status: reg.status, duplicateSubmission: false };
  });
}

/** Penjaga hanya melihat rekod peserta yang dipaut VERIFIED kepada identiti Google mereka. */
function gsv3SvcMyRecords_(ctx, participantId) {
  gsv3Require_(ctx.actor, 'registration.mine');
  const g = gsv3GuardianFor_(ctx, false);
  if (!g) return { participants: [] };
  const linked = ctx.store.list('GUARDIAN_LINKS').filter(function (l) { return l.guardianId === g.guardianId && l.status === 'VERIFIED'; })
    .map(function (l) { return l.participantId; });
  if (participantId !== undefined && participantId !== null && linked.indexOf(participantId) < 0)
    throw GsV3Error('FORBIDDEN', 'Rekod peserta ini tidak dipaut kepada akaun anda.');
  const want = participantId ? [participantId] : linked;
  const regs = ctx.store.list('REGISTRATIONS');
  return { participants: ctx.store.list('PARTICIPANTS').filter(function (p) { return want.indexOf(p.participantId) >= 0; }).map(function (p) {
    return { participantId: p.participantId, fullName: p.fullName,
      registrations: regs.filter(function (r) { return r.participantId === p.participantId; })
        .map(function (r) { return { registrationId: r.registrationId, batchId: r.batchId, status: r.status, feeSen: Number(r.feeSenAtRegistration) }; }) };
  }) };
}

/** Senarai awam batch yang dibuka (tiada data peribadi). */
function gsv3SvcPublicBatches_(ctx) {
  const now = ctx.now();
  const regs = ctx.store.list('REGISTRATIONS'), holds = ctx.store.list('QUOTA_RESERVATIONS');
  return ctx.store.list('BATCHES').filter(function (b) { return !b.deletedAt && b.source === 'V3' && b.status === 'OPEN'; }).map(function (b) {
    const s = gsv3BatchStats_(b.batchId, regs, holds, now);
    return { batchId: b.batchId, name: b.name, programmeType: b.programmeType, startAt: b.startAt, endAt: b.endAt,
      registrationOpensAt: b.registrationOpensAt, registrationClosesAt: b.registrationClosesAt, feeSen: Number(b.feeSen),
      remaining: Math.max(0, Number(b.quota) - s.used), registrationState: gsv3RegistrationState_(b, s, now) };
  });
}

/**
 * QA STAGING SAHAJA: tempah satu tempat dalam batch ujian berlabel "[QA]" untuk membuktikan penyirian
 * LockService dengan pelaksanaan GAS yang bertindih. Bukan pendaftaran awam: memerlukan sesi ADMIN,
 * GSV3_QA_MODE=1 dalam Script Properties, dan batch yang namanya bermula "[QA]".
 * Pulangkan cap masa pelayan (mula / kunci diperoleh / selesai) sebagai bukti pertindihan.
 */
function gsv3SvcQaReserve_(ctx, batchId, key, qaEnabled) {
  gsv3Require_(ctx.actor, 'qa.probe');
  if (!qaEnabled) throw GsV3Error('FEATURE_DISABLED', 'Mod QA tidak diaktifkan pada persekitaran ini.');
  if (!gsv3ValidRequestId_(key)) throw GsV3Error('VALIDATION', 'Kunci idempotensi tidak sah.');
  const startedAt = ctx.now();
  let lockedAt = null;
  const timing = function () { return { startedAt: startedAt, lockedAt: lockedAt, finishedAt: ctx.now() }; };
  let r;
  try { r = ctx.lock.withLock(function () {
    lockedAt = ctx.now();
    const batch = gsv3ActiveBatch_(ctx, batchId);
    if (batch.source !== 'V3' || String(batch.name).indexOf('[QA]') !== 0) throw GsV3Error('FORBIDDEN', 'Probe QA hanya untuk batch berlabel [QA].');
    const res = gsv3ReserveSeatUnlocked_(ctx, batch, key);
    if (!res.reused) gsv3Audit_(ctx, 'QA_RESERVE', 'BATCH', batchId, null, { reservationId: res.reservation.reservationId });
    return res;
  }); } catch (e) {
    if (gsv3IsError_(e)) e.gsv3Fields = Object.assign({}, e.gsv3Fields || {}, { _timing: JSON.stringify(timing()) });
    throw e;
  }
  return { reservationId: r.reservation.reservationId, reused: r.reused, timing: timing() };
}


/* ---------------- Urus akses (V3_ROLE_GRANTS) — ADMIN sahaja ---------------- */
const GSV3_GRANT_ROLES = Object.freeze(['ADMIN', 'URUSETIA']);
function gsv3CleanEmail_(email) {
  const e = String(email === undefined || email === null ? '' : email).trim().toLowerCase();
  if (!e || e.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) throw GsV3Error('VALIDATION', 'E-mel tidak sah.', { email: 'Masukkan e-mel Google yang sah.' });
  return e;
}
function gsv3GrantView_(g) {
  return { grantId: String(g.grantId), email: String(g.email || '').trim().toLowerCase(), role: String(g.role), status: String(g.status),
    pinned: !!g.googleSub, grantedBy: String(g.grantedBy || ''), grantedAt: String(g.grantedAt || ''), revokedBy: String(g.revokedBy || ''), revokedAt: String(g.revokedAt || '') };
}
/** Senarai geran + e-mel bootstrap (Script Property, baca sahaja). Tiada googleSub didedahkan. */
function gsv3SvcGrantList_(ctx, bootstrap) {
  gsv3Require_(ctx.actor, 'access.manage');
  const rows = ctx.store.list('ROLE_GRANTS').map(gsv3GrantView_).sort(function (a, b) {
    return (a.status === 'ACTIVE' ? 0 : 1) - (b.status === 'ACTIVE' ? 0 : 1) || a.email.localeCompare(b.email);
  });
  return { grants: rows, bootstrap: (bootstrap || []).map(function (e) { return String(e).trim().toLowerCase(); }).filter(Boolean) };
}
function gsv3SvcGrantAdd_(ctx, email, role, bootstrap) {
  gsv3Require_(ctx.actor, 'access.manage');
  const e = gsv3CleanEmail_(email);
  if (GSV3_GRANT_ROLES.indexOf(role) < 0) throw GsV3Error('VALIDATION', 'Peranan tidak sah.', { role: 'Pilih Admin atau Urusetia.' });
  return ctx.lock.withLock(function () {
    const idem = gsv3IdemKey_(ctx, 'GRANT_ADD', e);
    if (gsv3IdemPrior_(ctx, idem, e)) {
      const prior = ctx.store.list('ROLE_GRANTS').filter(function (g) { return g.status === 'ACTIVE' && String(g.email).trim().toLowerCase() === e; })[0];
      return Object.assign(prior ? gsv3GrantView_(prior) : { email: e, role: role, status: 'ACTIVE' }, { duplicate: true });
    }
    const active = ctx.store.list('ROLE_GRANTS').filter(function (g) { return g.status === 'ACTIVE' && String(g.email).trim().toLowerCase() === e; });
    if (active.length) throw GsV3Error('CONFLICT', active[0].role === role ? e + ' sudah mempunyai akses ' + role + '.' : e + ' sudah mempunyai akses ' + active[0].role + '. Tarik balik dahulu sebelum menukar peranan.');
    if ((bootstrap || []).map(function (x) { return String(x).trim().toLowerCase(); }).indexOf(e) >= 0)
      throw GsV3Error('CONFLICT', e + ' ialah admin utama (Script Property). Tiada geran tambahan diperlukan.');
    const g = { grantId: ctx.newId('GRT'), email: e, googleSub: '', role: role, status: 'ACTIVE', grantedBy: ctx.actor.email, grantedAt: gsv3Now_(ctx), revokedBy: '', revokedAt: '' };
    gsv3Commit_(ctx, 'GRANT_ADD', 'ROLE_GRANT', g.grantId, null, { email: e, role: role }, function () { ctx.store.insert('ROLE_GRANTS', g); });
    gsv3IdemMark_(ctx, idem, e);
    return gsv3GrantView_(g);
  });
}
/** Tarik balik akses. Pengesahan: taip e-mel penuh. Admin tidak boleh menarik akses sendiri (elak terkunci). Berkuat kuasa serta-merta pada sesi aktif. */
function gsv3SvcGrantRevoke_(ctx, grantId, confirm) {
  gsv3Require_(ctx.actor, 'access.manage');
  if (typeof grantId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/.test(grantId)) throw GsV3Error('VALIDATION', 'ID geran tidak sah.');
  return ctx.lock.withLock(function () {
    const idem = gsv3IdemKey_(ctx, 'GRANT_REVOKE', grantId);
    if (gsv3IdemPrior_(ctx, idem, grantId)) return Object.assign(gsv3GrantView_(ctx.store.get('ROLE_GRANTS', grantId)), { duplicate: true });
    const g = ctx.store.get('ROLE_GRANTS', grantId);
    if (!g) throw GsV3Error('NOT_FOUND', 'Geran tidak dijumpai.');
    if (g.status !== 'ACTIVE') throw GsV3Error('CONFLICT', 'Geran ini sudah tidak aktif.');
    const e = String(g.email).trim().toLowerCase();
    if (e === ctx.actor.email) throw GsV3Error('FORBIDDEN', 'Anda tidak boleh menarik balik akses anda sendiri.');
    if (String(confirm === undefined || confirm === null ? '' : confirm).trim().toLowerCase() !== e) throw GsV3Error('CONFIRM_REQUIRED', 'Taip e-mel penuh untuk mengesahkan.');
    const next = Object.assign({}, g, { status: 'REVOKED', revokedBy: ctx.actor.email, revokedAt: gsv3Now_(ctx) });
    gsv3Commit_(ctx, 'GRANT_REVOKE', 'ROLE_GRANT', grantId, { email: e, role: g.role, status: 'ACTIVE' }, { status: 'REVOKED' },
      function () { ctx.store.update('ROLE_GRANTS', grantId, next); });
    gsv3IdemMark_(ctx, idem, grantId);
    return gsv3GrantView_(next);
  });
}

// ===== GsV3Auth.js =====
/**
 * Generasi Sunnah V3 — Google Sign-In (pengerasan 29 Nov 2026, menggantikan aliran code + "PKCE" r1).
 *
 * KENYATAAN JUJUR: Google Identity Services (GIS) TIDAK menyokong PKCE (RFC 7636) untuk aliran popup
 * `initCodeClient`. Versi r1 menggelar pengesah tab sebagai "PKCE"; itu tidak tepat kerana Google tidak
 * pernah menerima code_challenge. r2 menggunakan aliran ID token GIS yang disokong rasmi:
 *
 *   1. Pelayar menjana `tabSecret` rawak dalam memori tab dan menghantar HANYA SHA-256(base64url)nya.
 *   2. Pelayan mencipta `nonce` sekali guna (256-bit, TTL 10 minit), menyimpan hash(nonce) -> {cabaran, portal}.
 *   3. GIS `google.accounts.id.initialize({ client_id, nonce })` + butang Google. Google menandatangani
 *      ID token (JWT) yang MENGANDUNGI nonce tersebut dan menghantarnya terus ke tab (callback).
 *   4. Pelayan: ambil & PADAM rekod nonce (sekali guna, walaupun langkah lain gagal), sahkan pengikat tab,
 *      sahkan tandatangan + tamat tempoh token melalui endpoint rasmi Google `oauth2.googleapis.com/tokeninfo`,
 *      kemudian semak sendiri iss, aud, azp, exp, iat, email_verified, sub dan nonce == nonce yang disimpan.
 *   5. Peranan ditentukan oleh senarai akaun diluluskan (V3_ROLE_GRANTS / bootstrap), BUKAN log masuk Google.
 *   6. Token sesi rawak 256-bit + token CSRF; hanya hash disimpan dalam cache pelayan.
 *
 * Tiada client secret diperlukan atau disimpan di mana-mana (Script Properties hanya menyimpan client ID awam).
 * Main semula (replay) ID token ditolak kerana nonce telah dipadam selepas penggunaan pertama.
 * Portal PARENT DIMATIKAN dalam fasa ini (GSV3_FEATURES.parentPortal = false, tiada suis runtime).
 *
 * env = { config:{clientId, bootstrapAdmins[]}, cache:{get,put,remove}, randomHex(n), sha256Hex(s),
 *         sha256B64Url(s), verifyIdToken(jwt)->claims (disahkan Google), now()->ms }
 */
const GSV3_AUTH = Object.freeze({
  nonceTtlSec: 600,
  sessionIdleSec: 1800,
  sessionAbsoluteSec: 4 * 3600,
  issuers: ['accounts.google.com', 'https://accounts.google.com'],
  clockSkewSec: 120,
  portals: ['STAFF', 'PARENT'],
  beginPerMinute: 30
});
/** Ciri yang dikunci dalam kod (bukan Script Properties) supaya tidak boleh dihidupkan secara tidak sengaja. */
const GSV3_FEATURES = Object.freeze({ parentPortal: false });

function gsv3AuthConfigured_(env) {
  const c = env && env.config;
  if (!c || !/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(String(c.clientId || '')))
    throw GsV3Error('NOT_CONFIGURED', 'Google Sign-In V3 belum dikonfigurasi untuk persekitaran ini.');
  return c;
}
function gsv3SafeEqual_(env, a, b) {
  const x = env.sha256Hex(String(a || '')), y = env.sha256Hex(String(b || ''));
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0 && x.length === y.length;
}
/** Had kadar kasar per minit (CacheService tidak atomik; cukup untuk menyekat banjir permintaan tanpa nama). */
function gsv3RateLimit_(env, bucket, limit) {
  const key = 'GSV3_RL_' + bucket + '_' + Math.floor(env.now() / 60000);
  const n = Number(env.cache.get(key) || 0);
  if (n >= limit) throw GsV3Error('RATE_LIMIT', 'Terlalu banyak cubaan log masuk. Tunggu seminit dan cuba lagi.');
  env.cache.put(key, String(n + 1), 120);
}

/** Langkah 2: cipta nonce sekali guna diikat pada cabaran tab dan portal. */
function gsv3AuthBegin_(env, challenge, portal) {
  const c = gsv3AuthConfigured_(env);
  if (typeof challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw GsV3Error('VALIDATION', 'Cabaran pengesahan tidak sah.');
  if (GSV3_AUTH.portals.indexOf(portal) < 0) throw GsV3Error('VALIDATION', 'Portal tidak sah.');
  if (portal === 'PARENT' && !GSV3_FEATURES.parentPortal) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
  gsv3RateLimit_(env, 'BEGIN', GSV3_AUTH.beginPerMinute);
  const nonce = env.randomHex(32);
  env.cache.put('GSV3_NONCE_' + env.sha256Hex(nonce), JSON.stringify({ challenge: challenge, portal: portal, exp: env.now() + GSV3_AUTH.nonceTtlSec * 1000 }), GSV3_AUTH.nonceTtlSec);
  return { nonce: nonce, clientId: c.clientId, expiresIn: GSV3_AUTH.nonceTtlSec };
}

/**
 * Sahkan tuntutan ID token yang telah disahkan tandatangannya oleh Google (tokeninfo).
 * Semakan diulang di sini supaya keputusan tidak bergantung pada satu lapisan sahaja.
 */
function gsv3VerifyGoogleClaims_(env, claims, clientId, nowMs, expectedNonce) {
  const now = Math.floor(nowMs / 1000);
  if (!claims || typeof claims !== 'object') throw GsV3Error('AUTH', 'Token Google tidak sah.');
  if (GSV3_AUTH.issuers.indexOf(claims.iss) < 0) throw GsV3Error('AUTH', 'Pengeluar token tidak sah.');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (aud.length !== 1 || aud[0] !== clientId || (claims.azp && claims.azp !== clientId)) throw GsV3Error('AUTH', 'Token bukan untuk aplikasi ini.');
  if (!(Number(claims.exp) > now - GSV3_AUTH.clockSkewSec)) throw GsV3Error('AUTH', 'Token Google telah tamat tempoh.');
  if (!(Number(claims.iat) <= now + GSV3_AUTH.clockSkewSec)) throw GsV3Error('AUTH', 'Masa token tidak sah.');
  if (typeof claims.nonce !== 'string' || !gsv3SafeEqual_(env, claims.nonce, expectedNonce)) throw GsV3Error('AUTH', 'Token log masuk tidak sepadan dengan sesi ini.');
  if (!(claims.email_verified === true || claims.email_verified === 'true')) throw GsV3Error('AUTH', 'E-mel Google belum disahkan.');
  const email = String(claims.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw GsV3Error('AUTH', 'E-mel Google tidak sah.');
  if (!/^\d{5,64}$/.test(String(claims.sub || ''))) throw GsV3Error('AUTH', 'Identiti Google tidak sah.');
  return { email: email, sub: String(claims.sub), name: String(claims.name || '').slice(0, 80) };
}

/**
 * Tentukan peranan. STAFF: mesti ada geran ACTIVE (atau e-mel bootstrap dalam konfigurasi).
 * Jika geran sudah dipin pada googleSub lain -> tolak. PARENT: hanya jika portal dibuka.
 */
function gsv3ResolveRole_(env, store, portal, identity) {
  if (portal === 'PARENT') {
    if (!GSV3_FEATURES.parentPortal) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
    return { role: 'PARENT' };
  }
  const grants = store.list('ROLE_GRANTS').filter(function (g) {
    return g.status === 'ACTIVE' && String(g.email).trim().toLowerCase() === identity.email && (g.role === 'ADMIN' || g.role === 'URUSETIA');
  });
  for (const g of grants) {
    if (g.googleSub && g.googleSub !== identity.sub) throw GsV3Error('FORBIDDEN', 'Akaun Google ini tidak sepadan dengan geran akses yang diluluskan.');
  }
  const boot = (env.config.bootstrapAdmins || []).map(function (e) { return String(e).trim().toLowerCase(); }).filter(Boolean);
  if (grants.some(function (g) { return g.role === 'ADMIN'; }) || boot.indexOf(identity.email) >= 0) return { role: 'ADMIN', grants: grants };
  if (grants.length) return { role: 'URUSETIA', grants: grants };
  throw GsV3Error('FORBIDDEN', 'Akaun ini tidak diluluskan untuk akses pentadbir/urusetia. Log masuk Google sahaja tidak memberi akses.');
}

/** Langkah 4–6: sahkan ID token, identiti dan peranan, cipta sesi. */
function gsv3AuthExchange_(env, store, nonce, tabSecret, credential) {
  const c = gsv3AuthConfigured_(env);
  if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce)) throw GsV3Error('AUTH', 'Sesi pengesahan tidak sah.');
  if (typeof tabSecret !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(tabSecret)) throw GsV3Error('AUTH', 'Pengikat tab tidak sah.');
  if (typeof credential !== 'string' || credential.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(credential))
    throw GsV3Error('AUTH', 'Token Google tidak sah.');
  const key = 'GSV3_NONCE_' + env.sha256Hex(nonce);
  const raw = env.cache.get(key);
  env.cache.remove(key); // sekali guna, walaupun langkah seterusnya gagal
  if (!raw) throw GsV3Error('AUTH', 'Sesi pengesahan tamat atau telah digunakan. Cuba log masuk semula.');
  const pending = JSON.parse(raw);
  if (!(pending.exp > env.now())) throw GsV3Error('AUTH', 'Sesi pengesahan tamat. Cuba log masuk semula.');
  if (!gsv3SafeEqual_(env, env.sha256B64Url(tabSecret), pending.challenge)) throw GsV3Error('AUTH', 'Pengesahan tab pelayar tidak sepadan.');
  const claims = env.verifyIdToken(credential, c);
  const identity = gsv3VerifyGoogleClaims_(env, claims, c.clientId, env.now(), nonce);
  const resolved = gsv3ResolveRole_(env, store, pending.portal, identity);
  // Pin geran pada identiti Google stabil (sub) semasa log masuk pertama.
  (resolved.grants || []).forEach(function (g) {
    if (!g.googleSub) store.update('ROLE_GRANTS', g.grantId, Object.assign({}, g, { googleSub: identity.sub }));
  });
  return gsv3SessionCreate_(env, identity, resolved.role);
}

function gsv3SessionCreate_(env, identity, role) {
  const token = env.randomHex(32), csrf = env.randomHex(16), now = env.now();
  const sess = { email: identity.email, sub: identity.sub, name: identity.name || '', role: role,
    csrf: env.sha256Hex(csrf), iat: now, abs: now + GSV3_AUTH.sessionAbsoluteSec * 1000 };
  env.cache.put('GSV3_SESS_' + env.sha256Hex(token), JSON.stringify(sess), GSV3_AUTH.sessionIdleSec);
  return { token: token, csrf: csrf, role: role, email: identity.email, name: sess.name, expiresIn: GSV3_AUTH.sessionIdleSec };
}

/**
 * Baca sesi untuk setiap permintaan. Mutasi wajib membawa token CSRF yang sepadan.
 * Peranan staf disemak semula terhadap geran semasa (pembatalan berkuat kuasa serta-merta).
 */
function gsv3SessionRead_(env, store, token, opts) {
  opts = opts || {};
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw GsV3Error('AUTH', 'Sila log masuk.');
  const key = 'GSV3_SESS_' + env.sha256Hex(token);
  const raw = env.cache.get(key);
  if (!raw) throw GsV3Error('AUTH', 'Sesi tamat. Sila log masuk semula.');
  const s = JSON.parse(raw);
  if (!(s.abs > env.now())) { env.cache.remove(key); throw GsV3Error('AUTH', 'Sesi tamat. Sila log masuk semula.'); }
  if (opts.mutate) {
    if (typeof opts.csrf !== 'string' || !/^[a-f0-9]{32}$/.test(opts.csrf) || !gsv3SafeEqual_(env, env.sha256Hex(opts.csrf), s.csrf))
      throw GsV3Error('CSRF', 'Token keselamatan tidak sah. Muat semula halaman dan log masuk semula.');
  }
  if (s.role === 'PARENT' && !GSV3_FEATURES.parentPortal) { env.cache.remove(key); throw GsV3Error('AUTH', 'Portal penjaga belum dibuka.'); }
  if (s.role === 'ADMIN' || s.role === 'URUSETIA') {
    let again = null;
    try { again = gsv3ResolveRole_(env, store, 'STAFF', { email: s.email, sub: s.sub }); } catch (_) { again = null; }
    if (!again || again.role !== s.role) {
      env.cache.remove(key);
      throw GsV3Error('AUTH', 'Akses akaun telah berubah. Sila log masuk semula.');
    }
  }
  env.cache.put(key, raw, GSV3_AUTH.sessionIdleSec); // sliding idle timeout
  return { email: s.email, sub: s.sub, role: s.role, name: s.name };
}
function gsv3SessionDestroy_(env, token) {
  if (typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) env.cache.remove('GSV3_SESS_' + env.sha256Hex(token));
  return { loggedOut: true };
}

// ===== GsV3Api.js =====
/**
 * Generasi Sunnah V3 — Penghala RPC (JSON melalui POST text/plain, sama seperti GS26/UPKK).
 * deps = { env (auth env), store, lock, now:()=>ms, newId:(p)=>string, sha256Hex, qaMode:boolean, logError }
 * Kelayakan sentiasa dalam badan POST, tidak pernah dalam URL.
 */
const GSV3_ACTIONS = Object.freeze({
  // tindakan: [bilangan argumen, jenis] ; jenis: public | session | mutate
  'v3.authBegin': [2, 'public'],
  'v3.authExchange': [3, 'public'],
  'v3.publicBatches': [0, 'public'],
  'v3.session': [1, 'session'],
  'v3.logout': [2, 'mutate'],
  'v3.batchList': [1, 'session'],
  'v3.batchGet': [2, 'session'],
  'v3.audit': [2, 'session'],
  'v3.auditVerify': [1, 'session'],
  'v3.qaReserve': [4, 'mutate'],
  'v3.grantList': [1, 'session'],
  'v3.grantAdd': [4, 'mutate'],
  'v3.grantRevoke': [4, 'mutate'],
  'v3.batchCreate': [4, 'mutate'],
  'v3.batchUpdate': [6, 'mutate'],
  'v3.batchStatus': [6, 'mutate'],
  'v3.batchDelete': [5, 'mutate'],
  'v3.registrationSubmit': [5, 'mutate'],
  'v3.myRecords': [2, 'session']
});

const GSV3_PARENT_ACTIONS = Object.freeze(['v3.publicBatches', 'v3.registrationSubmit', 'v3.myRecords']);

function gsv3HandleRpc_(input, deps) {
  let kind = 'public';
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw GsV3Error('VALIDATION', 'Format permintaan tidak sah.');
    const action = String(input.action || '');
    const spec = Object.prototype.hasOwnProperty.call(GSV3_ACTIONS, action) ? GSV3_ACTIONS[action] : null;
    if (!spec) throw GsV3Error('VALIDATION', 'Tindakan tidak sah.');
    const args = input.args;
    if (!Array.isArray(args) || args.length !== spec[0]) throw GsV3Error('VALIDATION', 'Parameter tidak sah.');
    kind = spec[1];
    // Portal penjaga dimatikan dalam fasa ini: tolak SEBELUM sebarang bacaan data.
    if (GSV3_PARENT_ACTIONS.indexOf(action) >= 0 && !GSV3_FEATURES.parentPortal) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
    const clientRid = gsv3ValidRequestId_(input.requestId) ? input.requestId : '';
    const requestId = clientRid || deps.newId('RQ');
    const sha = deps.sha256Hex || (deps.env && deps.env.sha256Hex);
    const ctxFor = function (actor) { return { store: deps.store, lock: deps.lock, now: deps.now, newId: deps.newId, sha256Hex: sha, actor: actor, requestId: requestId, idemKey: clientRid }; };
    let actor = null;
    if (kind !== 'public') actor = gsv3SessionRead_(deps.env, deps.store, args[0], { mutate: kind === 'mutate', csrf: args[1] });
    const ctx = ctxFor(actor);
    let data;
    switch (action) {
      case 'v3.authBegin': data = gsv3AuthBegin_(deps.env, args[0], args[1]); break;
      case 'v3.authExchange': data = gsv3AuthExchange_(deps.env, deps.store, args[0], args[1], args[2]); data.qa = !!deps.qaMode && data.role === 'ADMIN'; break;
      case 'v3.publicBatches': data = gsv3SvcPublicBatches_(ctx); break;
      case 'v3.session': data = { email: actor.email, role: actor.role, name: actor.name, qa: !!deps.qaMode && actor.role === 'ADMIN' }; break;
      case 'v3.logout': data = gsv3SessionDestroy_(deps.env, args[0]); break;
      case 'v3.batchList': data = gsv3SvcListBatches_(ctx); break;
      case 'v3.batchGet': data = gsv3SvcGetBatch_(ctx, args[1]); break;
      case 'v3.audit': data = gsv3SvcAudit_(ctx, args[1], 30); break;
      case 'v3.auditVerify': data = gsv3SvcAuditVerify_(ctx); break;
      case 'v3.grantList': data = gsv3SvcGrantList_(ctx, deps.env && deps.env.config && deps.env.config.bootstrapAdmins); break;
      case 'v3.grantAdd': data = gsv3SvcGrantAdd_(ctx, args[2], args[3], deps.env && deps.env.config && deps.env.config.bootstrapAdmins); break;
      case 'v3.grantRevoke': data = gsv3SvcGrantRevoke_(ctx, args[2], args[3]); break;
      case 'v3.qaReserve': data = gsv3SvcQaReserve_(ctx, args[2], args[3], !!deps.qaMode); break;
      case 'v3.batchCreate': data = gsv3SvcCreateBatch_(ctx, args[2], args[3]); break;
      case 'v3.batchUpdate': data = gsv3SvcUpdateBatch_(ctx, args[2], args[3], args[4], args[5]); break;
      case 'v3.batchStatus': data = gsv3SvcSetStatus_(ctx, args[2], args[3], args[4], args[5]); break;
      case 'v3.batchDelete': data = gsv3SvcDeleteBatch_(ctx, args[2], args[3], args[4]); break;
      case 'v3.registrationSubmit': data = gsv3SvcSubmitRegistration_(ctx, args[2], args[3], args[4]); break;
      case 'v3.myRecords': data = gsv3SvcMyRecords_(ctx, args[1] === '' ? null : args[1]); break;
    }
    return { ok: true, data: data };
  } catch (err) {
    if (gsv3IsError_(err)) {
      const out = { ok: false, code: err.gsv3Code, error: String(err.message).slice(0, 240) };
      if (err.gsv3Fields) out.fields = err.gsv3Fields;
      if (err.gsv3Uncertain) out.uncertain = true;
      return out;
    }
    // Ralat tidak dijangka: jangan dedahkan butiran dalaman. Mutasi mungkin separa berlaku.
    const out = { ok: false, code: 'INTERNAL', error: 'Ralat sistem. Muat semula dan semak keadaan sebelum mencuba lagi.' };
    if (kind === 'mutate') out.uncertain = true;
    if (deps && typeof deps.logError === 'function') deps.logError(err);
    return out;
  }
}

// ===== GsV3SheetStore.js =====
/**
 * Generasi Sunnah V3 — Stor Google Sheets (spreadsheet V3 STAGING yang berasingan).
 * Setiap jadual = satu tab dengan baris header tepat seperti GSV3_TABLES. Header berubah => gagal tertutup.
 * Nilai disimpan sebagai teks/nombor biasa; tiada formula; tiada pergantungan kedudukan baris untuk ID.
 */
function gsv3SheetStore_(spreadsheet) {
  if (!spreadsheet || typeof spreadsheet.getSheetByName !== 'function') throw new Error('Spreadsheet V3 tidak sah.');
  gsv3AssertNotProductionSheet_(spreadsheet);
  const cache = {};
  const tab = function (table) {
    const d = GSV3_TABLES[table];
    if (!d) throw new Error('Jadual tidak dikenali: ' + table);
    if (cache[table]) return cache[table];
    const sh = spreadsheet.getSheetByName(d.sheet);
    if (!sh) throw GsV3Error('NOT_CONFIGURED', 'Tab ' + d.sheet + ' belum wujud. Jalankan gsv3SetupStaging() dahulu.');
    const head = sh.getRange(1, 1, 1, d.columns.length).getValues()[0].map(String);
    if (head.some(function (h, i) { return h !== d.columns[i]; })) throw GsV3Error('INTEGRITY', 'Header ' + d.sheet + ' telah berubah. Operasi dihentikan.');
    cache[table] = { d: d, sh: sh };
    return cache[table];
  };
  const toCell = function (v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'number') return v;
    const s = String(v);
    // Cegah suntikan formula daripada input pengguna.
    return /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) && !/^\+\d{8,15}$/.test(s) ? "'" + s : s;
  };
  const fromRow = function (d, row) {
    const o = {};
    d.columns.forEach(function (c, i) {
      let v = row[i];
      if (v instanceof Date) v = gsv3FormatMyt_(v.getTime());
      if (v === 'TRUE') v = true; else if (v === 'FALSE') v = false;
      o[c] = v;
    });
    return o;
  };
  const rows = function (t) {
    const n = t.sh.getLastRow() - 1;
    if (n < 1) return [];
    return t.sh.getRange(2, 1, n, t.d.columns.length).getValues();
  };
  const store = {
    kind: 'sheets',
    list: function (table) { const t = tab(table); return rows(t).filter(function (r) { return String(r[0]) !== ''; }).map(function (r) { return fromRow(t.d, r); }); },
    get: function (table, id) {
      const t = tab(table);
      const r = rows(t).find(function (x) { return String(x[0]) === String(id); });
      return r ? fromRow(t.d, r) : null;
    },
    insert: function (table, record) {
      const t = tab(table);
      if (!record[t.d.key]) throw new Error('Kunci rekod tiada.');
      if (rows(t).some(function (x) { return String(x[0]) === String(record[t.d.key]); })) throw new Error('Kunci pendua: ' + record[t.d.key]);
      t.sh.appendRow(t.d.columns.map(function (c) { return toCell(record[c]); }));
      return record;
    },
    update: function (table, id, record) {
      const t = tab(table);
      if (record[t.d.key] !== id) throw new Error('Kunci rekod tidak boleh diubah.');
      const all = rows(t);
      const i = all.findIndex(function (x) { return String(x[0]) === String(id); });
      if (i < 0) throw new Error('Rekod tidak dijumpai: ' + id);
      t.sh.getRange(i + 2, 1, 1, t.d.columns.length).setValues([t.d.columns.map(function (c) { return toCell(record[c]); })]);
      return record;
    },
    getMeta: function (key) { const m = store.get('META', key); return m ? String(m.value) : null; },
    setMeta: function (key, value) {
      const m = store.get('META', key);
      const rec = { metaKey: key, value: String(value), updatedAt: gsv3FormatMyt_(Date.now()) };
      if (m) store.update('META', key, rec); else store.insert('META', rec);
    }
  };
  return store;
}

/** Kunci keselamatan: V3 staging TIDAK BOLEH menulis ke spreadsheet GS26 production. */
const GSV3_PRODUCTION_DENYLIST = Object.freeze(['1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc']);
function gsv3AssertNotProductionSheet_(spreadsheet) {
  const id = typeof spreadsheet.getId === 'function' ? String(spreadsheet.getId()) : '';
  if (!id || GSV3_PRODUCTION_DENYLIST.indexOf(id) >= 0) throw GsV3Error('PRODUCTION_LOCK', 'Spreadsheet GS26 production dikunci daripada V3. Gunakan spreadsheet staging berasingan.');
  for (const name of GSV3_FORBIDDEN_SHEETS) {
    if (spreadsheet.getSheetByName(name)) throw GsV3Error('PRODUCTION_LOCK', 'Spreadsheet ini mengandungi tab GS26 "' + name + '". V3 enggan beroperasi.');
  }
}

// ===== GsV3Main.js =====
/**
 * Generasi Sunnah V3 — Titik masuk web app STAGING.
 *
 * AMARAN: fail ini untuk projek Apps Script V3 STAGING yang BAHARU dan berasingan sahaja.
 *
 * PENGASINGAN PERINGKAT OAUTH: projek ini mesti TERIKAT (container-bound) pada spreadsheet V3 staging
 * dan hanya memohon skop `spreadsheets.currentonly`. Kod tidak memanggil SpreadsheetApp.openById, jadi
 * Google sendiri menghalang skrip ini daripada membuka mana-mana spreadsheet lain (termasuk GS26),
 * walaupun ia dideploy sebagai pemilik akaun yang mempunyai akses kepada GS26.
 * JANGAN tampal ke projek GAS GS26 "GenerasiSunnah" (deployment "GS26 V7 PRODUCTION"),
 * kerana doGet/doPost di sini akan bertembung dengan gas/Code.gs production.
 *
 * Script Properties yang diperlukan (tiada nilai dikodkan keras):
 *   GSV3_ENV                 'staging' (wajib; nilai lain ditolak dalam fasa ini)
 *   GSV3_SPREADSHEET_ID      ID spreadsheet V3 staging tempat skrip ini terikat (disemak sama dengan fail aktif)
 *   GSV3_OAUTH_CLIENT_ID     OAuth Web client ID khusus V3 (bukan klien UPKK). Nilai AWAM; tiada client secret
 *                            diperlukan kerana aliran ID token GIS disahkan melalui tokeninfo Google.
 *   GSV3_BOOTSTRAP_ADMINS    e-mel ADMIN awal, dipisah koma (pilihan; selebihnya melalui V3_ROLE_GRANTS)
 *   GSV3_QA_MODE             '1' untuk membenarkan probe serentak [QA] (ADMIN sahaja). Kosongkan selepas ujian.
 * Jika GSV3_OAUTH_CLIENT_SECRET wujud daripada versi r1, ia diabaikan dan boleh dipadam.
 */
function gsv3Config_() {
  const p = PropertiesService.getScriptProperties();
  const env = String(p.getProperty('GSV3_ENV') || '');
  if (env !== 'production' && env !== 'staging') throw GsV3Error('NOT_CONFIGURED', 'GSV3_ENV mesti "production" atau "staging".');
  const sheetId = String(p.getProperty('GSV3_SPREADSHEET_ID') || '');
  if (!/^[A-Za-z0-9_-]{25,}$/.test(sheetId)) throw GsV3Error('NOT_CONFIGURED', 'GSV3_SPREADSHEET_ID belum ditetapkan.');
  if (GSV3_PRODUCTION_DENYLIST.indexOf(sheetId) >= 0) throw GsV3Error('PRODUCTION_LOCK', 'GSV3_SPREADSHEET_ID menunjuk ke spreadsheet GS26 production. Ditolak.');
  return {
    env: env, spreadsheetId: sheetId,
    clientId: String(p.getProperty('GSV3_OAUTH_CLIENT_ID') || '').trim(),
    qaMode: String(p.getProperty('GSV3_QA_MODE') || '') === '1',
    bootstrapAdmins: String(p.getProperty('GSV3_BOOTSTRAP_ADMINS') || '').split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean)
  };
}

/** Spreadsheet terikat SAHAJA. ID mesti sepadan dengan Script Property (mengesan tampalan ke projek salah). */
function gsv3OpenBoundSpreadsheet_(config) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw GsV3Error('NOT_CONFIGURED', 'Projek V3 mesti terikat pada spreadsheet V3 staging (Extensions > Apps Script).');
  const id = ss.getId();
  if (GSV3_PRODUCTION_DENYLIST.indexOf(id) >= 0) throw GsV3Error('PRODUCTION_LOCK', 'Skrip V3 terikat pada spreadsheet GS26 production. Ditolak.');
  if (id !== config.spreadsheetId) throw GsV3Error('PRODUCTION_LOCK', 'Spreadsheet terikat tidak sepadan dengan GSV3_SPREADSHEET_ID. Ditolak.');
  return ss;
}

function gsv3HexOf_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }

/** Persekitaran sebenar Google: CacheService, UrlFetchApp, Utilities. */
function gsv3GasEnv_(config) {
  const cache = CacheService.getScriptCache();
  return {
    config: config,
    cache: { get: function (k) { return cache.get(k); }, put: function (k, v, t) { cache.put(k, v, t); }, remove: function (k) { cache.remove(k); } },
    randomHex: function (n) {
      // Utilities.getUuid() menggunakan sumber rawak kriptografi pelayan; dicampur melalui SHA-256.
      let out = '';
      while (out.length < n * 2) out += gsv3HexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + out));
      return out.slice(0, n * 2);
    },
    sha256Hex: function (s) { return gsv3HexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); },
    sha256B64Url: function (s) {
      return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.US_ASCII)).replace(/=+$/, '');
    },
    /**
     * Pengesahan tandatangan RS256 + tamat tempoh oleh Google sendiri (Apps Script tiada API pengesahan RSA).
     * Endpoint rasmi: https://developers.google.com/identity/sign-in/web/backend-auth (tokeninfo).
     * Tuntutan kemudian disemak semula oleh gsv3VerifyGoogleClaims_.
     */
    verifyIdToken: function (idToken) {
      let res;
      try {
        res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { method: 'get', muteHttpExceptions: true, followRedirects: false });
      } catch (_) { throw GsV3Error('AUTH_UNAVAILABLE', 'Pengesahan Google tidak dapat dihubungi. Cuba lagi sebentar.'); }
      const code = res.getResponseCode();
      if (code >= 500) throw GsV3Error('AUTH_UNAVAILABLE', 'Pengesahan Google tidak dapat dihubungi. Cuba lagi sebentar.');
      if (code !== 200) throw GsV3Error('AUTH', 'Google menolak token log masuk. Cuba sekali lagi.');
      try { return JSON.parse(res.getContentText()); } catch (_) { throw GsV3Error('AUTH', 'Jawapan pengesahan Google tidak sah.'); }
    },
    now: function () { return Date.now(); }
  };
}

function gsv3GasLock_() {
  return { withLock: function (fn) {
    const lock = LockService.getScriptLock();
    // Tunggu maksimum 10 s; jika gagal, TIADA tulisan berlaku dan klien diberitahu dengan pasti (bukan uncertain).
    if (!lock.tryLock(10000)) throw GsV3Error('BUSY', 'Sistem sedang sibuk. Cuba lagi sebentar. Tiada perubahan dibuat.');
    try { return fn(); } finally { lock.releaseLock(); }
  } };
}

function gsv3GasDeps_() {
  const config = gsv3Config_();
  return {
    env: gsv3GasEnv_(config),
    store: gsv3SheetStore_(gsv3OpenBoundSpreadsheet_(config)),
    lock: gsv3GasLock_(),
    now: function () { return Date.now(); },
    sha256Hex: function (s) { return gsv3HexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); },
    qaMode: config.qaMode,
    newId: function (prefix) { return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20).toUpperCase(); },
    logError: function (e) { console.error('GSV3 ' + (e && e.stack || e)); }
  };
}

function doPost(e) {
  const out = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    const raw = e && e.postData && String(e.postData.contents || '');
    if (!raw || raw.length > 16384) return out({ ok: false, code: 'VALIDATION', error: 'Permintaan tidak sah.' });
    let input;
    try { input = JSON.parse(raw); } catch (_) { return out({ ok: false, code: 'VALIDATION', error: 'JSON tidak sah.' }); }
    return out(gsv3HandleRpc_(input, gsv3GasDeps_()));
  } catch (err) {
    if (gsv3IsError_(err)) return out({ ok: false, code: err.gsv3Code, error: String(err.message).slice(0, 240) });
    console.error('GSV3 doPost ' + (err && err.stack || err));
    return out({ ok: false, code: 'INTERNAL', error: 'Ralat sistem.' });
  }
}

function doGet() {
  let status;
  try { const c = gsv3Config_(); status = { ok: true, service: 'gsv3', env: c.env, schema: GSV3_SCHEMA_VERSION, googleConfigured: /\.apps\.googleusercontent\.com$/.test(c.clientId), parentPortal: GSV3_FEATURES.parentPortal, qaMode: c.qaMode }; }
  catch (e) { status = { ok: false, service: 'gsv3', error: e.message }; }
  return ContentService.createTextOutput(JSON.stringify(status)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Jalankan SEKALI dari editor projek V3 staging. Mencipta tab V3_* dalam spreadsheet staging kosong
 * dan menyemai rekod LEGACY GS26 baca-sahaja. Enggan berjalan pada spreadsheet GS26.
 */
function gsv3SetupStaging() {
  const config = gsv3Config_();
  const ss = gsv3OpenBoundSpreadsheet_(config);
  gsv3AssertNotProductionSheet_(ss);
  const created = [];
  Object.keys(GSV3_TABLES).forEach(function (t) {
    const d = GSV3_TABLES[t];
    let sh = ss.getSheetByName(d.sheet);
    if (!sh) {
      sh = ss.insertSheet(d.sheet);
      sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), d.columns.length).setNumberFormat('@');
      sh.getRange(1, 1, 1, d.columns.length).setValues([d.columns]).setFontWeight('bold');
      sh.setFrozenRows(1);
      created.push(d.sheet);
    }
  });
  const store = gsv3SheetStore_(ss);
  gsv3LegacyBatchRecords_().forEach(function (b) { if (!store.get('BATCHES', b.batchId)) store.insert('BATCHES', b); });
  gsv3LegacySessionRecords_().forEach(function (s) { if (!store.get('ATTENDANCE_SESSIONS', s.sessionId)) store.insert('ATTENDANCE_SESSIONS', s); });
  if (!store.getMeta('BATCH_SEQ_2026')) store.setMeta('BATCH_SEQ_2026', 2); // GS2026-B01/B02 = GS26 legasi
  if (!store.getMeta('SCHEMA_VERSION')) store.setMeta('SCHEMA_VERSION', GSV3_SCHEMA_VERSION);
  return 'V3 staging sedia. Tab baharu: ' + (created.join(', ') || 'tiada') + '. Tiada data GS26 disentuh.';
}
