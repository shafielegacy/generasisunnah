/* Generasi Sunnah V3 — Backend DEMO dalam pelayar (?demo=1).
 * Menjalankan kod pelayan V3 yang SAMA (GsV3Domain/Service/Auth/Api) di atas stor memori.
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
    config: { clientId: CLIENT, bootstrapAdmins: [] },
    cache: { get: k => { const v = cache.get(k); return v && v.exp > Date.now() ? v.v : null; }, put: (k, v, ttl) => cache.set(k, { v, exp: Date.now() + ttl * 1000 }), remove: k => cache.delete(k) },
    randomHex, sha256Hex: s => toHex(sha256Bytes(s)), sha256B64Url: s => b64url(sha256Bytes(s)),
    /* "tokeninfo" tiruan: hanya token yang dikeluarkan oleh Google tiruan di bawah diterima. */
    verifyIdToken: t => {
      if (!issued.has(t)) throw GsV3Error('AUTH', 'Google menolak token log masuk. Cuba sekali lagi.');
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    },
    now: () => Date.now()
  };
  const IDS = {
    admin: { email: 'admin.demo@contoh.test', sub: '900000000000000000001', name: 'Admin Demo' },
    urusetia: { email: 'urusetia.demo@contoh.test', sub: '900000000000000000002', name: 'Urusetia Demo' },
    stranger: { email: 'orang.awam@contoh.test', sub: '900000000000000000003', name: 'Orang Awam' }
  };

  let seq = 0;
  const newId = p => p + '-DEMO' + String(++seq).padStart(5, '0');
  const store = gsv3MemoryStore_({ BATCHES: gsv3LegacyBatchRecords_(), ATTENDANCE_SESSIONS: gsv3LegacySessionRecords_() });
  store.setMeta('BATCH_SEQ_2026', 2);
  store.insert('ROLE_GRANTS', { grantId: 'GRT-DEMO1', email: IDS.admin.email, googleSub: '', role: 'ADMIN', status: 'ACTIVE', grantedBy: 'demo', grantedAt: gsv3FormatMyt_(Date.now()) });
  store.insert('ROLE_GRANTS', { grantId: 'GRT-DEMO2', email: IDS.urusetia.email, googleSub: '', role: 'URUSETIA', status: 'ACTIVE', grantedBy: 'demo', grantedAt: gsv3FormatMyt_(Date.now()) });
  const lock = gsv3MemoryLock_();
  const QA = new URLSearchParams(location.search).get('qa') === '1';
  const deps = { env, store, lock, now: () => Date.now(), newId, sha256Hex: env.sha256Hex, qaMode: QA, logError: e => console.error('[demo]', e) };

  /* Data rekaan, tarikh relatif kepada hari ini. */
  (function seed() {
    const DAY = 86400000, now = Date.now();
    const at = (d, hm) => gsv3FormatMyt_(gsv3ParseMyt_(gsv3MytDate_(now + d * DAY) + 'T' + hm)).slice(0, 16);
    const admin = { store, lock, now: () => now, newId, sha256Hex: env.sha256Hex, actor: { email: 'pemilik.demo@contoh.test', role: 'ADMIN', sub: '900000000000000000009' }, requestId: 'seed' };
    const mk = (i, input) => gsv3SvcCreateBatch_(admin, Object.assign({ venue: 'Surau Jabal Nur', notes: '', description: '' }, input,
      { programmeYear: Number(input.startAt.slice(0, 4)) }), 'seed-request-' + String(i).padStart(6, '0'));
    const b1 = mk(1, { description: 'Kem dua hari satu malam untuk peserta 7–12 tahun. Bawa pakaian solat, tuala dan botol air.', name: 'Batch 3 · Kem Bermalam Cuti Sekolah', programmeType: 'OVERNIGHT_CAMP', startAt: at(32, '08:00'), endAt: at(33, '17:00'),
      registrationOpensAt: at(-4, '09:00'), registrationClosesAt: at(24, '23:59'), quota: 40, feeMyr: '150' });
    const b2 = mk(2, { name: 'Batch 4 · Program Harian', programmeType: 'DAY_PROGRAMME', startAt: at(95, '08:30'), endAt: at(96, '13:00'),
      registrationOpensAt: at(40, '09:00'), registrationClosesAt: at(88, '23:59'), quota: 70, feeMyr: '50' });
    const b3 = mk(3, { name: 'Batch 5 · Kelas Intensif Hafazan', programmeType: 'DAY_PROGRAMME', startAt: at(20, '08:00'), endAt: at(20, '17:00'),
      registrationOpensAt: at(-10, '09:00'), registrationClosesAt: at(15, '23:59'), quota: 12, feeMyr: '35.50' });
    const bq = QA && mk(4, { name: '[QA] Batch ujian serentak', programmeType: 'DAY_PROGRAMME', startAt: at(60, '08:00'), endAt: at(60, '12:00'),
      registrationOpensAt: at(-1, '09:00'), registrationClosesAt: at(50, '23:59'), quota: 3, feeMyr: '0', description: 'Batch ujian QA staging sahaja. Bukan program sebenar.' });
    const open = b => gsv3SvcSetStatus_(admin, b.batchId, 'OPEN', b.version, b.batchId);
    const o1 = open(b1), o3 = open(b3); if (bq) open(bq);
    void b2;
    const reg = (b, n) => {
      const p = Object.assign({}, admin, { actor: { email: 'penjaga' + n + '@contoh.test', role: 'PARENT', sub: '80000000000000' + String(n).padStart(4, '0') } });
      return gsv3SvcSubmitRegistration_(p, b.batchId, { participantName: 'Peserta Rekaan ' + String(n).padStart(2, '0'), birthDate: '2015-0' + (1 + n % 9) + '-1' + (n % 9),
        gender: n % 2 ? 'L' : 'P', guardianName: 'Penjaga Rekaan ' + n, phone: '0123' + String(100000 + n) }, 'seed-idem-' + b.batchId + '-' + String(n).padStart(4, '0'));
    };
    for (let n = 1; n <= 27; n++) { const r = reg(o1, n); if (n <= 18) { const x = store.get('REGISTRATIONS', r.registrationId); store.update('REGISTRATIONS', x.registrationId, Object.assign(x, { status: 'CONFIRMED' })); } }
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
