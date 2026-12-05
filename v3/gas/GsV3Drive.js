/**
 * Generasi Sunnah V3 — Storan slip bayaran PERIBADI dalam Google Drive (r3).
 *
 * SKOP: `https://www.googleapis.com/auth/drive.file` SAHAJA (skrip hanya boleh melihat fail/folder yang IA cipta).
 * Kod ini memanggil Drive REST API v3 melalui UrlFetchApp dengan ScriptApp.getOAuthToken(), BUKAN DriveApp:
 * kebanyakan kaedah DriveApp didokumen memerlukan skop `drive` penuh, manakala Drive REST v3 menyokong drive.file
 * untuk fail yang dicipta aplikasi (files.create, files.get?alt=media, files.list ikut appProperties, permissions).
 * Nota: "aplikasi" = projek Google Cloud skrip. Jika projek Cloud skrip ditukar, fail lama tidak lagi boleh dibaca
 * dengan drive.file (lihat dokumen pelepasan r3).
 *
 * Gagal tertutup: folder dan setiap fail baharu disemak kebenarannya. Sebarang kebenaran selain PEMILIK
 * (anyone / domain / group / user lain) -> STORAGE_NOT_PRIVATE dan tiada pendaftaran dikomit.
 * ID fail tidak pernah dihantar ke pelayar; tiada pautan awam dicipta.
 */
const GSV3_DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const GSV3_DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size,mimeType';

/** Semakan tulen: senarai kebenaran Drive -> peribadi? (Hanya satu kebenaran, jenis user, peranan owner.) */
function gsv3PermissionsPrivate_(perms) {
  if (!Array.isArray(perms) || perms.length === 0) return false;
  return perms.every(function (p) { return p && p.type === 'user' && p.role === 'owner'; }) && perms.length === 1;
}

/**
 * http = { fetch(url, opts) -> {code, text, bytes?} } ; token = () => string ; props = {get(k), set(k,v)} ; b64 = {decode, encode}
 * Disuntik supaya logik boleh diuji luar talian dengan Drive tiruan.
 */
function gsv3DriveStorage_(deps) {
  const auth = function () { return { Authorization: 'Bearer ' + deps.token() }; };
  const call = function (url, opts) {
    let r;
    try { r = deps.http.fetch(url, Object.assign({ muteHttpExceptions: true, followRedirects: false }, opts, { headers: Object.assign(auth(), (opts && opts.headers) || {}) })); }
    catch (_) { const e = GsV3Error('STORAGE_UNAVAILABLE', 'Storan slip tidak dapat dihubungi. Cuba lagi.'); e.gsv3Uncertain = true; throw e; }
    if (r.code === 401 || r.code === 403) throw GsV3Error('STORAGE_FORBIDDEN', 'Skrip tidak dibenarkan mengakses storan slip (drive.file). Hubungi admin.');
    if (r.code === 404) throw GsV3Error('NOT_FOUND', 'Fail slip tidak dijumpai dalam storan.');
    if (r.code >= 300) { const e = GsV3Error('STORAGE_UNAVAILABLE', 'Storan slip gagal (' + r.code + '). Cuba lagi.'); e.gsv3Uncertain = true; throw e; }
    return r;
  };
  const json = function (r) { try { return JSON.parse(r.text); } catch (_) { throw GsV3Error('STORAGE_UNAVAILABLE', 'Jawapan storan tidak sah.'); } };
  const assertPrivate = function (fileId, what) {
    const meta = json(call(GSV3_DRIVE_API + '/' + encodeURIComponent(fileId) + '?fields=id,trashed,permissions(type,role)&supportsAllDrives=false', { method: 'get' }));
    if (meta.trashed || !gsv3PermissionsPrivate_(meta.permissions)) throw GsV3Error('STORAGE_NOT_PRIVATE', 'Storan slip (' + what + ') tidak peribadi. Pendaftaran tidak disimpan. Admin perlu membuang perkongsian folder.');
  };
  const createFolder = function (name, parent) {
    const meta = { name: name, mimeType: 'application/vnd.google-apps.folder', appProperties: { gsv3: 'slip-folder' } };
    if (parent) meta.parents = [parent];
    return json(call(GSV3_DRIVE_API + '?fields=id', { method: 'post', contentType: 'application/json', payload: JSON.stringify(meta) })).id;
  };
  const folderFor = function (batchId) {
    let root = deps.props.get('GSV3_SLIP_ROOT_FOLDER');
    if (!root) { root = createFolder('GS V3 Slip Bayaran (PERIBADI)'); deps.props.set('GSV3_SLIP_ROOT_FOLDER', root); }
    assertPrivate(root, 'folder utama');
    const key = 'GSV3_SLIP_FOLDER_' + batchId;
    let f = deps.props.get(key);
    if (!f) { f = createFolder(batchId, root); deps.props.set(key, f); }
    assertPrivate(f, 'folder ' + batchId);
    return f;
  };
  const findByOp = function (opId) {
    const q = "appProperties has { key='gsv3op' and value='" + String(opId).replace(/[^A-Z0-9-]/gi, '') + "' } and trashed=false";
    const r = json(call(GSV3_DRIVE_API + '?q=' + encodeURIComponent(q) + '&fields=files(id,size,mimeType,appProperties)&spaces=drive', { method: 'get' }));
    return (r.files || [])[0] || null;
  };
  return {
    kind: 'drive',
    /** Idempoten ikut opId: cubaan semula selepas kegagalan separa TIDAK mencipta fail kedua. */
    put: function (file) {
      if (!/^OP-[A-F0-9]{32}$/.test(String(file.opId))) throw GsV3Error('VALIDATION', 'ID operasi tidak sah.');
      const folder = folderFor(file.batchId);
      const existing = findByOp(file.opId);
      if (existing) {
        if (existing.appProperties && existing.appProperties.gsv3sha && existing.appProperties.gsv3sha !== String(file.sha).slice(0, 64))
          throw GsV3Error('INTEGRITY', 'Fail slip sedia ada tidak sepadan dengan permintaan ini.');
        assertPrivate(existing.id, 'fail');
        return { fileId: existing.id, reused: true };
      }
      const boundary = 'gsv3' + String(file.opId).slice(3, 19);
      const meta = { name: file.name, parents: [folder], mimeType: file.mime,
        appProperties: { gsv3op: file.opId, gsv3sha: String(file.sha).slice(0, 64), gsv3batch: file.batchId }, copyRequiresWriterPermission: true, writersCanShare: false };
      const pre = deps.b64.bytesOf('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
        '\r\n--' + boundary + '\r\nContent-Type: ' + file.mime + '\r\n\r\n');
      const post = deps.b64.bytesOf('\r\n--' + boundary + '--');
      const body = pre.concat(deps.b64.decode(file.base64), post);
      const created = json(call(GSV3_DRIVE_UPLOAD, { method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: body }));
      assertPrivate(created.id, 'fail');
      return { fileId: created.id, reused: false };
    },
    /** Baca kandungan (ADMIN melalui skrip sahaja). */
    read: function (fileId) {
      if (!/^[A-Za-z0-9_-]{10,100}$/.test(String(fileId))) throw GsV3Error('VALIDATION', 'Rujukan fail tidak sah.');
      assertPrivate(fileId, 'fail');
      const meta = json(call(GSV3_DRIVE_API + '/' + encodeURIComponent(fileId) + '?fields=mimeType,size', { method: 'get' }));
      const r = call(GSV3_DRIVE_API + '/' + encodeURIComponent(fileId) + '?alt=media', { method: 'get' });
      return { mime: meta.mimeType, base64: deps.b64.encode(r.bytes) };
    }
  };
}
