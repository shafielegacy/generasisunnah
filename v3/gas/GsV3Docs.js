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
    ['Syafie96legacy', 1352550, 1371600, 1.222375, 0.047625, 7.88, 0, 'L'],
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
