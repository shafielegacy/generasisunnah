/**
 * Generasi Sunnah V3 — Penghala RPC (JSON melalui POST text/plain, sama seperti GS26/UPKK).
 * deps = { env (auth env), store, lock, now:()=>ms, newId:(p)=>string }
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
  'v3.batchCreate': [4, 'mutate'],
  'v3.batchUpdate': [6, 'mutate'],
  'v3.batchStatus': [6, 'mutate'],
  'v3.batchDelete': [5, 'mutate'],
  'v3.registrationSubmit': [5, 'mutate'],
  'v3.myRecords': [2, 'session']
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
    const requestId = gsv3ValidRequestId_(input.requestId) ? input.requestId : deps.newId('RQ');
    const ctxFor = function (actor) { return { store: deps.store, lock: deps.lock, now: deps.now, newId: deps.newId, actor: actor, requestId: requestId }; };
    let actor = null;
    if (kind !== 'public') actor = gsv3SessionRead_(deps.env, deps.store, args[0], { mutate: kind === 'mutate', csrf: args[1] });
    const ctx = ctxFor(actor);
    let data;
    switch (action) {
      case 'v3.authBegin': data = gsv3AuthBegin_(deps.env, args[0], args[1]); break;
      case 'v3.authExchange': data = gsv3AuthExchange_(deps.env, deps.store, args[0], args[1], args[2]); break;
      case 'v3.publicBatches': data = gsv3SvcPublicBatches_(ctx); break;
      case 'v3.session': data = { email: actor.email, role: actor.role, name: actor.name }; break;
      case 'v3.logout': data = gsv3SessionDestroy_(deps.env, args[0]); break;
      case 'v3.batchList': data = gsv3SvcListBatches_(ctx); break;
      case 'v3.batchGet': data = gsv3SvcGetBatch_(ctx, args[1]); break;
      case 'v3.audit': data = gsv3SvcAudit_(ctx, args[1], 30); break;
      case 'v3.batchCreate': data = gsv3SvcCreateBatch_(ctx, args[2], args[3]); break;
      case 'v3.batchUpdate': data = gsv3SvcUpdateBatch_(ctx, args[2], args[3], args[4], args[5]); break;
      case 'v3.batchStatus': data = gsv3SvcSetStatus_(ctx, args[2], args[3], args[4], args[5]); break;
      case 'v3.batchDelete': data = gsv3SvcDeleteBatch_(ctx, args[2], args[3], args[4]); break;
      case 'v3.registrationSubmit': data = gsv3SvcSubmitRegistration_(ctx, args[2], args[3], args[4]); break;
      case 'v3.myRecords': data = gsv3SvcMyRecords_(ctx, args[1] === '' ? null : args[1]); break;
    }
    return { ok: true, data: data };
  } catch (err) {
    if (gsv3IsError_(err)) {
      const out = { ok: false, code: err.gsv3Code, error: String(err.message).slice(0, 240) };
      if (err.gsv3Fields) out.fields = err.gsv3Fields;
      return out;
    }
    // Ralat tidak dijangka: jangan dedahkan butiran dalaman. Mutasi mungkin separa berlaku.
    const out = { ok: false, code: 'INTERNAL', error: 'Ralat sistem. Muat semula dan semak keadaan sebelum mencuba lagi.' };
    if (kind === 'mutate') out.uncertain = true;
    if (deps && typeof deps.logError === 'function') deps.logError(err);
    return out;
  }
}
