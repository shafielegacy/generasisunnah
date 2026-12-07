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
