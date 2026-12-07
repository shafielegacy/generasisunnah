/* Generasi Sunnah V3 — Pengurus Batch (frontend admin).
 * - Pengesahan medan menggunakan GsV3Domain.js yang SAMA dengan backend (pelayan tetap berautoriti).
 * - Token sesi + CSRF disimpan dalam memori tab sahaja (tidak dalam localStorage/URL).
 * - Google Identity Services (aliran ID token, butang rasmi) + nonce sekali guna daripada pelayan +
 *   pengikat tab (rahsia tab; hanya hash dihantar). BUKAN PKCE: GIS tidak menyokong PKCE untuk aliran ini.
 *   Pelayan mengesahkan token melalui Google tokeninfo dan menyemak nonce/aud/iss/exp. Tiada client secret.
 *   Tiada token/klien UPKK digunakan.
 * - ?demo=1 menggunakan backend tiruan dalam pelayar (gsv3-demo.js) dengan data rekaan sahaja.
 */
(() => {
  'use strict';
  const CFG = window.GSV3_CONFIG || {};
  // Mod demo (backend tiruan dalam pelayar) HANYA pada salinan tempatan. Di laman awam ia dimatikan supaya
  // tiada antara muka admin yang "boleh digunakan" tanpa pengesahan backend sebenar.
  const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const DEMO_ASKED = new URLSearchParams(location.search).get('demo') === '1';
  const DEMO = DEMO_ASKED && LOCAL_HOST;
  const ENDPOINT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  // r3: semakan bayaran hanya bermakna apabila portal ibu bapa aktif (staging QA). Production: portal dimatikan dalam kod pelayan.
  // r4: ?qa=1 -> endpoint QA yang ditetapkan dalam config (deployment staging berasingan; batch [QA] sahaja).
  const QA = new URLSearchParams(location.search).get('qa') === '1' && ENDPOINT_RE.test(String(CFG.qaEndpoint || ''));
  const API = QA ? CFG.qaEndpoint : String(CFG.endpoint || '');
  // 6 Dis (GO Burn): portal ibu bapa hidup di production, jadi Semak bayaran + Bantu daftar dipaparkan di semua persekitaran (pelayan tetap menyemak peranan).
  const PAY_UI = true;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const S = { token: '', csrf: '', role: '', email: '', qa: false, batches: [], filter: 'ALL', q: '', pendingGoogle: null, googleAttempts: [], preparing: null, refreshTimer: 0, busy: false, gisReady: false, lastChanged: '' };

  /* ---------------- Utiliti ---------------- */
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid.nodeType ? kid : String(kid));
    return n;
  }
  const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = d; return s; };
  const ICON = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    tent: '<path d="M3 20 12 4l9 16H3z"/><path d="M12 4v16M9 20l3-6 3 6"/>'
  };
  const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
  const rid = () => 'rq' + hex(12);
  const fmtDate = iso => {
    const ms = gsv3ParseMyt_(String(iso || ''));
    if (ms === null) return '—';
    return new Intl.DateTimeFormat('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  };
  const fmtRange = (a, b) => fmtDate(a) + ' → ' + fmtDate(b);

  function toast(msg, tone) {
    const t = el('div', { class: 'toast' + (tone ? ' ' + tone : ''), role: 'status', text: msg });
    // 6 Dis: jika dialog modal terbuka, toast mesti di dalamnya (jika tidak ia tersorok di belakang dialog).
    const dlg = document.querySelector('dialog[open]');
    (dlg ? (dlg.querySelector(':scope > .toasts') || dlg.appendChild(el('div', { class: 'toasts', 'aria-live': 'polite' }))) : $('#toasts')).append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 3800);
  }
  /** Makluman hasil yang kekal (berbeza daripada toast) supaya admin nampak apa yang berlaku dan pada batch mana. */
  function outcome(title, detail, tone, batchId) {
    const box = $('#outcome');
    if (!box) return;
    if (!title) { box.hidden = true; return; }
    box.className = 'bm-outcome ' + (tone || 'ok');
    $('#outcomeTitle').textContent = title;
    $('#outcomeDetail').textContent = (detail ? detail + ' · ' : '') + new Intl.DateTimeFormat('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
    box.hidden = false;
    S.lastChanged = batchId || '';
  }
  // 6 Dis: ralat kini memaparkan SEBAB dalam toast (sebelum ini hanya tajuk, contoh "Status tidak ditukar").
  function report(title, detail, tone, batchId) { outcome(title, detail, tone, batchId); toast(tone === 'bad' && detail ? title + ': ' + detail : title, tone === 'ok' ? 'ok' : tone === 'bad' ? '' : tone); }
  function busy(btn, on) { if (!btn) return; btn.classList.toggle('is-busy', on); btn.disabled = on; }

  /* ---------------- Pengangkutan RPC ---------------- */
  const rpc = (action, ...args) => rpcRaw(rid(), action, args);
  /** Mutasi dengan requestId tetap (idempotensi pelayan). */
  const rpcWith = (requestId, action, ...args) => rpcRaw(requestId, action, [S.token, S.csrf, ...args]).then(r => {
    if (!r.ok && (r.code === 'AUTH' || r.code === 'CSRF')) leave(r.error);
    return r;
  });
  /* 6 Dis (Burn): setiap butang yang memanggil pelayan papar pemutar + bar muat di atas, dan dikunci sehingga jawapan tiba. */
  const LOAD = { n: 0, btn: null, at: 0, own: null };
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b) { LOAD.btn = b; LOAD.at = Date.now(); } }, true);
  function loadStart() {
    LOAD.n++; document.documentElement.classList.add('gs-loading');
    const b = LOAD.btn;
    if (!LOAD.own && b && b.isConnected && Date.now() - LOAD.at < 1500 && !b.classList.contains('is-busy')) {
      LOAD.own = b; b.dataset.autoDis = b.disabled ? '1' : ''; b.disabled = true;
      b.classList.add('gs-auto-busy'); b.setAttribute('aria-busy', 'true');
      const sp = document.createElement('span'); sp.className = 'gs-spin'; sp.setAttribute('aria-hidden', 'true'); b.prepend(sp);
    }
  }
  function loadEnd() {
    LOAD.n = Math.max(0, LOAD.n - 1); if (LOAD.n) return;
    document.documentElement.classList.remove('gs-loading');
    const b = LOAD.own; LOAD.own = null; LOAD.btn = null;
    if (b) { b.querySelectorAll(':scope > .gs-spin').forEach(s => s.remove()); b.classList.remove('gs-auto-busy'); b.removeAttribute('aria-busy'); if (!b.dataset.autoDis) b.disabled = false; delete b.dataset.autoDis; }
  }
  async function rpcRaw(requestId, action, args) {
    loadStart();
    try { return await rpcNet(requestId, action, args); } finally { loadEnd(); }
  }
  async function rpcNet(requestId, action, args) {
    const body = { action, args, requestId };
    if (DEMO) return window.GSV3_DEMO.rpc(body);
    if (!ENDPOINT_RE.test(API)) return { ok: false, code: 'NOT_CONFIGURED', error: 'Endpoint V3 belum dikonfigurasi.' };
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const res = await fetch(API, { method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'follow',
        referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body), signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (_) {
      return { ok: false, code: 'NETWORK', error: 'Sambungan ke pelayan gagal. Status tindakan tidak pasti.', uncertain: true };
    } finally { clearTimeout(timer); }
  }
  /** Panggilan bersesi. Sesi tamat -> kembali ke log masuk. */
  async function call(action, ...args) {
    const r = await rpc(action, S.token, ...args);
    if (!r.ok && (r.code === 'AUTH' || r.code === 'CSRF')) { leave(r.error); }
    return r;
  }
  const mutate = (action, ...args) => call(action, S.csrf, ...args);

  /* ---------------- Google Sign-In (ID token + nonce) ---------------- */
  function loadGis() {
    if (window.google?.accounts?.id?.initialize) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: true });
      const t = setTimeout(() => { s.remove(); reject(new Error('timeout')); }, 15000);
      s.onload = () => { clearTimeout(t); window.google?.accounts?.id?.initialize ? resolve() : reject(new Error('gis')); };
      s.onerror = () => { clearTimeout(t); reject(new Error('gis')); };
      document.head.append(s);
    });
  }
  /** Minta nonce sekali guna daripada pelayan, kemudian lukis butang Google yang terikat pada nonce itu. */
  async function prepareGoogle() {
    if (S.preparing) return S.preparing;
    if (S.token) return;
    S.preparing = prepareGoogleNow();
    try { await S.preparing; } finally { S.preparing = null; }
  }
  async function prepareGoogleNow() {
    clearTimeout(S.refreshTimer);
    S.pendingGoogle = null;
    $('#gisWait').hidden = false; $('#gisWait').textContent = 'Menyediakan log masuk Google…';
    $$('[data-demo-id]').forEach(b => { b.disabled = true; });
    try {
      if (!DEMO) await loadGis();
      const tabSecret = hex(32);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tabSecret)));
      const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const at = Date.now();
      const r = await rpc('v3.authBegin', challenge, 'STAFF');
      if (!r.ok || !/^[a-f0-9]{64}$/.test(r.data?.nonce || '') || !/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(r.data?.clientId || '')) {
        $('#gisWait').textContent = 'Log masuk Google belum tersedia.';
        loginMsg(r.error || 'Log masuk Google belum tersedia.', 'bad'); return;
      }
      const ttl = Math.max(60, Number(r.data.expiresIn) || 0) * 1000;
      S.pendingGoogle = { nonce: r.data.nonce, clientId: r.data.clientId, tabSecret, expiresAt: at + ttl - 30000 };
      rememberAttempt(S.pendingGoogle);
      // Nonce tamat -> sediakan semula secara automatik supaya butang sentiasa sah.
      S.refreshTimer = setTimeout(() => { if (!S.token) void prepareGoogle(); }, ttl - 45000);
      if (DEMO) { $('#gisWait').hidden = true; $$('[data-demo-id]').forEach(b => { b.disabled = false; }); return; }
      // use_fedcm_for_button:false — butang FedCM gagal senyap dalam pelayar terbenam (Electron, ujian sebenar
      // 29 Nov: "FedCM get() rejects with NetworkError"). Popup GIS berfungsi di semua pelayar; keselamatan
      // tidak berubah kerana ID token + nonce sekali guna tetap disahkan di pelayan.
      window.google.accounts.id.initialize({
        client_id: r.data.clientId, nonce: r.data.nonce, callback: onCredential, auto_select: false,
        cancel_on_tap_outside: true, context: 'signin', ux_mode: 'popup', itp_support: true, use_fedcm_for_button: false
      });
      const box = $('#gisBtn');
      box.querySelectorAll(':scope > div:not(#gisWait)').forEach(n => n.remove());
      const slot = el('div', { class: 'bm-gis-slot' }); box.append(slot);
      window.google.accounts.id.renderButton(slot, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', logo_alignment: 'left', width: 300, locale: 'ms' });
      $('#gisWait').hidden = true;
      S.gisReady = true;
    } catch (_) {
      $('#gisWait').textContent = 'Google Identity Services tidak dapat dimuatkan.';
      loginMsg('Google Identity Services tidak dapat dimuatkan. Semak sambungan dan cuba lagi.', 'bad');
    }
  }
  /* Pilih cubaan ikut nonce dalam token Google (lihat nota sama dalam assets/gs-v2.js). Nonce dibaca tanpa
   * sahkan tandatangan, hanya untuk memilih cubaan; pelayan tetap mengesahkan semuanya. */
  function jwtNonce(credential) {
    try {
      const p = String(credential).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const n = JSON.parse(atob(p + '='.repeat((4 - p.length % 4) % 4))).nonce;
      return typeof n === 'string' ? n : '';
    } catch (_) { return ''; }
  }
  function rememberAttempt(attempt) {
    const now = Date.now();
    S.googleAttempts = S.googleAttempts.filter(a => a.expiresAt > now).concat(attempt).slice(-5);
  }
  function takeAttempt(credential) {
    const n = jwtNonce(credential), now = Date.now();
    const list = S.googleAttempts.filter(a => a.expiresAt > now);
    const attempt = n ? list.find(a => a.nonce === n) : (S.pendingGoogle && S.pendingGoogle.expiresAt > now ? S.pendingGoogle : null);
    S.googleAttempts = list.filter(a => a !== attempt); // sekali guna
    if (attempt && S.pendingGoogle === attempt) S.pendingGoogle = null;
    return attempt || null;
  }
  function onCredential(resp) {
    if (S.token || S.busy) return;
    if (typeof resp?.credential !== 'string') { loginMsg('Pengesahan Google dibatalkan.', 'bad'); void prepareGoogle(); return; }
    const attempt = takeAttempt(resp.credential);
    if (!attempt) { loginMsg('Sesi log masuk tamat. Butang Google telah disediakan semula; cuba sekali lagi.', 'bad'); void prepareGoogle(); return; }
    void exchange(attempt, resp.credential);
  }
  async function exchange(attempt, credential) {
    S.busy = true;
    loginMsg('Mengesahkan akaun dengan pelayan…');
    const r = await rpc('v3.authExchange', attempt.nonce, attempt.tabSecret, credential);
    S.busy = false;
    if (!r.ok) { loginMsg(r.error, 'bad'); void prepareGoogle(); return; }
    enter(r.data);
  }
  function demoSignIn(who) {
    const attempt = S.pendingGoogle;
    if (!attempt) { void prepareGoogle(); return; }
    loginMsg('Membuka pengesahan Google (tiruan)…');
    window.GSV3_DEMO.googleCredential(attempt.nonce, who).then(credential => onCredential({ credential }));
  }
  function loginMsg(text, tone) { const m = $('#loginMsg'); m.textContent = text || ''; m.className = 'bm-msg' + (tone ? ' ' + tone : ''); }

  function enter(sess) {
    clearTimeout(S.refreshTimer);
    Object.assign(S, { token: sess.token, csrf: sess.csrf, role: sess.role, email: sess.email, qa: !!sess.qa });
    if (window.google?.accounts?.id?.disableAutoSelect) try { window.google.accounts.id.disableAutoSelect(); } catch (_) { /* tiada */ }
    $('#loginView').hidden = true; $('#dashView').hidden = false; $('#userBox').hidden = false;
    $('#userEmail').textContent = sess.email; $('#userRole').textContent = sess.role;
    $('#userAvatar').textContent = (sess.email || '?').slice(0, 1).toUpperCase();
    $('#newBtn').hidden = S.role !== 'ADMIN';
    $('#accessBtn').hidden = S.role !== 'ADMIN';
    $('#portalBox').hidden = S.role !== 'ADMIN';
    $('#readonlyNote').hidden = S.role !== 'URUSETIA';
    loginMsg('');
    void refresh();
    if (S.role === 'ADMIN') void loadPortal(); // selepas senarai batch (susunan permintaan kekal)
  }
  function leave(message) {
    Object.assign(S, { token: '', csrf: '', role: '', email: '', qa: false, batches: [] });
    outcome(null);
    $$('dialog[open]').forEach(d => d.close());
    $('#loginView').hidden = false; $('#dashView').hidden = true; $('#userBox').hidden = true;
    loginMsg(message || '', message ? 'bad' : '');
    void prepareGoogle();
  }
  async function logout() {
    const b = $('#logoutBtn'); busy(b, true);
    const r = await mutate('v3.logout');
    busy(b, false);
    if (!r.ok && r.code !== 'AUTH' && r.code !== 'CSRF') { toast('Log keluar belum disahkan. Cuba lagi.'); return; }
    leave('Anda telah log keluar.');
    loginMsg('Anda telah log keluar.', 'ok');
  }

  /* ---------------- Dashboard ---------------- */
  const REG = {
    DRAF: ['Draf · belum diterbitkan', ''], BELUM_DIBUKA: ['Pendaftaran belum dibuka', 'warn'], DIBUKA: ['Pendaftaran dibuka', 'ok'],
    PENUH: ['Kuota penuh', 'bad'], TAMAT_TEMPOH: ['Tempoh pendaftaran tamat', 'warn'], DITUTUP: ['Pendaftaran ditutup', 'bad'],
    SELESAI: ['Program selesai', ''], ARKIB: ['Diarkibkan', ''], LEGASI: ['Diurus sistem GS26 asal', '']
  };
  const STATUS_BADGE = { DRAFT: 'mute', OPEN: 'ok', CLOSED: 'warn', COMPLETED: 'sky', ARCHIVED: 'mute' };
  const FILTERS = [['ALL', 'Semua'], ['DRAFT', 'Draf'], ['OPEN', 'Dibuka'], ['CLOSED', 'Ditutup'], ['COMPLETED', 'Selesai'], ['ARCHIVED', 'Arkib'], ['LEGACY', 'Legasi GS26']];
  const ACTION_LABEL = { OPEN: { DRAFT: 'Terbit & buka', CLOSED: 'Buka semula' }, CLOSED: 'Tutup pendaftaran', COMPLETED: 'Tanda selesai', ARCHIVED: 'Arkibkan' };

  async function refresh() {
    const b = $('#refreshBtn'); busy(b, true);
    const r = await call('v3.batchList');
    busy(b, false);
    if (!r.ok) { if (S.token) toast(r.error || 'Senarai gagal dimuatkan.'); return; }
    S.batches = r.data;
    render();
  }
  const isLegacy = b => b.source === 'LEGACY_GS26';
  function render() {
    const v3 = S.batches.filter(b => !isLegacy(b));
    const open = v3.filter(b => b.status === 'OPEN');
    const active = v3.reduce((n, b) => n + b.stats.active, 0);
    const remaining = open.reduce((n, b) => n + Math.max(0, b.quota - b.stats.used), 0);
    $('#kpis').replaceChildren(
      kpi('Batch V3', v3.length, (S.batches.length - v3.length) + ' rekod legasi GS26'),
      kpi('Pendaftaran dibuka', open.length, 'status DIBUKA'),
      kpi('Peserta aktif', active, 'semua batch V3'),
      kpi('Tempat berbaki', remaining, 'batch dibuka'));
    $('#filters').replaceChildren(...FILTERS.map(([k, label]) => {
      const n = k === 'ALL' ? S.batches.length : k === 'LEGACY' ? S.batches.length - v3.length : v3.filter(b => b.status === k).length;
      return el('button', { type: 'button', class: 'chip', role: 'radio', 'aria-checked': String(S.filter === k), onclick: () => { S.filter = k; render(); } }, label, el('span', { class: 'n', text: n }));
    }));
    const q = S.q.trim().toLowerCase();
    const list = S.batches.filter(b => (S.filter === 'ALL' || (S.filter === 'LEGACY' ? isLegacy(b) : !isLegacy(b) && b.status === S.filter)) &&
      (!q || (b.name + ' ' + b.batchId).toLowerCase().includes(q)));
    $('#batchGrid').replaceChildren(...(list.length ? list.map(card) : [el('div', { class: 'bm-empty' },
      el('p', { text: S.batches.length ? 'Tiada batch sepadan dengan penapis ini.' : 'Belum ada batch V3.' }),
      S.role === 'ADMIN' && !S.batches.some(b => !isLegacy(b)) ? el('button', { type: 'button', class: 'btn btn-primary', text: 'Cipta batch pertama', onclick: () => openForm() }) : null)]));
    if (S.lastChanged) {
      const c = document.querySelector('[data-batch="' + S.lastChanged + '"]');
      if (c && c.scrollIntoView && !c.dataset.seen) { c.dataset.seen = '1'; c.scrollIntoView({ block: 'nearest' }); }
    }
  }
  const kpi = (label, value, foot) => el('div', { class: 'kpi' }, el('small', { text: label }), el('strong', { text: value }), el('div', { class: 'kpi-foot', text: foot }));

  function card(b) {
    const legacy = isLegacy(b);
    const reg = REG[b.registrationState] || [b.registrationState, ''];
    const typeDay = b.programmeType === 'DAY_PROGRAMME';
    const badges = el('div', { class: 'bm-badges' },
      legacy ? el('span', { class: 'badge lav', text: 'Legasi GS26' }) : el('span', { class: 'badge ' + (STATUS_BADGE[b.status] || ''), text: GSV3_STATUS_LABELS[b.status] || b.status }));
    const head = el('div', { class: 'bm-card-top' },
      el('div', {}, el('span', { class: 'bm-id', text: b.batchId }), el('h3', { text: b.name })), badges);
    const type = el('span', { class: 'bm-type-badge ' + (typeDay ? 'day' : 'camp') }, svg(typeDay ? ICON.sun : ICON.tent), GSV3_TYPE_LABELS[b.programmeType] || b.programmeType);
    const meta = el('dl', { class: 'bm-meta' },
      el('dt', { text: 'Program' }), el('dd', { text: fmtRange(b.startAt, b.endAt) }),
      el('dt', { text: 'Pendaftaran' }), el('dd', { text: legacy ? 'Google Form GS26 asal' : fmtRange(b.registrationOpensAt, b.registrationClosesAt) }),
      el('dt', { text: 'Yuran' }), el('dd', { text: legacy ? 'Rujuk rekod GS26' : gsv3FormatSen_(b.feeSen) }),
      b.venue ? el('dt', { text: 'Lokasi' }) : null, b.venue ? el('dd', { text: b.venue }) : null);
    const nodes = [head, el('div', { class: 'bm-badges', style: 'justify-content:flex-start' }, type)];
    if (b.description) nodes.push(el('p', { class: 'bm-desc', text: b.description }));
    nodes.push(meta);
    if (legacy) {
      nodes.push(el('p', { class: 'bm-note', text: 'Baca sahaja. Kuota, peserta, kehadiran dan sijil Batch 1/2 kekal dalam spreadsheet GS26 (DASHBOARD KUOTA). V3 tidak menyalin atau mengubah rekod ini.' }));
    } else {
      const s = b.stats, q = b.quota, pctA = Math.min(100, s.active / q * 100), pctH = Math.min(100 - pctA, s.held / q * 100);
      nodes.push(el('div', { class: 'bm-cap' },
        el('div', { class: 'bm-cap-row' }, el('span', { text: 'Kapasiti' }), `${s.active} / ${q}` + (s.held ? ` · ${s.held} ditempah` : '')),
        el('div', { class: 'bm-bar' + (s.used >= q ? ' full' : ''), role: 'img', 'aria-label': `${s.active} daripada ${q} tempat diisi` },
          el('i', { class: 'a', style: `width:${pctA}%` }), el('i', { class: 'h', style: `width:${pctH}%` })),
        el('div', { class: 'bm-cap-row' }, el('span', { text: `${s.confirmed} disahkan · ${s.pending} menunggu bayaran` }), `${Math.max(0, q - s.used)} berbaki`)));
    }
    nodes.push(el('div', { class: 'bm-reg ' + reg[1] }, el('span', { class: 'dot', 'aria-hidden': 'true' }), reg[0]));
    if (!legacy && S.role === 'ADMIN') nodes.push(actions(b));
    // r4: urusetia/admin bantu daftar (portal ibu bapa aktif + batch Dibuka sahaja; pelayan menyemak semula).
    if (!legacy && PAY_UI && b.status === 'OPEN' && (S.role === 'ADMIN' || S.role === 'URUSETIA'))
      nodes.push(el('div', { class: 'bm-actions' }, el('button', { type: 'button', class: 'btn btn-sm btn-soft', 'data-act': 'assist', text: 'Bantu daftar peserta', onclick: () => openAssist(b) })));
    // r6: kaunter kehadiran (urusetia/admin) + sijil pukal (admin).
    if (!legacy && PAY_UI && b.status !== 'DRAFT' && (S.role === 'ADMIN' || S.role === 'URUSETIA'))
      nodes.push(el('div', { class: 'bm-actions' }, el('button', { type: 'button', class: 'btn btn-sm btn-soft', 'data-act': 'attend', text: 'Kehadiran & sijil', onclick: () => openAttend(b) })));
    return el('article', { class: 'bm-card' + (legacy ? ' legacy' : '') + (S.lastChanged === b.batchId ? ' just-changed' : ''), 'data-batch': b.batchId, 'aria-label': b.name }, nodes);
  }
  function actions(b) {
    const box = el('div', { class: 'bm-actions' });
    const editable = b.status !== 'COMPLETED' && b.status !== 'ARCHIVED';
    if (editable) box.append(el('button', { type: 'button', class: 'btn btn-outline btn-sm', 'data-act': 'edit', text: 'Sunting', onclick: () => openForm(b) }));
    for (const to of GSV3_TRANSITIONS[b.status] || []) {
      const label = typeof ACTION_LABEL[to] === 'string' ? ACTION_LABEL[to] : ACTION_LABEL[to][b.status];
      box.append(el('button', { type: 'button', class: 'btn btn-sm ' + (to === 'OPEN' ? 'btn-primary' : 'btn-soft'), 'data-act': 'status-' + to, text: label, onclick: () => changeStatus(b, to) }));
    }
    if ((b.status === 'DRAFT' || b.status === 'ARCHIVED') && b.stats.totalRecords === 0 && b.stats.held === 0)
      box.append(el('button', { type: 'button', class: 'btn btn-sm btn-outline', 'data-act': 'delete', text: 'Padam', onclick: () => removeBatch(b) }));
    if (PAY_UI && b.stats.totalRecords > 0)
      box.append(el('button', { type: 'button', class: 'btn btn-sm btn-primary btn-3d', 'data-act': 'payments', text: 'Semak bayaran' + (b.stats.pending ? ' (' + b.stats.pending + ')' : ''), onclick: () => openPay(b) }));
    box.append(el('button', { type: 'button', class: 'btn btn-sm btn-outline', 'data-act': 'audit', text: 'Audit', onclick: () => showAudit(b) }));
    if (S.qa && b.status === 'OPEN' && String(b.name).startsWith('[QA]'))
      box.append(el('button', { type: 'button', class: 'btn btn-sm btn-soft', 'data-act': 'qa', text: 'Probe serentak (QA)', onclick: () => openQa(b) }));
    return box;
  }

  /* ---------------- Pengesahan sensitif ---------------- */
  function confirmSensitive({ title, batchId, body, okLabel, danger }) {
    const dlg = $('#confirmDlg'), input = $('#cInput'), ok = $('#cOk');
    $('#cTitle').textContent = title; $('#cId').textContent = batchId;
    $('#cBody').replaceChildren(...[].concat(body).map(x => typeof x === 'string' ? el('p', { text: x }) : x));
    ok.textContent = okLabel || 'Sahkan'; ok.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary'); ok.disabled = true;
    input.value = ''; input.setAttribute('autocapitalize', /@/.test(String(batchId)) ? 'none' : 'characters');
    input.oninput = () => { ok.disabled = input.value.trim().toUpperCase() !== String(batchId).toUpperCase(); };
    dlg.showModal(); input.focus();
    return new Promise(resolve => {
      const finish = v => { dlg.removeEventListener('close', onClose); resolve(v); };
      const onClose = () => finish(dlg.returnValue === 'ok' ? input.value.trim().toUpperCase() : null);
      dlg.addEventListener('close', onClose);
      $('#confirmForm').onsubmit = e => { e.preventDefault(); if (!ok.disabled) dlg.close('ok'); };
    });
  }
  function uncertain(r) {
    if (r && (r.uncertain || r.code === 'NETWORK')) {
      report('Status tindakan tidak pasti', (r.error ? r.error + ' ' : '') + 'Senarai dimuat semula; semak batch sebelum mengulang.', 'warn');
      void refresh(); return true;
    }
    return false;
  }

  async function changeStatus(b, to) {
    // 6 Dis: semak awal di pelayar supaya sebab jelas sebelum dialog pengesahan (pelayan tetap menyemak semula).
    if (to === 'OPEN' && b.registrationClosesAt && Date.now() >= gsv3ParseMyt_(String(b.registrationClosesAt))) {
      report('Tidak boleh buka semula', 'Tarikh tutup pendaftaran (' + fmtDate(b.registrationClosesAt) + ') telah berlalu. Tekan Sunting dan tetapkan tarikh pendaftaran baharu dahulu', 'bad', b.batchId);
      return;
    }
    const text = {
      OPEN: [b.status === 'DRAFT' ? 'Batch akan diterbitkan. Penjaga boleh mendaftar dalam tempoh pendaftaran.' : 'Pendaftaran akan dibuka semula.', 'Tempoh: ' + fmtRange(b.registrationOpensAt, b.registrationClosesAt)],
      CLOSED: ['Pendaftaran baharu akan ditolak serta-merta. Rekod sedia ada tidak terjejas.'],
      COMPLETED: ['Batch ditanda selesai dan menjadi baca sahaja.'],
      ARCHIVED: ['Batch diarkibkan. Tindakan ini tidak boleh diundur.']
    }[to];
    const confirm = await confirmSensitive({ title: (typeof ACTION_LABEL[to] === 'string' ? ACTION_LABEL[to] : ACTION_LABEL[to][b.status]) + '?', batchId: b.batchId,
      body: [el('p', {}, el('b', { text: b.name })), ...text], okLabel: 'Ya, teruskan', danger: to === 'CLOSED' || to === 'ARCHIVED' });
    if (!confirm) return;
    const r = await mutate('v3.batchStatus', b.batchId, to, b.version, confirm);
    if (uncertain(r)) return;
    if (!r.ok) { report('Status tidak ditukar', r.error, 'bad', b.batchId); if (r.code === 'STALE') void refresh(); return; }
    report(`${b.batchId}: status kini ${GSV3_STATUS_LABELS[r.data.status]}`, r.data.duplicate ? 'Permintaan berganda dikesan; tiada perubahan kali kedua' : 'Versi ' + r.data.version + ' · direkod dalam log audit', 'ok', b.batchId);
    void refresh();
  }
  async function removeBatch(b) {
    const confirm = await confirmSensitive({ title: 'Padam batch?', batchId: b.batchId, okLabel: 'Padam', danger: true,
      body: [el('p', {}, el('b', { text: b.name })), 'Batch tanpa rekod peserta akan dibuang daripada senarai. Batch_ID tidak akan digunakan semula dan log audit dikekalkan.'] });
    if (!confirm) return;
    const r = await mutate('v3.batchDelete', b.batchId, b.version, confirm);
    if (uncertain(r)) return;
    if (!r.ok) { report('Batch tidak dipadam', r.error, 'bad', b.batchId); void refresh(); return; }
    report(`${b.batchId} dipadam`, 'Batch_ID tidak akan digunakan semula · log audit dikekalkan', 'ok'); void refresh();
  }
  async function showAudit(b) {
    $('#aTitle').textContent = b.batchId + ' · ' + b.name;
    $('#auditList').replaceChildren(el('li', { text: 'Memuatkan…' }));
    $('#auditChain').textContent = 'Menyemak rantaian audit…'; $('#auditChain').className = 'bm-chain';
    $('#auditDlg').showModal();
    const [r, v] = await Promise.all([call('v3.audit', b.batchId), call('v3.auditVerify')]);
    if (v.ok) {
      $('#auditChain').textContent = v.data.ok ? `Rantaian audit sah · ${v.data.count} rekod · kepala ${v.data.head}` : `AMARAN: rantaian audit rosak pada rekod #${v.data.brokenAt}. ${v.data.reason}`;
      $('#auditChain').className = 'bm-chain ' + (v.data.ok ? 'ok' : 'bad');
    } else { $('#auditChain').textContent = v.error || 'Semakan rantaian gagal.'; $('#auditChain').className = 'bm-chain bad'; }
    $('#auditList').replaceChildren(...(r.ok ? (r.data.length ? r.data.map(a => el('li', {},
      el('b', { text: a.action.replace('BATCH_', '').replace('_', ' ') + ' · ' + fmtDate(a.at) }), el('span', { text: a.actorEmail + ' (' + a.actorRole + ')' }),
      el('code', { text: a.afterJson }))) : [el('li', { text: 'Tiada rekod audit.' })]) : [el('li', { text: r.error })]));
  }

  /* ---------------- Borang cipta/sunting ---------------- */
  const FORM_FIELDS = ['name', 'description', 'programmeYear', 'programmeType', 'startAt', 'endAt', 'registrationOpensAt', 'registrationClosesAt', 'quota', 'feeMyr', 'venue', 'notes'];
  let editing = null;
  function formValues() {
    const f = $('#batchForm'), v = {};
    for (const k of FORM_FIELDS) v[k] = k === 'programmeType' ? (f.querySelector('input[name="programmeType"]:checked') || {}).value : f.elements[k].value;
    return v;
  }
  function showErrors(errors, top) {
    $$('#batchForm [data-err]').forEach(p => {
      const k = p.dataset.err, msg = errors && errors[k];
      p.textContent = msg || ''; p.hidden = !msg;
      const input = $('#batchForm').elements[k];
      if (input && input.setAttribute && input.type !== 'radio') { if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
    });
    const box = $('#formErr'); box.textContent = top || ''; box.hidden = !top;
    const first = errors && FORM_FIELDS.find(k => errors[k]);
    if (first) { const i = $('#batchForm').elements[first]; (i.length ? i[0] : i).focus?.(); }
  }
  function openForm(b) {
    editing = b || null;
    const f = $('#batchForm');
    const now = new Date(Date.now() + 8 * 3600 * 1000);
    const v = b ? gsv3BatchToInput_(b) : { name: '', description: '', programmeYear: String(now.getUTCFullYear() + 1), programmeType: 'DAY_PROGRAMME', startAt: '', endAt: '', registrationOpensAt: '', registrationClosesAt: '', quota: '', feeMyr: '', venue: '', notes: '' };
    for (const k of FORM_FIELDS) {
      if (k === 'programmeType') f.querySelectorAll('input[name="programmeType"]').forEach(r => { r.checked = r.value === v.programmeType; r.disabled = !!(b && b.stats.totalRecords > 0); });
      else f.elements[k].value = v[k] === undefined || v[k] === null ? '' : String(v[k]);
    }
    $('#formKicker').textContent = b ? 'Sunting batch' : 'Batch baharu';
    $('#formTitle').textContent = b ? b.name : 'Cipta batch';
    $('#formId').hidden = !b; $('#formId').textContent = b ? 'Batch_ID ' + b.batchId + ' (kekal) · versi ' + b.version : '';
    f.querySelector('#formSubmit .btn-label').textContent = b ? 'Simpan perubahan' : 'Simpan sebagai draf';
    showErrors(null);
    descCount();
    f.dataset.requestId = rid();
    $('#formDlg').showModal();
    f.elements.name.focus();
  }
  async function submitForm(e) {
    e.preventDefault();
    const btn = $('#formSubmit');
    const v = formValues();
    const check = gsv3ValidateBatchInput_(v, { now: Date.now(), requireFuture: !editing });
    if (gsv3HasErrors_(check.errors)) { showErrors(check.errors, 'Semak semula medan yang ditanda.'); return; }
    busy(btn, true);
    let r;
    if (!editing) {
      r = await mutate('v3.batchCreate', v, $('#batchForm').dataset.requestId);
    } else {
      const orig = gsv3BatchToInput_(editing), patch = {};
      for (const k of FORM_FIELDS) if (String(v[k] ?? '') !== String(orig[k] ?? '')) patch[k] = v[k];
      if (!Object.keys(patch).length) { busy(btn, false); $('#formDlg').close(); toast('Tiada perubahan.'); return; }
      const updRid = rid();
      r = await rpcWith(updRid, 'v3.batchUpdate', editing.batchId, patch, editing.version, '');
      if (!r.ok && r.code === 'CONFIRM_REQUIRED') {
        busy(btn, false);
        const reasons = String(r.fields?._confirm || '').split(/(?<=\.)\s+/).filter(Boolean);
        const confirm = await confirmSensitive({ title: 'Sahkan perubahan sensitif', batchId: editing.batchId, okLabel: 'Simpan perubahan',
          body: [el('ul', {}, reasons.map(x => el('li', { text: x })))] });
        if (!confirm) return;
        busy(btn, true);
        r = await rpcWith(rid(), 'v3.batchUpdate', editing.batchId, patch, editing.version, confirm);
      }
    }
    busy(btn, false);
    if (uncertain(r)) { $('#formDlg').close(); return; }
    if (!r.ok) {
      showErrors(r.fields || null, r.error);
      if (r.code === 'STALE') void refresh();
      return;
    }
    $('#formDlg').close();
    if (editing) report(`${r.data.batchId} dikemas kini`, 'Versi ' + r.data.version + (r.data.changed?.length ? ' · medan: ' + r.data.changed.join(', ') : ''), 'ok', r.data.batchId);
    else report(r.data.duplicate ? `Batch ${r.data.batchId} sudah wujud` : `Batch ${r.data.batchId} dicipta sebagai draf`,
      r.data.duplicate ? 'Klik berganda dikesan; tiada batch kedua dicipta' : 'Belum diterbitkan. Tekan "Terbit & buka" apabila sedia.', 'ok', r.data.batchId);
    void refresh();
  }

  function descCount() {
    const t = $('#batchForm').elements.description, c = $('#descCount');
    if (t && c) c.textContent = t.value.length + ' / 1000';
  }

  /* ---------------- Probe serentak QA (GSV3_QA_MODE sahaja) ---------------- */
  let qaBatch = null;
  function openQa(b) {
    qaBatch = b;
    $('#qaTitle').textContent = 'Probe serentak · ' + b.batchId;
    $('#qaIntro').textContent = `Menghantar permintaan tempahan tempat SERENTAK ke Apps Script untuk "${b.name}" (kuota ${b.quota}, digunakan ${b.stats.used}). ` +
      'Hasil yang betul: tepat sebanyak tempat berbaki berjaya, selebihnya ditolak "kuota penuh", dan cap masa pelayan menunjukkan pelaksanaan bertindih yang disirikan oleh LockService.';
    $('#qaOut').replaceChildren();
    $('#qaDlg').showModal();
  }
  async function runQa() {
    const n = Math.min(Math.max(parseInt($('#qaN').value, 10) || 8, 2), 30);
    const btn = $('#qaRun'); busy(btn, true);
    const t0 = Date.now();
    const results = await Promise.all(Array.from({ length: n }, (_, i) => rpcWith(rid(), 'v3.qaReserve', qaBatch.batchId, 'qa' + hex(12) + 'n' + i)
      .then(res => ({ i, sentAt: t0, doneAt: Date.now(), res }))));
    busy(btn, false);
    const rows = results.map(x => {
      let timing = x.res.ok ? x.res.data.timing : null;
      if (!timing && x.res.fields && x.res.fields._timing) try { timing = JSON.parse(x.res.fields._timing); } catch (_) { timing = null; }
      return { i: x.i, ok: x.res.ok, code: x.res.ok ? 'RESERVED' : x.res.code, timing };
    });
    const timed = rows.filter(x => x.timing && x.timing.startedAt && x.timing.finishedAt);
    // Pertindihan: dua pelaksanaan pelayan berbeza yang selang [mula, selesai] bersilang.
    let overlaps = 0, maxParallel = 0;
    timed.forEach((a, i) => timed.forEach((b, j) => { if (i < j && a.timing.startedAt < b.timing.finishedAt && b.timing.startedAt < a.timing.finishedAt) overlaps++; }));
    timed.forEach(a => { maxParallel = Math.max(maxParallel, timed.filter(b => b.timing.startedAt <= a.timing.startedAt && a.timing.startedAt < b.timing.finishedAt).length); });
    const reserved = rows.filter(x => x.code === 'RESERVED').length, full = rows.filter(x => x.code === 'QUOTA_FULL').length;
    const other = rows.filter(x => x.code !== 'RESERVED' && x.code !== 'QUOTA_FULL');
    const expected = Math.max(0, qaBatch.quota - qaBatch.stats.used);
    const pass = reserved === Math.min(expected, n) && reserved + full === n && overlaps > 0;
    const evidence = { batchId: qaBatch.batchId, quota: qaBatch.quota, usedBefore: qaBatch.stats.used, requests: n, reserved, quotaFull: full,
      other: other.map(x => x.code), overlappingPairs: overlaps, maxParallelServerExecutions: maxParallel, verdict: pass ? 'PASS' : 'SEMAK', rows };
    window.GSV3_QA_LAST = evidence;
    $('#qaOut').replaceChildren(
      el('p', { class: 'bm-chain ' + (pass ? 'ok' : 'bad'), 'data-qa-verdict': pass ? 'PASS' : 'SEMAK', text: (pass ? 'PASS' : 'SEMAK') + ` · ${reserved} berjaya (jangkaan ${Math.min(expected, n)}), ${full} kuota penuh, ${other.length} lain · ${overlaps} pasangan pelaksanaan bertindih, maksimum ${maxParallel} serentak` }),
      el('pre', { class: 'bm-qa-json', text: JSON.stringify(evidence, null, 1) }),
      el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Salin bukti JSON', onclick: () => navigator.clipboard?.writeText(JSON.stringify(evidence)).then(() => toast('Bukti disalin.', 'ok')) }));
    void refresh();
  }

  /* ---------------- Urus akses (ADMIN) ---------------- */
  const ROLE_LABEL = { ADMIN: 'Admin', URUSETIA: 'Urusetia' };
  async function openAccess() {
    $('#accessForm').reset(); accErr('');
    $('#accessDlg').showModal();
    await loadAccess();
  }
  function accErr(msg) { const e = $('#accessForm [data-err="email"]'); e.textContent = msg || ''; e.hidden = !msg; }
  async function loadAccess() {
    const list = $('#accessList');
    list.replaceChildren(el('li', { class: 'bm-acc-empty', text: 'Memuatkan…' }));
    const r = await call('v3.grantList');
    if (!r.ok) { list.replaceChildren(el('li', { class: 'bm-acc-empty', text: r.error || 'Senarai gagal dimuatkan.' })); return; }
    const rows = [];
    for (const e of r.data.bootstrap) rows.push(el('li', { class: 'bm-acc-row', 'data-email': e },
      el('div', { class: 'bm-acc-who' }, el('b', { text: e }), el('small', { text: 'Admin utama · ditetapkan dalam Script Properties' })),
      el('span', { class: 'badge lav', text: 'Admin utama' })));
    for (const g of r.data.grants) {
      const active = g.status === 'ACTIVE';
      rows.push(el('li', { class: 'bm-acc-row' + (active ? '' : ' revoked'), 'data-grant': g.grantId, 'data-email': g.email },
        el('div', { class: 'bm-acc-who' }, el('b', { text: g.email }),
          el('small', { text: active ? 'Diberi oleh ' + (g.grantedBy || '—') + (g.grantedAt ? ' · ' + fmtDate(g.grantedAt) : '') + (g.pinned ? ' · sudah log masuk' : ' · belum log masuk')
            : 'Ditarik balik oleh ' + (g.revokedBy || '—') + (g.revokedAt ? ' · ' + fmtDate(g.revokedAt) : '') })),
        el('span', { class: 'badge ' + (active ? (g.role === 'ADMIN' ? 'ok' : 'sky') : 'mute'), text: active ? ROLE_LABEL[g.role] || g.role : 'Ditarik balik' }),
        active && g.email !== S.email ? el('button', { type: 'button', class: 'btn btn-sm btn-outline', 'data-act': 'revoke', text: 'Tarik balik', onclick: () => revokeAccess(g) }) : null));
    }
    list.replaceChildren(...(rows.length ? rows : [el('li', { class: 'bm-acc-empty', text: 'Belum ada geran akses.' })]));
  }
  async function addAccess(e) {
    e.preventDefault();
    const f = $('#accessForm'), email = f.elements.email.value.trim().toLowerCase(), role = (f.querySelector('input[name="role"]:checked') || {}).value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { accErr('Masukkan e-mel Google yang sah.'); f.elements.email.focus(); return; }
    accErr('');
    const btn = $('#accAdd'); busy(btn, true);
    const r = await rpcWith(rid(), 'v3.grantAdd', email, role);
    busy(btn, false);
    if (uncertain(r)) { void loadAccess(); return; }
    if (!r.ok) { accErr(r.fields && r.fields.email ? r.fields.email : r.error); return; }
    f.reset();
    report(`Akses ${ROLE_LABEL[r.data.role] || r.data.role} diberi kepada ${r.data.email}`, r.data.duplicate ? 'Permintaan berganda; tiada perubahan kali kedua' : 'Direkod dalam log audit · boleh log masuk sekarang', 'ok');
    void loadAccess();
  }
  async function revokeAccess(g) {
    $('#accessDlg').close();
    const confirm = await confirmSensitive({ title: 'Tarik balik akses?', batchId: g.email, okLabel: 'Tarik balik', danger: true,
      body: [el('p', {}, el('b', { text: g.email }), ' · ' + (ROLE_LABEL[g.role] || g.role)), 'Sesi akaun ini yang sedang aktif akan ditamatkan pada permintaan seterusnya.'] });
    $('#accessDlg').showModal();
    if (!confirm) { void loadAccess(); return; }
    const r = await mutate('v3.grantRevoke', g.grantId, confirm);
    if (uncertain(r)) { void loadAccess(); return; }
    if (!r.ok) { report('Akses tidak ditarik balik', r.error, 'bad'); void loadAccess(); return; }
    report(`Akses ${g.email} ditarik balik`, 'Berkuat kuasa serta-merta · direkod dalam log audit', 'ok');
    void loadAccess();
  }


  /* ---------------- Semak bayaran (ADMIN, r3) ---------------- */
  const PAY_FILTERS = [['PENDING_PAYMENT', 'Menunggu'], ['PAYMENT_REJECTED', 'Ditolak'], ['CONFIRMED', 'Disahkan'], ['CANCELLED', 'Dibatalkan'], ['ALL', 'Semua']];
  const PAY_BADGE = { PENDING_PAYMENT: 'warn', PAYMENT_REJECTED: 'bad', CONFIRMED: 'ok', CANCELLED: 'mute' };
  // 6 Dis (Burn): 'CASH DI TANGAN' = tunai kepada ustaz; bukan pendua sebenar, jadi tiada amaran rujukan sama.
  const isCashRef = ref => String(ref || '').toUpperCase().replace(/[^A-Z0-9]/g, '') === 'CASHDITANGAN';
  const REJECT_QUICK = ['Jumlah dalam slip tidak sama dengan yuran batch.', 'Slip kabur atau tidak lengkap. Sila muat naik semula dengan jelas.', 'No. rujukan transaksi tidak sepadan dengan slip.', 'Slip ini telah digunakan untuk pendaftaran lain.'];
  const P = { batch: null, filter: 'PENDING_PAYMENT', rows: [], sel: '', detail: null, slipUrl: '', keys: {} };
  const fmtDay = d => d ? new Intl.DateTimeFormat('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(String(d).slice(0, 10) + 'T00:00:00Z')) : '—';
  async function openPay(b) {
    P.batch = b; P.sel = ''; P.detail = null; P.filter = 'PENDING_PAYMENT';
    $('#payKicker').textContent = b.batchId + ' · ' + b.name;
    $('#payDetail').replaceChildren(el('p', { class: 'bm-acc-empty', text: 'Pilih satu pendaftaran di senarai untuk menyemak slip.' }));
    $('#payDlg').showModal();
    await loadPay();
    void loadOps();
  }
  async function loadPay() {
    $('#payList').replaceChildren(el('li', { class: 'bm-acc-empty', text: 'Memuatkan…' }));
    const r = await call('v3.payList', P.batch.batchId);
    if (!r.ok) { $('#payList').replaceChildren(el('li', { class: 'bm-acc-empty', text: r.error || 'Senarai gagal dimuatkan.' })); return; }
    P.rows = r.data.rows;
    const s = r.data.stats, cnt = k => k === 'ALL' ? P.rows.length : P.rows.filter(x => x.status === k).length;
    const kp = (l, v, f) => el('div', { class: 'kpi' }, el('small', { text: l }), el('strong', { text: v }), el('div', { class: 'kpi-foot', text: f }));
    $('#payKpis').replaceChildren(kp('Menunggu semakan', cnt('PENDING_PAYMENT'), 'paling lama di atas'), kp('Disahkan', cnt('CONFIRMED'), 'No. Resit dikeluarkan'),
      kp('Ditolak', cnt('PAYMENT_REJECTED'), 'menunggu slip baharu (48 jam)'), kp('Tempat berbaki', Math.max(0, r.data.batch.quota - s.used), 'kuota ' + r.data.batch.quota));
    $('#payFilters').replaceChildren(...PAY_FILTERS.map(([k, label]) => el('button', { type: 'button', class: 'chip', role: 'radio', 'aria-checked': String(P.filter === k), 'data-pf': k,
      onclick: () => { P.filter = k; renderPayList(); $$('#payFilters .chip').forEach(c => c.setAttribute('aria-checked', String(c.dataset.pf === k))); } }, label, el('span', { class: 'n', text: cnt(k) }))));
    renderPayList();
  }
  function renderPayList() {
    const rows = P.rows.filter(x => P.filter === 'ALL' || x.status === P.filter);
    $('#payList').replaceChildren(...(rows.length ? rows.map(x => {
      const dup = x.current && !isCashRef(x.current.reference) && x.current.duplicateRefs.length;
      return el('li', {}, el('button', { type: 'button', class: 'pay-row' + (P.sel === x.registrationId ? ' sel' : ''), 'data-reg': x.registrationNo, 'aria-current': P.sel === x.registrationId ? 'true' : null,
        onclick: () => showPayDetail(x.registrationId) },
        el('span', { class: 'pay-row-top' }, el('b', { class: 'mono', text: x.registrationNo }), el('span', { class: 'badge ' + (PAY_BADGE[x.status] || ''), text: x.statusLabel })),
        el('span', { class: 'pay-row-name', text: x.childName }),
        el('small', { text: (x.current ? x.current.reference + ' · ' + fmtDay(x.current.paidOn) : 'tiada slip') + (x.attempts > 1 ? ' · cubaan ' + x.attempts : '') }),
        dup ? el('span', { class: 'pay-dup', text: '⚠ No. rujukan sama dengan ' + x.current.duplicateRefs.map(d => d.registrationNo).join(', ') }) : null));
    }) : [el('li', { class: 'bm-acc-empty', text: 'Tiada rekod dalam penapis ini.' })]));
  }
  async function showPayDetail(id) {
    P.sel = id; renderPayList();
    if (P.slipUrl) { URL.revokeObjectURL(P.slipUrl); P.slipUrl = ''; }
    const box = $('#payDetail');
    box.replaceChildren(el('p', { class: 'bm-acc-empty', text: 'Memuatkan butiran…' }));
    const r = await call('v3.payDetail', id);
    if (!r.ok) { box.replaceChildren(el('p', { class: 'bm-msg bad', text: r.error })); return; }
    const d = P.detail = r.data, cur = d.current;
    const yes = v => v === 'YA' ? 'Ya' : v === 'TIDAK' ? 'Tidak' : '—';
    const dl = rows => el('dl', { class: 'bm-meta' }, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v || '—' })]));
    const feeOk = cur && cur.amountSen === d.feeSen;
    const nodes = [
      el('div', { class: 'pay-d-head' }, el('div', {}, el('span', { class: 'bm-id', text: d.registrationNo }), el('h3', { text: d.childName })), el('span', { class: 'badge ' + (PAY_BADGE[d.status] || ''), text: d.statusLabel })),
      d.receiptNo ? el('p', { class: 'pay-receipt' }, 'No. Resit ', el('b', { class: 'mono', text: d.receiptNo })) : null,
      cur && !isCashRef(cur.reference) && cur.duplicateRefs.length ? el('p', { class: 'pay-dup big', role: 'alert', text: '⚠ Amaran: No. rujukan "' + cur.reference + '" juga digunakan oleh ' + cur.duplicateRefs.map(x => x.registrationNo).join(', ') + '. Semak slip dengan teliti sebelum mengesahkan.' }) : null,
      el('h4', {}, el('span', { class: 'bm-step-n', text: '2' }), 'Slip bayaran' + (cur ? ' · cubaan ' + cur.attemptNo : '')),
      el('div', { class: 'pay-slip', id: 'paySlip' }, cur && cur.method === 'CASH' ? el('p', { class: 'help', text: 'Bayaran TUNAI di kaunter (tiada slip). Pastikan wang diterima sebelum mengesahkan.' })
        : cur ? el('button', { type: 'button', class: 'btn btn-outline btn-sm', 'data-act': 'slip', text: 'Papar slip', onclick: () => viewSlip(cur.paymentId) }) : el('p', { class: 'help', text: 'Tiada slip.' })),
      d.assistedBy ? el('p', { class: 'help', text: 'Didaftarkan dengan bantuan urusetia: ' + d.assistedBy }) : null,
      el('h4', {}, el('span', { class: 'bm-step-n', text: '3' }), 'Semak bayaran'),
      cur ? dl([['Yuran batch', gsv3FormatSen_(d.feeSen)], ['Jumlah direkod', gsv3FormatSen_(cur.amountSen) + (feeOk ? ' ✓' : ' ≠ yuran')], ['Pemegang akaun', cur.payerName], ['Tarikh bayaran', fmtDay(cur.paidOn)], ['No. rujukan', cur.reference], ['Dihantar', fmtDate(cur.createdAt)]]) : null,
      el('details', { class: 'pay-more' }, el('summary', { text: 'Butiran peserta, kesihatan & kecemasan' }),
        dl([['Penjaga', d.guardian.fullName + ' (' + (d.guardian.relationship || '') + ')'], ['WhatsApp', d.guardian.phone], ['E-mel', d.guardian.email],
          ['Anak', d.child.fullName + ' · ' + (d.child.gender === 'L' ? 'Lelaki' : 'Perempuan') + ' · ' + d.child.ageAtProgramme + ' tahun'], ['Sekolah', d.child.school],
          ['Alahan', yes(d.health.allergyHas) + (d.health.allergyDetails ? ': ' + d.health.allergyDetails : '')], ['Kesihatan', yes(d.health.healthHas) + (d.health.healthDetails ? ': ' + d.health.healthDetails : '')],
          ['Kecemasan', d.emergency.fullName + ' (' + d.emergency.relationship + ') ' + d.emergency.phone], ['Kebenaran', (d.consent.participation ? 'Penyertaan ✓' : 'Penyertaan ✗') + ' · Media: ' + yes(d.consent.media)]])),
      d.history.length > 1 ? el('details', { class: 'pay-more' }, el('summary', { text: 'Sejarah slip (' + d.history.length + ')' }),
        el('ol', { class: 'pay-hist' }, d.history.map(h => el('li', {}, '#' + h.attemptNo + ' · ' + h.reference + ' · ' + (h.status === 'REJECTED' ? 'ditolak: ' + h.rejectReason : h.status === 'VERIFIED' ? 'disahkan ' + h.receiptNo : 'menunggu'),
          ' ', el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Papar', onclick: () => viewSlip(h.paymentId) }))))) : null];
    if (d.status === 'PENDING_PAYMENT' && cur && cur.status === 'PENDING') {
      nodes.push(el('h4', {}, el('span', { class: 'bm-step-n', text: '4' }), 'Keputusan'),
        el('div', { class: 'pay-actions' },
          el('button', { type: 'button', class: 'btn btn-danger btn-3d', 'data-act': 'reject', text: 'Tolak slip', onclick: () => openReject(d) }),
          el('button', { type: 'button', class: 'btn btn-primary btn-3d', 'data-act': 'approve', text: 'Sahkan bayaran', onclick: e => approvePay(d, e.currentTarget) })));
    } else if (d.status === 'PAYMENT_REJECTED') {
      nodes.push(el('p', { class: 'help', text: 'Ditolak: ' + d.rejectReason + ' · Tarikh akhir slip baharu ' + fmtDate(d.rejectDeadline) + '.' }));
    }
    // r4: dokumen PDF + sijil (bayaran disahkan + hadir >= 1 hari; pengecualian bersebab).
    if (d.status !== 'CANCELLED') {
      const docBtn = (kind, label) => el('button', { type: 'button', class: 'btn btn-outline btn-sm', 'data-doc': kind, text: label, onclick: e => downloadDoc(d.registrationId, kind, e.currentTarget) });
      nodes.push(el('h4', {}, el('span', { class: 'bm-step-n', text: d.status === 'CONFIRMED' ? '4' : '5' }), 'Dokumen & sijil'),
        el('div', { class: 'pay-actions' }, docBtn('DAFTAR', 'Slip daftar (PDF)'), d.receiptNo ? docBtn('RESIT', 'Resit (PDF)') : null,
          d.certificateNo ? docBtn('SIJIL', 'Sijil ' + d.certificateNo + ' (PDF)') : null,
          !d.certificateNo && d.status === 'CONFIRMED' && S.role === 'ADMIN'
            ? el('button', { type: 'button', class: 'btn btn-primary btn-sm btn-3d', 'data-act': 'cert', text: d.attendanceDays ? 'Keluarkan sijil' : 'Beri sijil (pengecualian)', onclick: e => issueCert(d, e.currentTarget) }) : null),
        d.status === 'CONFIRMED' && !d.certificateNo ? el('p', { class: 'help', text: 'Kehadiran direkod: ' + (d.attendanceDays || 0) + ' hari. Sijil memerlukan sekurang-kurangnya 1 hari; tanpa kehadiran, nyatakan sebab pengecualian.' }) : null);
    }
    box.replaceChildren(...nodes.filter(Boolean));
    box.focus({ preventScroll: true });
    box.scrollIntoView?.({ block: 'nearest' });
  }
  /** r4: simpan PDF base64 sebagai fail (blob: URL setempat, dibatalkan selepas klik). */
  /* 6 Dis: PDF dimuat turun DAN pautan "Buka" dipapar di sebelah butang; ralat dipapar di situ juga (toast tersorok di belakang dialog). */
  function docNote(btn, msg, url, fname) {
    const box = btn.parentNode; let n = box.nextElementSibling;
    if (!n || !n.classList.contains('doc-note')) { n = el('p', { class: 'doc-note', role: 'status' }); box.after(n); }
    n.classList.toggle('bad', !url);
    n.replaceChildren(document.createTextNode(msg));
    if (url) n.append(el('a', { href: url, target: '_blank', rel: 'noopener', text: 'Buka ' + fname }));
  }
  function savePdf(base64, name, btn) {
    const bin = atob(String(base64 || '')), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const fname = /^[A-Za-z0-9-]{3,40}\.pdf$/.test(String(name)) ? name : 'dokumen.pdf';
    const a = document.createElement('a'); a.href = url; a.download = fname; a.hidden = true;
    ((btn && btn.closest('dialog')) || document.body).appendChild(a); a.click(); a.remove();
    if (btn) docNote(btn, 'PDF sedia dan dimuat turun. ', url, fname);
    setTimeout(() => URL.revokeObjectURL(url), 600000);
  }
  async function downloadDoc(registrationId, kind, btn) {
    if (btn.disabled) return;
    const old = btn.textContent; btn.disabled = true; btn.textContent = 'Menjana PDF…';
    try {
      const r = await call('v3.docPdf', registrationId, kind);
      if (!r.ok) { docNote(btn, 'Gagal: ' + (r.error || 'Dokumen gagal dijana.') + (r.code ? ' (' + r.code + ')' : '')); return; }
      savePdf(r.data.base64, r.data.fileName, btn);
    } finally { btn.disabled = false; btn.textContent = old; }
  }
  /* ---------------- r5: Templat dokumen lama GS26 (ADMIN) ---------------- */
  const TPL_LABEL = { DAFTAR: 'Slip daftar', RESIT: 'Resit', SIJIL: 'Sijil (eCert)' };
  /** PNG/JPG -> JPEG (kualiti 0.92, sisi panjang maks 3000 px) dalam pelayar; latar putih untuk lutsinar. */
  async function toJpegB64(file) {
    if (!file) throw new Error('Pilih fail dahulu.');
    if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error('Fail mesti PNG atau JPG.');
    if (file.size > 15 * 1024 * 1024) throw new Error('Fail melebihi 15 MB.');
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.92));
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Fail tidak dapat dibaca.')); r.readAsDataURL(blob); });
    return String(url).split(',')[1];
  }
  function tplRow(kind, meta) {
    const input = el('input', { type: 'file', accept: 'image/png,image/jpeg', class: 'input', 'aria-label': 'Fail latar ' + TPL_LABEL[kind] });
    const status = el('span', { class: 'badge ' + (meta ? 'ok' : 'mute'), text: meta ? 'Tersimpan ' + meta.w + '×' + meta.h : 'Belum ada (guna reka letak ringkas)' });
    const save = el('button', { type: 'button', class: 'btn btn-primary btn-sm', text: 'Simpan', onclick: async e => {
      const btn = e.currentTarget; if (btn.disabled) return;
      let b64; try { b64 = await toJpegB64(input.files[0]); } catch (x) { docNote(btn, 'Gagal: ' + x.message); return; }
      const r = await mutate('v3.docAssetSet', kind, b64);
      if (!r.ok) { docNote(btn, 'Gagal: ' + (r.error || 'Templat tidak disimpan.')); return; }
      docNote(btn, 'Disimpan. Tekan Pratonton untuk semak.'); status.className = 'badge ok'; status.textContent = 'Tersimpan ' + r.data.meta.w + '×' + r.data.meta.h;
    } });
    const prev = el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Pratonton', onclick: async e => {
      const btn = e.currentTarget; if (btn.disabled) return;
      const old = btn.textContent; btn.disabled = true; btn.textContent = 'Menjana PDF…';
      try {
        const r = await call('v3.docPreview', kind);
        if (!r.ok) { docNote(btn, 'Gagal: ' + (r.error || 'Pratonton gagal.')); return; }
        savePdf(r.data.base64, r.data.fileName, btn);
      } finally { btn.disabled = false; btn.textContent = old; }
    } });
    return el('div', { class: 'tpl-row' }, el('div', { class: 'tpl-head' }, el('b', { text: TPL_LABEL[kind] }), status), input, el('div', { class: 'tpl-btns' }, save, prev));
  }
  async function openTemplates() {
    const box = $('#tplRows'); box.replaceChildren(el('p', { class: 'help', text: 'Memuatkan…' }));
    $('#tplDlg').showModal();
    const r = await call('v3.docAssetStatus');
    if (!r.ok) { box.replaceChildren(el('p', { class: 'doc-note bad', text: r.code === 'VALIDATION' ? 'Backend V3 belum dikemas kini untuk templat (deploy GAS r5).' : (r.error || 'Status templat tidak dapat dibaca.') })); return; }
    box.replaceChildren(...['SIJIL', 'DAFTAR', 'RESIT'].map(k => tplRow(k, r.data[k])));
  }
  /* ---------------- r6: Kehadiran (kaunter) + sijil pukal ---------------- */
  const AT = { batch: null, data: null, day: 0, q: '' };
  async function openAttend(b) {
    AT.batch = b; AT.data = null; AT.q = ''; $('#attQ').value = '';
    $('#attKicker').textContent = b.batchId + ' · ' + b.name;
    $('#attCert').hidden = S.role !== 'ADMIN'; $('#attCertOut').hidden = true; $('#attCertWord').value = '';
    $('#attRows').replaceChildren(el('p', { class: 'help', text: 'Memuatkan…' }));
    $('#attDlg').showModal();
    await attLoad();
  }
  async function attLoad() {
    const r = await call('v3.attendList', AT.batch.batchId);
    if (!r.ok) { $('#attRows').replaceChildren(el('p', { class: 'doc-note bad', text: r.code === 'VALIDATION' ? 'Backend V3 belum dikemas kini untuk kehadiran (deploy GAS r6).' : (r.error || 'Senarai tidak dapat dibaca.') })); return; }
    AT.data = r.data;
    const today = r.data.days.find(d => d.isToday);
    if (!AT.day || !r.data.days.some(d => d.dayNo === AT.day)) AT.day = today ? today.dayNo : (r.data.days[0] ? r.data.days[0].dayNo : 0);
    attRender();
  }
  function attRender() {
    const d = AT.data; if (!d) return;
    $('#attMailOff').hidden = !!d.canMail; $('#attMailBtn').disabled = !d.canMail; $('#attMailWord').disabled = !d.canMail;
    const tabs = $('#attDays');
    tabs.replaceChildren(...d.days.map(x => el('button', { type: 'button', class: 'att-day' + (x.dayNo === AT.day ? ' on' : ''), 'aria-pressed': x.dayNo === AT.day ? 'true' : 'false',
      onclick: () => { AT.day = x.dayNo; attRender(); } }, el('b', { text: 'Hari ' + x.dayNo + (x.isToday ? ' (hari ini)' : '') }), el('small', { text: x.date + ' · ' + x.count + ' hadir' }))));
    const day = d.days.find(x => x.dayNo === AT.day);
    const canMark = day && (day.isToday || (d.canBackfill && day.date < d.today));
    $('#attHint').textContent = !day ? 'Batch ini tiada tarikh program.' : canMark ? 'Tekan Hadir untuk rekod peserta yang datang ke kaunter.' :
      day.date > d.today ? 'Hari ini belum tiba. Kehadiran boleh direkod pada hari program sahaja.' : 'Urusetia hanya boleh merekod kehadiran hari ini. Admin boleh rekod hari lepas.';
    const q = AT.q.trim().toLowerCase();
    const rows = d.rows.filter(r => !q || r.registrationNo.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
    if (!rows.length) { $('#attRows').replaceChildren(el('p', { class: 'help', text: d.rows.length ? 'Tiada padanan.' : 'Belum ada pendaftaran.' })); return; }
    $('#attRows').replaceChildren(...rows.map(r => {
      const p = r.present[AT.day];
      const right = p ? el('span', { class: 'att-ok', text: '✓ Hadir ' + String(p.at || '').slice(11, 16) + (p.method === 'SELF' ? ' (kendiri)' : '') })
        : canMark ? el('button', { type: 'button', class: 'btn btn-sm btn-primary', text: 'Hadir', onclick: async ev => {
          const btn = ev.currentTarget;
          const res = await mutate('v3.attendMark', r.registrationId, AT.day);
          if (!res.ok) { toast(res.error || 'Gagal merekod kehadiran.', 'bad'); return; }
          toast((res.data.already ? 'Sudah direkod: ' : 'Hadir: ') + res.data.name);
          r.present[AT.day] = { at: res.data.checkedInAt, method: res.data.method };
          const dd = d.days.find(x => x.dayNo === AT.day); if (dd && !res.data.already) dd.count++;
          btn.disabled = true; attRender();
        } }) : el('span', { class: 'att-no', text: 'Tidak hadir' });
      return el('div', { class: 'att-row' }, el('div', { class: 'att-who' }, el('b', { text: r.name }),
        el('small', { text: r.registrationNo + ' · ' + r.statusLabel + (r.certificateNo ? ' · Sijil ' + r.certificateNo : '') + (r.certMailedAt ? ' · e-mel dihantar' : '') })), right);
    }));
  }
  async function attCertBulk() {
    const word = $('#attCertWord').value.trim().toUpperCase();
    const out = $('#attCertOut');
    if (word !== 'TERBIT') { out.hidden = false; out.className = 'doc-note bad'; out.textContent = 'Taip TERBIT untuk mengesahkan.'; return; }
    const r = await mutate('v3.certBulk', AT.batch.batchId, word);
    out.hidden = false;
    if (!r.ok) { out.className = 'doc-note bad'; out.textContent = r.error || 'Gagal menerbitkan sijil.'; return; }
    const x = r.data;
    out.className = 'doc-note';
    out.textContent = x.issued + ' sijil diterbitkan' + (x.issued ? ' (' + x.list[0].certificateNo + (x.issued > 1 ? ' – ' + x.list[x.issued - 1].certificateNo : '') + ')' : '') +
      '. Sudah ada: ' + x.already + '. Tiada kehadiran: ' + x.noAttendance + '. Bayaran belum disahkan: ' + x.unpaid + '. Ibu bapa boleh muat turun di Rekod Anak Saya.';
    $('#attCertWord').value = '';
    await attLoad();
  }
  async function attCertMail() {
    const word = $('#attMailWord').value.trim().toUpperCase();
    const out = $('#attMailOut');
    out.hidden = false;
    if (word !== 'HANTAR') { out.className = 'doc-note bad'; out.textContent = 'Taip HANTAR untuk mengesahkan.'; return; }
    const r = await mutate('v3.certMail', AT.batch.batchId, word);
    if (!r.ok) { out.className = 'doc-note bad'; out.textContent = r.error || 'Gagal menghantar.'; return; }
    const x = r.data;
    out.className = x.failed.length ? 'doc-note bad' : 'doc-note';
    out.textContent = x.sent + ' e-mel sijil dihantar. Sudah dihantar sebelum ini: ' + x.already + '. Tiada e-mel: ' + x.noEmail + '.' +
      (x.remaining ? ' Baki ' + x.remaining + ': tekan Hantar sekali lagi.' : '') +
      (x.failed.length ? ' Gagal: ' + x.failed.map(f => f.registrationNo + ' (' + f.error + ')').join(', ') + '.' : '');
    $('#attMailWord').value = '';
    await attLoad();
  }
  /* ---------------- r4: Bantu daftar (urusetia) ---------------- */
  const AS = { batch: null, key: '', slip: null };
  function asPayload() {
    const v = id => $('#' + id).value.trim();
    const cash = $('#assistForm').querySelector('input[name="asPay"]:checked').value === 'CASH';
    const p = { batchId: AS.batch.batchId,
      guardian: { email: v('asEmail'), fullName: v('asGName'), relationship: v('asGRel'), phone: v('asGPhone') },
      child: { fullName: v('asCName'), gender: v('asCGender'), birthDate: v('asCBirth'), school: v('asCSchool') },
      health: { allergyHas: v('asAllergy'), allergyDetails: v('asAllergyD'), healthHas: v('asHealth'), healthDetails: v('asHealthD') },
      emergency: { fullName: v('asEName'), relationship: v('asERel'), phone: v('asEPhone') },
      consent: { participation: $('#asConsent').checked, media: v('asMedia') },
      payment: cash ? { method: 'CASH', payerName: v('asCashPayer') || v('asGName') } : { method: 'SLIP', payerName: v('asPayer'), paidOn: v('asPaidOn'), reference: v('asRef') } };
    if (!cash && AS.slip) p.slip = AS.slip;
    return p;
  }
  const AS_FIELD = { 'guardian.email': 'asEmail', 'guardian.fullName': 'asGName', 'guardian.relationship': 'asGRel', 'guardian.phone': 'asGPhone',
    'child.fullName': 'asCName', 'child.gender': 'asCGender', 'child.birthDate': 'asCBirth', 'child.school': 'asCSchool',
    'health.allergyDetails': 'asAllergyD', 'health.healthDetails': 'asHealthD', 'emergency.fullName': 'asEName', 'emergency.relationship': 'asERel',
    'emergency.phone': 'asEPhone', 'consent.participation': 'asConsent', 'consent.media': 'asMedia', 'payment.payerName': 'asPayer',
    'payment.paidOn': 'asPaidOn', 'payment.reference': 'asRef', slip: 'asSlip' };
  function openAssist(b) {
    AS.batch = b; AS.key = ''; AS.slip = null;
    const f = $('#assistForm'); f.reset();
    $$('#assistForm .err').forEach(e => { e.hidden = true; });
    $('#asResult').hidden = true; $('#asSlipBox').hidden = false; $('#asCashBox').hidden = true;
    $('#asKicker').textContent = b.batchId + ' · ' + b.name + ' · ' + gsv3FormatSen_(b.feeSen);
    $('#asOk').disabled = false;
    $('#assistDlg').showModal(); $('#asEmail').focus();
  }
  async function readSlip(file) {
    if (!file) return null;
    if (file.size > 5 * 1024 * 1024) throw new Error('Saiz slip melebihi 5 MB.');
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Fail tidak dapat dibaca.')); r.readAsDataURL(file); });
    const m = /^data:([^;]+);base64,(.*)$/.exec(String(url));
    if (!m) throw new Error('Fail tidak dapat dibaca.');
    return { mime: m[1], base64: m[2], name: 'slip' };
  }
  async function submitAssist(e) {
    e.preventDefault();
    if (S.busy || !AS.batch) return;
    const f = $('#assistForm'), res = $('#asResult');
    $$('#assistForm .err').forEach(x => { x.hidden = true; });
    if (!$('#asConsent').checked) { const er = f.querySelector('[data-err="asConsent"]'); er.textContent = 'Kebenaran penyertaan wajib.'; er.hidden = false; return; }
    try { AS.slip = await readSlip($('#asSlip').files[0]); } catch (x) { const er = f.querySelector('[data-err="asSlip"]'); er.textContent = x.message; er.hidden = false; return; }
    const body = asPayload();
    if (!AS.key) AS.key = 'assist-' + crypto.getRandomValues(new Uint32Array(4)).join('').slice(0, 24);
    S.busy = true; busy($('#asOk'), true);
    const r = await rpcWith(AS.key, 'v3.assistSubmit', body, AS.key);
    S.busy = false; busy($('#asOk'), false);
    if (r.uncertain || r.code === 'NETWORK') { res.className = 'bm-msg warn'; res.textContent = 'Status tidak pasti. Tekan Hantar sekali lagi (selamat, tiada pendua).'; res.hidden = false; return; }
    if (!r.ok) {
      Object.entries(r.fields || {}).forEach(([k, msg]) => { const id = AS_FIELD[k]; const er = id && f.querySelector('[data-err="' + id + '"]'); if (er) { er.textContent = msg; er.hidden = false; } });
      res.className = 'bm-msg bad'; res.textContent = r.error; res.hidden = false;
      if (r.code !== 'VALIDATION') AS.key = '';
      return;
    }
    res.className = 'bm-msg ok';
    res.textContent = 'Berjaya. No. Daftar ' + r.data.registrationNo + ' untuk ' + r.data.parentEmail + (r.data.paymentMethod === 'CASH' ? ' (tunai, menunggu pengesahan admin).' : ' (slip, menunggu semakan admin).');
    res.hidden = false; $('#asOk').disabled = true; AS.key = '';
    report('Didaftarkan · ' + r.data.registrationNo, 'Dibantu oleh ' + S.email, 'ok');
    void refresh();
  }
  async function doIssueCert(d, reason, btn, errEl) {
    if (S.busy) return false;
    S.busy = true; busy(btn, true);
    try {
      const r = await mutate('v3.certIssue', d.registrationId, reason);
      if (!r.ok) { if (errEl) { errEl.textContent = r.error; errEl.hidden = false; } else toast(r.error || 'Sijil gagal dikeluarkan.', 'bad'); return false; }
      report('Sijil ' + r.data.certificateNo + ' dikeluarkan', r.data.exception ? 'Pengecualian direkod dalam audit' : 'Bayaran disahkan + kehadiran direkod', 'ok');
      await showPayDetail(d.registrationId);
      return true;
    } finally { S.busy = false; busy(btn, false); }
  }
  function issueCert(d, btn) {
    if (d.attendanceDays) return void doIssueCert(d, '', btn, null);
    const f = $('#certForm'), t = $('#certReason'), err = f.querySelector('[data-err="reason"]');
    t.value = ''; err.hidden = true;
    $('#certKicker').textContent = d.registrationNo + ' · ' + d.childName;
    f.onsubmit = async e => {
      e.preventDefault();
      const why = t.value.trim();
      if (why.length < 5) { err.textContent = 'Nyatakan sebab sekurang-kurangnya 5 aksara.'; err.hidden = false; t.focus(); return; }
      if (await doIssueCert(d, why, $('#certOk'), err)) $('#certDlg').close();
    };
    $('#certDlg').showModal(); t.focus();
  }
  /** Slip dibaca melalui skrip (sesi ADMIN). Dipaparkan sebagai blob: URL setempat; tiada URL Drive/ID fail. */
  async function viewSlip(paymentId) {
    const box = $('#paySlip');
    box.replaceChildren(el('p', { class: 'help', text: 'Memuatkan slip…' }));
    const r = await call('v3.slipView', paymentId);
    if (!r.ok) { box.replaceChildren(el('p', { class: 'bm-msg bad', text: r.error })); return; }
    if (P.slipUrl) URL.revokeObjectURL(P.slipUrl);
    const bytes = Uint8Array.from(atob(r.data.base64), c => c.charCodeAt(0));
    P.slipUrl = URL.createObjectURL(new Blob([bytes], { type: r.data.mime }));
    box.replaceChildren(r.data.mime === 'application/pdf'
      ? el('iframe', { src: P.slipUrl, title: 'Slip bayaran (PDF) cubaan ' + r.data.attemptNo })
      : el('img', { src: P.slipUrl, alt: 'Slip bayaran cubaan ' + r.data.attemptNo }),
    el('a', { class: 'btn btn-outline btn-sm', href: P.slipUrl, target: '_blank', rel: 'noopener', text: 'Buka saiz penuh' }));
  }
  function payKey(kind, d) { const k = kind + '|' + d.current.paymentId; return P.keys[k] || (P.keys[k] = kind.slice(0, 3) + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')); }
  async function approvePay(d, btn) {
    if (S.busy) return;
    S.busy = true; busy(btn, true);
    const r = await rpcWith(payKey('approve', d), 'v3.payApprove', d.registrationId, d.current.paymentId);
    S.busy = false; busy(btn, false);
    if (r.uncertain || r.code === 'NETWORK') { report('Status pengesahan tidak pasti', 'Tekan Sahkan sekali lagi: selamat, tiada No. Resit berganda.', 'warn'); return; }
    if (!r.ok) { report('Bayaran tidak disahkan', r.error, 'bad'); await loadPay(); return showPayDetail(d.registrationId); }
    report('Bayaran disahkan · ' + r.data.receiptNo, d.registrationNo + (r.data.duplicate ? ' · sudah disahkan sebelum ini' : ' · direkod dalam log audit'), 'ok');
    await loadPay(); await showPayDetail(d.registrationId); void refresh();
  }
  function openReject(d) {
    const f = $('#rejectForm'), t = $('#rejReason');
    t.value = ''; $('#rejCount').textContent = '0'; f.querySelector('[data-err="reason"]').hidden = true;
    $('#rejKicker').textContent = d.registrationNo + ' · ' + d.childName;
    $('#rejQuick').replaceChildren(...REJECT_QUICK.map(q => el('button', { type: 'button', class: 'chip', text: q, onclick: () => { t.value = q; $('#rejCount').textContent = q.length; t.focus(); } })));
    f.onsubmit = async e => {
      e.preventDefault();
      if (S.busy) return;
      const why = t.value.trim(), err = f.querySelector('[data-err="reason"]');
      if (why.length < 5) { err.textContent = 'Nyatakan sebab sekurang-kurangnya 5 aksara.'; err.hidden = false; t.focus(); return; }
      S.busy = true; busy($('#rejOk'), true);
      const r = await rpcWith(payKey('reject', d), 'v3.payReject', d.registrationId, d.current.paymentId, why);
      S.busy = false; busy($('#rejOk'), false);
      if (r.uncertain || r.code === 'NETWORK') { err.textContent = 'Status tidak pasti. Tekan Tolak slip sekali lagi (selamat).'; err.hidden = false; return; }
      if (!r.ok) { err.textContent = (r.fields && r.fields.reason) || r.error; err.hidden = false; return; }
      $('#rejectDlg').close();
      report('Slip ditolak · ' + d.registrationNo, 'Ibu bapa melihat sebab ini dan boleh menghantar slip baharu dalam 48 jam', 'warn');
      await loadPay(); await showPayDetail(d.registrationId); void refresh();
    };
    t.oninput = () => { $('#rejCount').textContent = t.value.length; };
    $('#rejectDlg').showModal(); t.focus();
  }
  async function loadOps() {
    const list = $('#opsList');
    const r = await call('v3.opsList');
    if (!r.ok) { list.replaceChildren(el('li', { class: 'bm-acc-empty', text: r.error })); return; }
    const mine = r.data.filter(o => !o.batchId || o.batchId === P.batch.batchId);
    $('#payOps').hidden = false;
    $('#payOps summary').textContent = 'Pemulihan operasi tergantung (' + mine.length + ')';
    list.replaceChildren(...(mine.length ? mine.map(o => el('li', { class: 'bm-acc-row', 'data-op': o.opId },
      el('div', { class: 'bm-acc-who' }, el('b', { class: 'mono', text: o.opId }), el('small', { text: o.kind + ' · peringkat ' + o.stage + (o.slipStored ? ' · slip tersimpan' : '') + ' · kemas kini ' + fmtDate(o.updatedAt) })),
      el('button', { type: 'button', class: 'btn btn-sm btn-outline', 'data-act': 'abandon', text: 'Tamatkan', onclick: () => abandonOp(o) }))) : [el('li', { class: 'bm-acc-empty', text: 'Tiada operasi tergantung.' })]));
  }
  async function abandonOp(o) {
    $('#payDlg').close();
    const c = await confirmSensitive({ title: 'Tamatkan operasi tergantung?', batchId: o.opId, okLabel: 'Tamatkan', danger: true,
      body: ['Tempahan tempat bagi operasi ini dilepaskan. Fail slip (jika ada) kekal dalam Drive untuk audit. Ibu bapa perlu menghantar semula.'] });
    $('#payDlg').showModal();
    if (!c) return;
    const r = await mutate('v3.opsAbandon', o.opId, o.opId);
    if (!r.ok) report('Operasi tidak ditamatkan', r.error, 'bad'); else report('Operasi ditamatkan', o.opId, 'ok');
    void loadOps(); void loadPay();
  }


  /* ---------------- r3.1: Suis Buka/Tutup pendaftaran ibu bapa (ADMIN) ---------------- */
  const PORTAL = { status: null };
  /** r4: tulis semula tab DAFTAR V3 (AJK) sekarang. ADMIN sahaja; tidak bergantung pada suis portal. */
  async function syncDaftar() {
    const btn = $('#daftarSyncBtn'); if (S.busy || btn.disabled) return;
    S.busy = true; btn.disabled = true; const old = btn.textContent; btn.textContent = 'Menulis…';
    try {
      const r = await mutate('v3.daftarSync');
      if (!r.ok) toast(r.code === 'VALIDATION' ? 'Backend V3 belum dikemas kini untuk tab DAFTAR V3.' : (r.error || 'Tab DAFTAR V3 gagal dikemas kini.'), 'bad');
      else toast('Tab DAFTAR V3 dikemas kini: ' + r.data.rows + ' rekod.', 'ok');
    } finally { S.busy = false; btn.disabled = false; btn.textContent = old; }
  }
  async function loadPortal() {
    const badge = $('#portalBadge'), note = $('#portalNote'), btn = $('#portalBtn');
    $('#daftarSyncBtn').hidden = S.role !== 'ADMIN';
    $('#tplBtn').hidden = S.role !== 'ADMIN';
    const r = await rpc('v3.portalStatus');
    btn.hidden = true;
    if (!r.ok) {
      PORTAL.status = null;
      badge.className = 'badge mute'; badge.textContent = 'Belum tersedia';
      note.textContent = r.code === 'VALIDATION' ? 'Backend V3 belum dikemas kini untuk suis ini.' : (r.error || 'Status tidak dapat dibaca.');
      return;
    }
    const s = PORTAL.status = r.data;
    if (!s.allowed) {
      badge.className = 'badge mute'; badge.textContent = 'Dikunci';
      note.textContent = 'Portal ibu bapa masih dikunci untuk persekitaran ini (menunggu ujian Google sebenar dan kelulusan pemilik).';
      return;
    }
    badge.className = 'badge ' + (s.open ? 'ok' : 'warn'); badge.textContent = s.open ? 'DIBUKA' : 'DITUTUP';
    note.textContent = (s.open ? 'Ibu bapa boleh mendaftar untuk batch yang berstatus Dibuka.' : 'Ibu bapa hanya boleh melihat rekod; tiada pendaftaran baharu.')
      + (s.qaOnly ? ' Mod QA: batch [QA] sahaja.' : '') + (s.changedAt ? ' Dikemas kini ' + fmtDate(s.changedAt) + '.' : '');
    btn.hidden = false;
    btn.className = 'btn btn-3d ' + (s.open ? 'btn-danger' : 'btn-primary');
    btn.textContent = s.open ? 'Tutup pendaftaran' : 'Buka pendaftaran';
  }
  async function togglePortal() {
    const s = PORTAL.status; if (!s || !s.allowed || S.busy) return;
    const open = !s.open, word = open ? 'BUKA' : 'TUTUP';
    const confirm = await confirmSensitive({ title: open ? 'Buka pendaftaran ibu bapa?' : 'Tutup pendaftaran ibu bapa?', batchId: word, okLabel: open ? 'Buka pendaftaran' : 'Tutup pendaftaran', danger: !open,
      body: [open ? 'Ibu bapa boleh log masuk dengan Google dan mendaftar untuk batch yang berstatus Dibuka (kuota setiap batch kekal terpakai).'
        : 'Pendaftaran baharu dihentikan serta-merta. Rekod sedia ada, muat naik semula slip yang ditolak dan Semak bayaran kekal berfungsi.'] });
    if (!confirm) return;
    S.busy = true; busy($('#portalBtn'), true);
    const r = await mutate('v3.portalSet', open, confirm);
    S.busy = false; busy($('#portalBtn'), false);
    if (uncertain(r)) { void loadPortal(); return; }
    if (!r.ok) { report('Suis pendaftaran tidak ditukar', r.error, 'bad'); void loadPortal(); return; }
    report(open ? 'Pendaftaran ibu bapa DIBUKA' : 'Pendaftaran ibu bapa DITUTUP', 'Direkod dalam log audit', open ? 'ok' : 'warn');
    void loadPortal();
  }

  /* ---------------- Mula ---------------- */
  function init() {
    if (QA) { $('#envRibbon').hidden = false; $('#envChip').hidden = false; $('#envChip').textContent = 'QA'; $('#envText').textContent = 'MOD QA · deployment staging berasingan · batch [QA] sahaja · data ujian'; }
    else if (!DEMO && CFG.env === 'production') { $('#envRibbon').hidden = true; }
    else if (!DEMO) { $('#envChip').hidden = false; $('#envChip').textContent = 'STAGING'; $('#envText').textContent = 'Persekitaran staging V3 · tiada kaitan dengan check-in GS26 live'; }
    if (DEMO) {
      $('#envChip').hidden = false;
      $('#envRibbon').classList.add('demo');
      $('#envText').textContent = 'MOD DEMO · data rekaan sahaja · tiada sambungan Google atau GS26';
      $('#envChip').textContent = 'DEMO'; $('#envChip').classList.add('demo');
      $('#demoIds').hidden = false;
      $$('[data-demo-id]').forEach(btn => btn.addEventListener('click', () => demoSignIn(btn.dataset.demoId)));
    } else if (!ENDPOINT_RE.test(API)) {
      const n = $('#configNote'); n.hidden = false;
      n.append('Endpoint V3 belum dikonfigurasi dalam gsv3-config.js. ');
      if (LOCAL_HOST) n.append(el('a', { href: '?demo=1', text: 'Buka mod demo' }), ' untuk menyemak antara muka dengan data rekaan.');
      $('#gisWait').textContent = 'Log masuk Google belum dikonfigurasi.';
    }
    if (DEMO_ASKED && !DEMO) { const n = $('#configNote'); n.hidden = false; n.prepend('Mod demo hanya tersedia dalam salinan tempatan (localhost). '); }
    $('#outcomeClose').addEventListener('click', () => outcome(null));
    $('#batchForm').elements.description.addEventListener('input', descCount);
    $('#qaRun').addEventListener('click', runQa);
    $('#logoutBtn').addEventListener('click', logout);
    $('#refreshBtn').addEventListener('click', refresh);
    $('#newBtn').addEventListener('click', () => openForm());
    $('#accessBtn').addEventListener('click', openAccess);
    $('#accessForm').addEventListener('submit', addAccess);
    $('#portalBtn').addEventListener('click', togglePortal);
    $('#daftarSyncBtn').addEventListener('click', syncDaftar);
    $('#tplBtn').addEventListener('click', openTemplates);
    $('#attQ').addEventListener('input', e => { AT.q = e.target.value; attRender(); });
    $('#attReload').addEventListener('click', attLoad);
    $('#attCertBtn').addEventListener('click', attCertBulk);
    $('#attMailBtn').addEventListener('click', attCertMail);
    $('#assistForm').addEventListener('submit', submitAssist);
    $$('#assistForm input[name="asPay"]').forEach(r => r.addEventListener('change', () => { const cash = r.value === 'CASH' && r.checked; if (r.checked) { $('#asSlipBox').hidden = cash; $('#asCashBox').hidden = !cash; } }));
    $('#payDlg').addEventListener('close', () => { if (P.slipUrl) { URL.revokeObjectURL(P.slipUrl); P.slipUrl = ''; } });
    $('#search').addEventListener('input', e => { S.q = e.target.value; render(); });
    $('#batchForm').addEventListener('submit', submitForm);
    $$('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close('cancel')));
    if (DEMO || ENDPOINT_RE.test(API)) void prepareGoogle();
  }
  /** Mod demo: muat backend tiruan (fail GAS yang sama + gsv3-demo.js) secara berurutan. */
  function loadScripts(list) {
    return list.reduce((p, src) => p.then(() => new Promise((res, rej) => {
      const s = el('script', { src: src + '?v=20261205-r3-2' }); s.onload = res; s.onerror = () => rej(new Error(src)); document.head.append(s);
    })), Promise.resolve());
  }
  if (DEMO) loadScripts(['../gas/GsV3MemoryStore.js', '../gas/GsV3Service.js', '../gas/GsV3Parent.js', '../gas/GsV3Pdf.js', '../gas/GsV3Docs.js', '../gas/GsV3Attendance.js', '../gas/GsV3Auth.js', '../gas/GsV3Api.js', './gsv3-demo.js'])
    .then(init, err => { loginMsg('Mod demo gagal dimuatkan: ' + err.message, 'bad'); });
  else init();
})();
