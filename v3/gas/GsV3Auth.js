/**
 * Generasi Sunnah V3 — Google Sign-In (FASA 4), diadaptasi daripada corak UPKK Admin G23.2/V24:
 *   1. Pelayar menjana code_verifier rawak dalam tab, menghantar HANYA cabaran SHA-256 (base64url).
 *   2. Pelayan mencipta `state` sekali guna (TTL 5 minit) yang diikat pada cabaran + portal.
 *   3. Google Identity Services initCodeClient (ux_mode popup) memulangkan authorization code.
 *   4. Pelayan: ambil & PADAM state, sahkan SHA-256(verifier) == cabaran, tukar code dengan
 *      client secret (Script Properties) di oauth2.googleapis.com/token, sahkan tuntutan id_token.
 *   5. Peranan ditentukan oleh senarai akaun diluluskan (V3_ROLE_GRANTS / bootstrap), BUKAN oleh
 *      log masuk Google semata-mata. Portal PARENT hanya memberi peranan PARENT.
 *   6. Token sesi rawak 256-bit + token CSRF; hanya hash disimpan dalam cache pelayan.
 *
 * Tiada token/rahsia UPKK digunakan. Semua konfigurasi OAuth dibaca daripada persekitaran (env.config).
 *
 * env = { config:{clientId, clientSecret, bootstrapAdmins[]}, cache:{get,put,remove}, randomHex(n), sha256Hex(s),
 *         sha256B64Url(s), decodeJwtPayload(jwt), exchangeCode(code)->{id_token}, now()->ms }
 */
const GSV3_AUTH = Object.freeze({
  stateTtlSec: 300,
  sessionIdleSec: 1800,
  sessionAbsoluteSec: 4 * 3600,
  issuers: ['accounts.google.com', 'https://accounts.google.com'],
  clockSkewSec: 120,
  portals: ['STAFF', 'PARENT']
});

function gsv3AuthConfigured_(env) {
  const c = env && env.config;
  if (!c || !/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(String(c.clientId || '')) || String(c.clientSecret || '').length < 10)
    throw GsV3Error('NOT_CONFIGURED', 'Google Sign-In V3 belum dikonfigurasi untuk persekitaran ini.');
  return c;
}
function gsv3SafeEqual_(env, a, b) {
  const x = env.sha256Hex(String(a || '')), y = env.sha256Hex(String(b || ''));
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0 && x.length === y.length;
}

/** Langkah 1: cipta state sekali guna diikat pada cabaran PKCE dan portal. */
function gsv3AuthBegin_(env, challenge, portal) {
  const c = gsv3AuthConfigured_(env);
  if (typeof challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw GsV3Error('VALIDATION', 'Cabaran pengesahan tidak sah.');
  if (GSV3_AUTH.portals.indexOf(portal) < 0) throw GsV3Error('VALIDATION', 'Portal tidak sah.');
  const state = 'gsv3-' + env.randomHex(32);
  env.cache.put('GSV3_OAUTH_' + env.sha256Hex(state), JSON.stringify({ challenge: challenge, portal: portal, exp: env.now() + GSV3_AUTH.stateTtlSec * 1000 }), GSV3_AUTH.stateTtlSec);
  return { state: state, clientId: c.clientId, expiresIn: GSV3_AUTH.stateTtlSec, scope: 'openid email' };
}

/** Sahkan tuntutan id_token Google yang diterima terus daripada token endpoint (TLS). */
function gsv3VerifyGoogleClaims_(claims, clientId, nowMs) {
  const now = Math.floor(nowMs / 1000);
  if (!claims || typeof claims !== 'object') throw GsV3Error('AUTH', 'Token Google tidak sah.');
  if (GSV3_AUTH.issuers.indexOf(claims.iss) < 0) throw GsV3Error('AUTH', 'Pengeluar token tidak sah.');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (aud.indexOf(clientId) < 0 || (claims.azp && claims.azp !== clientId)) throw GsV3Error('AUTH', 'Token bukan untuk aplikasi ini.');
  if (!(Number(claims.exp) > now - GSV3_AUTH.clockSkewSec)) throw GsV3Error('AUTH', 'Token Google telah tamat tempoh.');
  if (!(Number(claims.iat) <= now + GSV3_AUTH.clockSkewSec)) throw GsV3Error('AUTH', 'Masa token tidak sah.');
  if (!(claims.email_verified === true || claims.email_verified === 'true')) throw GsV3Error('AUTH', 'E-mel Google belum disahkan.');
  const email = String(claims.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw GsV3Error('AUTH', 'E-mel Google tidak sah.');
  if (!/^\d{5,64}$/.test(String(claims.sub || ''))) throw GsV3Error('AUTH', 'Identiti Google tidak sah.');
  return { email: email, sub: String(claims.sub), name: String(claims.name || '').slice(0, 80) };
}

/**
 * Tentukan peranan. STAFF: mesti ada geran ACTIVE (atau e-mel bootstrap dalam konfigurasi).
 * Jika geran sudah dipin pada googleSub lain -> tolak. PARENT: sentiasa PARENT sahaja.
 */
function gsv3ResolveRole_(env, store, portal, identity) {
  if (portal === 'PARENT') return { role: 'PARENT' };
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

/** Langkah 4–6: tukar code, sahkan identiti dan peranan, cipta sesi. */
function gsv3AuthExchange_(env, store, state, verifier, code) {
  const c = gsv3AuthConfigured_(env);
  if (typeof state !== 'string' || !/^gsv3-[a-f0-9]{64}$/.test(state)) throw GsV3Error('AUTH', 'Sesi pengesahan tidak sah.');
  if (typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw GsV3Error('AUTH', 'Pengesah tidak sah.');
  if (typeof code !== 'string' || code.length < 10 || code.length > 2048) throw GsV3Error('AUTH', 'Kod Google tidak sah.');
  const key = 'GSV3_OAUTH_' + env.sha256Hex(state);
  const raw = env.cache.get(key);
  env.cache.remove(key); // sekali guna, walaupun langkah seterusnya gagal
  if (!raw) throw GsV3Error('AUTH', 'Sesi pengesahan tamat atau telah digunakan. Cuba log masuk semula.');
  const pending = JSON.parse(raw);
  if (!(pending.exp > env.now())) throw GsV3Error('AUTH', 'Sesi pengesahan tamat. Cuba log masuk semula.');
  if (!gsv3SafeEqual_(env, env.sha256B64Url(verifier), pending.challenge)) throw GsV3Error('AUTH', 'Pengesahan tab pelayar tidak sepadan.');
  const tokens = env.exchangeCode(code, c);
  if (!tokens || typeof tokens.id_token !== 'string') throw GsV3Error('AUTH', 'Google tidak memulangkan identiti.');
  const identity = gsv3VerifyGoogleClaims_(env.decodeJwtPayload(tokens.id_token), c.clientId, env.now());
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
