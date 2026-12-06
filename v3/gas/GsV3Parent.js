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
