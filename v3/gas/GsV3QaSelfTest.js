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
