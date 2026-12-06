/* Generasi Sunnah V3 — Backend DEMO dalam pelayar (?demo=1).
 * Menjalankan kod pelayan V3 yang SAMA (GsV3Domain/Service/Parent/Auth/Api) di atas stor memori + storan slip tiruan.
 * r3: dikongsi oleh Pengurus Batch (/v3/admin/) dan portal ibu bapa (/v3/daftar/). Persekitaran demo meniru
 * staging QA (GSV3_ENV=staging + GSV3_PARENT_PORTAL=qa), maka semua batch demo berlabel "[QA]".
 * Google Sign-In dipalsukan: identiti rekaan, tiada rangkaian, tiada token sebenar.
 * Semua nama, e-mel dan rekod di bawah adalah REKAAN untuk semakan UI sahaja.
 */
(() => {
  'use strict';
  /* SHA-256 segerak (backend V3 memerlukan hash segerak; crypto.subtle adalah async). */
  const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  function sha256Bytes(str) {
    const msg = new TextEncoder().encode(String(str));
    const len = msg.length, words = new Uint32Array(((len + 9 + 63) >> 6) << 4);
    for (let i = 0; i < len; i++) words[i >> 2] |= msg[i] << (24 - (i % 4) * 8);
    words[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
    words[words.length - 1] = len * 8;
    const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]), W = new Uint32Array(64);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let j = 0; j < words.length; j += 16) {
      for (let i = 0; i < 64; i++) {
        if (i < 16) W[i] = words[j + i];
        else { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) | 0; }
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = (H[i] >>> (24 - k * 8)) & 255;
    return out;
  }
  const toHex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const randomHex = n => toHex(crypto.getRandomValues(new Uint8Array(n)));

  const CLIENT = '000000000000-demo-tiruan.apps.googleusercontent.com';
  const cache = new Map(), issued = new Set();
  const env = {
    config: { clientId: CLIENT, bootstrapAdmins: [], env: 'staging', parentPortalQa: true },
    cache: { get: k => { const v = cache.get(k); return v && v.exp > Date.now() ? v.v : null; }, put: (k, v, ttl) => cache.set(k, { v, exp: Date.now() + ttl * 1000 }), remove: k => cache.delete(k) },
    randomHex, sha256Hex: s => toHex(sha256Bytes(s)), sha256B64Url: s => b64url(sha256Bytes(s)),
    /* "tokeninfo" tiruan: hanya token yang dikeluarkan oleh Google tiruan di bawah diterima. */
    verifyIdToken: t => {
      if (!issued.has(t)) throw GsV3Error('AUTH', 'Google menolak token log masuk. Cuba sekali lagi.');
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    },
    now: () => Date.now(),
    lock: null // diisi di bawah (kunci memori yang sama dengan servis)
  };
  const IDS = {
    admin: { email: 'admin.demo@contoh.test', sub: '900000000000000000001', name: 'Admin Demo' },
    urusetia: { email: 'urusetia.demo@contoh.test', sub: '900000000000000000002', name: 'Urusetia Demo' },
    stranger: { email: 'orang.awam@contoh.test', sub: '900000000000000000003', name: 'Orang Awam' },
    // r3: ibu bapa rekaan (portal /v3/daftar/)
    ibu: { email: 'ibu.baharu@contoh.test', sub: '700000000000000000001', name: 'Ibu Baharu Rekaan' },
    ibuRekod: { email: 'penjaga1@contoh.test', sub: '800000000000000001', name: 'Penjaga Rekaan Satu' }
  };

  let seq = 0;
  const newId = p => p + '-DEMO' + String(++seq).padStart(5, '0');
  const store = gsv3MemoryStore_({ BATCHES: gsv3LegacyBatchRecords_(), ATTENDANCE_SESSIONS: gsv3LegacySessionRecords_() });
  store.setMeta('BATCH_SEQ_2026', 2);
  store.insert('ROLE_GRANTS', { grantId: 'GRT-DEMO1', email: IDS.admin.email, googleSub: '', role: 'ADMIN', status: 'ACTIVE', grantedBy: 'demo', grantedAt: gsv3FormatMyt_(Date.now()) });
  store.insert('ROLE_GRANTS', { grantId: 'GRT-DEMO2', email: IDS.urusetia.email, googleSub: '', role: 'URUSETIA', status: 'ACTIVE', grantedBy: 'demo', grantedAt: gsv3FormatMyt_(Date.now()) });
  const lock = gsv3MemoryLock_();
  env.lock = lock;
  const slips = gsv3MemorySlips_();
  const QA = new URLSearchParams(location.search).get('qa') === '1';
  const deps = { env, store, lock, now: () => Date.now(), newId, sha256Hex: env.sha256Hex, qaMode: QA, slips, logError: e => console.error('[demo]', e),
    // r4: tab DAFTAR V3 disimpan dalam memori (demo); PDF = dokumen PDF minimum rekaan (bukan penjana GAS sebenar).
    daftarSink: (rows, at) => { window.GSV3_DEMO_DAFTAR = { rows, at }; },
    pdf: (html, name) => {
      const txt = String(name).replace(/[()\\]/g, '');
      const body = 'BT /F1 18 Tf 72 760 Td (DEMO ' + txt + ') Tj ET';
      const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
        '<</Length ' + body.length + '>>stream\n' + body + '\nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
      let out = '%PDF-1.4\n'; const off = [];
      objs.forEach((o, i) => { off.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
      const x = out.length;
      out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<</Size ' + (objs.length + 1) + '/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF';
      return { name, base64: btoa(out), html };
    },
    brand: () => ({ logo: '', signature: '', signerName: 'Pengarah Program (demo)', signerTitle: 'Generasi Sunnah' }),
    // r5: latar templat dalam memori (demo) + penjana PDF sebenar (GsV3Pdf.js).
    pdfBytes: (bytes, name) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.slice(i, i + 8192)); return { name, base64: btoa(s) }; },
    docAssets: (() => {
      const m = {};
      return {
        decode: b64 => { const bin = atob(b64), out = new Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; },
        meta: k => m[k] ? m[k].meta : null,
        put: (k, b64, info) => { m[k] = { bytes: null, b64, meta: { w: info.w, h: info.h, bytes: info.bytes, at: info.at, by: info.by } }; return m[k].meta; },
        get: k => { if (!m[k]) return null; const bin = atob(m[k].b64), out = new Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
      };
    })() };

  /* Data rekaan, tarikh relatif kepada hari ini. */
  (function seed() {
    const DAY = 86400000, now = Date.now();
    const at = (d, hm) => gsv3FormatMyt_(gsv3ParseMyt_(gsv3MytDate_(now + d * DAY) + 'T' + hm)).slice(0, 16);
    const admin = { store, lock, now: () => now, newId, sha256Hex: env.sha256Hex, actor: { email: 'pemilik.demo@contoh.test', role: 'ADMIN', sub: '900000000000000000009' }, requestId: 'seed',
      slips, parent: gsv3ParentCfg_(env.config) };
    const mk = (i, input) => gsv3SvcCreateBatch_(admin, Object.assign({ venue: 'Surau Jabal Nur', notes: '', description: '' }, input,
      { programmeYear: Number(input.startAt.slice(0, 4)) }), 'seed-request-' + String(i).padStart(6, '0'));
    const b1 = mk(1, { description: 'Kem dua hari satu malam untuk peserta 7–12 tahun. Bawa pakaian solat, tuala dan botol air.', name: '[QA] Batch 3 · Kem Bermalam Cuti Sekolah', programmeType: 'OVERNIGHT_CAMP', startAt: at(32, '08:00'), endAt: at(33, '17:00'),
      registrationOpensAt: at(-4, '09:00'), registrationClosesAt: at(24, '23:59'), quota: 40, feeMyr: '150' });
    const b2 = mk(2, { name: '[QA] Batch 4 · Program Harian', programmeType: 'DAY_PROGRAMME', startAt: at(95, '08:30'), endAt: at(96, '13:00'),
      registrationOpensAt: at(40, '09:00'), registrationClosesAt: at(88, '23:59'), quota: 70, feeMyr: '50' });
    const b3 = mk(3, { name: '[QA] Batch 5 · Kelas Intensif Hafazan', programmeType: 'DAY_PROGRAMME', startAt: at(20, '08:00'), endAt: at(20, '17:00'),
      registrationOpensAt: at(-10, '09:00'), registrationClosesAt: at(15, '23:59'), quota: 12, feeMyr: '35.50' });
    const bq = QA && mk(4, { name: '[QA] Batch ujian serentak', programmeType: 'DAY_PROGRAMME', startAt: at(60, '08:00'), endAt: at(60, '12:00'),
      registrationOpensAt: at(-1, '09:00'), registrationClosesAt: at(50, '23:59'), quota: 3, feeMyr: '0', description: 'Batch ujian QA staging sahaja. Bukan program sebenar.' });
    const open = b => gsv3SvcSetStatus_(admin, b.batchId, 'OPEN', b.version, b.batchId);
    gsv3SvcPortalSet_(admin, true, 'BUKA'); // r3.1: demo bermula dengan pendaftaran ibu bapa DIBUKA
    const o1 = open(b1), o3 = open(b3); if (bq) open(bq);
    void b2;
    /* Slip tiruan kecil (JPEG sah minimum: SOI ... EOI) — BUKAN slip sebenar. */
    /* Slip rekaan yang boleh dipaparkan (JPEG dilukis pada kanvas, teks "SLIP REKAAN"). Bukan slip sebenar. */
    const drawnSlip = n => {
      try {
        const c = document.createElement('canvas'); c.width = 360; c.height = 220;
        const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 360, 220);
        g.fillStyle = '#5b47c9'; g.fillRect(0, 0, 360, 44); g.fillStyle = '#fff'; g.font = 'bold 18px sans-serif'; g.fillText('SLIP REKAAN · DEMO', 16, 29);
        g.fillStyle = '#222'; g.font = '15px sans-serif';
        g.fillText('Jumlah: RM150.00', 16, 84); g.fillText('Rujukan: ' + (n === 3 || n === 4 ? 'MBB-DEMO-0003' : 'REF-DEMO-' + (1000 + n)), 16, 112);
        g.fillText('Bukan transaksi sebenar', 16, 140);
        const b64 = c.toDataURL('image/jpeg', 0.8).split(',')[1];
        return b64 && b64.length > 200 ? { mime: 'image/jpeg', base64: b64 } : null;
      } catch (_) { return null; }
    };
    const fakeSlip = n => drawnSlip(n) || fakeSlipBytes(n);
    const fakeSlipBytes = n => { const b = new Uint8Array(96); b.set([0xFF, 0xD8, 0xFF, 0xE0]); for (let i = 4; i < 94; i++) b[i] = (i * 7 + n) % 256; b[94] = 0xFF; b[95] = 0xD9; return { mime: 'image/jpeg', base64: btoa(String.fromCharCode(...b)) }; };
    const letters = n => { let s = '', x = n; do { s = String.fromCharCode(65 + (x % 26)) + s; x = Math.floor(x / 26); } while (x > 0); return s.charAt(0) + s.slice(1).toLowerCase() + 'an'; };
    const today = gsv3MytDate_(now);
    const reg = (b, n) => {
      const p = Object.assign({}, admin, { actor: { email: 'penjaga' + n + '@contoh.test', role: 'PARENT', sub: '80000000000000' + String(n).padStart(4, '0') } });
      return gsv3SvcRegSubmit_(p, { batchId: b.batchId,
        guardian: { fullName: 'Penjaga Rekaan ' + letters(n), relationship: n % 3 ? 'IBU' : 'BAPA', phone: '0123' + String(100000 + n) },
        child: { fullName: 'Peserta Rekaan ' + letters(n), gender: n % 2 ? 'L' : 'P', birthDate: '2015-0' + (1 + n % 9) + '-1' + (n % 9), school: 'SK Rekaan ' + letters(n % 5) },
        health: { allergyHas: n % 7 ? 'TIDAK' : 'YA', allergyDetails: n % 7 ? '' : 'Alahan kacang (rekaan)', healthHas: 'TIDAK', healthDetails: '' },
        emergency: { fullName: 'Kecemasan Rekaan', relationship: 'Datuk', phone: '0198765432' },
        consent: { participation: true, media: n % 4 ? 'YA' : 'TIDAK' },
        payment: { payerName: 'Pemegang Akaun Rekaan', paidOn: today, reference: n === 3 || n === 4 ? 'MBB-DEMO-0003' : 'REF-DEMO-' + String(1000 + n) },
        slip: fakeSlip(n) }, 'seed-idem-' + b.batchId + '-' + String(n).padStart(4, '0'));
    };
    for (let n = 1; n <= 27; n++) {
      const r = reg(o1, n);
      const cur = store.get('REGISTRATIONS', r.registrationId).currentPaymentId;
      if (n >= 10) gsv3SvcPayApprove_(admin, r.registrationId, cur); // 18 disahkan (n 10–27)
      else if (n === 1 || n === 2) gsv3SvcPayReject_(admin, r.registrationId, cur, 'Jumlah dalam slip tidak sama dengan yuran batch (rekaan).');
    }
    for (let n = 101; n <= 112; n++) reg(o3, n);
  })();

  window.GSV3_DEMO = Object.freeze({
    rpc: body => new Promise(res => setTimeout(() => res(gsv3HandleRpc_(JSON.parse(JSON.stringify(body)), deps)), 220)),
    /** Google tiruan: memulangkan ID token (JWT tanpa tandatangan sebenar) yang mengandungi nonce pelayan. */
    googleCredential: (nonce, who) => new Promise(res => setTimeout(() => {
      const id = IDS[who] || IDS.admin, t = Math.floor(Date.now() / 1000);
      const claims = { iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub: id.sub, email: id.email, email_verified: true, name: id.name, nonce, iat: t, exp: t + 3600 };
      const jwt = b64url(new TextEncoder().encode('{"alg":"none","demo":true}')) + '.' + b64url(new TextEncoder().encode(JSON.stringify(claims))) + '.' + b64url(new TextEncoder().encode('tiada-tandatangan-demo'));
      issued.add(jwt);
      res(jwt);
    }, 350))
  });
})();
