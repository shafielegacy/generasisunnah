/**
 * Generasi Sunnah V3 — Google Sign-In (pengerasan 29 Nov 2026, menggantikan aliran code + "PKCE" r1).
 *
 * KENYATAAN JUJUR: Google Identity Services (GIS) TIDAK menyokong PKCE (RFC 7636) untuk aliran popup
 * `initCodeClient`. Versi r1 menggelar pengesah tab sebagai "PKCE"; itu tidak tepat kerana Google tidak
 * pernah menerima code_challenge. r2 menggunakan aliran ID token GIS yang disokong rasmi:
 *
 *   1. Pelayar menjana `tabSecret` rawak dalam memori tab dan menghantar HANYA SHA-256(base64url)nya.
 *   2. Pelayan mencipta `nonce` sekali guna (256-bit, TTL 10 minit), menyimpan hash(nonce) -> {cabaran, portal}.
 *   3. GIS `google.accounts.id.initialize({ client_id, nonce })` + butang Google. Google menandatangani
 *      ID token (JWT) yang MENGANDUNGI nonce tersebut dan menghantarnya terus ke tab (callback).
 *   4. Pelayan: ambil & PADAM rekod nonce (sekali guna, walaupun langkah lain gagal), sahkan pengikat tab,
 *      sahkan tandatangan + tamat tempoh token melalui endpoint rasmi Google `oauth2.googleapis.com/tokeninfo`,
 *      kemudian semak sendiri iss, aud, azp, exp, iat, email_verified, sub dan nonce == nonce yang disimpan.
 *   5. Peranan ditentukan oleh senarai akaun diluluskan (V3_ROLE_GRANTS / bootstrap), BUKAN log masuk Google.
 *   6. Token sesi rawak 256-bit + token CSRF; hanya hash disimpan dalam cache pelayan.
 *
 * Tiada client secret diperlukan atau disimpan di mana-mana (Script Properties hanya menyimpan client ID awam).
 * Main semula (replay) ID token ditolak kerana nonce telah dipadam selepas penggunaan pertama.
 * Portal PARENT: production DIMATIKAN dalam kod (GSV3_FEATURES.parentPortal = false). r3: hanya staging QA (lihat gsv3ParentEnabled_).
 *
 * env = { config:{clientId, bootstrapAdmins[]}, cache:{get,put,remove}, randomHex(n), sha256Hex(s),
 *         sha256B64Url(s), verifyIdToken(jwt)->claims (disahkan Google), now()->ms }
 */
const GSV3_AUTH = Object.freeze({
  nonceTtlSec: 600,
  sessionIdleSec: 1800,
  sessionAbsoluteSec: 4 * 3600,
  issuers: ['accounts.google.com', 'https://accounts.google.com'],
  clockSkewSec: 120,
  portals: ['STAFF', 'PARENT'],
  beginPerMinute: 30
});
/**
 * Ciri yang dikunci dalam kod (bukan Script Properties) supaya tidak boleh dihidupkan secara tidak sengaja.
 * r3: parentPortal (PRODUCTION) kekal false. Portal ibu bapa hanya boleh hidup dalam persekitaran STAGING/QA
 * yang terasing: GSV3_ENV=staging DAN Script Property GSV3_PARENT_PORTAL=qa, dan hanya untuk batch "[QA] ...".
 * Melepaskan ke production memerlukan perubahan kod + OWNER GO (bukan suis runtime).
 */
// 6 Dis 2026: OWNER GO Burn ("buat je terus kat live page"): portal hidup di production. Pendaftaran baharu kekal
// TERTUTUP sehingga ADMIN menekan Buka di Pentadbir (META PARENT_REG_OPEN, lalai TUTUP, gagal tertutup).
const GSV3_FEATURES = Object.freeze({ parentPortal: true, parentPortalStagingQa: true });
/** Portal ibu bapa hidup? Gagal tertutup: hanya staging + suis QA eksplisit. Production SENTIASA false. */
function gsv3ParentEnabled_(config) {
  if (!config) return false;
  if (config.env === 'production') return GSV3_FEATURES.parentPortal === true;
  return config.env === 'staging' && config.parentPortalQa === true && GSV3_FEATURES.parentPortalStagingQa === true;
}
/** Konfigurasi portal ibu bapa untuk servis: dalam staging, HANYA batch [QA]. */
function gsv3ParentCfg_(config) {
  const enabled = gsv3ParentEnabled_(config);
  return { enabled: enabled, qaOnly: enabled && !(config.env === 'production' && GSV3_FEATURES.parentPortal === true) };
}

function gsv3AuthConfigured_(env) {
  const c = env && env.config;
  if (!c || !/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(String(c.clientId || '')))
    throw GsV3Error('NOT_CONFIGURED', 'Google Sign-In V3 belum dikonfigurasi untuk persekitaran ini.');
  return c;
}
function gsv3SafeEqual_(env, a, b) {
  const x = env.sha256Hex(String(a || '')), y = env.sha256Hex(String(b || ''));
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0 && x.length === y.length;
}
/** Had kadar kasar per minit (CacheService tidak atomik; cukup untuk menyekat banjir permintaan tanpa nama). */
function gsv3RateLimit_(env, bucket, limit) {
  const key = 'GSV3_RL_' + bucket + '_' + Math.floor(env.now() / 60000);
  const n = Number(env.cache.get(key) || 0);
  if (n >= limit) throw GsV3Error('RATE_LIMIT', 'Terlalu banyak cubaan log masuk. Tunggu seminit dan cuba lagi.');
  env.cache.put(key, String(n + 1), 120);
}

/** Langkah 2: cipta nonce sekali guna diikat pada cabaran tab dan portal. */
function gsv3AuthBegin_(env, challenge, portal) {
  const c = gsv3AuthConfigured_(env);
  if (typeof challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw GsV3Error('VALIDATION', 'Cabaran pengesahan tidak sah.');
  if (GSV3_AUTH.portals.indexOf(portal) < 0) throw GsV3Error('VALIDATION', 'Portal tidak sah.');
  if (portal === 'PARENT' && !gsv3ParentEnabled_(c)) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
  gsv3RateLimit_(env, 'BEGIN', GSV3_AUTH.beginPerMinute);
  const nonce = env.randomHex(32);
  env.cache.put('GSV3_NONCE_' + env.sha256Hex(nonce), JSON.stringify({ challenge: challenge, portal: portal, exp: env.now() + GSV3_AUTH.nonceTtlSec * 1000 }), GSV3_AUTH.nonceTtlSec);
  return { nonce: nonce, clientId: c.clientId, expiresIn: GSV3_AUTH.nonceTtlSec };
}

/**
 * Sahkan tuntutan ID token yang telah disahkan tandatangannya oleh Google (tokeninfo).
 * Semakan diulang di sini supaya keputusan tidak bergantung pada satu lapisan sahaja.
 */
function gsv3VerifyGoogleClaims_(env, claims, clientId, nowMs, expectedNonce) {
  const now = Math.floor(nowMs / 1000);
  if (!claims || typeof claims !== 'object') throw GsV3Error('AUTH', 'Token Google tidak sah.');
  if (GSV3_AUTH.issuers.indexOf(claims.iss) < 0) throw GsV3Error('AUTH', 'Pengeluar token tidak sah.');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (aud.length !== 1 || aud[0] !== clientId || (claims.azp && claims.azp !== clientId)) throw GsV3Error('AUTH', 'Token bukan untuk aplikasi ini.');
  if (!(Number(claims.exp) > now - GSV3_AUTH.clockSkewSec)) throw GsV3Error('AUTH', 'Token Google telah tamat tempoh.');
  if (!(Number(claims.iat) <= now + GSV3_AUTH.clockSkewSec)) throw GsV3Error('AUTH', 'Masa token tidak sah.');
  if (typeof claims.nonce !== 'string' || !gsv3SafeEqual_(env, claims.nonce, expectedNonce)) throw GsV3Error('AUTH', 'Token log masuk tidak sepadan dengan sesi ini.');
  if (!(claims.email_verified === true || claims.email_verified === 'true')) throw GsV3Error('AUTH', 'E-mel Google belum disahkan.');
  const email = String(claims.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw GsV3Error('AUTH', 'E-mel Google tidak sah.');
  if (!/^\d{5,64}$/.test(String(claims.sub || ''))) throw GsV3Error('AUTH', 'Identiti Google tidak sah.');
  return { email: email, sub: String(claims.sub), name: String(claims.name || '').slice(0, 80) };
}

/**
 * Tentukan peranan. STAFF: mesti ada geran ACTIVE (atau e-mel bootstrap dalam konfigurasi).
 * Jika geran sudah dipin pada googleSub lain -> tolak. PARENT: hanya jika portal dibuka.
 */
function gsv3ResolveRole_(env, store, portal, identity) {
  if (portal === 'PARENT') {
    if (!gsv3ParentEnabled_(env && env.config)) throw GsV3Error('FEATURE_DISABLED', 'Portal penjaga belum dibuka.');
    // Mana-mana akaun Google yang e-melnya disahkan boleh menjadi PARENT; ia hanya nampak rekod miliknya (dikunci pada sub).
    return { role: 'PARENT' };
  }
  const grants = store.list('ROLE_GRANTS').filter(function (g) {
    return g.status === 'ACTIVE' && String(g.email).trim().toLowerCase() === identity.email && (g.role === 'ADMIN' || g.role === 'URUSETIA');
  });
  for (const g of grants) {
    if (g.googleSub && g.googleSub !== identity.sub) throw GsV3Error('FORBIDDEN', 'Akaun Google ini tidak sepadan dengan geran akses yang diluluskan.');
  }
  const boot = (env.config.bootstrapAdmins || []).map(function (e) { return String(e).trim().toLowerCase(); }).filter(Boolean);
  if (grants.some(function (g) { return g.role === 'ADMIN'; }) || boot.indexOf(identity.email) >= 0) return { role: 'ADMIN', grants: grants };
  if (grants.length) return { role: 'URUSETIA', grants: grants };
  throw GsV3Error('FORBIDDEN', 'Akaun ini tidak diluluskan untuk akses pentadbir/urusetia. Log masuk Google sahaja tidak memberi akses.');
}

/**
 * r3: penggunaan nonce ATOMIK. CacheService get/remove BUKAN atomik: dua permintaan serentak boleh membaca nonce yang
 * sama sebelum ia dipadam. Oleh itu penggunaan dibuat di bawah kunci skrip (LockService) — permintaan disirikan —
 * dan penanda "_USED" ditulis sebelum nonce dipadam, jadi permintaan kedua sentiasa melihat nonce telah digunakan.
 * Tanpa kunci (env.lock tiada) -> gagal tertutup: log masuk ditolak.
 */
function gsv3ConsumeNonce_(env, key) {
  if (!env.lock || typeof env.lock.withLock !== 'function') throw GsV3Error('NOT_CONFIGURED', 'Kunci pelayan tiada. Log masuk ditolak.');
  return env.lock.withLock(function () {
    const used = env.cache.get(key + '_USED');
    const raw = env.cache.get(key);
    if (used || !raw) { env.cache.remove(key); return null; }
    env.cache.put(key + '_USED', '1', GSV3_AUTH.nonceTtlSec);
    env.cache.remove(key);
    return raw;
  });
}
/** Had kadar per akaun (sub) untuk tindakan ibu bapa/admin yang mahal. Kasar (CacheService), gagal tertutup pada had. */
function gsv3RateLimitActor_(env, bucket, sub, limit, windowSec) {
  const key = 'GSV3_RLA_' + bucket + '_' + env.sha256Hex(String(sub)).slice(0, 24) + '_' + Math.floor(env.now() / (windowSec * 1000));
  const n = Number(env.cache.get(key) || 0);
  if (n >= limit) throw GsV3Error('RATE_LIMIT', 'Terlalu banyak cubaan. Tunggu beberapa minit dan cuba lagi.');
  env.cache.put(key, String(n + 1), windowSec + 60);
}

/** Langkah 4–6: sahkan ID token, identiti dan peranan, cipta sesi. */
function gsv3AuthExchange_(env, store, nonce, tabSecret, credential) {
  const c = gsv3AuthConfigured_(env);
  if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce)) throw GsV3Error('AUTH', 'Sesi pengesahan tidak sah.');
  if (typeof tabSecret !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(tabSecret)) throw GsV3Error('AUTH', 'Pengikat tab tidak sah.');
  if (typeof credential !== 'string' || credential.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(credential))
    throw GsV3Error('AUTH', 'Token Google tidak sah.');
  const raw = gsv3ConsumeNonce_(env, 'GSV3_NONCE_' + env.sha256Hex(nonce)); // sekali guna, walaupun langkah seterusnya gagal
  if (!raw) throw GsV3Error('AUTH', 'Sesi pengesahan tamat atau telah digunakan. Cuba log masuk semula.');
  const pending = JSON.parse(raw);
  if (!(pending.exp > env.now())) throw GsV3Error('AUTH', 'Sesi pengesahan tamat. Cuba log masuk semula.');
  if (!gsv3SafeEqual_(env, env.sha256B64Url(tabSecret), pending.challenge)) throw GsV3Error('AUTH', 'Pengesahan tab pelayar tidak sepadan.');
  const claims = env.verifyIdToken(credential, c);
  const identity = gsv3VerifyGoogleClaims_(env, claims, c.clientId, env.now(), nonce);
  const resolved = gsv3ResolveRole_(env, store, pending.portal, identity);
  // Pin geran pada identiti Google stabil (sub) semasa log masuk pertama.
  (resolved.grants || []).forEach(function (g) {
    if (!g.googleSub) store.update('ROLE_GRANTS', g.grantId, Object.assign({}, g, { googleSub: identity.sub }));
  });
  return gsv3SessionCreate_(env, identity, resolved.role);
}

function gsv3SessionCreate_(env, identity, role) {
  const token = env.randomHex(32), csrf = env.randomHex(16), now = env.now();
  const sess = { email: identity.email, sub: identity.sub, name: identity.name || '', role: role,
    csrf: env.sha256Hex(csrf), iat: now, abs: now + GSV3_AUTH.sessionAbsoluteSec * 1000 };
  env.cache.put('GSV3_SESS_' + env.sha256Hex(token), JSON.stringify(sess), GSV3_AUTH.sessionIdleSec);
  return { token: token, csrf: csrf, role: role, email: identity.email, name: sess.name, expiresIn: GSV3_AUTH.sessionIdleSec };
}

/**
 * Baca sesi untuk setiap permintaan. Mutasi wajib membawa token CSRF yang sepadan.
 * Peranan staf disemak semula terhadap geran semasa (pembatalan berkuat kuasa serta-merta).
 */
function gsv3SessionRead_(env, store, token, opts) {
  opts = opts || {};
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw GsV3Error('AUTH', 'Sila log masuk.');
  const key = 'GSV3_SESS_' + env.sha256Hex(token);
  const raw = env.cache.get(key);
  if (!raw) throw GsV3Error('AUTH', 'Sesi tamat. Sila log masuk semula.');
  const s = JSON.parse(raw);
  if (!(s.abs > env.now())) { env.cache.remove(key); throw GsV3Error('AUTH', 'Sesi tamat. Sila log masuk semula.'); }
  if (opts.mutate) {
    if (typeof opts.csrf !== 'string' || !/^[a-f0-9]{32}$/.test(opts.csrf) || !gsv3SafeEqual_(env, env.sha256Hex(opts.csrf), s.csrf))
      throw GsV3Error('CSRF', 'Token keselamatan tidak sah. Muat semula halaman dan log masuk semula.');
  }
  if (s.role === 'PARENT' && !gsv3ParentEnabled_(env.config)) { env.cache.remove(key); throw GsV3Error('AUTH', 'Portal penjaga belum dibuka.'); }
  if (s.role === 'ADMIN' || s.role === 'URUSETIA') {
    let again = null;
    try { again = gsv3ResolveRole_(env, store, 'STAFF', { email: s.email, sub: s.sub }); } catch (_) { again = null; }
    if (!again || again.role !== s.role) {
      env.cache.remove(key);
      throw GsV3Error('AUTH', 'Akses akaun telah berubah. Sila log masuk semula.');
    }
  }
  env.cache.put(key, raw, GSV3_AUTH.sessionIdleSec); // sliding idle timeout
  return { email: s.email, sub: s.sub, role: s.role, name: s.name };
}
function gsv3SessionDestroy_(env, token) {
  if (typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) env.cache.remove('GSV3_SESS_' + env.sha256Hex(token));
  return { loggedOut: true };
}
