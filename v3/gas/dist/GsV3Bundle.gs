/* Generasi Sunnah V3 STAGING — himpunan pelayan (dijana, JANGAN sunting terus; sunting v3/gas/*.js).
 * Tampal ke: spreadsheet "GS V3 STAGING" > Extensions > Apps Script (projek TERIKAT). BUKAN projek GS26.
 * Kandungan sha256/16: 84e94fdb645e4df7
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
const GSV3_SCHEMA_VERSION = 'gsv3-schema-2026-12-06-r4';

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
    // r3: lajur BARU hanya ditambah di HUJUNG (gsv3MigrateSchemaR3); susunan lama tidak berubah.
    columns: ['guardianId', 'googleSub', 'email', 'emailVerified', 'fullName', 'phoneE164', 'status', 'createdAt', 'updatedAt', 'relationship']
  },
  PARTICIPANTS: {
    sheet: 'V3_PARTICIPANTS', key: 'participantId',
    columns: ['participantId', 'fullName', 'nameKey', 'birthDate', 'gender', 'medicalNotes', 'createdAt', 'createdBy', 'updatedAt', 'school']
  },
  GUARDIAN_LINKS: {
    sheet: 'V3_GUARDIAN_LINKS', key: 'linkId',
    // Akses penjaga hanya melalui pautan VERIFIED. Pautan dicipta pelayan, tidak dipercayai daripada pelayar.
    columns: ['linkId', 'guardianId', 'participantId', 'relationship', 'status', 'method', 'verifiedAt', 'verifiedBy', 'revokedAt', 'revokedBy']
  },
  REGISTRATIONS: {
    sheet: 'V3_REGISTRATIONS', key: 'registrationId',
    columns: ['registrationId', 'batchId', 'participantId', 'guardianId', 'status', 'receiptNo', 'feeSenAtRegistration',
      'reservationId', 'idempotencyKey', 'createdAt', 'updatedAt', 'cancelledAt', 'cancelledBy', 'legacyRef',
      // r3: borang ibu bapa (snapshot setiap pendaftaran; data kesihatan disimpan di sini, bukan pada profil peserta)
      'registrationNo', 'requestHash', 'school', 'allergyHas', 'allergyDetails', 'healthHas', 'healthDetails',
      'emergencyName', 'emergencyRelationship', 'emergencyPhone', 'consentParticipation', 'consentMedia', 'consentAt',
      'rejectReason', 'rejectDeadline', 'confirmedAt', 'confirmedBy', 'currentPaymentId', 'version', 'assistedBy']
  },
  QUOTA_RESERVATIONS: {
    sheet: 'V3_QUOTA_RESERVATIONS', key: 'reservationId',
    columns: ['reservationId', 'batchId', 'idempotencyKey', 'status', 'expiresAt', 'registrationId', 'createdAt', 'updatedAt', 'holderSub']
  },
  PAYMENTS: {
    sheet: 'V3_PAYMENTS', key: 'paymentId',
    // Satu baris = SATU cubaan slip. Slip lama tidak dipadam (audit). proofFileId TIDAK PERNAH dihantar ke pelayar.
    columns: ['paymentId', 'registrationId', 'amountSen', 'currency', 'method', 'proofFileId', 'status', 'verifiedAt', 'verifiedBy', 'createdAt', 'updatedAt',
      'attemptNo', 'payerName', 'paidOn', 'transactionRef', 'transactionRefKey', 'proofMime', 'proofBytes', 'proofSha256',
      'receiptNo', 'rejectedAt', 'rejectedBy', 'rejectReason']
  },
  OPERATIONS: {
    sheet: 'V3_OPERATIONS', key: 'opId',
    // Jurnal operasi berbilang langkah (Sheets + Drive). Membolehkan sambung semula selepas kegagalan separa.
    columns: ['opId', 'kind', 'actorSub', 'requestHash', 'stage', 'refsJson', 'createdAt', 'updatedAt']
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
  registrationStatus: ['PENDING_PAYMENT', 'PAYMENT_REJECTED', 'CONFIRMED', 'CANCELLED'],
  reservationStatus: ['HELD', 'CONVERTED', 'RELEASED'],
  paymentStatus: ['PENDING', 'VERIFIED', 'REJECTED', 'REFUNDED'],
  linkStatus: ['PENDING', 'VERIFIED', 'REVOKED'],
  grantStatus: ['ACTIVE', 'REVOKED'],
  role: ['ADMIN', 'URUSETIA', 'PARENT'],
  certificateStatus: ['DRAFT', 'ISSUED', 'REVOKED'],
  opStage: ['ALLOCATED', 'STORED', 'COMMITTED', 'FAILED', 'ABANDONED']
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

// ===== GsV3ParentDomain.js =====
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
function gsv3ReserveSeatUnlocked_(ctx, batch, key, holderSub) {
  const now = ctx.now();
  const holds = ctx.store.list('QUOTA_RESERVATIONS');
  const mine = holds.find(function (h) { return h.batchId === batch.batchId && h.idempotencyKey === key; });
  // r3: tempahan diikat pada pelaku (googleSub). Kunci milik pelaku lain tidak boleh digunakan semula.
  if (mine && String(mine.holderSub || '') !== String(holderSub || '')) throw GsV3Error('CONFLICT', 'Kunci permintaan telah digunakan.');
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
    expiresAt: gsv3FormatMyt_(now + GSV3_LIMITS.reservationTtlMs), registrationId: '', createdAt: gsv3Now_(ctx), updatedAt: gsv3Now_(ctx), holderSub: holderSub || '' };
  ctx.store.insert('QUOTA_RESERVATIONS', rec);
  return { reservation: rec, reused: false };
}
/* r3: pendaftaran ibu bapa, Rekod Anak Saya, senarai batch dibuka dan Payment Administration kini dalam GsV3Parent.js
 * (menggantikan versi asas r2; tiada laluan pendaftaran selari). */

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
    const res = gsv3ReserveSeatUnlocked_(ctx, batch, key, 'qa:' + ctx.actor.sub);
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

// ===== GsV3Parent.js =====
/**
 * Generasi Sunnah V3 — Pendaftaran ibu bapa (Fasa B) + Payment Administration (Fasa C). r3, 5 Dis 2026.
 *
 * ctx (sama seperti GsV3Service) + ctx.slips (storan slip peribadi) + ctx.parent = {enabled, qaOnly}.
 *
 * Prinsip:
 *  - Semua semakan di pelayan; identiti ibu bapa = googleSub yang disahkan (bukan e-mel daripada pelayar).
 *  - Pemilikan diperiksa pada SETIAP operasi (penjaga -> pautan VERIFIED -> peserta -> pendaftaran).
 *  - Operasi berbilang langkah (kunci -> Drive -> kunci) dijurnal dalam V3_OPERATIONS supaya cubaan semula dengan
 *    kunci yang sama MENYAMBUNG (tiada pendua fail, baris atau nombor) selepas kegagalan separa.
 *  - Idempotensi diikat pada pelaku + hash kandungan (requestHash). Kunci sama + kandungan lain = IDEMPOTENCY_MISMATCH.
 *  - Nombor kekal (D/R) daripada kaunter high-water per batch dalam V3_META, diambil di bawah kunci, tidak dikitar semula.
 *  - ID fail Drive TIDAK PERNAH dihantar ke pelayar. Slip dibaca melalui skrip oleh ADMIN sahaja dan direkod dalam audit.
 */
const GSV3_UPLOAD_LEASE_MS = 90 * 1000;
const GSV3_OPS_STALE_MS = 10 * 60 * 1000;

/* ----------------------------- Utiliti dalaman ----------------------------- */
function gsv3ParentReady_(ctx) {
  if (!ctx.parent || ctx.parent.enabled !== true) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
}
/** Batch yang boleh didaftar oleh ibu bapa. Mod QA staging: HANYA batch bernama "[QA] ..." (gagal tertutup). */
function gsv3ParentBatch_(ctx, batchId) {
  const b = gsv3ActiveBatch_(ctx, batchId);
  if (b.source !== 'V3') throw GsV3Error('READ_ONLY', 'Pendaftaran GS26 diurus oleh borang asal.');
  if (ctx.parent && ctx.parent.qaOnly && String(b.name).indexOf('[QA]') !== 0) throw GsV3Error('FORBIDDEN', 'Persekitaran QA: hanya batch berlabel [QA] boleh didaftar.');
  return b;
}
function gsv3GuardianOf_(ctx) {
  const sub = ctx.actor && ctx.actor.sub;
  if (!/^\d{5,64}$/.test(String(sub || ''))) throw GsV3Error('AUTH', 'Identiti Google tidak sah.');
  const list = ctx.store.list('GUARDIANS');
  const bySub = list.find(function (x) { return String(x.googleSub) === String(sub); });
  if (bySub) return bySub;
  // r4: rekod yang didaftarkan oleh urusetia (PENDING_CLAIM) dimiliki oleh e-mel Google ibu bapa (keputusan Burn 6 Dis).
  // E-mel datang daripada ID token Google yang disahkan (email_verified wajib dalam GsV3Auth).
  if (ctx.actor.role === 'PARENT' && ctx.actor.email) {
    const em = String(ctx.actor.email).toLowerCase();
    return list.find(function (x) { return x.status === 'PENDING_CLAIM' && String(x.email).toLowerCase() === em; }) || null;
  }
  return null;
}
function gsv3OwnedParticipantIds_(ctx, guardian) {
  if (!guardian) return [];
  return ctx.store.list('GUARDIAN_LINKS').filter(function (l) { return l.guardianId === guardian.guardianId && l.status === 'VERIFIED'; })
    .map(function (l) { return l.participantId; });
}
/** Pendaftaran milik pelaku (penjaga + pautan VERIFIED ke peserta). Selain itu FORBIDDEN (tiada beza "tiada" vs "bukan milik"). */
function gsv3OwnedRegistration_(ctx, registrationId) {
  if (typeof registrationId !== 'string' || !/^REG-[A-Za-z0-9-]{4,40}$/.test(registrationId)) throw GsV3Error('VALIDATION', 'Rekod pendaftaran tidak sah.');
  const g = gsv3GuardianOf_(ctx);
  const reg = ctx.store.get('REGISTRATIONS', registrationId);
  if (!g || !reg || reg.guardianId !== g.guardianId || gsv3OwnedParticipantIds_(ctx, g).indexOf(reg.participantId) < 0)
    throw GsV3Error('FORBIDDEN', 'Rekod ini tidak dipaut kepada akaun anda.');
  return { guardian: g, reg: reg };
}
/** Kaunter nombor kekal per batch per jenis (D/R). High-water ditulis DAHULU; nombor tidak pernah dikitar semula. */
function gsv3NextNoUnlocked_(ctx, batchId, kind) {
  const key = 'NUM_' + kind + '_' + batchId;
  let seq = Number(ctx.store.getMeta(key) || 0);
  if (!Number.isInteger(seq) || seq < 0) throw GsV3Error('INTEGRITY', 'Kaunter nombor rosak. Tiada perubahan dibuat.');
  const field = kind === 'D' ? 'registrationNo' : 'receiptNo';
  const used = {};
  if (kind === 'S') ctx.store.list('CERTIFICATES').forEach(function (c) { if (c.certificateNo) used[String(c.certificateNo)] = true; });
  else ctx.store.list('REGISTRATIONS').forEach(function (r) { if (r[field]) used[String(r[field])] = true; });
  if (kind === 'R') ctx.store.list('PAYMENTS').forEach(function (p) { if (p.receiptNo) used[String(p.receiptNo)] = true; });
  let no;
  do { seq++; no = gsv3PermanentNo_(batchId, kind, seq); } while (used[no]);
  ctx.store.setMeta(key, seq);
  return no;
}
/** Sapuan masa: tempahan tamat -> RELEASED; bayaran ditolak melepasi 48 jam -> CANCELLED (tempat dilepaskan). Di bawah kunci. */
function gsv3SweepUnlocked_(ctx) {
  const now = ctx.now(), stamp = gsv3Now_(ctx);
  ctx.store.list('QUOTA_RESERVATIONS').forEach(function (h) {
    if (h.status === 'HELD' && gsv3ParseMyt_(String(h.expiresAt)) <= now)
      ctx.store.update('QUOTA_RESERVATIONS', h.reservationId, Object.assign({}, h, { status: 'RELEASED', updatedAt: stamp }));
  });
  ctx.store.list('REGISTRATIONS').forEach(function (r) {
    if (r.status !== 'PAYMENT_REJECTED') return;
    const dl = gsv3ParseMyt_(String(r.rejectDeadline));
    if (dl === null || dl > now) return;
    const next = Object.assign({}, r, { status: 'CANCELLED', cancelledAt: stamp, cancelledBy: 'system:48h', updatedAt: stamp, version: Number(r.version || 1) + 1 });
    const sys = Object.assign({}, ctx, { actor: { email: 'system', role: 'SYSTEM', sub: '' } });
    gsv3Commit_(sys, 'REG_EXPIRE_48H', 'REGISTRATION', r.registrationId, { status: r.status }, { status: 'CANCELLED', registrationNo: r.registrationNo },
      function () { ctx.store.update('REGISTRATIONS', r.registrationId, next); });
  });
}
function gsv3HoldActive_(h, now) { return !!h && h.status === 'HELD' && gsv3ParseMyt_(String(h.expiresAt)) > now; }
function gsv3OpRefs_(op) { try { return JSON.parse(String(op.refsJson || '{}')); } catch (_) { throw GsV3Error('INTEGRITY', 'Jurnal operasi rosak.'); } }
function gsv3OpSave_(ctx, op, refs, stage) {
  const next = Object.assign({}, op, { refsJson: JSON.stringify(refs), stage: stage || op.stage, updatedAt: gsv3Now_(ctx) });
  ctx.store.update('OPERATIONS', op.opId, next);
  return next;
}
function gsv3OpIdFor_(ctx, kind, key) { return 'OP-' + ctx.sha256Hex(kind + '|' + ctx.actor.sub + '|' + key).slice(0, 32).toUpperCase(); }

/* ----------------------------- Paparan ----------------------------- */
function gsv3PaymentPublicView_(p) {
  // TIADA proofFileId / sha / bait mentah.
  return { paymentId: p.paymentId, attemptNo: Number(p.attemptNo || 1), status: p.status, amountSen: Number(p.amountSen), method: p.method === 'CASH' ? 'CASH' : 'SLIP',
    payerName: p.payerName, paidOn: p.paidOn, reference: p.transactionRef, proofMime: p.proofMime, createdAt: p.createdAt,
    rejectReason: p.status === 'REJECTED' ? String(p.rejectReason || '') : '', receiptNo: p.status === 'VERIFIED' ? String(p.receiptNo || '') : '' };
}
function gsv3ParentRegView_(ctx, reg, batch) {
  const pays = ctx.store.list('PAYMENTS').filter(function (p) { return p.registrationId === reg.registrationId; })
    .sort(function (a, b) { return Number(a.attemptNo) - Number(b.attemptNo); }).map(gsv3PaymentPublicView_);
  const b = batch || ctx.store.get('BATCHES', reg.batchId) || {};
  return { registrationId: reg.registrationId, registrationNo: reg.registrationNo, batchId: reg.batchId, batchName: b.name || reg.batchId,
    startAt: b.startAt || '', endAt: b.endAt || '', venue: b.venue || '',
    status: reg.status, statusLabel: GSV3_REG_STATUS_LABELS[reg.status] || reg.status, feeSen: Number(reg.feeSenAtRegistration),
    receiptNo: reg.status === 'CONFIRMED' ? String(reg.receiptNo || '') : '', rejectReason: reg.status === 'PAYMENT_REJECTED' ? String(reg.rejectReason || '') : '',
    rejectDeadline: reg.status === 'PAYMENT_REJECTED' ? String(reg.rejectDeadline || '') : '', createdAt: reg.createdAt, payments: pays,
    certificateNo: gsv3IssuedCertNo_(ctx, reg.registrationId) };
}

/* ----------------------------- Senarai batch dibuka (awam) ----------------------------- */
function gsv3SvcPublicBatches_(ctx) {
  gsv3ParentReady_(ctx);
  if (!gsv3PortalOpen_(ctx)) return [];
  const now = ctx.now();
  const regs = ctx.store.list('REGISTRATIONS'), holds = ctx.store.list('QUOTA_RESERVATIONS');
  return ctx.store.list('BATCHES').filter(function (b) {
    return !b.deletedAt && b.source === 'V3' && b.status === 'OPEN' && (!ctx.parent.qaOnly || String(b.name).indexOf('[QA]') === 0);
  }).map(function (b) {
    const s = gsv3BatchStats_(b.batchId, regs, holds, now);
    return { batchId: b.batchId, name: b.name, description: b.description || '', programmeType: b.programmeType, startAt: b.startAt, endAt: b.endAt,
      registrationOpensAt: b.registrationOpensAt, registrationClosesAt: b.registrationClosesAt, feeSen: Number(b.feeSen), venue: b.venue || '',
      quota: Number(b.quota), remaining: Math.max(0, Number(b.quota) - s.used), registrationState: gsv3RegistrationState_(b, s, now) };
  }).sort(function (a, b) { return String(a.startAt).localeCompare(String(b.startAt)); });
}

/* ----------------------------- Profil & Rekod Anak Saya ----------------------------- */
function gsv3SvcParentProfile_(ctx) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'registration.mine');
  const g = gsv3GuardianOf_(ctx);
  const ids = gsv3OwnedParticipantIds_(ctx, g);
  const children = ctx.store.list('PARTICIPANTS').filter(function (p) { return ids.indexOf(p.participantId) >= 0; }).map(function (p) {
    return { participantId: p.participantId, fullName: p.fullName, gender: p.gender, birthDate: p.birthDate, school: p.school || '' };
  });
  return { email: ctx.actor.email, guardian: g ? { fullName: g.fullName, relationship: g.relationship || '', phone: g.phoneE164 } : null, children: children };
}
function gsv3SvcMyRecords_(ctx, participantId) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'registration.mine');
  const g = gsv3GuardianOf_(ctx);
  const linked = gsv3OwnedParticipantIds_(ctx, g);
  if (participantId !== undefined && participantId !== null && linked.indexOf(participantId) < 0)
    throw GsV3Error('FORBIDDEN', 'Rekod peserta ini tidak dipaut kepada akaun anda.');
  const want = participantId ? [participantId] : linked;
  const regs = ctx.store.list('REGISTRATIONS').filter(function (r) { return g && r.guardianId === g.guardianId; });
  const now = ctx.now();
  return { participants: ctx.store.list('PARTICIPANTS').filter(function (p) { return want.indexOf(p.participantId) >= 0; }).map(function (p) {
    return { participantId: p.participantId, fullName: p.fullName, gender: p.gender, birthDate: p.birthDate, school: p.school || '',
      ageToday: gsv3AgeOn_(String(p.birthDate), gsv3MytDate_(now)),
      registrations: regs.filter(function (r) { return r.participantId === p.participantId; })
        .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
        .map(function (r) { return gsv3ParentRegView_(ctx, r); }) };
  }) };
}

/* ----------------------------- Langkah 2: tahan tempat 15 minit ----------------------------- */
function gsv3SvcParentHold_(ctx, batchId, key) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'registration.submit');
  if (!gsv3ValidRequestId_(key)) throw GsV3Error('VALIDATION', 'Kunci idempotensi tidak sah.');
  gsv3GuardianOf_(ctx); // sahkan sub
  return ctx.lock.withLock(function () {
    gsv3SweepUnlocked_(ctx);
    gsv3PortalOpenOrThrow_(ctx);
    const batch = gsv3ParentBatch_(ctx, batchId), now = ctx.now(), sub = String(ctx.actor.sub);
    // Satu tempahan aktif sahaja bagi setiap akaun bagi setiap batch (elak seorang memonopoli tempat).
    const existing = ctx.store.list('QUOTA_RESERVATIONS').find(function (h) {
      return h.batchId === batch.batchId && String(h.holderSub) === sub && gsv3HoldActive_(h, now);
    });
    const r = existing ? { reservation: existing, reused: true } : gsv3ReserveSeatUnlocked_(ctx, batch, key, sub);
    const stats = gsv3StatsFor_(ctx, batch.batchId);
    return { reservationId: r.reservation.reservationId, holdKey: r.reservation.idempotencyKey, expiresAt: r.reservation.expiresAt, reused: r.reused,
      remaining: Math.max(0, Number(batch.quota) - stats.used), feeSen: Number(batch.feeSen) };
  });
}

/* ----------------------------- Langkah 9: hantar pendaftaran ----------------------------- */
/**
 * Fasa 1 (kunci): idempotensi, pemilikan, pendua, tempat (tahan/sambung), peruntukan ID, jurnal ALLOCATED + pajakan muat naik.
 * Fasa 2 (tanpa kunci): simpan slip dalam Drive peribadi (idempoten ikut opId), jurnal STORED.
 * Fasa 3 (kunci): No. Daftar (high-water dahulu), audit write-ahead, tulis baris yang belum wujud sahaja, COMMITTED.
 */
function gsv3SvcRegSubmit_(ctx, payload, key) {
  gsv3ParentReady_(ctx);
  if (!ctx.assist) gsv3Require_(ctx.actor, 'registration.submit'); // r4: laluan urusetia disemak dalam gsv3SvcAssistSubmit_
  if (!gsv3ValidRequestId_(key)) throw GsV3Error('VALIDATION', 'Kunci idempotensi tidak sah.');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw GsV3Error('VALIDATION', 'Borang tidak sah.');
  const cash = !!(ctx.assist && ctx.assist.cash);
  gsv3GuardianOf_(ctx);
  const batch0 = gsv3ParentBatch_(ctx, payload.batchId);
  const res = gsv3ValidateParentRegistration_(payload, batch0, ctx.now());
  if (gsv3HasErrors_(res.errors)) throw GsV3Error('VALIDATION', 'Semak semula medan yang ditanda.', res.errors);
  const slip = cash ? { mime: '', bytes: 0, ext: '' } : gsv3InspectSlip_(payload.slip);
  const v = res.value;
  const slipSha = cash ? 'CASH' : ctx.sha256Hex(payload.slip.base64);
  const holdKey = payload.holdKey === undefined || payload.holdKey === '' ? '' : payload.holdKey;
  if (holdKey && !gsv3ValidRequestId_(holdKey)) throw GsV3Error('VALIDATION', 'Kunci tempahan tidak sah.');
  const requestHash = ctx.sha256Hex(ctx.actor.sub + '|' + payload.batchId + '|' + gsv3Canonical_(v) + '|' + slip.mime + '|' + slipSha);
  const opId = gsv3OpIdFor_(ctx, 'REG', key);

  /* ---------- Fasa 1 ---------- */
  const p1 = ctx.lock.withLock(function () {
    const now = ctx.now();
    let op = ctx.store.get('OPERATIONS', opId);
    // Jurnal dahulu: pendaftaran mungkin sudah ditulis oleh cubaan yang gagal separa (belum COMMITTED) -> sambung, bukan "selesai".
    const prior = ctx.store.list('REGISTRATIONS').find(function (r) { return r.idempotencyKey === key; });
    if (prior && (!op || op.stage === 'COMMITTED')) {
      const g0 = gsv3GuardianOf_(ctx);
      if (!g0 || prior.guardianId !== g0.guardianId) throw GsV3Error('CONFLICT', 'Kunci permintaan telah digunakan.');
      if (String(prior.requestHash) !== requestHash) throw GsV3Error('IDEMPOTENCY_MISMATCH', 'Kunci permintaan ini sudah digunakan untuk kandungan lain. Muat semula borang.');
      return { done: prior };
    }
    if (op) {
      if (String(op.actorSub) !== String(ctx.actor.sub) || String(op.requestHash) !== requestHash)
        throw GsV3Error('IDEMPOTENCY_MISMATCH', 'Kunci permintaan ini sudah digunakan untuk kandungan lain. Muat semula borang.');
      if (op.stage === 'ABANDONED' || op.stage === 'FAILED') throw GsV3Error('CONFLICT', 'Permintaan ini telah ditamatkan. Mulakan pendaftaran semula.');
      const refs = gsv3OpRefs_(op);
      if (op.stage === 'COMMITTED') return { done: ctx.store.get('REGISTRATIONS', refs.registrationId) };
      if (refs.uploadLease && refs.uploadLease > now && !refs.fileId) throw GsV3Error('IN_PROGRESS', 'Penghantaran anda sedang diproses. Tunggu sebentar; jangan tekan Hantar lagi.');
      refs.uploadLease = now + GSV3_UPLOAD_LEASE_MS;
      return { op: gsv3OpSave_(ctx, op, refs) };
    }
    gsv3SweepUnlocked_(ctx);
    gsv3PortalOpenOrThrow_(ctx); // penghantaran BAHARU sahaja; cuba semula operasi sedia ada dibenarkan selesai
    const batch = gsv3ParentBatch_(ctx, payload.batchId);
    const g = gsv3GuardianOf_(ctx);
    const owned = gsv3OwnedParticipantIds_(ctx, g);
    let participant = null;
    if (v.participantId) {
      if (owned.indexOf(v.participantId) < 0) throw GsV3Error('FORBIDDEN', 'Rekod anak ini tidak dipaut kepada akaun anda.');
      participant = ctx.store.get('PARTICIPANTS', v.participantId);
      if (!participant) throw GsV3Error('FORBIDDEN', 'Rekod anak ini tidak dipaut kepada akaun anda.');
      if (participant.birthDate !== v.birthDate || gsv3NameKey_(participant.fullName) !== gsv3NameKey_(v.childName))
        throw GsV3Error('VALIDATION', 'Nama dan tarikh lahir anak sedia ada tidak boleh diubah di sini.', { 'child.fullName': 'Pilih "Anak baharu" jika ini peserta lain.' });
    }
    const nameKey = gsv3NameKey_(v.childName);
    const sameKids = ctx.store.list('PARTICIPANTS').filter(function (p) { return (p.nameKey === nameKey && p.birthDate === v.birthDate) || (participant && p.participantId === participant.participantId); })
      .map(function (p) { return p.participantId; });
    const dup = ctx.store.list('REGISTRATIONS').some(function (r) { return r.batchId === batch.batchId && r.status !== 'CANCELLED' && sameKids.indexOf(r.participantId) >= 0; });
    if (dup) throw GsV3Error('DUPLICATE', 'Peserta dengan nama dan tarikh lahir ini sudah berdaftar untuk batch ini.');
    // Tempat: guna tempahan aktif milik pelaku; jika tiada, tempah baharu (semakan kuota + tetingkap di bawah kunci).
    const sub = String(ctx.actor.sub);
    let hold = ctx.store.list('QUOTA_RESERVATIONS').find(function (h) {
      return h.batchId === batch.batchId && String(h.holderSub) === sub && gsv3HoldActive_(h, now) && (!holdKey || h.idempotencyKey === holdKey);
    }) || ctx.store.list('QUOTA_RESERVATIONS').find(function (h) { return h.batchId === batch.batchId && String(h.holderSub) === sub && gsv3HoldActive_(h, now); });
    if (hold) {
      const st = gsv3RegistrationState_(batch, gsv3StatsFor_(ctx, batch.batchId), now);
      if (st !== 'DIBUKA' && st !== 'PENUH') throw GsV3Error('REG_CLOSED', 'Pendaftaran batch ini tidak dibuka sekarang.');
      hold = Object.assign({}, hold, { expiresAt: gsv3FormatMyt_(now + GSV3_PARENT_LIMITS.reservationTtlMs), updatedAt: gsv3Now_(ctx) });
      ctx.store.update('QUOTA_RESERVATIONS', hold.reservationId, hold);
    } else hold = gsv3ReserveSeatUnlocked_(ctx, batch, key, sub).reservation;
    const refs = { batchId: batch.batchId, holdId: hold.reservationId, registrationId: ctx.newId('REG'),
      participantId: participant ? participant.participantId : ctx.newId('PRT'), newParticipant: !participant,
      linkId: ctx.newId('LNK'), paymentId: ctx.newId('PAY'), slipMime: slip.mime, slipBytes: slip.bytes, slipSha: slipSha,
      uploadLease: now + GSV3_UPLOAD_LEASE_MS };
    if (cash) { refs.cash = true; delete refs.uploadLease; }
    op = { opId: opId, kind: ctx.assist ? 'REG_ASSIST' : 'REG_SUBMIT', actorSub: sub, requestHash: requestHash, stage: cash ? 'STORED' : 'ALLOCATED', refsJson: JSON.stringify(refs), createdAt: gsv3Now_(ctx), updatedAt: gsv3Now_(ctx) };
    ctx.store.insert('OPERATIONS', op);
    return { op: op };
  });
  if (p1.done) return Object.assign(gsv3ParentRegView_(ctx, p1.done), { duplicateSubmission: true });

  /* ---------- Fasa 2: Drive ---------- */
  let op = p1.op, refs = gsv3OpRefs_(op);
  if (!refs.fileId && !refs.cash) {
    const stored = gsv3StoreSlip_(ctx, { opId: opId, batchId: refs.batchId, name: refs.batchId + '_' + refs.registrationId + '_A1.' + slip.ext,
      mime: slip.mime, base64: payload.slip.base64, sha: slipSha });
    op = ctx.lock.withLock(function () {
      const cur = ctx.store.get('OPERATIONS', opId);
      const r = gsv3OpRefs_(cur);
      r.fileId = stored.fileId; delete r.uploadLease;
      return gsv3OpSave_(ctx, cur, r, cur.stage === 'ALLOCATED' ? 'STORED' : cur.stage);
    });
  }

  /* ---------- Fasa 3: komit ---------- */
  const reg = ctx.lock.withLock(function () { return gsv3CommitRegistrationUnlocked_(ctx, opId, v, key, requestHash); });
  return Object.assign(gsv3ParentRegView_(ctx, reg), { duplicateSubmission: false });
}

function gsv3StoreSlip_(ctx, file) {
  if (!ctx.slips) throw GsV3Error('NOT_CONFIGURED', 'Storan slip belum dikonfigurasi.');
  try { return ctx.slips.put(file); } catch (e) {
    if (gsv3IsError_(e)) throw e;
    const err = GsV3Error('STORAGE_UNAVAILABLE', 'Slip belum dapat disimpan. Tekan Hantar sekali lagi; borang anda tidak hilang.');
    err.gsv3Uncertain = true;
    throw err;
  }
}

function gsv3CommitRegistrationUnlocked_(ctx, opId, v, key, requestHash) {
  const op = ctx.store.get('OPERATIONS', opId);
  if (!op) throw GsV3Error('INTEGRITY', 'Jurnal operasi hilang.');
  const refs = gsv3OpRefs_(op);
  if (op.stage === 'COMMITTED') return ctx.store.get('REGISTRATIONS', refs.registrationId);
  if (op.stage !== 'STORED' || (!refs.fileId && !refs.cash)) throw GsV3Error('CONFLICT', 'Slip belum disimpan. Cuba lagi.');
  const now = ctx.now(), stamp = gsv3Now_(ctx);
  const batch = gsv3ActiveBatch_(ctx, refs.batchId);
  // Tempat masih milik kita? Jika tempahan tamat semasa muat naik, cuba ambil semula jika masih ada tempat.
  let hold = ctx.store.get('QUOTA_RESERVATIONS', refs.holdId);
  if (!gsv3HoldActive_(hold, now) && !(hold && hold.status === 'CONVERTED' && hold.registrationId === refs.registrationId)) {
    if (hold && hold.status === 'HELD') { ctx.store.update('QUOTA_RESERVATIONS', hold.reservationId, Object.assign({}, hold, { status: 'RELEASED', updatedAt: stamp })); }
    const st = gsv3RegistrationState_(batch, gsv3StatsFor_(ctx, batch.batchId), now);
    if (st !== 'DIBUKA') {
      gsv3OpSave_(ctx, op, Object.assign(refs, { failCode: st === 'PENUH' ? 'QUOTA_FULL' : 'REG_CLOSED' }), 'FAILED');
      gsv3Audit_(ctx, 'REG_SUBMIT_FAILED', 'REGISTRATION', refs.registrationId, null, { opId: opId, reason: st });
      throw GsV3Error(st === 'PENUH' ? 'QUOTA_FULL' : 'REG_CLOSED', st === 'PENUH' ? 'Maaf, tempat anda tamat tempoh dan kuota kini penuh.' : 'Pendaftaran batch ini telah ditutup.');
    }
    hold = { reservationId: ctx.newId('RSV'), batchId: batch.batchId, idempotencyKey: key + '~r', status: 'HELD', expiresAt: gsv3FormatMyt_(now + GSV3_PARENT_LIMITS.reservationTtlMs),
      registrationId: '', createdAt: stamp, updatedAt: stamp, holderSub: String(ctx.actor.sub) };
    ctx.store.insert('QUOTA_RESERVATIONS', hold);
    refs.holdId = hold.reservationId;
  }
  if (!refs.registrationNo) { refs.registrationNo = gsv3NextNoUnlocked_(ctx, batch.batchId, 'D'); gsv3OpSave_(ctx, op, refs); }
  const feeSen = Number(batch.feeSen);
  const assist = ctx.assist || null;
  const guardianRow = function () {
    const g = gsv3GuardianOf_(ctx);
    if (!g) {
      const ng = { guardianId: ctx.newId('GRD'), googleSub: String(ctx.actor.sub), email: assist ? assist.parentEmail : ctx.actor.email, emailVerified: !assist, fullName: v.guardianName,
        phoneE164: v.guardianPhone, status: assist && assist.placeholder ? 'PENDING_CLAIM' : 'ACTIVE', createdAt: stamp, updatedAt: stamp, relationship: v.guardianRelationship };
      ctx.store.insert('GUARDIANS', ng); return ng;
    }
    const patch = { fullName: v.guardianName, phoneE164: v.guardianPhone, relationship: v.guardianRelationship, updatedAt: stamp };
    if (!assist) patch.email = ctx.actor.email;
    // r4: ibu bapa log masuk pertama kali selepas didaftarkan urusetia -> ikat rekod kepada sub Google sebenar.
    if (!assist && ctx.actor.role === 'PARENT' && g.status === 'PENDING_CLAIM') Object.assign(patch, { googleSub: String(ctx.actor.sub), status: 'ACTIVE', emailVerified: true });
    const ug = Object.assign({}, g, patch);
    ctx.store.update('GUARDIANS', g.guardianId, ug); return ug;
  };
  let regOut = null;
  gsv3Commit_(ctx, 'REG_SUBMIT', 'REGISTRATION', refs.registrationId, null,
    { batchId: batch.batchId, registrationNo: refs.registrationNo, paymentId: refs.paymentId, feeSen: feeSen, opId: opId }, function () {
      const g = guardianRow();
      if (refs.newParticipant && !ctx.store.get('PARTICIPANTS', refs.participantId)) {
        ctx.store.insert('PARTICIPANTS', { participantId: refs.participantId, fullName: v.childName, nameKey: gsv3NameKey_(v.childName), birthDate: v.birthDate,
          gender: v.gender, medicalNotes: '', createdAt: stamp, createdBy: 'guardian:' + g.guardianId, updatedAt: stamp, school: v.school });
      } else if (!refs.newParticipant) {
        const p = ctx.store.get('PARTICIPANTS', refs.participantId);
        if (p && p.school !== v.school) ctx.store.update('PARTICIPANTS', p.participantId, Object.assign({}, p, { school: v.school, updatedAt: stamp }));
      }
      if (refs.newParticipant && !ctx.store.get('GUARDIAN_LINKS', refs.linkId)) {
        ctx.store.insert('GUARDIAN_LINKS', { linkId: refs.linkId, guardianId: g.guardianId, participantId: refs.participantId, relationship: v.guardianRelationship,
          status: 'VERIFIED', method: assist ? 'STAFF_ASSIST' : 'SELF_REGISTERED_GOOGLE', verifiedAt: stamp, verifiedBy: assist ? assist.staffEmail : 'system', revokedAt: '', revokedBy: '' });
      }
      if (!ctx.store.get('PAYMENTS', refs.paymentId)) {
        ctx.store.insert('PAYMENTS', { paymentId: refs.paymentId, registrationId: refs.registrationId, amountSen: feeSen, currency: 'MYR', method: refs.cash ? 'CASH' : 'ONLINE_BANKING_SLIP',
          proofFileId: refs.cash ? '' : refs.fileId, status: 'PENDING', verifiedAt: '', verifiedBy: '', createdAt: stamp, updatedAt: stamp, attemptNo: 1,
          payerName: v.payerName, paidOn: v.paidOn, transactionRef: v.reference, transactionRefKey: v.referenceKey, proofMime: refs.slipMime,
          proofBytes: refs.slipBytes, proofSha256: refs.slipSha, receiptNo: '', rejectedAt: '', rejectedBy: '', rejectReason: '' });
      }
      regOut = ctx.store.get('REGISTRATIONS', refs.registrationId);
      if (!regOut) {
        regOut = { registrationId: refs.registrationId, batchId: batch.batchId, participantId: refs.participantId, guardianId: g.guardianId, status: 'PENDING_PAYMENT',
          receiptNo: '', feeSenAtRegistration: feeSen, reservationId: refs.holdId, idempotencyKey: key, createdAt: stamp, updatedAt: stamp, cancelledAt: '', cancelledBy: '',
          legacyRef: '', registrationNo: refs.registrationNo, requestHash: requestHash, school: v.school, allergyHas: v.allergyHas, allergyDetails: v.allergyDetails,
          healthHas: v.healthHas, healthDetails: v.healthDetails, emergencyName: v.emergencyName, emergencyRelationship: v.emergencyRelationship,
          emergencyPhone: v.emergencyPhone, consentParticipation: true, consentMedia: v.consentMedia, consentAt: stamp, rejectReason: '', rejectDeadline: '',
          confirmedAt: '', confirmedBy: '', currentPaymentId: refs.paymentId, version: 1, assistedBy: assist ? assist.staffEmail : '' };
        ctx.store.insert('REGISTRATIONS', regOut);
      }
      const h = ctx.store.get('QUOTA_RESERVATIONS', refs.holdId);
      if (h && h.status !== 'CONVERTED') ctx.store.update('QUOTA_RESERVATIONS', h.reservationId, Object.assign({}, h, { status: 'CONVERTED', registrationId: refs.registrationId, updatedAt: stamp }));
      gsv3OpSave_(ctx, ctx.store.get('OPERATIONS', opId), refs, 'COMMITTED');
    });
  return regOut;
}

/* ----------------------------- Muat naik semula slip ditolak ----------------------------- */
function gsv3SvcSlipReupload_(ctx, registrationId, payload, key) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'registration.submit');
  if (!gsv3ValidRequestId_(key)) throw GsV3Error('VALIDATION', 'Kunci idempotensi tidak sah.');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw GsV3Error('VALIDATION', 'Borang tidak sah.');
  const errors = {};
  Object.keys(payload).forEach(function (k) { if (['payment', 'slip'].indexOf(k) < 0) errors[k] = 'Medan tidak dibenarkan.'; });
  const pay = gsv3StrictObj_(payload.payment, GSV3_PARENT_KEYS.payment, errors, 'payment');
  const pv = gsv3ValidatePaymentPart_(pay, ctx.now(), errors);
  if (gsv3HasErrors_(errors)) throw GsV3Error('VALIDATION', 'Semak semula medan yang ditanda.', errors);
  const slip = gsv3InspectSlip_(payload.slip);
  const slipSha = ctx.sha256Hex(payload.slip.base64);
  const requestHash = ctx.sha256Hex(ctx.actor.sub + '|' + registrationId + '|' + gsv3Canonical_(pv) + '|' + slip.mime + '|' + slipSha);
  const opId = gsv3OpIdFor_(ctx, 'REUP', key);

  const p1 = ctx.lock.withLock(function () {
    const now = ctx.now();
    let op = ctx.store.get('OPERATIONS', opId);
    if (op) {
      if (String(op.actorSub) !== String(ctx.actor.sub) || String(op.requestHash) !== requestHash) throw GsV3Error('IDEMPOTENCY_MISMATCH', 'Kunci permintaan ini sudah digunakan untuk kandungan lain.');
      const refs = gsv3OpRefs_(op);
      if (op.stage === 'COMMITTED') return { done: true, registrationId: refs.registrationId };
      if (op.stage === 'ABANDONED' || op.stage === 'FAILED') throw GsV3Error('CONFLICT', 'Permintaan ini telah ditamatkan. Muat semula.');
      if (refs.uploadLease && refs.uploadLease > now && !refs.fileId) throw GsV3Error('IN_PROGRESS', 'Slip anda sedang diproses. Tunggu sebentar.');
      refs.uploadLease = now + GSV3_UPLOAD_LEASE_MS;
      return { op: gsv3OpSave_(ctx, op, refs) };
    }
    gsv3SweepUnlocked_(ctx);
    const own = gsv3OwnedRegistration_(ctx, registrationId);
    if (own.reg.status === 'CANCELLED') throw GsV3Error('REG_CANCELLED', 'Pendaftaran ini telah dibatalkan (tempoh 48 jam tamat).');
    if (own.reg.status !== 'PAYMENT_REJECTED') throw GsV3Error('CONFLICT', 'Slip baharu hanya boleh dihantar selepas bayaran ditolak.');
    const attempts = ctx.store.list('PAYMENTS').filter(function (p) { return p.registrationId === registrationId; }).length;
    const refs = { registrationId: registrationId, batchId: own.reg.batchId, paymentId: ctx.newId('PAY'), attemptNo: attempts + 1,
      slipMime: slip.mime, slipBytes: slip.bytes, slipSha: slipSha, uploadLease: now + GSV3_UPLOAD_LEASE_MS };
    op = { opId: opId, kind: 'SLIP_REUPLOAD', actorSub: String(ctx.actor.sub), requestHash: requestHash, stage: 'ALLOCATED', refsJson: JSON.stringify(refs), createdAt: gsv3Now_(ctx), updatedAt: gsv3Now_(ctx) };
    ctx.store.insert('OPERATIONS', op);
    return { op: op };
  });
  if (p1.done) return Object.assign(gsv3ParentRegView_(ctx, ctx.store.get('REGISTRATIONS', p1.registrationId)), { duplicateSubmission: true });

  let refs = gsv3OpRefs_(p1.op);
  if (!refs.fileId) {
    const stored = gsv3StoreSlip_(ctx, { opId: opId, batchId: refs.batchId, name: refs.batchId + '_' + refs.registrationId + '_A' + refs.attemptNo + '.' + slip.ext,
      mime: slip.mime, base64: payload.slip.base64, sha: slipSha });
    ctx.lock.withLock(function () {
      const cur = ctx.store.get('OPERATIONS', opId), r = gsv3OpRefs_(cur);
      r.fileId = stored.fileId; delete r.uploadLease;
      gsv3OpSave_(ctx, cur, r, cur.stage === 'ALLOCATED' ? 'STORED' : cur.stage);
    });
  }
  const reg = ctx.lock.withLock(function () {
    const op = ctx.store.get('OPERATIONS', opId), r = gsv3OpRefs_(op);
    if (op.stage === 'COMMITTED') return ctx.store.get('REGISTRATIONS', r.registrationId);
    gsv3SweepUnlocked_(ctx);
    const own = gsv3OwnedRegistration_(ctx, r.registrationId);
    if (own.reg.status !== 'PAYMENT_REJECTED') {
      gsv3OpSave_(ctx, op, Object.assign(r, { failCode: own.reg.status }), 'FAILED');
      throw GsV3Error(own.reg.status === 'CANCELLED' ? 'REG_CANCELLED' : 'CONFLICT', own.reg.status === 'CANCELLED' ? 'Pendaftaran ini telah dibatalkan (tempoh 48 jam tamat).' : 'Status pendaftaran telah berubah. Muat semula.');
    }
    const stamp = gsv3Now_(ctx);
    const next = Object.assign({}, own.reg, { status: 'PENDING_PAYMENT', currentPaymentId: r.paymentId, rejectDeadline: '', rejectReason: '', updatedAt: stamp, version: Number(own.reg.version || 1) + 1 });
    gsv3Commit_(ctx, 'SLIP_REUPLOAD', 'REGISTRATION', r.registrationId, { status: own.reg.status, paymentId: own.reg.currentPaymentId },
      { status: 'PENDING_PAYMENT', paymentId: r.paymentId, attemptNo: r.attemptNo, opId: opId }, function () {
        if (!ctx.store.get('PAYMENTS', r.paymentId)) {
          ctx.store.insert('PAYMENTS', { paymentId: r.paymentId, registrationId: r.registrationId, amountSen: Number(own.reg.feeSenAtRegistration), currency: 'MYR',
            method: 'ONLINE_BANKING_SLIP', proofFileId: r.fileId, status: 'PENDING', verifiedAt: '', verifiedBy: '', createdAt: stamp, updatedAt: stamp,
            attemptNo: r.attemptNo, payerName: pv.payerName, paidOn: pv.paidOn, transactionRef: pv.reference, transactionRefKey: pv.referenceKey,
            proofMime: r.slipMime, proofBytes: r.slipBytes, proofSha256: r.slipSha, receiptNo: '', rejectedAt: '', rejectedBy: '', rejectReason: '' });
        }
        ctx.store.update('REGISTRATIONS', r.registrationId, next);
        gsv3OpSave_(ctx, ctx.store.get('OPERATIONS', opId), r, 'COMMITTED');
      });
    return next;
  });
  return Object.assign(gsv3ParentRegView_(ctx, reg), { duplicateSubmission: false });
}

/* =============================== PAYMENT ADMINISTRATION (ADMIN) =============================== */
function gsv3DupRefIndex_(ctx) {
  const regs = {};
  ctx.store.list('REGISTRATIONS').forEach(function (r) { regs[r.registrationId] = r; });
  const idx = {};
  ctx.store.list('PAYMENTS').forEach(function (p) {
    const k = String(p.transactionRefKey || '');
    if (!k) return;
    (idx[k] = idx[k] || []).push({ registrationId: p.registrationId, registrationNo: regs[p.registrationId] ? regs[p.registrationId].registrationNo : '', paymentId: p.paymentId, batchId: regs[p.registrationId] ? regs[p.registrationId].batchId : '' });
  });
  return idx;
}
function gsv3DupFor_(idx, p) {
  return (idx[String(p.transactionRefKey || '')] || []).filter(function (x) { return x.registrationId !== p.registrationId; })
    .map(function (x) { return { registrationNo: x.registrationNo, batchId: x.batchId }; });
}
function gsv3AdminRegRow_(ctx, reg, idx, people) {
  const pays = ctx.store.list('PAYMENTS').filter(function (p) { return p.registrationId === reg.registrationId; }).sort(function (a, b) { return Number(a.attemptNo) - Number(b.attemptNo); });
  const cur = pays.find(function (p) { return p.paymentId === reg.currentPaymentId; }) || pays[pays.length - 1] || null;
  const child = people.participants[reg.participantId] || {}, g = people.guardians[reg.guardianId] || {};
  return { registrationId: reg.registrationId, registrationNo: reg.registrationNo, batchId: reg.batchId, status: reg.status, statusLabel: GSV3_REG_STATUS_LABELS[reg.status] || reg.status,
    childName: child.fullName || '', guardianName: g.fullName || '', guardianEmail: g.email || '', guardianPhone: g.phoneE164 || '',
    feeSen: Number(reg.feeSenAtRegistration), receiptNo: String(reg.receiptNo || ''), createdAt: reg.createdAt, updatedAt: reg.updatedAt,
    rejectReason: String(reg.rejectReason || ''), rejectDeadline: String(reg.rejectDeadline || ''), attempts: pays.length,
    current: cur ? Object.assign(gsv3PaymentPublicView_(cur), { duplicateRefs: gsv3DupFor_(idx, cur) }) : null };
}
function gsv3PeopleIndex_(ctx) {
  const participants = {}, guardians = {};
  ctx.store.list('PARTICIPANTS').forEach(function (p) { participants[p.participantId] = p; });
  ctx.store.list('GUARDIANS').forEach(function (g) { guardians[g.guardianId] = g; });
  return { participants: participants, guardians: guardians };
}
/** Senarai semakan bayaran bagi satu batch: menunggu (paling lama dahulu), kemudian ditolak, disahkan, dibatalkan. */
function gsv3SvcPayList_(ctx, batchId) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'payment.list');
  const batch = gsv3ActiveBatch_(ctx, batchId);
  ctx.lock.withLock(function () { gsv3SweepUnlocked_(ctx); });
  const idx = gsv3DupRefIndex_(ctx), people = gsv3PeopleIndex_(ctx);
  const order = { PENDING_PAYMENT: 0, PAYMENT_REJECTED: 1, CONFIRMED: 2, CANCELLED: 3 };
  const rows = ctx.store.list('REGISTRATIONS').filter(function (r) { return r.batchId === batch.batchId && r.registrationNo; })
    .map(function (r) { return gsv3AdminRegRow_(ctx, r, idx, people); })
    .sort(function (a, b) { return (order[a.status] - order[b.status]) || String(a.current ? a.current.createdAt : a.createdAt).localeCompare(String(b.current ? b.current.createdAt : b.createdAt)); });
  const stats = gsv3StatsFor_(ctx, batch.batchId);
  return { batch: { batchId: batch.batchId, name: batch.name, quota: Number(batch.quota), feeSen: Number(batch.feeSen) }, stats: stats, rows: rows };
}
/** Butiran penuh (termasuk kesihatan/kecemasan) untuk semakan admin. */
function gsv3SvcPayDetail_(ctx, registrationId) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'payment.read');
  const reg = typeof registrationId === 'string' && /^REG-[A-Za-z0-9-]{4,40}$/.test(registrationId) ? ctx.store.get('REGISTRATIONS', registrationId) : null;
  if (!reg) throw GsV3Error('NOT_FOUND', 'Pendaftaran tidak dijumpai.');
  const people = gsv3PeopleIndex_(ctx), idx = gsv3DupRefIndex_(ctx);
  const row = gsv3AdminRegRow_(ctx, reg, idx, people);
  const child = people.participants[reg.participantId] || {}, g = people.guardians[reg.guardianId] || {};
  const batch = ctx.store.get('BATCHES', reg.batchId) || {};
  row.child = { fullName: child.fullName, gender: child.gender, birthDate: child.birthDate, ageAtProgramme: child.birthDate ? gsv3AgeOn_(String(child.birthDate), String(batch.startAt || '').slice(0, 10) || gsv3MytDate_(ctx.now())) : null, school: reg.school };
  row.guardian = { fullName: g.fullName, relationship: g.relationship, phone: g.phoneE164, email: g.email };
  row.health = { allergyHas: reg.allergyHas, allergyDetails: reg.allergyDetails, healthHas: reg.healthHas, healthDetails: reg.healthDetails };
  row.certificateNo = gsv3IssuedCertNo_(ctx, reg.registrationId);
  row.assistedBy = String(reg.assistedBy || '');
  row.attendanceDays = gsv3AttendanceDays_(ctx, reg.registrationId);
  row.emergency = { fullName: reg.emergencyName, relationship: reg.emergencyRelationship, phone: reg.emergencyPhone };
  row.consent = { participation: reg.consentParticipation === true || reg.consentParticipation === 'TRUE', media: reg.consentMedia, at: reg.consentAt };
  row.history = ctx.store.list('PAYMENTS').filter(function (p) { return p.registrationId === reg.registrationId; })
    .sort(function (a, b) { return Number(a.attemptNo) - Number(b.attemptNo); })
    .map(function (p) { return Object.assign(gsv3PaymentPublicView_(p), { rejectReason: String(p.rejectReason || ''), rejectedBy: p.rejectedBy, verifiedBy: p.verifiedBy, duplicateRefs: gsv3DupFor_(idx, p) }); });
  return row;
}
/** Paparan slip yang disahkan (ADMIN): kandungan dibaca melalui skrip; tiada URL awam / ID fail. Setiap paparan diaudit. */
function gsv3SvcSlipView_(ctx, paymentId) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'payment.slip');
  const p = typeof paymentId === 'string' && /^PAY-[A-Za-z0-9-]{4,40}$/.test(paymentId) ? ctx.store.get('PAYMENTS', paymentId) : null;
  if (!p || !p.proofFileId) throw GsV3Error('NOT_FOUND', 'Slip tidak dijumpai.');
  if (!ctx.slips) throw GsV3Error('NOT_CONFIGURED', 'Storan slip belum dikonfigurasi.');
  const blob = ctx.slips.read(String(p.proofFileId));
  if (!blob || blob.mime !== p.proofMime) throw GsV3Error('INTEGRITY', 'Fail slip tidak sepadan dengan rekod.');
  if (p.proofSha256 && ctx.sha256Hex(blob.base64) !== String(p.proofSha256)) throw GsV3Error('INTEGRITY', 'Fail slip telah berubah sejak dihantar.');
  ctx.lock.withLock(function () { gsv3Audit_(ctx, 'SLIP_VIEW', 'PAYMENT', p.paymentId, null, { registrationId: p.registrationId }); });
  return { paymentId: p.paymentId, mime: blob.mime, base64: blob.base64, attemptNo: Number(p.attemptNo || 1) };
}
/** Sah bayaran -> No. Resit kekal. Idempoten: sah kali kedua memulangkan resit yang sama (tiada nombor baharu). */
function gsv3SvcPayApprove_(ctx, registrationId, paymentId) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'payment.decide');
  return ctx.lock.withLock(function () {
    gsv3SweepUnlocked_(ctx);
    const reg = typeof registrationId === 'string' ? ctx.store.get('REGISTRATIONS', registrationId) : null;
    const pay = typeof paymentId === 'string' ? ctx.store.get('PAYMENTS', paymentId) : null;
    if (!reg || !pay || pay.registrationId !== reg.registrationId) throw GsV3Error('NOT_FOUND', 'Rekod bayaran tidak dijumpai.');
    if (reg.status === 'CONFIRMED' && pay.status === 'VERIFIED') return { registrationId: reg.registrationId, registrationNo: reg.registrationNo, receiptNo: reg.receiptNo, status: reg.status, duplicate: true };
    if (reg.status === 'CANCELLED') throw GsV3Error('REG_CANCELLED', 'Pendaftaran ini telah dibatalkan.');
    if (String(reg.currentPaymentId) !== paymentId) throw GsV3Error('STALE', 'Slip yang anda semak bukan slip terkini. Muat semula.');
    const resume = pay.status === 'VERIFIED' && reg.status !== 'CONFIRMED'; // pemulihan: bayaran sudah disahkan, pendaftaran belum dikemas kini
    if (!resume && (reg.status !== 'PENDING_PAYMENT' || pay.status !== 'PENDING')) throw GsV3Error('CONFLICT', 'Bayaran ini sudah diputuskan. Muat semula.');
    const stamp = gsv3Now_(ctx);
    const receiptNo = resume ? String(pay.receiptNo) : gsv3NextNoUnlocked_(ctx, reg.batchId, 'R');
    const nextPay = Object.assign({}, pay, { status: 'VERIFIED', verifiedAt: pay.verifiedAt || stamp, verifiedBy: pay.verifiedBy || ctx.actor.email, receiptNo: receiptNo, updatedAt: stamp });
    const nextReg = Object.assign({}, reg, { status: 'CONFIRMED', receiptNo: receiptNo, confirmedAt: stamp, confirmedBy: ctx.actor.email, rejectReason: '', rejectDeadline: '', updatedAt: stamp, version: Number(reg.version || 1) + 1 });
    gsv3Commit_(ctx, resume ? 'PAYMENT_APPROVE_RESUME' : 'PAYMENT_APPROVE', 'REGISTRATION', reg.registrationId, { status: reg.status, paymentStatus: pay.status },
      { status: 'CONFIRMED', receiptNo: receiptNo, paymentId: paymentId, registrationNo: reg.registrationNo }, function () {
        if (!resume) ctx.store.update('PAYMENTS', paymentId, nextPay);
        ctx.store.update('REGISTRATIONS', reg.registrationId, nextReg);
      });
    return { registrationId: reg.registrationId, registrationNo: reg.registrationNo, receiptNo: receiptNo, status: 'CONFIRMED', duplicate: false };
  });
}
/** Tolak bayaran dengan sebab (dipaparkan kepada ibu bapa). Tempat dipegang 48 jam untuk slip baharu. */
function gsv3SvcPayReject_(ctx, registrationId, paymentId, reason) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'payment.decide');
  const why = gsv3CleanMultiline_(reason, GSV3_PARENT_LIMITS.reasonMax);
  if (why === null || why.length < GSV3_PARENT_LIMITS.reasonMin) throw GsV3Error('VALIDATION', 'Nyatakan sebab penolakan (5–300 aksara).', { reason: 'Sebab 5–300 aksara; akan dipaparkan kepada ibu bapa.' });
  return ctx.lock.withLock(function () {
    gsv3SweepUnlocked_(ctx);
    const reg = typeof registrationId === 'string' ? ctx.store.get('REGISTRATIONS', registrationId) : null;
    const pay = typeof paymentId === 'string' ? ctx.store.get('PAYMENTS', paymentId) : null;
    if (!reg || !pay || pay.registrationId !== reg.registrationId) throw GsV3Error('NOT_FOUND', 'Rekod bayaran tidak dijumpai.');
    if (pay.status === 'REJECTED' && reg.status === 'PAYMENT_REJECTED' && String(reg.currentPaymentId) === paymentId)
      return { registrationId: reg.registrationId, status: reg.status, rejectDeadline: reg.rejectDeadline, duplicate: true };
    if (reg.status === 'CANCELLED') throw GsV3Error('REG_CANCELLED', 'Pendaftaran ini telah dibatalkan.');
    if (String(reg.currentPaymentId) !== paymentId) throw GsV3Error('STALE', 'Slip yang anda semak bukan slip terkini. Muat semula.');
    if (reg.status !== 'PENDING_PAYMENT' || pay.status !== 'PENDING') throw GsV3Error('CONFLICT', 'Bayaran ini sudah diputuskan. Muat semula.');
    const stamp = gsv3Now_(ctx), deadline = gsv3FormatMyt_(ctx.now() + GSV3_PARENT_LIMITS.rejectGraceMs);
    const nextPay = Object.assign({}, pay, { status: 'REJECTED', rejectedAt: stamp, rejectedBy: ctx.actor.email, rejectReason: why, updatedAt: stamp });
    const nextReg = Object.assign({}, reg, { status: 'PAYMENT_REJECTED', rejectReason: why, rejectDeadline: deadline, updatedAt: stamp, version: Number(reg.version || 1) + 1 });
    gsv3Commit_(ctx, 'PAYMENT_REJECT', 'REGISTRATION', reg.registrationId, { status: reg.status }, { status: 'PAYMENT_REJECTED', paymentId: paymentId, reason: why, deadline: deadline }, function () {
      ctx.store.update('PAYMENTS', paymentId, nextPay);
      ctx.store.update('REGISTRATIONS', reg.registrationId, nextReg);
    });
    return { registrationId: reg.registrationId, status: 'PAYMENT_REJECTED', rejectDeadline: deadline, duplicate: false };
  });
}

/* ----------------------------- Pemulihan operasi separa (ADMIN) ----------------------------- */
function gsv3SvcOpsList_(ctx) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'ops.recover');
  const now = ctx.now();
  return ctx.store.list('OPERATIONS').filter(function (o) {
    return (o.stage === 'ALLOCATED' || o.stage === 'STORED') && gsv3ParseMyt_(String(o.updatedAt)) <= now - GSV3_OPS_STALE_MS;
  }).map(function (o) {
    const r = gsv3OpRefs_(o);
    return { opId: o.opId, kind: o.kind, stage: o.stage, batchId: r.batchId, registrationId: r.registrationId, slipStored: !!r.fileId, createdAt: o.createdAt, updatedAt: o.updatedAt };
  });
}
/** Tamatkan operasi tergantung: tempahan dilepaskan; fail slip (jika ada) KEKAL dalam Drive untuk audit. */
function gsv3SvcOpsAbandon_(ctx, opId, confirm) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'ops.recover');
  if (typeof opId !== 'string' || !/^OP-[A-F0-9]{32}$/.test(opId)) throw GsV3Error('VALIDATION', 'ID operasi tidak sah.');
  if (confirm !== opId) throw GsV3Error('CONFIRM_REQUIRED', 'Taip ID operasi untuk mengesahkan.');
  return ctx.lock.withLock(function () {
    const op = ctx.store.get('OPERATIONS', opId);
    if (!op) throw GsV3Error('NOT_FOUND', 'Operasi tidak dijumpai.');
    if (op.stage === 'ABANDONED') return { opId: opId, stage: 'ABANDONED', duplicate: true };
    if (op.stage === 'COMMITTED') throw GsV3Error('CONFLICT', 'Operasi ini sudah lengkap.');
    if (gsv3ParseMyt_(String(op.updatedAt)) > ctx.now() - GSV3_OPS_STALE_MS) throw GsV3Error('CONFLICT', 'Operasi ini masih baharu; ibu bapa mungkin sedang mencuba semula.');
    const r = gsv3OpRefs_(op), stamp = gsv3Now_(ctx);
    gsv3Commit_(ctx, 'OP_ABANDON', 'OPERATION', opId, { stage: op.stage }, { stage: 'ABANDONED', slipStored: !!r.fileId }, function () {
      if (r.holdId) {
        const h = ctx.store.get('QUOTA_RESERVATIONS', r.holdId);
        if (h && h.status === 'HELD') ctx.store.update('QUOTA_RESERVATIONS', h.reservationId, Object.assign({}, h, { status: 'RELEASED', updatedAt: stamp }));
      }
      gsv3OpSave_(ctx, op, r, 'ABANDONED');
    });
    return { opId: opId, stage: 'ABANDONED', duplicate: false };
  });
}

/* ----------------------------- r3.1: Suis Buka/Tutup pendaftaran ibu bapa (ADMIN) ----------------------------- */
/** Lalai TUTUP (gagal tertutup). Hanya bermakna jika portal dibenarkan oleh konfigurasi/kod (ctx.parent.enabled). */
const GSV3_PORTAL_META = 'PARENT_REG_OPEN';
function gsv3PortalOpen_(ctx) {
  return !!(ctx.parent && ctx.parent.enabled === true) && String(ctx.store.getMeta(GSV3_PORTAL_META) || '') === '1';
}
function gsv3PortalOpenOrThrow_(ctx) {
  if (!gsv3PortalOpen_(ctx)) throw GsV3Error('REG_CLOSED', 'Pendaftaran ibu bapa ditutup buat masa ini. Rekod sedia ada masih boleh dilihat.');
}
/** Status awam (tiada data peribadi): dibenarkan oleh kod/konfigurasi? dibuka oleh admin? */
function gsv3SvcPortalStatus_(ctx) {
  const allowed = !!(ctx.parent && ctx.parent.enabled === true);
  return { allowed: allowed, open: allowed && gsv3PortalOpen_(ctx), qaOnly: !!(ctx.parent && ctx.parent.qaOnly),
    changedAt: allowed ? String(ctx.store.getMeta('PARENT_REG_CHANGED_AT') || '') : '' };
}
/** ADMIN: buka/tutup pendaftaran. Pengesahan: taip BUKA atau TUTUP. Idempoten; diaudit. */
function gsv3SvcPortalSet_(ctx, open, confirm) {
  gsv3Require_(ctx.actor, 'portal.toggle');
  if (typeof open !== 'boolean') throw GsV3Error('VALIDATION', 'Nilai suis tidak sah.');
  if (!ctx.parent || ctx.parent.enabled !== true)
    throw GsV3Error('FEATURE_DISABLED', 'Portal ibu bapa masih dikunci untuk persekitaran ini (menunggu ujian Google sebenar dan kelulusan pemilik).');
  const word = open ? 'BUKA' : 'TUTUP';
  if (String(confirm || '').trim().toUpperCase() !== word) throw GsV3Error('CONFIRM_REQUIRED', 'Taip ' + word + ' untuk mengesahkan.');
  return ctx.lock.withLock(function () {
    const was = String(ctx.store.getMeta(GSV3_PORTAL_META) || '') === '1';
    if (was === open) return { open: open, duplicate: true };
    const stamp = gsv3Now_(ctx);
    gsv3Commit_(ctx, open ? 'PORTAL_OPEN' : 'PORTAL_CLOSE', 'PORTAL', 'PARENT', { open: was }, { open: open }, function () {
      ctx.store.setMeta(GSV3_PORTAL_META, open ? '1' : '0');
      ctx.store.setMeta('PARENT_REG_CHANGED_AT', stamp);
      ctx.store.setMeta('PARENT_REG_CHANGED_BY', ctx.actor.email);
    });
    return { open: open, duplicate: false, changedAt: stamp };
  });
}

/* ----------------------------- r4: Urusetia bantu daftar (keputusan Burn 6 Dis 2026) ----------------------------- */
/**
 * URUSETIA/ADMIN mengisi borang yang SAMA bagi pihak ibu bapa. Rekod dimiliki oleh e-mel Google ibu bapa:
 *  - penjaga sedia ada (ikut e-mel) digunakan; jika tiada, penjaga PENDING_CLAIM dicipta dengan sub sementara;
 *  - apabila ibu bapa log masuk Google dengan e-mel itu, rekod terus kelihatan dan diikat kepada sub sebenar.
 * Bayaran: slip (sama seperti ibu bapa) ATAU tunai di kaunter. Kedua-duanya PENDING; hanya ADMIN mengesahkan (No. Resit).
 * Audit merekod e-mel urusetia; pendaftaran menyimpan assistedBy. Kuota, idempotensi dan semakan pendua kekal sama.
 */
const GSV3_EMAIL_RE = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
function gsv3AssistSub_(ctx, email) {
  const hex = ctx.sha256Hex('assist|' + email);
  let d = '9';
  for (let i = 0; i < 30; i++) d += String(parseInt(hex.charAt(i), 16) % 10);
  return d; // 31 digit: tidak bertembung dengan sub Google (≈21 digit)
}
function gsv3SvcAssistSubmit_(ctx, payload, key) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'reg.assist');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !payload.guardian || typeof payload.guardian !== 'object' || !payload.payment || typeof payload.payment !== 'object')
    throw GsV3Error('VALIDATION', 'Borang tidak sah.');
  const email = String(payload.guardian.email || '').trim().toLowerCase();
  if (!GSV3_EMAIL_RE.test(email)) throw GsV3Error('VALIDATION', 'Semak semula medan yang ditanda.', { 'guardian.email': 'Masukkan e-mel Google ibu bapa yang sah. Ibu bapa akan log masuk dengan e-mel ini untuk melihat rekod.' });
  const staff = String(ctx.actor.email || '').toLowerCase();
  if (email === staff) throw GsV3Error('VALIDATION', 'Semak semula medan yang ditanda.', { 'guardian.email': 'Gunakan e-mel ibu bapa, bukan e-mel urusetia.' });
  const method = payload.payment.method === 'CASH' ? 'CASH' : 'SLIP';
  const inner = JSON.parse(JSON.stringify(payload));
  delete inner.guardian.email; delete inner.payment.method;
  if (method === 'CASH') {
    inner.payment = { payerName: String(payload.payment.payerName || payload.guardian.fullName || ''), paidOn: gsv3MytDate_(ctx.now()), reference: 'TUNAI-' + String(key).replace(/[^A-Za-z0-9]/g, '').slice(-10) };
    delete inner.slip;
  }
  const g = ctx.store.list('GUARDIANS').find(function (x) { return String(x.email).toLowerCase() === email; }) || null;
  const placeholder = !g || !/^\d{5,25}$/.test(String(g.googleSub));
  const sub = g ? String(g.googleSub) : gsv3AssistSub_(ctx, email);
  const inCtx = Object.assign({}, ctx, {
    actor: { email: ctx.actor.email, role: ctx.actor.role, sub: sub, name: ctx.actor.name },
    assist: { staffEmail: ctx.actor.email, parentEmail: email, cash: method === 'CASH', placeholder: placeholder }
  });
  const out = gsv3SvcRegSubmit_(inCtx, inner, key);
  return Object.assign(out, { assisted: true, parentEmail: email, paymentMethod: method });
}

// ===== GsV3Pdf.js =====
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

// ===== GsV3Docs.js =====
/**
 * Generasi Sunnah V3 — r4 (6 Dis 2026): tab DAFTAR V3 untuk AJK + dokumen PDF (slip daftar, resit, sijil).
 *
 * Prinsip:
 *  - DAFTAR V3 = SALINAN SEHALA (baca sahaja) dalam spreadsheet V3 sendiri. Sumber kebenaran kekal jadual V3_*.
 *    Tab ditulis semula sepenuhnya setiap kali; suntingan AJK di tab itu akan ditimpa (tab dilindungi amaran).
 *    Tiada ID fail Drive, hash, token atau sub Google. Nilai bermula = + - @ dineutralkan (tiada suntikan formula).
 *  - PDF dijana atas permintaan (HTML -> PDF dalam GAS); TIDAK disimpan ke Drive dan TIDAK dihantar melalui e-mel.
 *  - Akses dokumen: ibu bapa pemilik rekod, atau ADMIN/URUSETIA. Resit hanya selepas bayaran disahkan.
 *  - Sijil: WAJIB bayaran disahkan + hadir sekurang-kurangnya SATU hari (keputusan Burn 29 Nov). Pengecualian ADMIN
 *    memerlukan sebab dan direkod dalam audit. No. Sijil kekal (S001) daripada kaunter per batch.
 */
const GSV3_DAFTAR_SHEET = 'DAFTAR V3';
const GSV3_DAFTAR_HEADER = Object.freeze(['No. Daftar', 'Batch', 'Status', 'Nama peserta', 'Jantina', 'Tarikh lahir', 'Umur (hari program)', 'Sekolah',
  'Nama penjaga', 'Hubungan', 'Telefon penjaga', 'E-mel penjaga', 'Alahan', 'Butiran alahan', 'Masalah kesihatan', 'Butiran kesihatan',
  'Kecemasan: nama', 'Kecemasan: hubungan', 'Kecemasan: telefon', 'Kebenaran gambar/video', 'Yuran (RM)', 'Tarikh bayar', 'No. rujukan bayaran',
  'No. Resit', 'Disahkan oleh', 'Disahkan pada', 'No. Sijil', 'Didaftar pada', 'Dibantu oleh']);
const GSV3_DOC_KINDS = Object.freeze(['DAFTAR', 'RESIT', 'SIJIL']);

/** Neutralkan suntikan formula dalam Sheets: nilai teks bermula = + - @ (atau tab/CR) diawali apostrof. */
function gsv3SafeCell_(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}
function gsv3YaTidak_(v) { return String(v) === 'true' || v === true ? 'Ya' : 'Tidak'; }

/** Baris DAFTAR V3 (tulen, boleh diuji): satu baris per pendaftaran V3, disusun ikut batch kemudian No. Daftar. */
function gsv3DaftarRows_(store) {
  const by = function (table, key) { const m = {}; store.list(table).forEach(function (r) { m[r[key]] = r; }); return m; };
  const batches = by('BATCHES', 'batchId'), parts = by('PARTICIPANTS', 'participantId'), guards = by('GUARDIANS', 'guardianId');
  const pays = by('PAYMENTS', 'paymentId');
  const certs = {};
  store.list('CERTIFICATES').forEach(function (c) { if (c.status === 'ISSUED') certs[c.registrationId] = c.certificateNo; });
  const rows = store.list('REGISTRATIONS').filter(function (r) { return r.registrationNo; })
    .sort(function (a, b) { return String(a.batchId).localeCompare(String(b.batchId)) || String(a.registrationNo).localeCompare(String(b.registrationNo)); })
    .map(function (r) {
      const b = batches[r.batchId] || {}, p = parts[r.participantId] || {}, g = guards[r.guardianId] || {}, pay = pays[r.currentPaymentId] || {};
      const onDate = String(b.startAt || '').slice(0, 10);
      const age = /^\d{4}-\d{2}-\d{2}$/.test(String(p.birthDate)) && /^\d{4}-\d{2}-\d{2}$/.test(onDate) ? gsv3AgeOn_(String(p.birthDate), onDate) : '';
      return [r.registrationNo, b.name || r.batchId, GSV3_REG_STATUS_LABELS[r.status] || r.status, p.fullName, p.gender === 'L' ? 'Lelaki' : p.gender === 'P' ? 'Perempuan' : '',
        p.birthDate, age, r.school || p.school || '', g.fullName, g.relationship || '', g.phoneE164, g.email,
        gsv3YaTidak_(r.allergyHas), r.allergyDetails, gsv3YaTidak_(r.healthHas), r.healthDetails,
        r.emergencyName, r.emergencyRelationship, r.emergencyPhone, gsv3YaTidak_(r.consentMedia),
        r.feeSenAtRegistration === '' ? '' : (Number(r.feeSenAtRegistration) / 100).toFixed(2), pay.paidOn || '', pay.transactionRef || '',
        r.receiptNo || '', r.confirmedBy || '', r.confirmedAt || '', certs[r.registrationId] || '', r.createdAt, r.assistedBy || ''].map(gsv3SafeCell_);
    });
  return [GSV3_DAFTAR_HEADER.slice()].concat(rows);
}

/**
 * r6: salinan susunan lajur ASAL borang Daftar GS (GS26) untuk AJK. Ditulis ke tab "DAFTAR GS (V3)" dalam sheet V3 SAHAJA;
 * Burn tarik ke fail Daftar GS melalui IMPORTRANGE dalam tab BAHARU. Tab asal, formula S/T dan AutoCrat tidak disentuh.
 * Lajur AutoCrat dibiarkan kosong (V3 jana dokumen sendiri). No_Daftar + Status_V3 di hujung.
 */
const GSV3_DAFTAR_GS_SHEET = 'DAFTAR GS (V3)';
const GSV3_DAFTAR_GS_AUTOCRAT = ['Slip Daftar GS26', 'Resit GS26', 'eCERT Batch 1 GS26', 'eCERT Batch 2 GS26'];
const GSV3_DAFTAR_GS_HEADER = Object.freeze(['Timestamp', 'Email address', 'Nama penuh', 'Umur peserta pada tahun 2026', 'Jantina',
  'Nama sekolah / institusi pendidikan', 'Pilihan batch program', 'Nama penuh ibu bapa / penjaga', 'Hubungan dengan peserta', 'Nombor telefon WhatsApp',
  'Nama dan hubungan individu untuk dihubungi ketika kecemasan', 'Adakah peserta mempunyai alahan makanan atau ubat?',
  'Adakah peserta mempunyai keadaan kesihatan, mengambil ubat atau memerlukan bantuan khusus yang perlu diketahui urusetia?',
  'KEBENARAN PENYERTAAN', 'Bukti bayaran RM50', 'Nama pemegang akaun yang membuat bayaran', 'Tarikh bayaran', 'Nombor rujukan transaksi',
  'No_Resit', 'No_Sijil'].concat([].concat.apply([], GSV3_DAFTAR_GS_AUTOCRAT.map(function (j) {
  return ['Merged Doc ID - ' + j, 'Merged Doc URL - ' + j, 'Link to merged Doc - ' + j, 'Document Merge Status - ' + j];
}))).concat(['No_Daftar', 'Status_V3']));
function gsv3DaftarGsRows_(store) {
  const by = function (table, key) { const m = {}; store.list(table).forEach(function (r) { m[r[key]] = r; }); return m; };
  const batches = by('BATCHES', 'batchId'), parts = by('PARTICIPANTS', 'participantId'), guards = by('GUARDIANS', 'guardianId'), pays = by('PAYMENTS', 'paymentId');
  const certs = {};
  store.list('CERTIFICATES').forEach(function (c) { if (c.status === 'ISSUED') certs[c.registrationId] = c.certificateNo; });
  const yt = function (has, det) { return has === true || has === 'TRUE' || has === 'true' ? 'Ya' + (det ? ': ' + det : '') : 'Tidak'; };
  const blanks = GSV3_DAFTAR_GS_AUTOCRAT.length * 4;
  const rows = store.list('REGISTRATIONS').filter(function (r) { return r.registrationNo; })
    .sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.registrationNo).localeCompare(String(b.registrationNo)); })
    .map(function (r) {
      const b = batches[r.batchId] || {}, p = parts[r.participantId] || {}, g = guards[r.guardianId] || {}, pay = pays[r.currentPaymentId] || {};
      const by4 = /^\d{4}/.test(String(p.birthDate)) ? Number(String(p.birthDate).slice(0, 4)) : 0;
      const age = by4 && Number(b.programmeYear) ? Number(b.programmeYear) - by4 : '';
      const emer = [r.emergencyName, r.emergencyRelationship ? '(' + r.emergencyRelationship + ')' : '', r.emergencyPhone].filter(Boolean).join(' ');
      const cash = pay.method === 'CASH' || String(pay.transactionRefKey || '') === 'CASHDITANGAN';
      const row = [String(r.createdAt || '').replace('T', ' ').slice(0, 19), g.email, p.fullName, age,
        p.gender === 'L' ? 'Lelaki' : p.gender === 'P' ? 'Perempuan' : '', r.school || p.school || '', b.name || r.batchId,
        g.fullName, g.relationship || '', g.phoneE164, emer, yt(r.allergyHas, r.allergyDetails), yt(r.healthHas, r.healthDetails),
        'Ya' + (r.consentMedia === '' || r.consentMedia === undefined ? '' : '; gambar/video: ' + gsv3YaTidak_(r.consentMedia)),
        !pay.paymentId ? '' : cash ? 'TUNAI' : 'Slip (Drive peribadi V3)', pay.payerName || '', pay.paidOn || '', pay.transactionRef || '',
        r.receiptNo || '', certs[r.registrationId] || ''];
      for (let i = 0; i < blanks; i++) row.push('');
      row.push(r.registrationNo, GSV3_REG_STATUS_LABELS[r.status] || r.status);
      return row.map(gsv3SafeCell_);
    });
  return [GSV3_DAFTAR_GS_HEADER.slice()].concat(rows);
}

/** ADMIN: tulis semula tab DAFTAR V3 sekarang. Tidak bergantung pada suis portal (tab kosong pun sah). */
function gsv3SvcDaftarSync_(ctx) {
  gsv3Require_(ctx.actor, 'daftar.sync');
  if (!ctx.daftarSink) throw GsV3Error('NOT_CONFIGURED', 'Tab DAFTAR V3 belum dikonfigurasi.');
  const rows = gsv3DaftarRows_(ctx.store);
  const at = gsv3Now_(ctx);
  ctx.daftarSink(gsv3DaftarGsRows_(ctx.store), at, GSV3_DAFTAR_GS_SHEET);
  ctx.daftarSink(rows, at);
  return { rows: rows.length - 1, updatedAt: at, sheet: GSV3_DAFTAR_SHEET, gsSheet: GSV3_DAFTAR_GS_SHEET };
}
/** Penyegerakan automatik selepas mutasi pendaftaran/bayaran. Gagal senyap (dilog): rekod V3 sudah selamat. */
function gsv3DaftarAfterMutate_(deps) {
  if (!deps || !deps.daftarSink) return;
  try {
    const at = gsv3FormatMyt_(deps.now());
    deps.daftarSink(gsv3DaftarGsRows_(deps.store), at, GSV3_DAFTAR_GS_SHEET);
    deps.daftarSink(gsv3DaftarRows_(deps.store), at);
  }
  catch (e) { if (typeof deps.logError === 'function') deps.logError(e); }
}

/* ----------------------------- Dokumen PDF ----------------------------- */
function gsv3EscHtml_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}
function gsv3DocDate_(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '';
  const bulan = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
  return Number(m[3]) + ' ' + bulan[Number(m[2]) - 1] + ' ' + m[1];
}
/** Akses dokumen: ibu bapa pemilik (pautan VERIFIED) atau ADMIN/URUSETIA. Pulangkan data yang diperlukan sahaja. */
function gsv3DocAccess_(ctx, registrationId) {
  if (!ctx.actor || !ctx.actor.role) throw GsV3Error('AUTH', 'Sila log masuk.');
  if (ctx.actor.role === 'PARENT') return gsv3OwnedRegistration_(ctx, registrationId).reg;
  gsv3Require_(ctx.actor, 'doc.read');
  const reg = typeof registrationId === 'string' && /^REG-[A-Za-z0-9-]{4,40}$/.test(registrationId) ? ctx.store.get('REGISTRATIONS', registrationId) : null;
  if (!reg) throw GsV3Error('NOT_FOUND', 'Rekod pendaftaran tidak dijumpai.');
  return reg;
}
function gsv3DocData_(ctx, reg, kind) {
  const b = ctx.store.get('BATCHES', reg.batchId) || {}, p = ctx.store.get('PARTICIPANTS', reg.participantId) || {}, g = ctx.store.get('GUARDIANS', reg.guardianId) || {};
  const pay = reg.currentPaymentId ? ctx.store.get('PAYMENTS', String(reg.currentPaymentId)) || {} : {};
  const d = { kind: kind, registrationNo: reg.registrationNo, batchName: b.name || reg.batchId, startAt: b.startAt || '', endAt: b.endAt || '', venue: b.venue || '',
    participant: p.fullName || '', birthDate: p.birthDate || '', school: reg.school || p.school || '', guardian: g.fullName || '', status: reg.status,
    statusLabel: GSV3_REG_STATUS_LABELS[reg.status] || reg.status, feeSen: Number(reg.feeSenAtRegistration || 0), createdAt: reg.createdAt, issuedAt: gsv3Now_(ctx) };
  if (kind === 'RESIT') {
    if (reg.status !== 'CONFIRMED' || pay.status !== 'VERIFIED' || !reg.receiptNo) throw GsV3Error('NOT_READY', 'Resit hanya tersedia selepas bayaran disahkan.');
    Object.assign(d, { receiptNo: reg.receiptNo, amountSen: Number(pay.amountSen || reg.feeSenAtRegistration || 0), paidOn: pay.paidOn || '', reference: pay.transactionRef || '',
      payer: pay.payerName || '', method: pay.method === 'CASH' ? 'Tunai (kaunter)' : 'Pindahan dalam talian', methodCode: pay.method === 'CASH' ? 'CASH' : 'ONLINE', verifiedAt: pay.verifiedAt || reg.confirmedAt || '' });
  }
  if (kind === 'SIJIL') {
    const c = ctx.store.list('CERTIFICATES').find(function (x) { return x.registrationId === reg.registrationId && x.status === 'ISSUED'; });
    if (!c) throw GsV3Error('NOT_READY', 'Sijil belum dikeluarkan untuk peserta ini.');
    Object.assign(d, { certificateNo: c.certificateNo, certIssuedAt: c.issuedAt });
  }
  return d;
}
/** HTML dokumen (A4). Semua nilai di-escape. brand = { logo: dataUri|'' , signature: dataUri|'', signerName, signerTitle }. */
function gsv3DocHtml_(d, brand) {
  const e = gsv3EscHtml_, br = brand || {};
  const img = function (uri, cls) { return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(uri || '')) ? '<img class="' + cls + '" src="' + uri + '">' : ''; };
  const date = gsv3DocDate_(d.startAt) + (d.endAt && String(d.endAt).slice(0, 10) !== String(d.startAt).slice(0, 10) ? ' – ' + gsv3DocDate_(d.endAt) : '');
  const row = function (k, v) { return '<tr><th>' + e(k) + '</th><td>' + e(v) + '</td></tr>'; };
  const css = '<style>@page{size:A4;margin:18mm}body{font-family:Arial,Helvetica,sans-serif;color:#1d1640;font-size:11pt}' +
    '.head{display:flex;align-items:center;gap:14px;border-bottom:3px solid #5b45d6;padding-bottom:10px}.logo{height:60px}' +
    'h1{font-size:18pt;margin:0;color:#3b2aa8}.sub{color:#6b6390;font-size:10pt}.no{font-size:20pt;font-weight:bold;color:#5b45d6;margin:16px 0 6px}' +
    'table{border-collapse:collapse;width:100%;margin-top:8px}th{text-align:left;width:38%;color:#6b6390;font-weight:normal;padding:6px 8px;border-bottom:1px solid #e6e1fb}' +
    'td{padding:6px 8px;border-bottom:1px solid #e6e1fb;font-weight:bold}.note{margin-top:18px;font-size:9.5pt;color:#6b6390}' +
    '.sign{margin-top:36px}.sig{height:56px}.line{border-top:1px solid #1d1640;width:220px;margin-top:4px;padding-top:4px}' +
    '.cert{text-align:center;border:6px double #5b45d6;padding:34px 28px;margin-top:6px}.cert h1{font-size:26pt;margin:10px 0}.cert .name{font-size:22pt;font-weight:bold;margin:18px 0 6px}' +
    '.cert .logo{height:80px}</style>';
  let body;
  if (d.kind === 'SIJIL') {
    body = '<div class="cert">' + img(br.logo, 'logo') + '<h1>Sijil Penyertaan</h1><div class="sub">Dengan ini disahkan bahawa</div>' +
      '<div class="name">' + e(d.participant) + '</div><div>' + e(d.school) + '</div>' +
      '<p>telah menyertai program</p><p style="font-size:15pt;font-weight:bold">' + e(d.batchName) + '</p><p>' + e(date) + (d.venue ? ' · ' + e(d.venue) : '') + '</p>' +
      '<div class="sign">' + img(br.signature, 'sig') + '<div class="line" style="margin:4px auto 0">' + e(br.signerName || '') + '<br>' + e(br.signerTitle || '') + '</div></div>' +
      '<p class="note">No. Sijil: <b>' + e(d.certificateNo) + '</b> · No. Daftar: ' + e(d.registrationNo) + ' · Dikeluarkan ' + e(gsv3DocDate_(d.certIssuedAt)) + '</p></div>';
  } else {
    const isResit = d.kind === 'RESIT';
    body = '<div class="head">' + img(br.logo, 'logo') + '<div><h1>Generasi Sunnah</h1><div class="sub">' + (isResit ? 'Resit Rasmi Bayaran' : 'Slip Pendaftaran') + '</div></div></div>' +
      '<div class="no">' + e(isResit ? d.receiptNo : d.registrationNo) + '</div><table>' +
      (isResit ? row('No. Daftar', d.registrationNo) : row('Status', d.statusLabel)) +
      row('Nama peserta', d.participant) + row('Sekolah', d.school) + row('Penjaga', d.guardian) + row('Program', d.batchName) + row('Tarikh program', date) +
      (d.venue ? row('Tempat', d.venue) : '') +
      (isResit ? row('Jumlah', gsv3FormatSen_(d.amountSen)) + row('Kaedah', d.method) + row('Tarikh bayar', gsv3DocDate_(d.paidOn)) +
        (d.reference ? row('No. rujukan', d.reference) : '') + row('Disahkan pada', gsv3DocDate_(d.verifiedAt))
        : row('Yuran', gsv3FormatSen_(d.feeSen)) + row('Tarikh daftar', gsv3DocDate_(d.createdAt))) + '</table>' +
      (isResit ? '<div class="sign">' + img(br.signature, 'sig') + '<div class="line">' + e(br.signerName || 'Urusetia Generasi Sunnah') + '<br>' + e(br.signerTitle || '') + '</div></div>' +
        '<p class="note">Resit ini dijana oleh sistem. Yuran tidak dikembalikan sekiranya peserta tidak hadir.</p>'
        : '<p class="note">Simpan No. Daftar ini untuk check-in. Tempat disahkan selepas bayaran disemak oleh urusetia.</p>') +
      '<p class="note">Dijana: ' + e(d.issuedAt) + '</p>';
  }
  return '<!doctype html><html><head><meta charset="utf-8">' + css + '</head><body>' + body + '</body></html>';
}
/** Muat turun PDF (base64). Tiada simpanan Drive; setiap jana direkod dalam audit. */
function gsv3SvcDocPdf_(ctx, registrationId, kind) {
  if (GSV3_DOC_KINDS.indexOf(kind) < 0) throw GsV3Error('VALIDATION', 'Jenis dokumen tidak sah.');
  if (!ctx.pdf) throw GsV3Error('NOT_CONFIGURED', 'Penjana PDF belum dikonfigurasi.');
  const reg = gsv3DocAccess_(ctx, registrationId);
  if (!reg.registrationNo || reg.status === 'CANCELLED') throw GsV3Error('NOT_READY', 'Dokumen tidak tersedia untuk rekod ini.');
  const d = gsv3DocData_(ctx, reg, kind);
  // r5: templat lama GS26 jika latar sudah dimuat naik; jika tidak, reka letak HTML ringkas (r4).
  const pdf = gsv3TplPdf_(ctx, kind, d) || ctx.pdf(gsv3DocHtml_(d, ctx.brand ? ctx.brand() : {}), (kind === 'RESIT' ? d.receiptNo : kind === 'SIJIL' ? d.certificateNo : d.registrationNo) + '.pdf');
  ctx.lock.withLock(function () { gsv3Audit_(ctx, 'DOC_' + kind, 'REGISTRATION', reg.registrationId, null, { registrationNo: reg.registrationNo }); });
  return { fileName: pdf.name, mime: 'application/pdf', base64: pdf.base64 };
}

/* ----------------------------- Sijil ----------------------------- */
function gsv3IssuedCertNo_(ctx, registrationId) {
  const c = ctx.store.list('CERTIFICATES').find(function (x) { return x.registrationId === registrationId && x.status === 'ISSUED'; });
  return c ? String(c.certificateNo) : '';
}
function gsv3AttendanceDays_(ctx, registrationId) {
  const days = {};
  ctx.store.list('ATTENDANCE_RECORDS').forEach(function (a) { if (a.registrationId === registrationId) days[a.sessionId] = true; });
  return Object.keys(days).length;
}
/** Kelayakan sijil: bayaran disahkan (WAJIB) + hadir >= 1 hari, ATAU pengecualian ADMIN bersebab (bayaran tetap wajib). */
function gsv3CertEligibility_(ctx, reg) {
  const paid = reg.status === 'CONFIRMED' && !!reg.receiptNo;
  const days = gsv3AttendanceDays_(ctx, reg.registrationId);
  return { paid: paid, attendanceDays: days, eligible: paid && days >= 1 };
}
function gsv3SvcCertIssue_(ctx, registrationId, exceptionReason) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'cert.issue');
  const why = exceptionReason === '' || exceptionReason === null || exceptionReason === undefined ? '' : gsv3CleanMultiline_(exceptionReason, GSV3_PARENT_LIMITS.reasonMax);
  if (why === null || (why !== '' && why.length < GSV3_PARENT_LIMITS.reasonMin)) throw GsV3Error('VALIDATION', 'Sebab pengecualian 5–300 aksara.');
  return ctx.lock.withLock(function () {
    const reg = typeof registrationId === 'string' ? ctx.store.get('REGISTRATIONS', registrationId) : null;
    if (!reg) throw GsV3Error('NOT_FOUND', 'Rekod pendaftaran tidak dijumpai.');
    const existing = ctx.store.list('CERTIFICATES').find(function (c) { return c.registrationId === reg.registrationId && c.status === 'ISSUED'; });
    if (existing) return { registrationId: reg.registrationId, certificateNo: existing.certificateNo, duplicate: true };
    const el = gsv3CertEligibility_(ctx, reg);
    if (!el.paid) throw GsV3Error('NOT_ELIGIBLE', 'Sijil hanya untuk peserta yang bayarannya telah disahkan.');
    if (!el.eligible && !why) throw GsV3Error('NOT_ELIGIBLE', 'Peserta tiada rekod kehadiran. Beri sijil (pengecualian) memerlukan sebab.');
    return gsv3CertIssueUnlocked_(ctx, reg, el, why);
  });
}
/** Di bawah kunci: jana No. Sijil + simpan + audit. */
function gsv3CertIssueUnlocked_(ctx, reg, el, why) {
  const certificateNo = gsv3NextNoUnlocked_(ctx, reg.batchId, 'S');
  const stamp = gsv3Now_(ctx);
  const cert = { certificateId: ctx.newId('CRT'), registrationId: reg.registrationId, certificateNo: certificateNo, templateVersion: 'v3-r4',
    fileId: '', status: 'ISSUED', issuedAt: stamp, issuedBy: ctx.actor.email, legacyRef: why ? 'EXCEPTION' : '' };
  gsv3Commit_(ctx, why ? 'CERT_ISSUE_EXCEPTION' : 'CERT_ISSUE', 'REGISTRATION', reg.registrationId, null,
    { certificateNo: certificateNo, attendanceDays: el.attendanceDays, reason: why || undefined }, function () { ctx.store.insert('CERTIFICATES', cert); });
  return { registrationId: reg.registrationId, certificateNo: certificateNo, exception: !!why, duplicate: false };
}

/* ----------------------------- r5: templat lama GS26 (latar + teks pada kedudukan asal) ----------------------------- */
/*
 * Kedudukan diambil daripada fail Google Slides asal (AutoCrat GS26), unit EMU: x, y, sx, sy (kotak = 3000000 EMU × skala).
 * Latar (PNG tanpa kotak teks) dimuat naik oleh ADMIN di Pentadbir → disimpan sebagai JPEG peribadi dalam Drive (drive.file).
 * Teks {{Kunci}} diganti dengan data rekod. Fail Slides asal dan AutoCrat tidak disentuh.
 */
const GSV3_TPL_KINDS = Object.freeze(['DAFTAR', 'RESIT', 'SIJIL']);
const GSV3_TPL = Object.freeze({
  DAFTAR: { w: 3081600, h: 1944000, color: '#002B20', items: [
    ['{{Nama_Peserta}}', 400050, 815340, 0.835025, 0.052705, 7.88, 1, 'L'],
    ['{{No_Pendaftaran}}', 400050, 1112520, 0.835025, 0.03651267, 7.19, 1, 'L'],
    ['{{Batch}}', 365525, 1375400, 0.4104, 0.0438, 7.19, 1, 'L'],
    ['{{Umur}} tahun', 1905000, 1375400, 0.314325, 0.0438, 7.19, 1, 'L'],
    ['{{Tempat}}', 609600, 1564958, 0.7239, 0.04286267, 6.15, 1, 'L']] },
  RESIT: { w: 5328000, h: 3780000, color: '#073B2A', items: [
    ['Dikeluarkan oleh', 304800, 1371600, 0.34925, 0.047625, 7.88, 1, 'L'],
    ['Syafie Legacy', 1352550, 1371600, 1.222375, 0.047625, 7.88, 0, 'L'],
    ['No. resit', 304800, 1571625, 0.206375, 0.047625, 7.88, 1, 'L'],
    ['{{No_Resit}}', 923925, 1571625, 0.669925, 0.047625, 7.88, 0, 'L'],
    ['Tarikh resit', 3143250, 1571625, 0.200025, 0.047625, 7.88, 1, 'L'],
    ['{{Tarikh_Resit}}', 3743325, 1571625, 0.42545, 0.047625, 7.88, 0, 'L'],
    ['Diterima daripada', 304800, 1752600, 0.34925, 0.047625, 7.88, 1, 'L'],
    ['{{Nama_Pembayar}}', 1352550, 1752600, 1.222375, 0.047625, 7.88, 0, 'L'],
    ['Nama peserta', 304800, 1933575, 0.34925, 0.047625, 7.88, 1, 'L'],
    ['{{Nama_Peserta}}', 1352550, 1933575, 1.222375, 0.047625, 7.88, 0, 'L'],
    ['No. pendaftaran', 304800, 2114550, 0.34925, 0.047625, 7.88, 1, 'L'],
    ['{{No_Pendaftaran}}', 1352550, 2114550, 0.55245, 0.047625, 7.88, 0, 'L'],
    ['Batch', 3143250, 2114550, 0.13335, 0.047625, 7.88, 1, 'L'],
    ['{{Batch}}', 3543300, 2114550, 0.492125, 0.047625, 7.88, 0, 'L'],
    ['Butiran bayaran', 304800, 2295525, 0.34925, 0.047625, 7.88, 1, 'L'],
    ['Yuran Program Generasi Sunnah {{Tahun}} (seorang)', 1352550, 2295525, 1.222375, 0.047625, 7.88, 0, 'L'],
    ['Tarikh bayaran', 304800, 2476500, 0.34925, 0.047625, 7.88, 1, 'L'],
    ['{{Tarikh_Bayaran}}', 1352550, 2476500, 0.55245, 0.047625, 7.88, 0, 'L'],
    ['Kaedah', 3143250, 2476500, 0.174625, 0.047625, 7.88, 1, 'L'],
    ['{{Kaedah}}', 3667125, 2476500, 0.45085, 0.047625, 7.88, 0, 'L'],
    ['Rujukan transaksi', 304800, 2657475, 0.34925, 0.047625, 7.88, 1, 'L'],
    ['{{Rujukan_Transaksi}}', 1352550, 2657475, 1.222375, 0.047625, 7.88, 0, 'L'],
    ['JUMLAH DITERIMA', 666750, 2876550, 0.762, 0.060325, 8.63, 1, 'L'],
    ['{{Jumlah}}', 3637350, 2838450, 0.4608, 0.1333, 16.5, 1, 'L'],
    ['{{Jumlah_Perkataan}}', 666750, 3086100, 1.2065, 0.041275, 7.13, 0, 'L'],
    ['Disahkan oleh', 666750, 3238500, 0.34925, 0.047625, 7.13, 1, 'L'],
    ['USTAZ MUHAMMAD SHAFIE BIN BAHARI', 1714500, 3238500, 1.101725, 0.047625, 7.13, 0, 'L'],
    ['Resit dijana secara elektronik. Simpan untuk rujukan anda.', 609600, 3581400, 1.3716, 0.04445, 6.38, 0, 'C', '#FFFFFF']] },
  SIJIL: { w: 10692000, h: 7560000, color: '#143F2E', items: [
    ['Dengan ini diperakui bahawa', 2000250, 3371850, 2.22885, 0.085725, 16.5, 1, 'C'],
    ['{{Nama_Peserta}}', 1428750, 3724275, 2.60985, 0.193675, 25.5, 1, 'C', null, null, -4],
    // Kotak asal ada perenggan kosong kedua: baris pertama naik ~separuh baris.
    ['telah menyertai program bagi {{Batch}}', 1952625, 4429125, 2.2606, 0.155575, 15, 0, 'C', null, null, -20],
    // 7 Dis: dinaikkan supaya tidak bertindih dengan gambar tandatangan.
    ['bertempat di {{Tempat}}', 1809750, 4914900, 2.35585, 0.092075, 14.25, 0, 'C', null, null, -19],
    ['________________________________', 3486150, 5600700, 1.23825, 0.053975, 9.75, 0, 'C'],
    ['Ustaz Muhammad Shafie Bin Bahari\nPengasas Syafie Legasi', 3295650, 5800725, 1.3653, 0.1556, 12.75, 1, 'C'],
    ['No. sijil: {{No_Sijil}}', 3486150, 6343650, 1.23825, 0.073025, 10.5, 0, 'C']] }
});
const GSV3_TPL_DEFAULT_VENUE = 'Surau Jabal Nur, Taman Seri Paya Rumput';

/** Nombor -> perkataan Bahasa Melayu (0–999 999). */
function gsv3WordsMs_(n) {
  const u = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'lapan', 'sembilan'];
  const below1000 = function (x) {
    const r = [], h = Math.floor(x / 100), t = Math.floor((x % 100) / 10), o = x % 10;
    if (h) r.push(h === 1 ? 'seratus' : u[h] + ' ratus');
    if (t === 1) r.push(o === 0 ? 'sepuluh' : o === 1 ? 'sebelas' : u[o] + ' belas');
    else { if (t) r.push(u[t] + ' puluh'); if (o) r.push(u[o]); }
    return r.join(' ');
  };
  n = Math.floor(Number(n) || 0);
  if (n === 0) return 'kosong';
  const th = Math.floor(n / 1000), rest = n % 1000, out = [];
  if (th) out.push(th === 1 ? 'seribu' : below1000(th) + ' ribu');
  if (rest) out.push(below1000(rest));
  return out.join(' ');
}
function gsv3AmountWords_(sen) {
  const rm = Math.floor(Number(sen || 0) / 100), s = Number(sen || 0) % 100;
  const title = function (t) { return t.replace(/(^|\s)([a-z])/g, function (_, a, b) { return a + b.toUpperCase(); }); };
  return 'Ringgit Malaysia ' + title(gsv3WordsMs_(rm)) + (s ? ' Dan ' + title(gsv3WordsMs_(s)) + ' Sen' : '') + ' Sahaja';
}
/** Nilai tag templat daripada data dokumen (gsv3DocData_). */
function gsv3TplValues_(d) {
  const year = String(d.startAt || d.createdAt || '').slice(0, 4);
  const birthYear = Number(String(d.birthDate || '').slice(0, 4));
  return {
    Nama_Peserta: d.participant, No_Pendaftaran: d.registrationNo, Batch: d.batchName, Tahun: year,
    Umur: birthYear && year ? String(Number(year) - birthYear) : '', Tempat: d.venue || GSV3_TPL_DEFAULT_VENUE,
    No_Resit: d.receiptNo || '', Tarikh_Resit: gsv3DocDate_(d.verifiedAt), Nama_Pembayar: d.payer || d.guardian || '',
    Tarikh_Bayaran: gsv3DocDate_(d.paidOn), Kaedah: d.methodCode === 'CASH' || gsv3RefKey_(d.reference) === 'CASHDITANGAN' ? 'Tunai' : 'Dalam talian', Rujukan_Transaksi: d.reference || '',
    Jumlah: d.amountSen !== undefined ? gsv3FormatSen_(d.amountSen) : '', Jumlah_Perkataan: d.amountSen !== undefined ? gsv3AmountWords_(d.amountSen) : '',
    No_Sijil: d.certificateNo || ''
  };
}
/** Spesifikasi PDF untuk templat (pt). */
function gsv3TplSpec_(kind, d, jpegBytes) {
  const t = GSV3_TPL[kind], E = 12700, v = gsv3TplValues_(d);
  const fill = function (s) { return String(s).replace(/\{\{([A-Za-z_]+)\}\}/g, function (_, k) { return v[k] === undefined || v[k] === null ? '' : String(v[k]); }); };
  return { w: t.w / E, h: t.h / E, image: jpegBytes ? { bytes: jpegBytes } : null,
    items: t.items.map(function (r) {
      return { lines: fill(r[0]).split('\n'), x: r[1] / E, y: r[2] / E, w: 3000000 * r[3] / E, h: 3000000 * r[4] / E, size: r[5], bold: !!r[6],
        align: r[7], color: r[8] || t.color, font: r[9] || 'sans', dy: r[10] || 0,
        // Label tetap boleh melimpah seperti di Slides; hanya nilai {{...}} dikecilkan supaya muat.
        minSize: /\{\{/.test(r[0]) ? r[5] * 0.55 : r[5] };
    }) };
}
/** Data contoh untuk pratonton templat (tiada data sebenar). */
function gsv3TplSample_(kind) {
  return { kind: kind, participant: 'Muhammad Ali bin Abdullah', registrationNo: 'GS26-B03-D001', receiptNo: 'GS26-B03-R001', certificateNo: 'GS26-B03-S001',
    batchName: 'Batch 3', startAt: '2026-12-26', birthDate: '2016-05-01', venue: '', guardian: 'Abdullah bin Ahmad', payer: 'Abdullah bin Ahmad',
    paidOn: '2026-12-20', verifiedAt: '2026-12-21', reference: 'CASH DI TANGAN', methodCode: 'ONLINE', amountSen: 5000 };
}
function gsv3TplPdf_(ctx, kind, d) {
  const asset = ctx.docAssets && ctx.docAssets.get(kind);
  if (!asset) return null;
  return ctx.pdfBytes(gsv3PdfMake_(gsv3TplSpec_(kind, d, asset)), (kind === 'RESIT' ? d.receiptNo : kind === 'SIJIL' ? d.certificateNo : d.registrationNo) + '.pdf');
}
/** ADMIN: simpan latar templat (JPEG base64, ditukar daripada PNG dalam pelayar). */
function gsv3SvcDocAssetSet_(ctx, kind, base64) {
  gsv3Require_(ctx.actor, 'doc.template');
  if (GSV3_TPL_KINDS.indexOf(kind) < 0) throw GsV3Error('VALIDATION', 'Jenis templat tidak sah.');
  if (!ctx.docAssets) throw GsV3Error('NOT_CONFIGURED', 'Storan templat belum dikonfigurasi.');
  if (typeof base64 !== 'string' || base64.length < 100 || base64.length > 5600000 || !/^[A-Za-z0-9+/]+=*$/.test(base64)) throw GsV3Error('VALIDATION', 'Fail gambar tidak sah (maks 4 MB).');
  const bytes = ctx.docAssets.decode(base64);
  const info = gsv3JpegInfo_(bytes);
  if (!info || info.w < 200 || info.h < 120 || info.w > 6000 || info.h > 6000) throw GsV3Error('VALIDATION', 'Gambar mesti JPEG/PNG sah (dipaparkan semula oleh pelayar).');
  return ctx.lock.withLock(function () {
    const meta = ctx.docAssets.put(kind, base64, { w: info.w, h: info.h, bytes: bytes.length, at: gsv3Now_(ctx), by: ctx.actor.email });
    gsv3Audit_(ctx, 'DOC_TEMPLATE_SET', 'TEMPLATE', kind, null, { w: info.w, h: info.h, bytes: bytes.length });
    return { kind: kind, meta: meta };
  });
}
function gsv3SvcDocAssetStatus_(ctx) {
  gsv3Require_(ctx.actor, 'doc.template');
  const out = {};
  GSV3_TPL_KINDS.forEach(function (k) { out[k] = ctx.docAssets ? ctx.docAssets.meta(k) : null; });
  return out;
}
/** ADMIN: pratonton templat dengan data contoh. */
function gsv3SvcDocPreview_(ctx, kind) {
  gsv3Require_(ctx.actor, 'doc.template');
  if (GSV3_TPL_KINDS.indexOf(kind) < 0) throw GsV3Error('VALIDATION', 'Jenis templat tidak sah.');
  const pdf = gsv3TplPdf_(ctx, kind, gsv3TplSample_(kind));
  if (!pdf) throw GsV3Error('NOT_READY', 'Latar templat ini belum dimuat naik.');
  return { fileName: 'pratonton-' + kind.toLowerCase() + '.pdf', mime: 'application/pdf', base64: pdf.base64 };
}

// ===== GsV3Attendance.js =====
/**
 * Generasi Sunnah V3 r6 — Kehadiran (check-in) + sijil pukal.
 * - Check-in kendiri ibu bapa: No. Daftar + 4 digit akhir telefon penjaga, tanpa log masuk (sama seperti GS26).
 * - Kawalan tarikh di PELAYAN: hanya pada tarikh hari program (MYT). Hanya pendaftaran CONFIRMED.
 * - Kaunter urusetia: rekod hari ini sahaja; ADMIN boleh rekod hari lepas (bukan masa depan).
 * - Satu rekod per peserta per hari (idempoten). Semua tindakan diaudit.
 * Sesi V3: sessionId = batchId + '-D' + hari (sama format sesi GS26 warisan).
 */
const GSV3_CHECKIN = Object.freeze({ failLimit: 8, failWindowSec: 900, perMinuteAll: 600 });
const GSV3_CHECKIN_FAIL_MSG = 'No. Daftar atau 4 digit telefon tidak sepadan.';

/** Senarai hari program [{dayNo, date}] daripada startAt..endAt (tarikh MYT). */
function gsv3BatchDays_(b) {
  const s = gsv3ParseMyt_(String(b && b.startAt || '')), e = gsv3ParseMyt_(String(b && b.endAt || ''));
  if (s === null || e === null) return [];
  const d0 = gsv3MytDate_(s), d1 = gsv3MytDate_(e), base = gsv3ParseMyt_(d0 + 'T12:00'), out = [];
  for (let i = 0; i < GSV3_LIMITS.maxProgrammeDays; i++) {
    const d = gsv3MytDate_(base + i * 86400000);
    if (d > d1) break;
    out.push({ dayNo: i + 1, date: d });
  }
  return out;
}
function gsv3SessionIdOf_(batchId, dayNo) { return batchId + '-D' + dayNo; }
function gsv3EnsureSessionUnlocked_(ctx, b, day) {
  const id = gsv3SessionIdOf_(b.batchId, day.dayNo);
  if (!ctx.store.get('ATTENDANCE_SESSIONS', id))
    ctx.store.insert('ATTENDANCE_SESSIONS', { sessionId: id, batchId: b.batchId, dayNo: day.dayNo, date: day.date, opensAt: '', closesAt: '',
      label: (b.name || b.batchId) + ' · Hari ' + day.dayNo, legacyKey: '', status: 'OPEN' });
  return id;
}
function gsv3AttendanceOf_(ctx, registrationId) {
  return ctx.store.list('ATTENDANCE_RECORDS').filter(function (a) { return a.registrationId === registrationId; });
}
function gsv3PhoneTail_(phone) { const d = String(phone || '').replace(/\D/g, ''); return d.length >= 4 ? d.slice(-4) : ''; }

/** Had cubaan salah per No. Daftar (cache, tetingkap 15 minit). */
function gsv3CheckinFailKey_(ctx, regNo) {
  return 'GSV3_CIF_' + ctx.sha256Hex('CI|' + regNo).slice(0, 24) + '_' + Math.floor(ctx.now() / (GSV3_CHECKIN.failWindowSec * 1000));
}
function gsv3CheckinBlocked_(ctx, regNo) {
  return !!ctx.cache && Number(ctx.cache.get(gsv3CheckinFailKey_(ctx, regNo)) || 0) >= GSV3_CHECKIN.failLimit;
}
function gsv3CheckinFail_(ctx, regNo) {
  if (ctx.cache) {
    const k = gsv3CheckinFailKey_(ctx, regNo);
    ctx.cache.put(k, String(Number(ctx.cache.get(k) || 0) + 1), GSV3_CHECKIN.failWindowSec + 60);
  }
  return GsV3Error('NO_MATCH', GSV3_CHECKIN_FAIL_MSG);
}

/** Normalkan input No. Daftar: penuh (GS26-B03-D001) atau ringkas (D001 / 001 / 1). */
function gsv3CheckinRegNo_(input) {
  const s = String(input === null || input === undefined ? '' : input).toUpperCase().replace(/\s+/g, '');
  if (s.length > 20) return null;
  if (/^GS\d{2}-B\d{2,3}-D\d{3}$/.test(s)) return { full: s };
  const m = /^D?(\d{1,3})$/.exec(s);
  if (m && Number(m[1]) >= 1) return { short: 'D' + gsv3Pad_(Number(m[1]), 3) };
  return null;
}

/** Awam: check-in kendiri. */
function gsv3SvcCheckinSelf_(ctx, regNoInput, last4) {
  gsv3ParentReady_(ctx);
  const parsed = gsv3CheckinRegNo_(regNoInput);
  if (!parsed) throw GsV3Error('VALIDATION', 'Masukkan No. Daftar, contoh GS26-B03-D001 atau D001.');
  if (typeof last4 !== 'string' || !/^\d{4}$/.test(last4)) throw GsV3Error('VALIDATION', 'Masukkan 4 digit terakhir nombor telefon penjaga.');
  const today = gsv3MytDate_(ctx.now());
  const todayBatches = {};
  ctx.store.list('BATCHES').forEach(function (b) {
    if (b.deletedAt || b.source !== 'V3') return;
    const day = gsv3BatchDays_(b).find(function (d) { return d.date === today; });
    if (day) todayBatches[b.batchId] = { batch: b, day: day };
  });
  // Tiada program hari ini: tolak awal (tiada data peribadi didedahkan).
  if (!Object.keys(todayBatches).length) throw GsV3Error('NOT_TODAY', 'Tiada program Generasi Sunnah hari ini. Check-in hanya dibuka pada hari program.');
  let regs;
  if (parsed.full) regs = ctx.store.list('REGISTRATIONS').filter(function (r) { return r.registrationNo === parsed.full; });
  else regs = ctx.store.list('REGISTRATIONS').filter(function (r) { return todayBatches[r.batchId] && String(r.registrationNo).slice(-4) === parsed.short; });
  const key = parsed.full || parsed.short;
  if (gsv3CheckinBlocked_(ctx, key)) throw GsV3Error('RATE_LIMIT', 'Terlalu banyak cubaan salah. Tunggu 15 minit atau rujuk kaunter urusetia.');
  if (!regs.length) throw gsv3CheckinFail_(ctx, key);
  const tail = function (r) { const g = ctx.store.get('GUARDIANS', r.guardianId); return gsv3PhoneTail_(g && g.phoneE164); };
  regs = regs.filter(function (r) { return tail(r) === last4; });
  if (!regs.length) throw gsv3CheckinFail_(ctx, key);
  if (regs.length > 1) throw GsV3Error('AMBIGUOUS', 'Ada lebih daripada satu batch hari ini. Masukkan No. Daftar penuh, contoh GS26-B03-D001.');
  const reg = regs[0];
  if (reg.status === 'CANCELLED') throw GsV3Error('NOT_ELIGIBLE', 'Pendaftaran ini telah dibatalkan. Sila rujuk kaunter urusetia.');
  if (reg.status !== 'CONFIRMED') throw GsV3Error('NOT_ELIGIBLE', 'Bayaran belum disahkan. Sila ke kaunter urusetia untuk check-in.');
  const t = todayBatches[reg.batchId];
  if (!t) throw GsV3Error('NOT_TODAY', 'Hari ini bukan hari program batch ini. Check-in hanya dibuka pada hari program.');
  return gsv3CheckinWrite_(ctx, reg, t.batch, t.day, 'SELF', '');
}

function gsv3CheckinWrite_(ctx, reg, b, day, method, note) {
  return ctx.lock.withLock(function () {
    const fresh = ctx.store.get('REGISTRATIONS', reg.registrationId) || reg;
    const p = ctx.store.get('PARTICIPANTS', fresh.participantId) || {};
    const sid = gsv3EnsureSessionUnlocked_(ctx, b, day);
    const out = { registrationId: fresh.registrationId, registrationNo: fresh.registrationNo, name: p.fullName || '', batchName: b.name || b.batchId,
      dayNo: day.dayNo, date: day.date };
    const existing = ctx.store.list('ATTENDANCE_RECORDS').find(function (a) { return a.sessionId === sid && a.registrationId === fresh.registrationId; });
    if (existing) return Object.assign(out, { already: true, checkedInAt: existing.checkedInAt, method: existing.method });
    const rec = { checkinId: ctx.newId('CHK'), sessionId: sid, registrationId: fresh.registrationId, checkedInAt: gsv3Now_(ctx), method: method,
      actor: ctx.actor ? ctx.actor.email : '', note: note || '' };
    gsv3Commit_(ctx, method === 'SELF' ? 'CHECKIN_SELF' : 'CHECKIN_STAFF', 'REGISTRATION', fresh.registrationId, null,
      { sessionId: sid, registrationNo: fresh.registrationNo, method: method }, function () { ctx.store.insert('ATTENDANCE_RECORDS', rec); });
    return Object.assign(out, { already: false, checkedInAt: rec.checkedInAt, method: method });
  });
}

/** Urusetia/ADMIN: senarai kehadiran satu batch. */
function gsv3SvcAttendList_(ctx, batchId) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'attendance.read');
  const b = gsv3ActiveBatch_(ctx, batchId);
  if (b.source !== 'V3') throw GsV3Error('READ_ONLY', 'Kehadiran Batch GS26 direkod dalam sistem lama.');
  const today = gsv3MytDate_(ctx.now());
  const days = gsv3BatchDays_(b);
  const sidDay = {};
  days.forEach(function (d) { sidDay[gsv3SessionIdOf_(b.batchId, d.dayNo)] = d.dayNo; });
  const present = {};
  ctx.store.list('ATTENDANCE_RECORDS').forEach(function (a) {
    if (!sidDay[a.sessionId]) return;
    (present[a.registrationId] = present[a.registrationId] || {})[sidDay[a.sessionId]] = { at: a.checkedInAt, method: a.method };
  });
  const certs = {}, mailed = {};
  ctx.store.list('CERTIFICATES').forEach(function (c) {
    if (c.status !== 'ISSUED') return;
    certs[c.registrationId] = c.certificateNo;
    const st = String(ctx.store.getMeta('MAIL_S_' + c.certificateId) || '');
    if (st.indexOf('SENT|') === 0) mailed[c.registrationId] = st.slice(5);
  });
  const rows = ctx.store.list('REGISTRATIONS').filter(function (r) { return r.batchId === b.batchId && r.registrationNo && r.status !== 'CANCELLED'; })
    .sort(function (x, y) { return String(x.registrationNo).localeCompare(String(y.registrationNo)); })
    .map(function (r) {
      const p = ctx.store.get('PARTICIPANTS', r.participantId) || {};
      return { registrationId: r.registrationId, registrationNo: r.registrationNo, name: p.fullName || '', status: r.status,
        statusLabel: GSV3_REG_STATUS_LABELS[r.status] || r.status, receiptNo: r.receiptNo || '', certificateNo: certs[r.registrationId] || '', certMailedAt: mailed[r.registrationId] || '',
        present: present[r.registrationId] || {} };
    });
  return { batchId: b.batchId, name: b.name, today: today, canBackfill: ctx.actor.role === 'ADMIN', canCert: gsv3Can_(ctx.actor.role, 'cert.issue'), canMail: !!ctx.mailer && gsv3Can_(ctx.actor.role, 'cert.mail'),
    days: days.map(function (d) {
      return { dayNo: d.dayNo, date: d.date, isToday: d.date === today,
        count: rows.filter(function (r) { return r.present[d.dayNo]; }).length };
    }), rows: rows };
}

/** Urusetia/ADMIN: rekod kehadiran di kaunter. */
function gsv3SvcAttendMark_(ctx, registrationId, dayNo) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'attendance.mark');
  const reg = typeof registrationId === 'string' ? ctx.store.get('REGISTRATIONS', registrationId) : null;
  if (!reg || !reg.registrationNo) throw GsV3Error('NOT_FOUND', 'Rekod pendaftaran tidak dijumpai.');
  if (reg.status === 'CANCELLED') throw GsV3Error('NOT_ELIGIBLE', 'Pendaftaran ini telah dibatalkan.');
  const b = gsv3ActiveBatch_(ctx, reg.batchId);
  if (b.source !== 'V3') throw GsV3Error('READ_ONLY', 'Kehadiran Batch GS26 direkod dalam sistem lama.');
  const day = gsv3BatchDays_(b).find(function (d) { return d.dayNo === Number(dayNo); });
  if (!day) throw GsV3Error('VALIDATION', 'Hari program tidak sah.');
  const today = gsv3MytDate_(ctx.now());
  if (day.date > today) throw GsV3Error('NOT_TODAY', 'Hari ' + day.dayNo + ' belum tiba. Kehadiran hanya boleh direkod pada hari program.');
  if (day.date !== today && ctx.actor.role !== 'ADMIN') throw GsV3Error('FORBIDDEN', 'Urusetia hanya boleh merekod kehadiran hari ini.');
  return gsv3CheckinWrite_(ctx, reg, b, day, day.date === today ? 'STAFF' : 'STAFF_BACKFILL', '');
}

/* ----------------------------- Sijil pukal ----------------------------- */
/** ADMIN: terbit sijil untuk semua peserta layak (bayaran disahkan + hadir >= 1 hari) dalam satu batch. Taip TERBIT. */
function gsv3SvcCertBulk_(ctx, batchId, confirm) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'cert.issue');
  if (String(confirm || '').trim().toUpperCase() !== 'TERBIT') throw GsV3Error('CONFIRM_REQUIRED', 'Taip TERBIT untuk mengesahkan.');
  const b = gsv3ActiveBatch_(ctx, batchId);
  if (b.source !== 'V3') throw GsV3Error('READ_ONLY', 'Sijil Batch GS26 diurus oleh eCERT asal.');
  return ctx.lock.withLock(function () {
    const issued = [], out = { issued: 0, already: 0, noAttendance: 0, unpaid: 0 };
    ctx.store.list('REGISTRATIONS').filter(function (r) { return r.batchId === b.batchId && r.registrationNo && r.status !== 'CANCELLED'; })
      .sort(function (x, y) { return String(x.registrationNo).localeCompare(String(y.registrationNo)); })
      .forEach(function (reg) {
        if (gsv3IssuedCertNo_(ctx, reg.registrationId)) { out.already++; return; }
        const el = gsv3CertEligibility_(ctx, reg);
        if (!el.paid) { out.unpaid++; return; }
        if (!el.eligible) { out.noAttendance++; return; }
        const r = gsv3CertIssueUnlocked_(ctx, reg, el, '');
        issued.push({ registrationNo: reg.registrationNo, certificateNo: r.certificateNo });
      });
    out.issued = issued.length;
    out.list = issued;
    return out;
  });
}

/* ----------------------------- r7: hantar sijil ke e-mel penjaga ----------------------------- */
/*
 * ADMIN sahaja, per batch, taip HANTAR. Dimatikan secara lalai: ctx.mailer hanya wujud jika Script Property
 * GSV3_CERT_EMAIL = 'on' DAN manifest ada skop script.send_mail (GO pemilik). Setiap sijil dihantar SEKALI
 * (META MAIL_S_<certificateId>: SENDING|ms -> SENT|tarikh). Dituntut di bawah kunci; hantar di luar kunci.
 * Had per tekan = GSV3_CERT_MAIL.perClick (masa GAS 6 minit) dan baki kuota e-mel harian.
 */
const GSV3_CERT_MAIL = Object.freeze({ perClick: 25, staleMs: 10 * 60 * 1000, portalUrl: 'https://shafielegacy.github.io/generasisunnah/v3/daftar/' });
function gsv3CertMailKey_(certificateId) { return 'MAIL_S_' + certificateId; }
function gsv3CertMailState_(ctx, certificateId) {
  const v = String(ctx.store.getMeta(gsv3CertMailKey_(certificateId)) || '');
  if (v.indexOf('SENT|') === 0) return { sent: true, at: v.slice(5) };
  if (v.indexOf('SENDING|') === 0 && ctx.now() - Number(v.slice(8)) < GSV3_CERT_MAIL.staleMs) return { sending: true };
  return {};
}
function gsv3CertMailText_(d, guardianName) {
  return 'Assalamualaikum ' + (guardianName || 'ibu bapa / penjaga') + ',\n\n' +
    'Terima kasih kerana menyertai ' + d.batchName + '. Bersama e-mel ini kami lampirkan sijil penyertaan ' + d.participant +
    ' (No. Sijil ' + d.certificateNo + ').\n\n' +
    'Sijil ini juga boleh dimuat turun pada bila-bila masa di ' + GSV3_CERT_MAIL.portalUrl + ' (log masuk Google, kemudian Rekod Anak Saya).\n\n' +
    'Wassalam,\nSyafie Legacy\nGenerasi Sunnah\n\n(E-mel ini dihantar secara automatik. Tidak perlu dibalas.)';
}
function gsv3SvcCertMail_(ctx, batchId, confirm) {
  gsv3ParentReady_(ctx);
  gsv3Require_(ctx.actor, 'cert.mail');
  if (!ctx.mailer) throw GsV3Error('FEATURE_DISABLED', 'Hantaran sijil melalui e-mel belum dihidupkan (perlu kelulusan pemilik).');
  if (String(confirm || '').trim().toUpperCase() !== 'HANTAR') throw GsV3Error('CONFIRM_REQUIRED', 'Taip HANTAR untuk mengesahkan.');
  const b = gsv3ActiveBatch_(ctx, batchId);
  if (b.source !== 'V3') throw GsV3Error('READ_ONLY', 'Sijil Batch GS26 diurus oleh eCERT asal.');
  const quota = Math.max(0, Number(ctx.mailer.remaining()) || 0);
  const limit = Math.min(GSV3_CERT_MAIL.perClick, quota);
  const out = { sent: 0, already: 0, noEmail: 0, failed: [], remaining: 0, quotaLeft: quota };
  // 1) Tuntut di bawah kunci.
  const claimed = ctx.lock.withLock(function () {
    const regs = {};
    ctx.store.list('REGISTRATIONS').forEach(function (r) { if (r.batchId === b.batchId && r.status !== 'CANCELLED') regs[r.registrationId] = r; });
    const list = ctx.store.list('CERTIFICATES').filter(function (c) { return c.status === 'ISSUED' && regs[c.registrationId]; })
      .sort(function (x, y) { return String(x.certificateNo).localeCompare(String(y.certificateNo)); });
    const mine = [];
    list.forEach(function (c) {
      const st = gsv3CertMailState_(ctx, c.certificateId);
      if (st.sent) { out.already++; return; }
      if (st.sending) { out.remaining++; return; }
      const reg = regs[c.registrationId], g = ctx.store.get('GUARDIANS', reg.guardianId) || {};
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(g.email || ''))) { out.noEmail++; return; }
      if (mine.length >= limit) { out.remaining++; return; }
      ctx.store.setMeta(gsv3CertMailKey_(c.certificateId), 'SENDING|' + ctx.now());
      mine.push({ cert: c, reg: reg, guardian: g });
    });
    return mine;
  });
  // 2) Jana PDF + hantar di luar kunci; 3) rekod keputusan di bawah kunci.
  claimed.forEach(function (x) {
    let ok = false, err = '';
    try {
      const d = gsv3DocData_(ctx, x.reg, 'SIJIL');
      const pdf = gsv3TplPdf_(ctx, 'SIJIL', d) || ctx.pdf(gsv3DocHtml_(d, ctx.brand ? ctx.brand() : {}), d.certificateNo + '.pdf');
      ctx.mailer.send({ to: String(x.guardian.email), subject: 'Sijil Penyertaan Generasi Sunnah: ' + d.participant,
        body: gsv3CertMailText_(d, x.guardian.fullName), fileName: pdf.name, base64: pdf.base64 });
      ok = true;
    } catch (e) { err = gsv3IsError_(e) ? e.message : 'Hantaran gagal.'; }
    ctx.lock.withLock(function () {
      if (ok) {
        const stamp = gsv3Now_(ctx);
        gsv3Commit_(ctx, 'CERT_MAIL', 'REGISTRATION', x.reg.registrationId, null, { certificateNo: x.cert.certificateNo, to: gsv3MaskEmail_(x.guardian.email) },
          function () { ctx.store.setMeta(gsv3CertMailKey_(x.cert.certificateId), 'SENT|' + stamp); });
        out.sent++;
      } else {
        ctx.store.setMeta(gsv3CertMailKey_(x.cert.certificateId), '');
        gsv3Audit_(ctx, 'CERT_MAIL_FAILED', 'REGISTRATION', x.reg.registrationId, null, { certificateNo: x.cert.certificateNo, error: String(err).slice(0, 120) });
        out.failed.push({ registrationNo: x.reg.registrationNo, certificateNo: x.cert.certificateNo, error: err });
      }
    });
  });
  return out;
}
function gsv3MaskEmail_(e) {
  const m = /^([^@]{0,2})[^@]*(@.*)$/.exec(String(e || ''));
  return m ? m[1] + '***' + m[2] : '';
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
 * Portal PARENT: production DIMATIKAN dalam kod (GSV3_FEATURES.parentPortal = false). r3: hanya staging QA (lihat gsv3ParentEnabled_).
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
/**
 * Ciri yang dikunci dalam kod (bukan Script Properties) supaya tidak boleh dihidupkan secara tidak sengaja.
 * r3: parentPortal (PRODUCTION) kekal false. Portal ibu bapa hanya boleh hidup dalam persekitaran STAGING/QA
 * yang terasing: GSV3_ENV=staging DAN Script Property GSV3_PARENT_PORTAL=qa, dan hanya untuk batch "[QA] ...".
 * Melepaskan ke production memerlukan perubahan kod + OWNER GO (bukan suis runtime).
 */
// 6 Dis 2026: OWNER GO Burn ("buat je terus kat live page"): portal hidup di production. Pendaftaran baharu kekal
// TERTUTUP sehingga ADMIN menekan Buka di Pentadbir (META PARENT_REG_OPEN, lalai TUTUP, gagal tertutup).
const GSV3_FEATURES = Object.freeze({ parentPortal: true, parentPortalStagingQa: true });
/** Portal ibu bapa hidup? Gagal tertutup: hanya staging + suis QA eksplisit. Production SENTIASA false. */
function gsv3ParentEnabled_(config) {
  if (!config) return false;
  if (config.env === 'production') return GSV3_FEATURES.parentPortal === true;
  return config.env === 'staging' && config.parentPortalQa === true && GSV3_FEATURES.parentPortalStagingQa === true;
}
/** Konfigurasi portal ibu bapa untuk servis: dalam staging, HANYA batch [QA]. */
function gsv3ParentCfg_(config) {
  const enabled = gsv3ParentEnabled_(config);
  return { enabled: enabled, qaOnly: enabled && !(config.env === 'production' && GSV3_FEATURES.parentPortal === true) };
}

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
  if (portal === 'PARENT' && !gsv3ParentEnabled_(c)) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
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
    if (!gsv3ParentEnabled_(env && env.config)) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
    // Mana-mana akaun Google yang e-melnya disahkan boleh menjadi PARENT; ia hanya nampak rekod miliknya (dikunci pada sub).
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

/**
 * r3: penggunaan nonce ATOMIK. CacheService get/remove BUKAN atomik: dua permintaan serentak boleh membaca nonce yang
 * sama sebelum ia dipadam. Oleh itu penggunaan dibuat di bawah kunci skrip (LockService) — permintaan disirikan —
 * dan penanda "_USED" ditulis sebelum nonce dipadam, jadi permintaan kedua sentiasa melihat nonce telah digunakan.
 * Tanpa kunci (env.lock tiada) -> gagal tertutup: log masuk ditolak.
 */
function gsv3ConsumeNonce_(env, key) {
  if (!env.lock || typeof env.lock.withLock !== 'function') throw GsV3Error('NOT_CONFIGURED', 'Kunci pelayan tiada. Log masuk ditolak.');
  return env.lock.withLock(function () {
    const used = env.cache.get(key + '_USED');
    const raw = env.cache.get(key);
    if (used || !raw) { env.cache.remove(key); return null; }
    env.cache.put(key + '_USED', '1', GSV3_AUTH.nonceTtlSec);
    env.cache.remove(key);
    return raw;
  });
}
/** Had kadar per akaun (sub) untuk tindakan ibu bapa/admin yang mahal. Kasar (CacheService), gagal tertutup pada had. */
function gsv3RateLimitActor_(env, bucket, sub, limit, windowSec) {
  const key = 'GSV3_RLA_' + bucket + '_' + env.sha256Hex(String(sub)).slice(0, 24) + '_' + Math.floor(env.now() / (windowSec * 1000));
  const n = Number(env.cache.get(key) || 0);
  if (n >= limit) throw GsV3Error('RATE_LIMIT', 'Terlalu banyak cubaan. Tunggu beberapa minit dan cuba lagi.');
  env.cache.put(key, String(n + 1), windowSec + 60);
}

/** Langkah 4–6: sahkan ID token, identiti dan peranan, cipta sesi. */
function gsv3AuthExchange_(env, store, nonce, tabSecret, credential) {
  const c = gsv3AuthConfigured_(env);
  if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce)) throw GsV3Error('AUTH', 'Sesi pengesahan tidak sah.');
  if (typeof tabSecret !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(tabSecret)) throw GsV3Error('AUTH', 'Pengikat tab tidak sah.');
  if (typeof credential !== 'string' || credential.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(credential))
    throw GsV3Error('AUTH', 'Token Google tidak sah.');
  const raw = gsv3ConsumeNonce_(env, 'GSV3_NONCE_' + env.sha256Hex(nonce)); // sekali guna, walaupun langkah seterusnya gagal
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
  if (s.role === 'PARENT' && !gsv3ParentEnabled_(env.config)) { env.cache.remove(key); throw GsV3Error('AUTH', 'Portal penjaga belum dibuka.'); }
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
 * deps = { env (auth env), store, lock, now:()=>ms, newId:(p)=>string, sha256Hex, qaMode:boolean, logError, slips (storan slip) }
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
  // r3: portal ibu bapa (PARENT) — dimatikan di production; staging QA sahaja.
  'v3.parentProfile': [1, 'session'],
  'v3.myRecords': [2, 'session'],
  'v3.parentHold': [4, 'mutate'],
  'v3.regSubmit': [4, 'mutate'],
  'v3.slipReupload': [5, 'mutate'],
  // r3: Payment Administration (ADMIN) — tertakluk pada suis portal yang sama (gagal tertutup).
  'v3.payList': [2, 'session'],
  'v3.payDetail': [2, 'session'],
  'v3.slipView': [2, 'session'],
  'v3.payApprove': [4, 'mutate'],
  'v3.payReject': [5, 'mutate'],
  'v3.opsList': [1, 'session'],
  'v3.opsAbandon': [4, 'mutate'],
  // r3.1: suis pendaftaran ibu bapa. Status = awam (tiada data peribadi); tetapan = ADMIN.
  'v3.portalStatus': [0, 'public'],
  'v3.portalSet': [4, 'mutate'],
  // r4
  'v3.daftarSync': [2, 'mutate'],
  'v3.docPdf': [3, 'session'],
  'v3.docAssetSet': [4, 'mutate'],
  'v3.docAssetStatus': [1, 'session'],
  'v3.docPreview': [2, 'session'],
  'v3.certIssue': [4, 'mutate'],
  'v3.assistSubmit': [4, 'mutate'],
  // r6: kehadiran + sijil pukal
  'v3.checkinSelf': [2, 'public'],
  'v3.attendList': [2, 'session'],
  'v3.attendMark': [4, 'mutate'],
  'v3.certBulk': [4, 'mutate'],
  'v3.certMail': [4, 'mutate']
});

const GSV3_PARENT_ACTIONS = Object.freeze(['v3.publicBatches', 'v3.parentProfile', 'v3.myRecords', 'v3.parentHold', 'v3.regSubmit', 'v3.slipReupload',
  'v3.payList', 'v3.payDetail', 'v3.slipView', 'v3.payApprove', 'v3.payReject', 'v3.opsList', 'v3.opsAbandon', 'v3.docPdf', 'v3.certIssue', 'v3.assistSubmit',
  'v3.checkinSelf', 'v3.attendList', 'v3.attendMark', 'v3.certBulk', 'v3.certMail']);
/** r4: selepas mutasi ini berjaya, tab DAFTAR V3 disegerakkan (gagal senyap). */
const GSV3_DAFTAR_TRIGGERS = Object.freeze(['v3.regSubmit', 'v3.slipReupload', 'v3.payApprove', 'v3.payReject', 'v3.certIssue', 'v3.assistSubmit', 'v3.certBulk']);
/** Tindakan yang membawa slip (base64) dan dibenarkan badan besar (<= GSV3_BIG_BODY). Lain-lain kekal <= 16 KB. */
const GSV3_BIG_ACTIONS = Object.freeze(['v3.regSubmit', 'v3.slipReupload', 'v3.assistSubmit', 'v3.docAssetSet']);
const GSV3_BIG_BODY = 7200000; // 5 MB fail -> ~6.99 MB base64 + borang
/** Had kadar per akaun: [baldi, had, tetingkap saat]. */
const GSV3_ACTOR_LIMITS = Object.freeze({
  'v3.parentHold': ['HOLD', 30, 600], 'v3.regSubmit': ['SUBMIT', 12, 600], 'v3.slipReupload': ['REUP', 12, 600],
  'v3.slipView': ['SLIPVIEW', 200, 600], 'v3.docPdf': ['DOCPDF', 60, 600], 'v3.docPreview': ['DOCPDF', 60, 600], 'v3.docAssetSet': ['DOCTPL', 30, 600], 'v3.assistSubmit': ['ASSIST', 60, 600], 'v3.daftarSync': ['DAFTAR', 30, 600], 'v3.payApprove': ['DECIDE', 300, 600], 'v3.payReject': ['DECIDE', 300, 600],
  'v3.attendMark': ['ATTEND', 600, 600], 'v3.attendList': ['ATTLIST', 300, 600], 'v3.certBulk': ['CERTBULK', 20, 600], 'v3.certMail': ['CERTMAIL', 20, 600]
});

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
    const parentCfg = gsv3ParentCfg_(deps.env && deps.env.config);
    if (GSV3_PARENT_ACTIONS.indexOf(action) >= 0 && !parentCfg.enabled) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
    if (typeof input.bodyLength === 'number' && input.bodyLength > 16384 && GSV3_BIG_ACTIONS.indexOf(action) < 0) throw GsV3Error('VALIDATION', 'Permintaan terlalu besar.');
    const clientRid = gsv3ValidRequestId_(input.requestId) ? input.requestId : '';
    const requestId = clientRid || deps.newId('RQ');
    const sha = deps.sha256Hex || (deps.env && deps.env.sha256Hex);
    const ctxFor = function (actor) { return { store: deps.store, lock: deps.lock, now: deps.now, newId: deps.newId, sha256Hex: sha, actor: actor, requestId: requestId, idemKey: clientRid, slips: deps.slips, parent: parentCfg, daftarSink: deps.daftarSink, pdf: deps.pdf, brand: deps.brand, docAssets: deps.docAssets, pdfBytes: deps.pdfBytes, mailer: deps.mailer, cache: deps.env && deps.env.cache }; };
    // r6: check-in awam — had global per minit (semua pelanggan) sebelum sebarang bacaan.
    if (action === 'v3.checkinSelf' && deps.env && deps.env.cache) gsv3RateLimitActor_(deps.env, 'CHECKIN_ALL', 'all', GSV3_CHECKIN.perMinuteAll, 60);
    let actor = null;
    if (kind !== 'public') actor = gsv3SessionRead_(deps.env, deps.store, args[0], { mutate: kind === 'mutate', csrf: args[1] });
    if (actor && Object.prototype.hasOwnProperty.call(GSV3_ACTOR_LIMITS, action)) {
      const lim = GSV3_ACTOR_LIMITS[action];
      gsv3RateLimitActor_(deps.env, lim[0], actor.sub, lim[1], lim[2]);
    }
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
      case 'v3.parentProfile': data = gsv3SvcParentProfile_(ctx); break;
      case 'v3.myRecords': data = gsv3SvcMyRecords_(ctx, args[1] === '' ? null : args[1]); break;
      case 'v3.parentHold': data = gsv3SvcParentHold_(ctx, args[2], args[3]); break;
      case 'v3.regSubmit': data = gsv3SvcRegSubmit_(ctx, args[2], args[3]); break;
      case 'v3.slipReupload': data = gsv3SvcSlipReupload_(ctx, args[2], args[3], args[4]); break;
      case 'v3.payList': data = gsv3SvcPayList_(ctx, args[1]); break;
      case 'v3.payDetail': data = gsv3SvcPayDetail_(ctx, args[1]); break;
      case 'v3.slipView': data = gsv3SvcSlipView_(ctx, args[1]); break;
      case 'v3.payApprove': data = gsv3SvcPayApprove_(ctx, args[2], args[3]); break;
      case 'v3.payReject': data = gsv3SvcPayReject_(ctx, args[2], args[3], args[4]); break;
      case 'v3.opsList': data = gsv3SvcOpsList_(ctx); break;
      case 'v3.opsAbandon': data = gsv3SvcOpsAbandon_(ctx, args[2], args[3]); break;
      case 'v3.portalStatus': data = gsv3SvcPortalStatus_(ctx); break;
      case 'v3.portalSet': data = gsv3SvcPortalSet_(ctx, args[2], args[3]); break;
      case 'v3.daftarSync': data = gsv3SvcDaftarSync_(ctx); break;
      case 'v3.docPdf': data = gsv3SvcDocPdf_(ctx, args[1], args[2]); break;
      case 'v3.docAssetSet': data = gsv3SvcDocAssetSet_(ctx, args[2], args[3]); break;
      case 'v3.docAssetStatus': data = gsv3SvcDocAssetStatus_(ctx); break;
      case 'v3.docPreview': data = gsv3SvcDocPreview_(ctx, args[1]); break;
      case 'v3.certIssue': data = gsv3SvcCertIssue_(ctx, args[2], args[3]); break;
      case 'v3.assistSubmit': data = gsv3SvcAssistSubmit_(ctx, args[2], args[3]); break;
      case 'v3.checkinSelf': data = gsv3SvcCheckinSelf_(ctx, args[0], args[1]); break;
      case 'v3.attendList': data = gsv3SvcAttendList_(ctx, args[1]); break;
      case 'v3.attendMark': data = gsv3SvcAttendMark_(ctx, args[2], args[3]); break;
      case 'v3.certBulk': data = gsv3SvcCertBulk_(ctx, args[2], args[3]); break;
      case 'v3.certMail': data = gsv3SvcCertMail_(ctx, args[2], args[3]); break;
    }
    if (GSV3_DAFTAR_TRIGGERS.indexOf(action) >= 0 && !(data && data.duplicate)) gsv3DaftarAfterMutate_(deps);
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
    // r3: termasuk tab/CR di hadapan (OWASP CSV injection) dan ruang sebelum aksara formula.
    return /^[\s]*[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) && !/^\+\d{8,15}$/.test(s) ? "'" + s : s;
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

// ===== GsV3Drive.js =====
/**
 * Generasi Sunnah V3 — Storan slip bayaran PERIBADI dalam Google Drive (r3).
 *
 * SKOP: `https://www.googleapis.com/auth/drive.file` SAHAJA (skrip hanya boleh melihat fail/folder yang IA cipta).
 * Kod ini memanggil Drive REST API v3 melalui UrlFetchApp dengan ScriptApp.getOAuthToken(), BUKAN DriveApp:
 * kebanyakan kaedah DriveApp didokumen memerlukan skop `drive` penuh, manakala Drive REST v3 menyokong drive.file
 * untuk fail yang dicipta aplikasi (files.create, files.get?alt=media, files.list ikut appProperties, permissions).
 * Nota: "aplikasi" = projek Google Cloud skrip. Jika projek Cloud skrip ditukar, fail lama tidak lagi boleh dibaca
 * dengan drive.file (lihat dokumen pelepasan r3).
 *
 * Gagal tertutup: folder dan setiap fail baharu disemak kebenarannya. Sebarang kebenaran selain PEMILIK
 * (anyone / domain / group / user lain) -> STORAGE_NOT_PRIVATE dan tiada pendaftaran dikomit.
 * ID fail tidak pernah dihantar ke pelayar; tiada pautan awam dicipta.
 */
const GSV3_DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const GSV3_DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size,mimeType';

/** Semakan tulen: senarai kebenaran Drive -> peribadi? (Hanya satu kebenaran, jenis user, peranan owner.) */
function gsv3PermissionsPrivate_(perms) {
  if (!Array.isArray(perms) || perms.length === 0) return false;
  return perms.every(function (p) { return p && p.type === 'user' && p.role === 'owner'; }) && perms.length === 1;
}

/**
 * http = { fetch(url, opts) -> {code, text, bytes?} } ; token = () => string ; props = {get(k), set(k,v)} ; b64 = {decode, encode}
 * Disuntik supaya logik boleh diuji luar talian dengan Drive tiruan.
 */
function gsv3DriveStorage_(deps) {
  const auth = function () { return { Authorization: 'Bearer ' + deps.token() }; };
  const call = function (url, opts) {
    let r;
    try { r = deps.http.fetch(url, Object.assign({ muteHttpExceptions: true, followRedirects: false }, opts, { headers: Object.assign(auth(), (opts && opts.headers) || {}) })); }
    catch (_) { const e = GsV3Error('STORAGE_UNAVAILABLE', 'Storan slip tidak dapat dihubungi. Cuba lagi.'); e.gsv3Uncertain = true; throw e; }
    if (r.code === 401 || r.code === 403) throw GsV3Error('STORAGE_FORBIDDEN', 'Skrip tidak dibenarkan mengakses storan slip (drive.file). Hubungi admin.');
    if (r.code === 404) throw GsV3Error('NOT_FOUND', 'Fail slip tidak dijumpai dalam storan.');
    if (r.code >= 300) { const e = GsV3Error('STORAGE_UNAVAILABLE', 'Storan slip gagal (' + r.code + '). Cuba lagi.'); e.gsv3Uncertain = true; throw e; }
    return r;
  };
  const json = function (r) { try { return JSON.parse(r.text); } catch (_) { throw GsV3Error('STORAGE_UNAVAILABLE', 'Jawapan storan tidak sah.'); } };
  const assertPrivate = function (fileId, what) {
    const meta = json(call(GSV3_DRIVE_API + '/' + encodeURIComponent(fileId) + '?fields=id,trashed,permissions(type,role)&supportsAllDrives=false', { method: 'get' }));
    if (meta.trashed || !gsv3PermissionsPrivate_(meta.permissions)) throw GsV3Error('STORAGE_NOT_PRIVATE', 'Storan slip (' + what + ') tidak peribadi. Pendaftaran tidak disimpan. Admin perlu membuang perkongsian folder.');
  };
  const createFolder = function (name, parent) {
    const meta = { name: name, mimeType: 'application/vnd.google-apps.folder', appProperties: { gsv3: 'slip-folder' } };
    if (parent) meta.parents = [parent];
    return json(call(GSV3_DRIVE_API + '?fields=id', { method: 'post', contentType: 'application/json', payload: JSON.stringify(meta) })).id;
  };
  const folderFor = function (batchId) {
    let root = deps.props.get('GSV3_SLIP_ROOT_FOLDER');
    if (!root) { root = createFolder('GS V3 Slip Bayaran (PERIBADI)'); deps.props.set('GSV3_SLIP_ROOT_FOLDER', root); }
    assertPrivate(root, 'folder utama');
    const key = 'GSV3_SLIP_FOLDER_' + batchId;
    let f = deps.props.get(key);
    if (!f) { f = createFolder(batchId, root); deps.props.set(key, f); }
    assertPrivate(f, 'folder ' + batchId);
    return f;
  };
  const findByOp = function (opId) {
    const q = "appProperties has { key='gsv3op' and value='" + String(opId).replace(/[^A-Z0-9-]/gi, '') + "' } and trashed=false";
    const r = json(call(GSV3_DRIVE_API + '?q=' + encodeURIComponent(q) + '&fields=files(id,size,mimeType,appProperties)&spaces=drive', { method: 'get' }));
    return (r.files || [])[0] || null;
  };
  return {
    kind: 'drive',
    /** Idempoten ikut opId: cubaan semula selepas kegagalan separa TIDAK mencipta fail kedua. */
    put: function (file) {
      if (!/^OP-[A-F0-9]{32}$/.test(String(file.opId))) throw GsV3Error('VALIDATION', 'ID operasi tidak sah.');
      const folder = folderFor(file.batchId);
      const existing = findByOp(file.opId);
      if (existing) {
        if (existing.appProperties && existing.appProperties.gsv3sha && existing.appProperties.gsv3sha !== String(file.sha).slice(0, 64))
          throw GsV3Error('INTEGRITY', 'Fail slip sedia ada tidak sepadan dengan permintaan ini.');
        assertPrivate(existing.id, 'fail');
        return { fileId: existing.id, reused: true };
      }
      const boundary = 'gsv3' + String(file.opId).slice(3, 19);
      const meta = { name: file.name, parents: [folder], mimeType: file.mime,
        appProperties: { gsv3op: file.opId, gsv3sha: String(file.sha).slice(0, 64), gsv3batch: file.batchId }, copyRequiresWriterPermission: true, writersCanShare: false };
      const pre = deps.b64.bytesOf('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
        '\r\n--' + boundary + '\r\nContent-Type: ' + file.mime + '\r\n\r\n');
      const post = deps.b64.bytesOf('\r\n--' + boundary + '--');
      const body = pre.concat(deps.b64.decode(file.base64), post);
      const created = json(call(GSV3_DRIVE_UPLOAD, { method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: body }));
      assertPrivate(created.id, 'fail');
      return { fileId: created.id, reused: false };
    },
    /** Baca kandungan (ADMIN melalui skrip sahaja). */
    read: function (fileId) {
      if (!/^[A-Za-z0-9_-]{10,100}$/.test(String(fileId))) throw GsV3Error('VALIDATION', 'Rujukan fail tidak sah.');
      assertPrivate(fileId, 'fail');
      const meta = json(call(GSV3_DRIVE_API + '/' + encodeURIComponent(fileId) + '?fields=mimeType,size', { method: 'get' }));
      const r = call(GSV3_DRIVE_API + '/' + encodeURIComponent(fileId) + '?alt=media', { method: 'get' });
      return { mime: meta.mimeType, base64: deps.b64.encode(r.bytes) };
    }
  };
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
 *   GSV3_PARENT_PORTAL       r3: 'qa' menghidupkan portal ibu bapa + Semak bayaran HANYA jika GSV3_ENV=staging, dan HANYA
 *                            untuk batch "[QA] ...". Diabaikan sepenuhnya dalam production (dikunci dalam kod).
 *   GSV3_SLIP_ROOT_FOLDER / GSV3_SLIP_FOLDER_<Batch_ID>  dicipta automatik oleh skrip (drive.file); jangan isi manual.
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
    // r3: hanya bermakna dalam staging; gsv3ParentEnabled_ mengabaikannya dalam production.
    parentPortalQa: env === 'staging' && String(p.getProperty('GSV3_PARENT_PORTAL') || '') === 'qa',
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
    now: function () { return Date.now(); },
    // r3: penggunaan nonce sekali guna di bawah LockService (CacheService get/remove tidak atomik).
    lock: gsv3GasLock_()
  };
}

/** r3: storan slip Drive peribadi (drive.file, REST v3). Dicipta hanya apabila portal ibu bapa hidup. */
function gsv3GasSlips_() {
  const props = PropertiesService.getScriptProperties();
  return gsv3DriveStorage_({
    token: function () { return ScriptApp.getOAuthToken(); },
    props: { get: function (k) { return props.getProperty(k); }, set: function (k, v) { props.setProperty(k, v); } },
    http: { fetch: function (url, opts) {
      const o = Object.assign({}, opts);
      if (Array.isArray(o.payload)) o.payload = Utilities.newBlob(o.payload, o.contentType);
      const r = UrlFetchApp.fetch(url, o);
      const code = r.getResponseCode();
      return { code: code, text: /alt=media/.test(url) ? '' : r.getContentText(), bytes: /alt=media/.test(url) && code === 200 ? r.getContent() : null };
    } },
    b64: {
      decode: function (s) { return Utilities.base64Decode(s); },
      encode: function (bytes) { return Utilities.base64Encode(bytes); },
      bytesOf: function (str) { return Utilities.newBlob(str).getBytes(); }
    }
  });
}

/**
 * r4: tulis semula tab DAFTAR V3 (spreadsheet V3 terikat SAHAJA; skop spreadsheets.currentonly).
 * Tab dilindungi "amaran sahaja" supaya AJK tahu ia salinan baca sahaja. Dipanggil di luar kunci perkhidmatan.
 */
function gsv3GasDaftarSink_(rows, updatedAt, sheetName) {
  const ss = gsv3OpenBoundSpreadsheet_(gsv3Config_());
  gsv3AssertNotProductionSheet_(ss);
  const name = sheetName === GSV3_DAFTAR_GS_SHEET ? GSV3_DAFTAR_GS_SHEET : GSV3_DAFTAR_SHEET;
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, name === GSV3_DAFTAR_SHEET ? 0 : 1);
    sh.protect().setDescription('DAFTAR V3: salinan automatik daripada sistem V3. Jangan sunting; perubahan akan ditimpa.').setWarningOnly(true);
  }
  const width = rows[0].length;
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  sh.getRange(1, 1, Math.max(sh.getMaxRows(), rows.length), sh.getMaxColumns()).clearContent();
  const range = sh.getRange(1, 1, rows.length, width);
  range.setNumberFormat('@');
  range.setValues(rows);
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#ece8ff');
  sh.setFrozenRows(1);
  sh.getRange(1, 1).setNote('Dikemas kini automatik: ' + updatedAt + '. Sumber: jadual V3_*. Jangan sunting tab ini.');
}
/** r4: HTML -> PDF dalam GAS (tiada Drive, tiada e-mel). */
/** r5: bait PDF (0–255) -> base64. */
function gsv3GasPdfBytes_(bytes, name) {
  const signed = bytes.map(function (b) { return b > 127 ? b - 256 : b; });
  return { name: name, base64: Utilities.base64Encode(signed) };
}
/**
 * r5: latar templat dokumen (JPEG) disimpan PERIBADI dalam Drive pemilik melalui Drive REST + drive.file
 * (fail dicipta oleh skrip ini sahaja). ID + metadata dalam Script Properties GSV3_DOC_TPL_<KIND>. Dicache 6 jam (berpecah, had 100 KB/kunci).
 */
function gsv3GasDocAssets_() {
  const props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache();
  const auth = function () { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; };
  const keyOf = function (kind) { return 'GSV3_DOC_TPL_' + kind; };
  const metaOf = function (kind) { try { return JSON.parse(props.getProperty(keyOf(kind)) || 'null'); } catch (_) { return null; } };
  const unsigned = function (arr) { const out = new Array(arr.length); for (let i = 0; i < arr.length; i++) out[i] = arr[i] & 255; return out; };
  return {
    decode: function (b64) { return unsigned(Utilities.base64Decode(b64)); },
    meta: function (kind) { const m = metaOf(kind); return m ? { w: m.w, h: m.h, bytes: m.bytes, at: m.at, by: m.by } : null; },
    put: function (kind, b64, info) {
      const boundary = 'gsv3' + Utilities.getUuid().replace(/-/g, '');
      const meta = { name: 'GS V3 templat ' + kind + '.jpg', mimeType: 'image/jpeg', appProperties: { gsv3: 'doc-template', kind: kind } };
      const head = Utilities.newBlob('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: image/jpeg\r\n\r\n').getBytes();
      const tail = Utilities.newBlob('\r\n--' + boundary + '--').getBytes();
      const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'post', muteHttpExceptions: true,
        contentType: 'multipart/related; boundary=' + boundary, payload: head.concat(Utilities.base64Decode(b64), tail), headers: auth() });
      if (r.getResponseCode() >= 300) throw GsV3Error('STORAGE_FORBIDDEN', 'Templat tidak dapat disimpan dalam Drive (' + r.getResponseCode() + ').');
      const id = JSON.parse(r.getContentText()).id, old = metaOf(kind);
      props.setProperty(keyOf(kind), JSON.stringify(Object.assign({ fileId: id }, info)));
      if (old && old.fileId) {
        try { UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(old.fileId), { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ trashed: true }), headers: auth(), muteHttpExceptions: true }); } catch (_) {}
      }
      return { w: info.w, h: info.h, bytes: info.bytes, at: info.at, by: info.by };
    },
    get: function (kind) {
      const m = metaOf(kind);
      if (!m || !m.fileId) return null;
      const base = 'GSV3TPL_' + m.fileId + '_', n = Number(cache.get(base + 'n') || 0);
      if (n) {
        const keys = []; for (let i = 0; i < n; i++) keys.push(base + i);
        const got = cache.getAll(keys);
        if (keys.every(function (k) { return got[k]; })) return unsigned(Utilities.base64Decode(keys.map(function (k) { return got[k]; }).join('')));
      }
      const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(m.fileId) + '?alt=media', { headers: auth(), muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) return null;
      const bytes = r.getContent(), b64 = Utilities.base64Encode(bytes), parts = {}, size = 90000;
      let i = 0; for (let p = 0; p < b64.length; p += size, i++) parts[base + i] = b64.slice(p, p + size);
      try { cache.putAll(parts, 21600); cache.put(base + 'n', String(i), 21600); } catch (_) {}
      return unsigned(bytes);
    }
  };
}
function gsv3GasPdf_(html, name) {
  const blob = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf').setName(name);
  return { name: name, base64: Utilities.base64Encode(blob.getBytes()) };
}
/**
 * r4: jenama dokumen. Logo/tandatangan diambil dari URL HTTPS dalam Script Properties (atau logo laman), dicache 6 jam.
 * GSV3_DOC_LOGO_URL, GSV3_DOC_SIGNATURE_URL, GSV3_DOC_SIGNER_NAME, GSV3_DOC_SIGNER_TITLE (semua pilihan).
 */
function gsv3GasBrand_() {
  const props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache();
  const fetchImg = function (url, key) {
    if (!/^https:\/\/[^\s]+\.(png|jpe?g)(\?[^\s]*)?$/i.test(String(url || ''))) return '';
    const hit = cache.get(key + url.length);
    if (hit) return hit;
    try {
      const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
      if (r.getResponseCode() !== 200) return '';
      const bytes = r.getContent();
      if (bytes.length > 70000) return '';
      const mime = /\.png/i.test(url) ? 'image/png' : 'image/jpeg';
      const uri = 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes);
      cache.put(key + url.length, uri, 21600);
      return uri;
    } catch (_) { return ''; }
  };
  return {
    logo: fetchImg(props.getProperty('GSV3_DOC_LOGO_URL') || 'https://shafielegacy.github.io/generasisunnah/sl-logo.png', 'DOCLOGO'),
    signature: fetchImg(props.getProperty('GSV3_DOC_SIGNATURE_URL'), 'DOCSIG'),
    signerName: String(props.getProperty('GSV3_DOC_SIGNER_NAME') || '').slice(0, 80),
    signerTitle: String(props.getProperty('GSV3_DOC_SIGNER_TITLE') || '').slice(0, 80)
  };
}
/** r4: jalankan dari editor untuk mencipta/menyegarkan tab DAFTAR V3 serta-merta. */
function gsv3DaftarSyncNow() {
  const deps = gsv3GasDeps_();
  const rows = gsv3DaftarRows_(deps.store), at = gsv3FormatMyt_(Date.now());
  gsv3GasDaftarSink_(gsv3DaftarGsRows_(deps.store), at, GSV3_DAFTAR_GS_SHEET); // r6: tab lajur asal Daftar GS
  gsv3GasDaftarSink_(rows, at);
  return 'DAFTAR V3 + DAFTAR GS (V3) dikemas kini: ' + (rows.length - 1) + ' rekod.';
}

function gsv3GasLock_() {
  return { withLock: function (fn) {
    const lock = LockService.getScriptLock();
    // Tunggu maksimum 10 s; jika gagal, TIADA tulisan berlaku dan klien diberitahu dengan pasti (bukan uncertain).
    if (!lock.tryLock(10000)) throw GsV3Error('BUSY', 'Sistem sedang sibuk. Cuba lagi sebentar. Tiada perubahan dibuat.');
    try { return fn(); } finally { lock.releaseLock(); }
  } };
}

/**
 * r7: penghantar e-mel sijil. DIMATIKAN secara lalai. Hidup HANYA jika Script Property GSV3_CERT_EMAIL = 'on'
 * dan manifest ada skop https://www.googleapis.com/auth/script.send_mail (pemilik lulus sekali). Hantar sebagai akaun pemilik.
 */
function gsv3GasMailer_() {
  if (String(PropertiesService.getScriptProperties().getProperty('GSV3_CERT_EMAIL') || '') !== 'on') return null;
  return {
    remaining: function () { return MailApp.getRemainingDailyQuota(); },
    send: function (m) {
      MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.body, name: 'Generasi Sunnah (Syafie Legacy)', noReply: false,
        attachments: [Utilities.newBlob(Utilities.base64Decode(m.base64), 'application/pdf', m.fileName)] });
    }
  };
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
    slips: gsv3ParentEnabled_(config) ? gsv3GasSlips_() : null,
    daftarSink: gsv3GasDaftarSink_,
    pdf: gsv3GasPdf_,
    pdfBytes: gsv3GasPdfBytes_,
    docAssets: gsv3GasDocAssets_(),
    brand: gsv3GasBrand_,
    mailer: gsv3GasMailer_(),
    newId: function (prefix) { return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20).toUpperCase(); },
    logError: function (e) { console.error('GSV3 ' + (e && e.stack || e)); }
  };
}

function doPost(e) {
  const out = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    const raw = e && e.postData && String(e.postData.contents || '');
    // r3: had 16 KB kekal untuk semua tindakan; hanya tindakan slip (GSV3_BIG_ACTIONS) dibenarkan sehingga ~7 MB.
    if (!raw || raw.length > GSV3_BIG_BODY) return out({ ok: false, code: 'VALIDATION', error: 'Permintaan tidak sah.' });
    if (raw.length > 16384 && !/^\{"action":"v3\.(regSubmit|slipReupload|assistSubmit|docAssetSet)"/.test(raw)) return out({ ok: false, code: 'VALIDATION', error: 'Permintaan terlalu besar.' });
    let input;
    try { input = JSON.parse(raw); } catch (_) { return out({ ok: false, code: 'VALIDATION', error: 'JSON tidak sah.' }); }
    if (input && typeof input === 'object' && !Array.isArray(input)) input.bodyLength = raw.length;
    return out(gsv3HandleRpc_(input, gsv3GasDeps_()));
  } catch (err) {
    if (gsv3IsError_(err)) return out({ ok: false, code: err.gsv3Code, error: String(err.message).slice(0, 240) });
    console.error('GSV3 doPost ' + (err && err.stack || err));
    return out({ ok: false, code: 'INTERNAL', error: 'Ralat sistem.' });
  }
}

function doGet() {
  let status;
  try { const c = gsv3Config_(); status = { ok: true, service: 'gsv3', env: c.env, schema: GSV3_SCHEMA_VERSION, googleConfigured: /\.apps\.googleusercontent\.com$/.test(c.clientId), parentPortal: gsv3ParentEnabled_(c), parentPortalProduction: GSV3_FEATURES.parentPortal, qaMode: c.qaMode }; }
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

/**
 * r3: MIGRASI SKEMA (jalankan SEKALI dari editor selepas menampal bundle r3, SEBELUM deploy versi baharu).
 * Hanya MENAMBAH lajur baharu di hujung header dan mencipta tab baharu (V3_OPERATIONS). Tidak memadam, menyusun
 * semula atau menulis data sedia ada. Gagal tertutup jika header sedia ada bukan awalan tepat skema r3.
 * Serasi ke belakang: kod r2 hanya membaca lajur awal, jadi rollback ke versi deployment lama selamat.
 */
/** r4 (6 Dis 2026): migrasi yang sama (tambah lajur REGISTRATIONS.assistedBy). Selamat dijalankan berulang kali. */
function gsv3MigrateSchemaR4() { return gsv3MigrateSchemaR3(); }
function gsv3MigrateSchemaR3() {
  const config = gsv3Config_();
  const ss = gsv3OpenBoundSpreadsheet_(config);
  gsv3AssertNotProductionSheet_(ss);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sistem sibuk; cuba lagi.');
  try { return gsv3MigrateSpreadsheet_(ss); } finally { lock.releaseLock(); }
}
function gsv3MigrateSpreadsheet_(ss) {
  const report = [];
  Object.keys(GSV3_TABLES).forEach(function (t) {
    const d = GSV3_TABLES[t];
    let sh = ss.getSheetByName(d.sheet);
    if (!sh) {
      sh = ss.insertSheet(d.sheet);
      sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), d.columns.length).setNumberFormat('@');
      sh.getRange(1, 1, 1, d.columns.length).setValues([d.columns]).setFontWeight('bold');
      sh.setFrozenRows(1);
      report.push(d.sheet + ': tab baharu');
      return;
    }
    const width = Math.max(sh.getLastColumn(), 1);
    const head = sh.getRange(1, 1, 1, width).getValues()[0].map(String).filter(function (h, i, a) { return h !== '' || a.slice(i).some(function (x) { return x !== ''; }); });
    for (let i = 0; i < head.length; i++) {
      if (head[i] !== d.columns[i]) throw new Error('Header ' + d.sheet + ' lajur ' + (i + 1) + ' = "' + head[i] + '" tidak sepadan dengan skema r3 ("' + d.columns[i] + '"). Migrasi dihentikan; tiada perubahan pada tab ini.');
    }
    if (head.length < d.columns.length) {
      const add = d.columns.slice(head.length);
      if (sh.getMaxColumns() < d.columns.length) sh.insertColumnsAfter(sh.getMaxColumns(), d.columns.length - sh.getMaxColumns());
      sh.getRange(1, head.length + 1, Math.max(sh.getMaxRows(), 2), add.length).setNumberFormat('@');
      sh.getRange(1, head.length + 1, 1, add.length).setValues([add]).setFontWeight('bold');
      report.push(d.sheet + ': +' + add.join(','));
    }
  });
  const store = gsv3SheetStore_(ss);
  store.setMeta('SCHEMA_VERSION', GSV3_SCHEMA_VERSION);
  return 'Migrasi r3 selesai. ' + (report.join(' | ') || 'Tiada perubahan diperlukan.');
}

// ===== GsV3QaSelfTest.js =====
/**
 * Generasi Sunnah V3 r3 — UJIAN KENDIRI QA pada Google SEBENAR (Sheets + Drive drive.file + LockService + CacheService).
 *
 * Jalankan dari editor projek Apps Script QA: pilih fungsi `gsv3QaSelfTestR3` → Run. Hasil dalam Execution log.
 * HANYA berjalan jika GSV3_ENV=staging DAN GSV3_PARENT_PORTAL=qa (gagal tertutup; production ditolak).
 * Semua data REKAAN: batch "[QA] Ujian kendiri r3 …", identiti sintetik (sub 99…), slip JPEG sintetik 3 KB.
 * Tiada e-mel dihantar. Batch ujian ditutup pada akhir ujian.
 *
 * Bahagian konkurensi menghantar N permintaan v3.parentHold SERENTAK ke URL /exec skrip ini (UrlFetchApp.fetchAll),
 * jadi setiap permintaan ialah pelaksanaan GAS berasingan yang berebut LockService/Sheets sebenar. Web app mesti
 * dideploy (Execute as: Me, Who has access: Anyone) dengan versi r3. URL diambil daripada ScriptApp.getService().getUrl()
 * atau Script Property GSV3_QA_EXEC_URL.
 */
function gsv3QaSelfTestR3() {
  const config = gsv3Config_();
  if (!(config.env === 'staging' && config.parentPortalQa === true)) throw new Error('Ujian kendiri QA hanya untuk GSV3_ENV=staging + GSV3_PARENT_PORTAL=qa.');
  const deps = gsv3GasDeps_();
  const url = String(PropertiesService.getScriptProperties().getProperty('GSV3_QA_EXEC_URL') || (ScriptApp.getService() && ScriptApp.getService().getUrl()) || '');
  const report = gsv3QaSelfTestCore_(deps, {
    admin: config.bootstrapAdmins[0] || 'qa.admin@contoh.test', // tiada skop userinfo.email ditambah
    fetchAll: url ? function (bodies) {
      return UrlFetchApp.fetchAll(bodies.map(function (b) {
        return { url: url, method: 'post', contentType: 'text/plain;charset=UTF-8', payload: JSON.stringify(b), muteHttpExceptions: true, followRedirects: true };
      })).map(function (r) { try { return JSON.parse(r.getContentText()); } catch (_) { return { ok: false, code: 'HTTP_' + r.getResponseCode() }; } });
    } : null
  });
  console.log(JSON.stringify(report, null, 1));
  return report.verdict + ' · ' + report.checks.filter(function (c) { return c.pass; }).length + '/' + report.checks.length + ' semakan lulus';
}

/** Teras (boleh diuji luar talian dengan deps memori). opts = { admin: email, fetchAll: function(bodies)->responses | null } */
function gsv3QaSelfTestCore_(deps, opts) {
  const checks = [];
  const check = function (name, pass, detail) { checks.push({ name: name, pass: !!pass, detail: detail === undefined ? '' : detail }); };
  const tag = deps.env.randomHex(4).toUpperCase();
  const parentCfg = gsv3ParentCfg_(deps.env.config);
  if (!parentCfg.enabled || !parentCfg.qaOnly) throw new Error('Portal ibu bapa QA tidak hidup.');
  const ctxAs = function (actor, rid) {
    return { store: deps.store, lock: deps.lock, now: deps.now, newId: deps.newId, sha256Hex: deps.sha256Hex, actor: actor, requestId: rid || ('qaself' + tag + deps.env.randomHex(8)), idemKey: '', slips: deps.slips, parent: parentCfg };
  };
  const admin = { email: String(opts.admin || '').toLowerCase(), role: 'ADMIN', sub: '990000000000000000000', name: 'QA ujian kendiri' };
  const parentActor = function (i) { return { email: 'qa.ujian' + i + '@contoh.test', role: 'PARENT', sub: '99' + ('0000000000000000000' + i).slice(-19), name: 'QA Ibu Bapa ' + i }; };
  const key = function (p) { return (p + tag + deps.env.randomHex(10)).slice(0, 40); };
  const at = function (d, hm) { return gsv3MytDate_(deps.now() + d * 86400000) + 'T' + hm; };
  const mkBatch = function (name, quota) {
    const a = ctxAs(admin);
    const b = gsv3SvcCreateBatch_(a, { name: name, programmeYear: Number(at(60, '08:00').slice(0, 4)), programmeType: 'DAY_PROGRAMME', startAt: at(60, '08:00'), endAt: at(60, '12:00'),
      registrationOpensAt: at(-1, '09:00'), registrationClosesAt: at(50, '23:59'), quota: quota, feeMyr: '1', venue: '', notes: 'Ujian kendiri QA r3 (data rekaan).', description: '' }, key('qacreate'));
    return gsv3SvcSetStatus_(a, b.batchId, 'OPEN', b.version, b.batchId);
  };
  const slipB64 = function (salt) {
    const bytes = []; for (let i = 0; i < 3000; i++) bytes.push((i * 13 + salt) % 256);
    bytes[0] = 0xFF; bytes[1] = 0xD8; bytes[2] = 0xFF; bytes[3] = 0xE0; bytes[2998] = 0xFF; bytes[2999] = 0xD9;
    return gsv3QaB64_(bytes);
  };
  const payload = function (batchId, i, holdKey) {
    const w = ['Alif', 'Ba', 'Ta', 'Tsa', 'Jim', 'Ha', 'Kho', 'Dal', 'Dzal', 'Ra'][i % 10];
    return { batchId: batchId, holdKey: holdKey,
      guardian: { fullName: 'Penjaga Ujian ' + w, relationship: 'IBU', phone: '0123' + String(400000 + i) },
      child: { fullName: 'Anak Ujian ' + w, gender: 'L', birthDate: '2016-04-1' + (i % 10), school: 'SK Ujian' },
      health: { allergyHas: 'TIDAK', allergyDetails: '', healthHas: 'TIDAK', healthDetails: '' },
      emergency: { fullName: 'Kecemasan Ujian', relationship: 'Datuk', phone: '0198765432' },
      consent: { participation: true, media: 'TIDAK' },
      payment: { payerName: 'Pemegang Akaun Ujian', paidOn: gsv3MytDate_(deps.now()), reference: 'QA-' + tag + '-' + i },
      slip: { mime: 'image/jpeg', base64: slipB64(i) } };
  };
  const t0 = deps.now();
  const result = { schema: GSV3_SCHEMA_VERSION, tag: tag, startedAt: gsv3FormatMyt_(t0), checks: checks, verdict: 'GAGAL' };
  const batchIds = [];
  const wasOpen = String(deps.store.getMeta('PARENT_REG_OPEN') || '') === '1';
  try {
    // 0) Suis Pentadbir: tutup -> tahan ditolak; buka -> dibenarkan (keadaan asal dipulihkan di akhir).
    if (wasOpen) gsv3SvcPortalSet_(ctxAs(admin), false, 'TUTUP');
    const b0 = mkBatch('[QA] Ujian suis r3 ' + tag, 2); batchIds.push(b0.batchId);
    let closedCode = '';
    try { gsv3SvcParentHold_(ctxAs(parentActor(9)), b0.batchId, key('qaclosed')); } catch (e) { closedCode = e.gsv3Code || String(e); }
    gsv3SvcPortalSet_(ctxAs(admin), true, 'BUKA');
    check('suis pendaftaran: TUTUP menolak, BUKA membenarkan', closedCode === 'REG_CLOSED' && gsv3SvcPortalStatus_(ctxAs(null)).open === true, closedCode);
    // 1) Daftar sebenar: Sheets + Drive (drive.file) + nombor kekal.
    const b1 = mkBatch('[QA] Ujian kendiri r3 ' + tag, 5); batchIds.push(b1.batchId);
    const p1 = ctxAs(parentActor(1));
    const h1 = gsv3SvcParentHold_(p1, b1.batchId, key('qahold'));
    check('tahan tempat (LockService + Sheets)', !!h1.holdKey, h1.expiresAt);
    const sk = key('qasub');
    const pl = payload(b1.batchId, 1, h1.holdKey);
    const r1 = gsv3SvcRegSubmit_(p1, pl, sk);
    check('hantar pendaftaran + slip ke Drive peribadi', /-D001$/.test(r1.registrationNo), r1.registrationNo);
    const reg = deps.store.list('REGISTRATIONS').find(function (r) { return r.registrationNo === r1.registrationNo && r.batchId === b1.batchId; });
    const pay = reg && deps.store.get('PAYMENTS', reg.currentPaymentId);
    check('fail slip direkod (ID tidak dipulangkan kepada pelanggan)', !!(pay && pay.proofFileId) && !('proofFileId' in r1) && JSON.stringify(r1).indexOf(String(pay.proofFileId)) < 0, pay ? 'sha ' + String(pay.proofSha256).slice(0, 12) : 'tiada');
    // 2) Cuba semula kunci sama -> pendaftaran sama, tiada fail kedua.
    const r1b = gsv3SvcRegSubmit_(p1, payload(b1.batchId, 1, h1.holdKey), sk);
    const pays = deps.store.list('PAYMENTS').filter(function (p) { return p.registrationId === reg.registrationId; });
    check('cuba semula kunci sama: tiada pendua', r1b.registrationNo === r1.registrationNo && pays.length === 1, r1b.registrationNo + ' · bayaran ' + pays.length);
    // 3) Kunci sama, kandungan berbeza -> IDEMPOTENCY_MISMATCH.
    let mismatch = '';
    try { const x = payload(b1.batchId, 1, h1.holdKey); x.payment.reference = 'QA-LAIN-' + tag; gsv3SvcRegSubmit_(p1, x, sk); } catch (e) { mismatch = e.gsv3Code || String(e); }
    check('kunci sama + kandungan berbeza ditolak', mismatch === 'IDEMPOTENCY_MISMATCH', mismatch);
    // 4) Ibu bapa lain tidak boleh melihat rekod ini (IDOR).
    const other = gsv3SvcMyRecords_(ctxAs(parentActor(2)));
    check('pemilikan: ibu bapa lain tidak melihat rekod', other.participants.length === 0, String(other.participants.length));
    // 5) Admin lihat slip: dibaca semula dari Drive, sha sepadan.
    const v = gsv3SvcSlipView_(ctxAs(admin), reg.currentPaymentId);
    check('admin lihat slip (Drive alt=media, sha disemak)', v.base64 === pl.slip.base64 && v.mime === 'image/jpeg', v.mime + ' · ' + v.base64.length + ' aksara');
    // 6) Sah -> No. Resit; sah kali kedua -> sama.
    const a1 = gsv3SvcPayApprove_(ctxAs(admin), reg.registrationId, reg.currentPaymentId);
    const a2 = gsv3SvcPayApprove_(ctxAs(admin), reg.registrationId, reg.currentPaymentId);
    check('sah bayaran: No. Resit kekal, idempoten', /-R001$/.test(a1.receiptNo) && a2.receiptNo === a1.receiptNo && a2.duplicate === true, a1.receiptNo);
    // 7) Nonce atomik pada CacheService + LockService sebenar.
    const nk = 'GSV3_NONCE_QA_' + tag;
    deps.env.cache.put(nk, '{"qa":1}', 120);
    const n1 = gsv3ConsumeNonce_(deps.env, nk), n2 = gsv3ConsumeNonce_(deps.env, nk);
    check('nonce sekali guna (LockService + penanda _USED)', n1 === '{"qa":1}' && n2 === null, String(!!n1) + '/' + String(n2));
    // 8) Folder slip peribadi: ujian storan menolak jika tidak peribadi (semakan pada setiap put) — disahkan melalui put berjaya di atas.
    check('folder & fail slip peribadi (put berjaya hanya jika pemilik sahaja)', !!(pay && pay.proofFileId), 'lihat Drive: folder "GS V3 Slip" hanya pemilik');

    // 9) KONKURENSI SEBENAR: N pelaksanaan GAS serentak berebut kuota kecil.
    if (opts.fetchAll) {
      const QUOTA = 3, N = 8;
      const b2 = mkBatch('[QA] Ujian serentak r3 ' + tag, QUOTA); batchIds.push(b2.batchId);
      const sessions = [];
      for (let i = 0; i < N; i++) sessions.push(gsv3SessionCreate_(deps.env, { email: 'qa.serentak' + i + '@contoh.test', sub: '98' + ('0000000000000000000' + (i + 1)).slice(-19), name: 'QA' }, 'PARENT'));
      const bodies = sessions.map(function (s, i) { const k = key('qacc' + i); return { action: 'v3.parentHold', args: [s.token, s.csrf, b2.batchId, k], requestId: k }; });
      const tA = Date.now();
      const res = opts.fetchAll(bodies);
      const ms = Date.now() - tA;
      const ok = res.filter(function (r) { return r && r.ok; }).length;
      const full = res.filter(function (r) { return r && r.code === 'QUOTA_FULL'; }).length;
      const holds = deps.store.list('QUOTA_RESERVATIONS').filter(function (h) { return h.batchId === b2.batchId && h.status === 'HELD'; }).length;
      check('konkurensi GAS: ' + N + ' pelaksanaan serentak, kuota ' + QUOTA, ok === QUOTA && holds === QUOTA && ok + full === N,
        ok + ' berjaya, ' + full + ' QUOTA_FULL, lain: ' + JSON.stringify(res.filter(function (r) { return !(r && (r.ok || r.code === 'QUOTA_FULL')); }).map(function (r) { return r && r.code; })) + ', ' + holds + ' tempahan dalam Sheets, ' + ms + ' ms');
      sessions.forEach(function (s) { gsv3SessionDestroy_(deps.env, s.token); });
    } else {
      check('konkurensi GAS (fetchAll)', false, 'URL /exec tiada: deploy web app atau tetapkan GSV3_QA_EXEC_URL');
    }
  } catch (e) {
    check('ralat tidak dijangka', false, (e && (e.gsv3Code ? e.gsv3Code + ': ' : '') + e.message) || String(e));
  } finally {
    try { if (!wasOpen) gsv3SvcPortalSet_(ctxAs(admin), false, 'TUTUP'); } catch (_) { /* biar */ }
    // Tutup batch ujian (rekod kekal untuk audit; tiada pemadaman).
    batchIds.forEach(function (id) {
      try { const b = deps.store.get('BATCHES', id); gsv3SvcSetStatus_(ctxAs(admin), id, 'CLOSED', b.version, id); } catch (_) { /* biar */ }
    });
  }
  result.finishedAt = gsv3FormatMyt_(deps.now());
  result.verdict = checks.length && checks.every(function (c) { return c.pass; }) ? 'PASS' : 'GAGAL';
  return result;
}
function gsv3QaB64_(bytes) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    out += A[(n >> 18) & 63] + A[(n >> 12) & 63] + (i + 1 < bytes.length ? A[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? A[n & 63] : '=');
  }
  return out;
}
