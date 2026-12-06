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

/** ADMIN: tulis semula tab DAFTAR V3 sekarang. Tidak bergantung pada suis portal (tab kosong pun sah). */
function gsv3SvcDaftarSync_(ctx) {
  gsv3Require_(ctx.actor, 'daftar.sync');
  if (!ctx.daftarSink) throw GsV3Error('NOT_CONFIGURED', 'Tab DAFTAR V3 belum dikonfigurasi.');
  const rows = gsv3DaftarRows_(ctx.store);
  const at = gsv3Now_(ctx);
  ctx.daftarSink(rows, at);
  return { rows: rows.length - 1, updatedAt: at, sheet: GSV3_DAFTAR_SHEET };
}
/** Penyegerakan automatik selepas mutasi pendaftaran/bayaran. Gagal senyap (dilog): rekod V3 sudah selamat. */
function gsv3DaftarAfterMutate_(deps) {
  if (!deps || !deps.daftarSink) return;
  try { deps.daftarSink(gsv3DaftarRows_(deps.store), gsv3FormatMyt_(deps.now())); }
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
    participant: p.fullName || '', school: reg.school || p.school || '', guardian: g.fullName || '', status: reg.status,
    statusLabel: GSV3_REG_STATUS_LABELS[reg.status] || reg.status, feeSen: Number(reg.feeSenAtRegistration || 0), createdAt: reg.createdAt, issuedAt: gsv3Now_(ctx) };
  if (kind === 'RESIT') {
    if (reg.status !== 'CONFIRMED' || pay.status !== 'VERIFIED' || !reg.receiptNo) throw GsV3Error('NOT_READY', 'Resit hanya tersedia selepas bayaran disahkan.');
    Object.assign(d, { receiptNo: reg.receiptNo, amountSen: Number(pay.amountSen || reg.feeSenAtRegistration || 0), paidOn: pay.paidOn || '', reference: pay.transactionRef || '',
      payer: pay.payerName || '', method: pay.method === 'CASH' ? 'Tunai (kaunter)' : 'Pindahan dalam talian', verifiedAt: pay.verifiedAt || reg.confirmedAt || '' });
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
  const html = gsv3DocHtml_(d, ctx.brand ? ctx.brand() : {});
  const pdf = ctx.pdf(html, (kind === 'RESIT' ? d.receiptNo : kind === 'SIJIL' ? d.certificateNo : d.registrationNo) + '.pdf');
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
    const certificateNo = gsv3NextNoUnlocked_(ctx, reg.batchId, 'S');
    const stamp = gsv3Now_(ctx);
    const cert = { certificateId: ctx.newId('CRT'), registrationId: reg.registrationId, certificateNo: certificateNo, templateVersion: 'v3-r4',
      fileId: '', status: 'ISSUED', issuedAt: stamp, issuedBy: ctx.actor.email, legacyRef: why ? 'EXCEPTION' : '' };
    gsv3Commit_(ctx, why ? 'CERT_ISSUE_EXCEPTION' : 'CERT_ISSUE', 'REGISTRATION', reg.registrationId, null,
      { certificateNo: certificateNo, attendanceDays: el.attendanceDays, reason: why || undefined }, function () { ctx.store.insert('CERTIFICATES', cert); });
    return { registrationId: reg.registrationId, certificateNo: certificateNo, exception: !!why, duplicate: false };
  });
}
