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
