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
