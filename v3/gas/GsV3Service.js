/**
 * Generasi Sunnah V3 — Lapisan perkhidmatan (FASA 1: Admin Batch Manager + asas pendaftaran).
 *
 * ctx = { store, lock, now:()=>ms, newId:(prefix)=>string, actor:{email, role, sub, guardianId?}, requestId }
 * Tiada panggilan Google terus di sini; GAS menyuntik stor Sheets + LockService, ujian menyuntik stor memori.
 * Setiap mutasi: (1) semak kebenaran, (2) di bawah kunci, (3) rancang & sahkan, (4) tulis, (5) log audit.
 */

function gsv3Now_(ctx) { return gsv3FormatMyt_(ctx.now()); }

function gsv3Audit_(ctx, action, entity, entityId, before, after) {
  const trim = function (x) {
    if (x === undefined || x === null) return '';
    const s = JSON.stringify(x);
    return s.length > 4000 ? s.slice(0, 3990) + '…[potong]' : s;
  };
  ctx.store.insert('AUDIT_LOG', {
    auditId: ctx.newId('AUD'), at: gsv3Now_(ctx), actorEmail: ctx.actor ? ctx.actor.email : 'system',
    actorRole: ctx.actor ? ctx.actor.role : 'SYSTEM', action: action, entity: entity, entityId: entityId,
    beforeJson: trim(before), afterJson: trim(after), requestId: ctx.requestId || ''
  });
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
    batchId: b.batchId, name: b.name, programmeYear: Number(b.programmeYear), programmeType: b.programmeType,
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
      return { at: a.at, actorEmail: a.actorEmail, actorRole: a.actorRole, action: a.action, entityId: a.entityId, afterJson: a.afterJson };
    });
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
    const prior = ctx.store.getMeta('REQ_CREATE_' + requestId);
    if (prior) return Object.assign(gsv3SvcGetBatchUnlocked_(ctx, prior), { duplicate: true });
    const now = ctx.now();
    const res = gsv3ValidateBatchInput_(input, { now: now, requireFuture: true });
    if (gsv3HasErrors_(res.errors)) throw GsV3Error('VALIDATION', 'Semak semula medan yang ditanda.', res.errors);
    const v = res.value;
    const counterKey = 'BATCH_SEQ_' + v.programmeYear;
    let seq = Number(ctx.store.getMeta(counterKey) || 0);
    if (!Number.isInteger(seq) || seq < 0) throw GsV3Error('INTEGRITY', 'Kaunter Batch_ID rosak. Tiada batch dicipta.');
    let batchId;
    do { seq++; batchId = gsv3BatchIdFor_(v.programmeYear, seq); } while (ctx.store.get('BATCHES', batchId));
    if (seq > 999) throw GsV3Error('INTEGRITY', 'Had Batch_ID tahunan dicapai.');
    ctx.store.setMeta(counterKey, seq); // high-water disimpan SEBELUM rekod: kegagalan selepas ini tidak mengitar semula ID
    const stamp = gsv3Now_(ctx);
    const record = Object.assign({ batchId: batchId, programmeId: 'GS', currency: 'MYR', status: 'DRAFT', source: 'V3', legacyRef: '',
      version: 1, createdAt: stamp, createdBy: ctx.actor.email, updatedAt: stamp, updatedBy: ctx.actor.email, deletedAt: '', deletedBy: '' }, v);
    ctx.store.insert('BATCHES', record);
    ctx.store.setMeta('REQ_CREATE_' + requestId, batchId);
    gsv3Audit_(ctx, 'BATCH_CREATE', 'BATCH', batchId, null, record);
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
    ctx.store.update('BATCHES', batchId, next);
    gsv3Audit_(ctx, 'BATCH_UPDATE', 'BATCH', batchId, { version: current.version, changes: plan.changes.map(function (c) { return [c.field, c.from]; }) },
      { version: next.version, changes: plan.changes.map(function (c) { return [c.field, c.to]; }), sensitive: plan.reasons });
    return gsv3SvcGetBatchUnlocked_(ctx, batchId);
  });
}

function gsv3SvcSetStatus_(ctx, batchId, to, version, confirm) {
  gsv3Require_(ctx.actor, 'batch.status');
  return ctx.lock.withLock(function () {
    const current = gsv3ActiveBatch_(ctx, batchId);
    gsv3AssertMutable_(current);
    gsv3CheckVersion_(current, version);
    const plan = gsv3PlanTransition_(current, to, gsv3StatsFor_(ctx, batchId), ctx.now());
    gsv3CheckConfirm_(batchId, confirm);
    const next = Object.assign({}, current, { status: to, version: Number(current.version) + 1, updatedAt: gsv3Now_(ctx), updatedBy: ctx.actor.email });
    ctx.store.update('BATCHES', batchId, next);
    gsv3Audit_(ctx, 'BATCH_STATUS', 'BATCH', batchId, { status: plan.from, version: current.version }, { status: plan.to, version: next.version });
    return gsv3SvcGetBatchUnlocked_(ctx, batchId);
  });
}

function gsv3SvcDeleteBatch_(ctx, batchId, version, confirm) {
  gsv3Require_(ctx.actor, 'batch.delete');
  return ctx.lock.withLock(function () {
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
    ctx.store.update('BATCHES', batchId, next); // padam lembut: Batch_ID tidak dikitar semula
    gsv3Audit_(ctx, 'BATCH_DELETE', 'BATCH', batchId, current, { deletedAt: stamp });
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
