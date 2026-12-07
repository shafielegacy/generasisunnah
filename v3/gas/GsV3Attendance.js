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
  const certs = {};
  ctx.store.list('CERTIFICATES').forEach(function (c) { if (c.status === 'ISSUED') certs[c.registrationId] = c.certificateNo; });
  const rows = ctx.store.list('REGISTRATIONS').filter(function (r) { return r.batchId === b.batchId && r.registrationNo && r.status !== 'CANCELLED'; })
    .sort(function (x, y) { return String(x.registrationNo).localeCompare(String(y.registrationNo)); })
    .map(function (r) {
      const p = ctx.store.get('PARTICIPANTS', r.participantId) || {};
      return { registrationId: r.registrationId, registrationNo: r.registrationNo, name: p.fullName || '', status: r.status,
        statusLabel: GSV3_REG_STATUS_LABELS[r.status] || r.status, receiptNo: r.receiptNo || '', certificateNo: certs[r.registrationId] || '',
        present: present[r.registrationId] || {} };
    });
  return { batchId: b.batchId, name: b.name, today: today, canBackfill: ctx.actor.role === 'ADMIN', canCert: gsv3Can_(ctx.actor.role, 'cert.issue'),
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
