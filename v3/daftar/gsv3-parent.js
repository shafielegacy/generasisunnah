/* Generasi Sunnah V3 — Portal ibu bapa (r3). Langkah 1–10 bernombor.
 * - Pengesahan medan menggunakan GsV3ParentDomain.js yang SAMA dengan pelayan (pelayan tetap berautoriti).
 * - Token sesi + CSRF + borang disimpan dalam MEMORI TAB sahaja (tiada localStorage untuk data peribadi/kesihatan).
 *   Ralat rangkaian/pelayan tidak memadam input; ibu bapa boleh cuba semula dengan kunci yang sama (tiada pendua).
 * - Google Identity Services (ID token + nonce sekali guna daripada pelayan + pengikat tab), portal PARENT.
 * - ?demo=1 (localhost sahaja) menggunakan backend V3 sebenar dalam pelayar di atas stor memori + data rekaan.
 */
(() => {
  'use strict';
  const CFG = window.GSV3_PARENT_CONFIG || {};
  const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const DEMO = new URLSearchParams(location.search).get('demo') === '1' && LOCAL_HOST;
  const ENDPOINT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  // QA: endpoint staging hanya boleh ditetapkan pada localhost (laman awam mengabaikannya).
  const QA_ENDPOINT = LOCAL_HOST ? (() => { try { return localStorage.getItem('gsv3QaEndpoint') || ''; } catch (_) { return ''; } })() : '';
  // r4: ?qa=1 menggunakan endpoint QA yang DITETAPKAN dalam config (bukan input pengguna). Pelayan QA hanya menerima batch [QA].
  const QA_CFG = new URLSearchParams(location.search).get('qa') === '1' && ENDPOINT_RE.test(String(CFG.qaEndpoint || '')) ? CFG.qaEndpoint : '';
  const ENDPOINT = QA_CFG || (ENDPOINT_RE.test(String(CFG.endpoint || '')) ? CFG.endpoint : ENDPOINT_RE.test(QA_ENDPOINT) ? QA_ENDPOINT : '');
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const S = { token: '', csrf: '', email: '', step: 1, maxStep: 1, batches: [], batch: null, hold: null, holdTimer: 0, profile: null,
    slip: null, submitKey: '', submitSig: '', busy: false, pendingGoogle: null, googleAttempts: [], preparing: null, refreshTimer: 0, reup: null };

  /* ---------------- Utiliti ---------------- */
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.append(kid.nodeType ? kid : String(kid));
    return n;
  }
  const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
  const rid = () => 'rq' + hex(12);
  const fmtDate = iso => {
    const ms = gsv3ParseMyt_(String(iso || '').slice(0, 19));
    if (ms === null) return '—';
    return new Intl.DateTimeFormat('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  };
  const fmtDay = d => d ? new Intl.DateTimeFormat('ms-MY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')) : '—';
  const todayMyt = () => gsv3MytDate_(Date.now());
  function toast(msg, tone) {
    const t = el('div', { class: 'toast' + (tone ? ' ' + tone : ''), role: 'status', text: msg });
    // 6 Dis: jika dialog modal terbuka, toast mesti di dalamnya (jika tidak ia tersorok di belakang dialog).
    const dlg = document.querySelector('dialog[open]');
    (dlg ? (dlg.querySelector(':scope > .toasts') || dlg.appendChild(el('div', { class: 'toasts', 'aria-live': 'polite' }))) : $('#toasts')).append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 4200);
  }
  function busy(btn, on, label) {
    if (!btn) return;
    btn.classList.toggle('is-busy', on); btn.disabled = on; btn.setAttribute('aria-busy', on ? 'true' : 'false');
    const l = btn.querySelector('.btn-label');
    if (l) { if (on) { l.dataset.idle = l.dataset.idle || l.textContent; if (label) l.textContent = label; } else if (l.dataset.idle) l.textContent = l.dataset.idle; }
  }

  /* ---------------- Animasi (6 Dis) ----------------
   * Hanya transform/opacity (+ ketinggian kad/medan bersyarat semasa peralihan). Semua dilangkau jika prefers-reduced-motion.
   * Animasi tidak pernah memegang keadaan: DOM sebenar ditukar serta-merta; salinan lama hanya hiasan (inert, aria-hidden). */
  const RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const calm = () => !!RM.matches;
  const EASE = 'cubic-bezier(.22,.8,.24,1)';
  const SVGNS = 'http://www.w3.org/2000/svg';
  function checkSvg(cls) {
    const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVGNS, 'path'); path.setAttribute('d', 'M5 12.5l4.2 4.2L19 7'); svg.append(path); return svg;
  }
  function replay(node, cls) {
    if (!node || calm()) return;
    node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls);
    node.addEventListener('animationend', function f(e) { if (e.target === node) { node.classList.remove(cls); node.removeEventListener('animationend', f); } });
  }
  function setupRail() {
    $$('#rail li').forEach(li => {
      const n = li.querySelector('.n');
      n.replaceChildren(el('span', { class: 'nn', text: n.textContent }), checkSvg('ck'));
      li.append(el('span', { class: 'sr-only', 'data-sr-done': '' }));
    });
    $('.pr-rail').append(el('div', { class: 'pr-progress', 'aria-hidden': 'true' }, el('i', {})));
  }
  function updateRail(n) {
    $$('#rail li').forEach(li => {
      const k = Number(li.dataset.rail);
      const done = !!((k === 1 && S.token) || (n <= 9 && k < n) || (n === 10 && k < 10 && S.lastDone));
      const was = li.classList.contains('done');
      if (k === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      li.classList.toggle('done', done);
      const sr = li.querySelector('[data-sr-done]'); if (sr) sr.textContent = done && k !== n ? ' (selesai)' : '';
      if (done && !was && k !== n) replay(li, 'just-done');
    });
    const bar = $('.pr-progress i'); if (bar) bar.style.transform = 'scaleX(' + ((n - 1) / 9) + ')';
    // Telefon: rel mendatar — pastikan langkah aktif berada di tengah paparan.
    const ol = $('#rail'), cur = ol && ol.querySelector('[aria-current="step"]');
    if (cur && ol.scrollWidth > ol.clientWidth + 4) {
      const left = ol.scrollLeft + (cur.getBoundingClientRect().left - ol.getBoundingClientRect().left) - (ol.clientWidth - cur.offsetWidth) / 2;
      ol.scrollTo({ left: Math.max(0, left), behavior: calm() ? 'auto' : 'smooth' });
    }
  }
  /** Tukar langkah: yang baharu masuk dari kanan (ke hadapan) atau kiri (ke belakang); salinan lama keluar arah bertentangan. */
  function swapSteps(n, prev) {
    const form = $('#regForm');
    const steps = $$('#regForm > .pr-step:not(.pr-ghost)');
    const old = steps.find(s => Number(s.dataset.step) === prev && !s.hidden);
    const neu = steps.find(s => Number(s.dataset.step) === n);
    const fwd = n >= prev;
    $$('.pr-ghost').forEach(g => g.remove());
    if (form._hAnim) { form._hAnim.cancel(); form._hAnim = null; }
    const animate = !calm() && !!old && old !== neu && form.getClientRects().length > 0 && typeof form.animate === 'function';
    const h0 = form.offsetHeight;
    let ghost = null;
    if (animate) {
      ghost = old.cloneNode(true);
      ghost.querySelectorAll('iframe,script').forEach(x => x.remove());
      [ghost, ...ghost.querySelectorAll('*')].forEach(x => ['id', 'name', 'for', 'data-f', 'data-err', 'data-when', 'aria-labelledby', 'aria-describedby', 'aria-live', 'role', 'tabindex'].forEach(a => x.removeAttribute(a)));
      ghost.classList.remove('pr-in-fwd', 'pr-in-back');
      ghost.classList.add('pr-ghost', fwd ? 'pr-out-fwd' : 'pr-out-back');
      ghost.hidden = true; // kekal tersembunyi kepada pertanyaan .pr-step:not([hidden]); CSS memaparkannya
      ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
      Object.assign(ghost.style, { top: old.offsetTop + 'px', left: old.offsetLeft + 'px', width: old.offsetWidth + 'px' });
    }
    steps.forEach(s => { s.hidden = s !== neu; s.classList.remove('pr-in-fwd', 'pr-in-back'); });
    if (!neu || calm()) return;
    void neu.offsetWidth; neu.classList.add(fwd ? 'pr-in-fwd' : 'pr-in-back');
    neu.addEventListener('animationend', function f(e) { if (e.target === neu) { neu.classList.remove('pr-in-fwd', 'pr-in-back'); neu.removeEventListener('animationend', f); } });
    if (!ghost) return;
    form.append(ghost);
    ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
    setTimeout(() => ghost.remove(), 600);
    const h1 = form.offsetHeight;
    if (Math.abs(h1 - h0) > 2) {
      form.classList.add('pr-animating');
      const a = form.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 340, easing: EASE });
      form._hAnim = a;
      const end = () => { if (form._hAnim === a) { form._hAnim = null; form.classList.remove('pr-animating'); } };
      a.onfinish = end; a.oncancel = () => { form.classList.remove('pr-animating'); };
    }
  }
  /** Medan bersyarat (alahan/kesihatan) mengembang dan mengecil dengan lancar. Nilai yang ditaip tidak dipadam. */
  function toggleBox(box, show) {
    const shown = !box.hidden && !box.dataset.closing;
    if (show === shown) return;
    if (box._anim) { const a = box._anim; box._anim = null; a.cancel(); }
    const step = box.closest('.pr-step');
    if (calm() || !step || step.hidden || typeof box.animate !== 'function') { box.hidden = !show; delete box.dataset.closing; box.classList.remove('pr-expanding'); return; }
    box.hidden = false; box.classList.add('pr-expanding');
    const h = box.scrollHeight, mt = getComputedStyle(box).marginTop;
    const open = [{ height: h + 'px', marginTop: mt, opacity: 1, transform: 'none' }], shut = [{ height: '0px', marginTop: '0px', opacity: 0, transform: 'translate3d(0,-6px,0)' }];
    if (show) delete box.dataset.closing; else box.dataset.closing = '1';
    const a = box.animate(show ? shut.concat(open) : open.concat(shut), { duration: show ? 300 : 240, easing: EASE });
    box._anim = a;
    a.onfinish = () => { if (box._anim !== a) return; box._anim = null; box.classList.remove('pr-expanding'); if (!show) { box.hidden = true; delete box.dataset.closing; } };
  }
  function confetti(host) {
    if (calm() || !host) return;
    host.querySelectorAll('.pr-confetti').forEach(c => c.remove());
    const colors = ['#8B7CF6', '#6D5AE6', '#C4B5FD', '#F5C86B', '#34D399', '#F9A8D4'];
    const box = el('div', { class: 'pr-confetti', 'aria-hidden': 'true' });
    for (let i = 0; i < 26; i++) {
      const c = el('i', {});
      c.style.cssText = `--x:${(4 + Math.random() * 92).toFixed(1)}%;--c:${colors[i % colors.length]};--r:${Math.round(Math.random() * 360)}deg;--dx:${Math.round(Math.random() * 120 - 60)}px;--d:${(1.1 + Math.random() * 0.7).toFixed(2)}s;--dl:${(Math.random() * 0.25).toFixed(2)}s`;
      box.append(c);
    }
    host.prepend(box);
    setTimeout(() => box.remove(), 2400);
  }
  function sending(text) {
    const b = $('#sendState'); if (!b) return;
    // Pemutar dicipta hanya semasa menghantar (tiada .gs-spin tertinggal selepas jawapan tiba).
    b.querySelectorAll(':scope > .gs-spin').forEach(x => x.remove());
    if (text) { $('#sendText').textContent = text; b.prepend(el('span', { class: 'gs-spin', 'aria-hidden': 'true' })); b.hidden = false; } else b.hidden = true;
  }

  /* ---------------- RPC ---------------- */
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
  async function rpcRaw(requestId, action, args, timeoutMs) {
    loadStart();
    try { return await rpcNet(requestId, action, args, timeoutMs); } finally { loadEnd(); }
  }
  async function rpcNet(requestId, action, args, timeoutMs) {
    const body = { action, args, requestId };
    if (DEMO) return window.GSV3_DEMO.rpc(body);
    if (!ENDPOINT) return { ok: false, code: 'NOT_CONFIGURED', error: 'Portal pendaftaran belum dibuka.' };
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs || 30000);
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'follow', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body), signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (_) {
      return { ok: false, code: 'NETWORK', error: 'Sambungan terputus. Maklumat anda masih ada; tekan butang sekali lagi untuk cuba semula.', uncertain: true };
    } finally { clearTimeout(timer); }
  }
  const rpc = (action, ...args) => rpcRaw(rid(), action, args);
  async function call(action, ...args) {
    const r = await rpc(action, S.token, ...args);
    if (!r.ok && (r.code === 'AUTH' || r.code === 'CSRF')) leave(r.error);
    return r;
  }
  async function mutateWith(requestId, action, args, timeoutMs) {
    const r = await rpcRaw(requestId, action, [S.token, S.csrf, ...args], timeoutMs);
    if (!r.ok && (r.code === 'AUTH' || r.code === 'CSRF')) leave(r.error);
    return r;
  }

  /* ---------------- Google Sign-In (portal PARENT) ---------------- */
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
  async function prepareGoogle() {
    if (S.preparing || S.token) return S.preparing;
    S.preparing = (async () => {
      clearTimeout(S.refreshTimer);
      $('#gisWait').hidden = false; $('#gisWait').textContent = 'Menyediakan log masuk Google…';
      $$('[data-demo-id]').forEach(b => { b.disabled = true; });
      try {
        if (!DEMO) await loadGis();
        const tabSecret = hex(32);
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tabSecret)));
        const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const at = Date.now();
        const r = await rpc('v3.authBegin', challenge, 'PARENT');
        if (!r.ok || !/^[a-f0-9]{64}$/.test(r.data?.nonce || '')) { $('#gisWait').textContent = 'Log masuk belum tersedia.'; loginMsg(r.error || 'Log masuk belum tersedia.', 'bad'); return; }
        const ttl = Math.max(60, Number(r.data.expiresIn) || 0) * 1000;
        S.pendingGoogle = { nonce: r.data.nonce, tabSecret, expiresAt: at + ttl - 30000 };
        S.googleAttempts = S.googleAttempts.filter(a => a.expiresAt > Date.now()).concat(S.pendingGoogle).slice(-5);
        S.refreshTimer = setTimeout(() => { if (!S.token) { S.preparing = null; void prepareGoogle(); } }, ttl - 45000);
        if (DEMO) { $('#gisWait').hidden = true; $$('[data-demo-id]').forEach(b => { b.disabled = false; }); return; }
        window.google.accounts.id.initialize({ client_id: r.data.clientId, nonce: r.data.nonce, callback: onCredential, auto_select: false,
          cancel_on_tap_outside: true, context: 'signin', ux_mode: 'popup', itp_support: true, use_fedcm_for_button: false });
        const box = $('#gisBtn'); box.querySelectorAll(':scope > div:not(#gisWait)').forEach(n => n.remove());
        const slot = el('div', { class: 'bm-gis-slot' }); box.append(slot);
        window.google.accounts.id.renderButton(slot, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', width: 300, locale: 'ms' });
        $('#gisWait').hidden = true;
      } catch (_) {
        $('#gisWait').textContent = 'Google Sign-In tidak dapat dimuatkan.';
        loginMsg('Google Sign-In tidak dapat dimuatkan. Semak sambungan dan muat semula.', 'bad');
      }
    })();
    try { await S.preparing; } finally { S.preparing = null; }
  }
  function jwtNonce(credential) {
    try { const p = String(credential).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(p + '='.repeat((4 - p.length % 4) % 4))).nonce || ''; } catch (_) { return ''; }
  }
  function onCredential(resp) {
    if (S.token || S.busy) return;
    const n = jwtNonce(resp?.credential), now = Date.now();
    const attempt = S.googleAttempts.find(a => a.expiresAt > now && a.nonce === n);
    S.googleAttempts = S.googleAttempts.filter(a => a !== attempt);
    if (!attempt) { loginMsg('Sesi log masuk tamat. Cuba sekali lagi.', 'bad'); void prepareGoogle(); return; }
    void exchange(attempt, resp.credential);
  }
  async function exchange(attempt, credential) {
    S.busy = true; loginMsg('Mengesahkan akaun…');
    const r = await rpc('v3.authExchange', attempt.nonce, attempt.tabSecret, credential);
    S.busy = false;
    if (!r.ok) { loginMsg(r.error, 'bad'); void prepareGoogle(); return; }
    if (r.data.role !== 'PARENT') { loginMsg('Akaun ini bukan sesi ibu bapa.', 'bad'); return; }
    await enter(r.data);
  }
  function loginMsg(text, tone) { const m = $('#loginMsg'); m.textContent = text || ''; m.className = 'bm-msg' + (tone ? ' ' + tone : ''); }

  async function enter(sess) {
    clearTimeout(S.refreshTimer);
    Object.assign(S, { token: sess.token, csrf: sess.csrf, email: sess.email });
    $('#userBox').hidden = false; $('#userEmail').textContent = sess.email; $('#userAvatar').textContent = (sess.email || '?').slice(0, 1).toUpperCase();
    loginMsg('');
    const p = await call('v3.parentProfile');
    S.profile = p.ok ? p.data : { guardian: null, children: [] };
    prefillGuardian();
    fillKids();
    S.maxStep = 2;
    // Ibu bapa yang sudah ada rekod terus ke Rekod Anak Saya; yang baharu terus ke Pilih batch.
    if (S.profile.children.length) await go(10); else await go(2);
  }
  function leave(message) {
    Object.assign(S, { token: '', csrf: '', email: '', profile: null, maxStep: 1 });
    stopHold();
    $$('dialog[open]').forEach(d => d.close());
    $('#userBox').hidden = true;
    void go(1);
    loginMsg(message || '', message ? 'bad' : '');
    void prepareGoogle();
  }
  async function logout() {
    const b = $('#logoutBtn'); busy(b, true);
    await mutateWith(rid(), 'v3.logout', []);
    busy(b, false);
    S.form = null; $('#regForm').reset(); S.slip = null; $('#slipPreview').replaceChildren();
    leave(''); loginMsg('Anda telah log keluar.', 'ok');
  }

  /* ---------------- Navigasi langkah ---------------- */
  const STEP_PREFIX = { 3: 'guardian.', 4: 'child.', 5: 'health.', 6: 'emergency.', 7: 'consent.', 8: 'payment.' };
  async function go(n) {
    const prev = S.step;
    S.step = n;
    S.maxStep = Math.max(S.maxStep, n);
    swapSteps(n, prev);
    updateRail(n);
    $('#nav').hidden = n === 1;
    $('#backBtn').hidden = n <= 2 || n === 10;
    $('#recordsBtn').hidden = !(n === 2 && S.profile && S.profile.children.length);
    const next = $('#nextBtn'), lbl = next.querySelector('.btn-label');
    next.hidden = n === 2 && !S.batch;
    lbl.textContent = n === 9 ? 'Hantar pendaftaran' : n === 10 ? 'Daftar anak lain' : n === 2 ? 'Teruskan dengan batch ini' : 'Seterusnya';
    if (n === 2) await loadBatches();
    if (n === 4) updateAge();
    if (n === 8) renderFee();
    if (n === 9) renderReview();
    if (n === 10) await loadRecords();
    const h = document.querySelector('.pr-step:not([hidden]) h1, .pr-step:not([hidden]) h2');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    // Telefon: tatal ke rel langkah supaya langkah aktif kelihatan; desktop: ke kad borang.
    const anchor = window.innerWidth <= 900 ? $('.pr-rail') : $('#regForm');
    const bar = document.querySelector('.topbar'), off = bar ? Math.max(60, bar.getBoundingClientRect().bottom + 8) : 90;
    const top = anchor.getBoundingClientRect().top + window.scrollY - off;
    if (window.scrollY > top) window.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  async function onNext() {
    if (S.busy) return;
    const n = S.step;
    if (n === 2) { if (!S.batch) return; return go(3); }
    if (n >= 3 && n <= 8) {
      const errs = stepErrors(n);
      showErrors(errs);
      if (Object.keys(errs).length) { focusFirstError(); return; }
      return go(n + 1);
    }
    if (n === 9) return submit();
    if (n === 10) { resetForAnother(); return go(2); }
  }
  function onBack() { if (S.busy) return; if (S.step > 2 && S.step <= 9) void go(S.step - 1); }

  /* ---------------- Borang ---------------- */
  function val(path) {
    const radios = $$(`#regForm input[type=radio][name="${path}"]`);
    if (radios.length) return (radios.find(r => r.checked) || {}).value || '';
    const i = document.querySelector(`#regForm [data-f="${path}"]`);
    if (!i) return '';
    return i.type === 'checkbox' ? i.checked : i.value;
  }
  function setVal(path, v) {
    const radios = $$(`#regForm input[type=radio][name="${path}"]`);
    if (radios.length) { radios.forEach(r => { r.checked = r.value === v; }); syncWhen(); return; }
    const i = document.querySelector(`#regForm [data-f="${path}"]`);
    if (i) { if (i.type === 'checkbox') i.checked = !!v; else i.value = v == null ? '' : v; }
  }
  function buildPayload(withSlip) {
    const p = {
      batchId: S.batch ? S.batch.batchId : '', holdKey: S.hold ? S.hold.holdKey : '',
      guardian: { fullName: val('guardian.fullName'), relationship: val('guardian.relationship'), phone: val('guardian.phone') },
      child: { participantId: $('#kidPick').value || '', fullName: val('child.fullName'), gender: val('child.gender'), birthDate: val('child.birthDate'), school: val('child.school') },
      health: { allergyHas: val('health.allergyHas'), allergyDetails: val('health.allergyDetails'), healthHas: val('health.healthHas'), healthDetails: val('health.healthDetails') },
      emergency: { fullName: val('emergency.fullName'), relationship: val('emergency.relationship'), phone: val('emergency.phone') },
      consent: { participation: val('consent.participation') === true, media: val('consent.media') },
      payment: { payerName: val('payment.payerName'), paidOn: val('payment.paidOn'), reference: val('payment.reference') }
    };
    if (!p.child.participantId) delete p.child.participantId;
    if (withSlip && S.slip) p.slip = { mime: S.slip.mime, base64: S.slip.base64 };
    return p;
  }
  function stepErrors(n) {
    const res = gsv3ValidateParentRegistration_(buildPayload(false), S.batch, Date.now());
    const out = {};
    for (const [k, v] of Object.entries(res.errors)) if (k.startsWith(STEP_PREFIX[n])) out[k] = v;
    if (n === 8 && !S.slip) out.slip = 'Sila muat naik slip bayaran.';
    return out;
  }
  function showErrors(errors, scope) {
    const root = scope || $('#regForm');
    root.querySelectorAll('[data-err]').forEach(p => {
      const msg = errors && errors[p.dataset.err];
      p.textContent = msg || ''; p.hidden = !msg;
      const i = root.querySelector(`[data-f="${p.dataset.err}"]`);
      if (i) { if (msg) { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', i.id + '-e'); p.id = i.id + '-e'; } else i.removeAttribute('aria-invalid'); }
      if (msg) replay(i && i.classList.contains('input') ? i : p.closest('.pr-choice, .field'), 'pr-shake');
    });
  }
  function focusFirstError() {
    const p = document.querySelector('.pr-step:not([hidden]) [data-err]:not([hidden])');
    if (!p) return;
    const i = document.querySelector(`[data-f="${p.dataset.err}"]`) || document.querySelector(`input[name="${p.dataset.err}"]`);
    const t = i || p;
    try { t.focus({ preventScroll: true }); } catch (_) { t.focus?.(); }
    (t.closest('.field, .pr-choice, .pr-consent') || t).scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  }
  /** Ralat pelayan -> pergi ke langkah pertama yang bermasalah tanpa memadam input. */
  function routeServerErrors(fields) {
    showErrors(fields || {});
    const keys = Object.keys(fields || {});
    if (!keys.length) return false;
    const stepOf = k => k === 'slip' ? 8 : Number(Object.keys(STEP_PREFIX).find(s => k.startsWith(STEP_PREFIX[s])) || 9);
    const first = Math.min(...keys.map(stepOf));
    if (first < 9) { void go(first).then(() => { showErrors(fields); focusFirstError(); }); return true; }
    return false;
  }
  function syncWhen() {
    $$('[data-when]').forEach(box => {
      const [k, v] = box.dataset.when.split('=');
      toggleBox(box, val(k) === v);
    });
  }
  function prefillGuardian() {
    const g = S.profile && S.profile.guardian;
    if (!g) { $('#profileNote').textContent = 'Diisi sekali dan disimpan pada akaun Google anda untuk pendaftaran seterusnya.'; return; }
    if (!val('guardian.fullName')) setVal('guardian.fullName', g.fullName);
    if (!val('guardian.relationship')) setVal('guardian.relationship', g.relationship);
    if (!val('guardian.phone')) setVal('guardian.phone', String(g.phone || '').replace(/^\+60/, '0'));
    $('#profileNote').textContent = 'Maklumat penjaga diisi daripada profil anda. Kemas kini jika perlu.';
  }
  function fillKids() {
    const kids = (S.profile && S.profile.children) || [];
    $('#kidPickBox').hidden = !kids.length;
    $('#kidPick').replaceChildren(el('option', { value: '', text: 'Anak baharu' }), ...kids.map(k => el('option', { value: k.participantId, text: k.fullName + ' (' + fmtDay(k.birthDate) + ')' })));
  }
  function onKidPick() {
    const id = $('#kidPick').value;
    const k = ((S.profile && S.profile.children) || []).find(x => x.participantId === id);
    ['child.fullName', 'child.birthDate'].forEach(f => { const i = document.querySelector(`[data-f="${f}"]`); i.readOnly = !!k; });
    if (k) { setVal('child.fullName', k.fullName); setVal('child.gender', k.gender); setVal('child.birthDate', k.birthDate); setVal('child.school', k.school); }
    else { setVal('child.fullName', ''); setVal('child.birthDate', ''); setVal('child.gender', ''); setVal('child.school', ''); }
    updateAge();
  }
  function updateAge() {
    const d = val('child.birthDate');
    const ref = S.batch ? String(S.batch.startAt).slice(0, 10) : todayMyt();
    $('#ageOut').textContent = gsv3ValidDate_(d) && d < todayMyt() ? gsv3AgeOn_(d, ref) + ' tahun' : '—';
  }
  function resetForAnother() {
    // Profil penjaga dikekalkan; maklumat anak, kesihatan, kebenaran dan bayaran dikosongkan.
    ['child.fullName', 'child.birthDate', 'child.school', 'health.allergyDetails', 'health.healthDetails', 'payment.reference'].forEach(f => setVal(f, ''));
    ['child.gender', 'health.allergyHas', 'health.healthHas', 'consent.media'].forEach(f => setVal(f, ''));
    setVal('consent.participation', false);
    $('#kidPick').value = ''; onKidPick();
    S.slip = null; $('#slipPreview').replaceChildren(); $('#pFile').value = '';
    S.submitKey = ''; S.submitSig = ''; S.batch = null; S.lastDone = false; stopHold();
    showErrors({});
  }

  /* ---------------- Langkah 2: batch + tahan tempat ---------------- */
  async function loadBatches() {
    const box = $('#batchList');
    box.replaceChildren(el('p', { class: 'help', text: 'Memuatkan batch…' }));
    const r = await rpc('v3.publicBatches');
    if (!r.ok) { box.replaceChildren(el('p', { class: 'pr-empty', text: r.error || 'Senarai batch gagal dimuatkan.' }), el('button', { type: 'button', class: 'btn btn-outline', text: 'Cuba lagi', onclick: () => loadBatches() })); return; }
    S.batches = r.data;
    if (!r.data.length) { box.replaceChildren(el('p', { class: 'pr-empty', text: S.portal && S.portal.allowed && !S.portal.open ? 'Pendaftaran ibu bapa ditutup buat masa ini. Rekod anak anda masih boleh dilihat di langkah 10.' : 'Tiada batch dibuka sekarang. Sila semak semula kemudian.' })); return; }
    box.replaceChildren(...r.data.map((b, idx) => {
      const can = b.registrationState === 'DIBUKA' || (S.hold && S.hold.batchId === b.batchId);
      const left = el('span', { class: 'pr-left' + (b.remaining === 0 ? ' none' : b.remaining <= 5 ? ' low' : ''), text: b.remaining === 0 ? 'Penuh' : b.remaining + ' tempat berbaki' });
      return el('button', { type: 'button', class: 'pr-batch pr-stagger', style: '--i:' + idx, 'data-batch': b.batchId, 'aria-pressed': String(!!(S.batch && S.batch.batchId === b.batchId)), 'aria-disabled': String(!can),
        onclick: () => { if (can) void pickBatch(b); } },
      el('span', { class: 'pr-fee-chip', text: gsv3FormatSen_(b.feeSen) }), el('b', { text: b.name }),
      el('small', { text: fmtDate(b.startAt) + ' → ' + fmtDate(b.endAt) }), b.venue ? el('small', { text: b.venue }) : null,
      b.description ? el('small', { text: b.description }) : null, left);
    }));
  }
  async function pickBatch(b) {
    if (S.busy) return;
    S.busy = true;
    const card = document.querySelector(`.pr-batch[data-batch="${b.batchId}"]`);
    card?.classList.add('is-busy');
    const key = S.hold && S.hold.batchId === b.batchId ? S.hold.holdKey : 'hold' + hex(12);
    const r = await mutateWith(key, 'v3.parentHold', [b.batchId, key]);
    S.busy = false; card?.classList.remove('is-busy');
    if (!r.ok) { toast(r.error || 'Tempat tidak dapat ditahan.'); const e = $('[data-err="batchId"]'); e.textContent = r.error || ''; e.hidden = !r.error; void loadBatches(); return; }
    $('[data-err="batchId"]').hidden = true;
    S.batch = b; S.hold = Object.assign({ batchId: b.batchId }, r.data);
    startHold();
    $$('.pr-batch').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.batch === b.batchId)));
    toast('Tempat ditahan 15 minit untuk ' + b.name + '.', 'ok');
    await go(3);
  }
  function startHold() {
    clearInterval(S.holdTimer);
    $('#holdBar').hidden = false; $('#holdBatch').textContent = S.batch.name;
    const tick = () => {
      const left = gsv3ParseMyt_(String(S.hold.expiresAt).slice(0, 19)) - Date.now();
      if (left <= 0) { $('#holdLeft').textContent = 'tamat'; $('#holdBar').classList.add('warn'); clearInterval(S.holdTimer);
        return; }
      const m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000);
      $('#holdLeft').textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      $('#holdBar').classList.toggle('warn', left < 3 * 60000);
    };
    tick(); S.holdTimer = setInterval(tick, 1000);
  }
  function stopHold() { clearInterval(S.holdTimer); S.hold = null; $('#holdBar').hidden = true; }

  /* ---------------- Langkah 8: slip ---------------- */
  function renderFee() {
    $('#feeBox').replaceChildren(el('span', {}, 'Yuran ', el('br'), el('small', { text: S.batch ? S.batch.name : '' })), el('b', { text: S.batch ? gsv3FormatSen_(S.batch.feeSen) : '—' }));
    if (!val('payment.paidOn')) setVal('payment.paidOn', todayMyt());
  }
  const readB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  /** Gambar: mampat dalam pelayar (sisi terpanjang 1600 px, JPEG). PDF: dihantar asal (<= 5 MB). */
  async function prepareSlip(file) {
    if (!file) return { error: 'Sila pilih fail.' };
    const okType = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!okType.includes(file.type)) return { error: 'Jenis fail tidak dibenarkan. Gunakan JPG, PNG atau PDF.' };
    if (file.type === 'application/pdf') {
      if (file.size > 5 * 1024 * 1024) return { error: 'Saiz PDF melebihi 5 MB.' };
      return { mime: 'application/pdf', base64: await readB64(file), name: file.name, size: file.size };
    }
    if (file.size > 25 * 1024 * 1024) return { error: 'Gambar terlalu besar.' };
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (_) { return { error: 'Gambar tidak dapat dibaca. Cuba ambil semula atau gunakan PDF.' }; }
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    let q = 0.85, blob;
    do { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); q -= 0.15; } while (blob && blob.size > 5 * 1024 * 1024 && q > 0.3);
    if (!blob || blob.size > 5 * 1024 * 1024) return { error: 'Gambar masih melebihi 5 MB selepas dimampatkan.' };
    return { mime: 'image/jpeg', base64: await readB64(blob), name: file.name, size: blob.size, preview: URL.createObjectURL(blob) };
  }
  async function onSlipChosen(input, previewBox, errKey, store) {
    const f = input.files && input.files[0];
    previewBox.replaceChildren(el('div', { class: 'pr-slip-wait', role: 'status' }, el('span', { class: 'gs-spin', 'aria-hidden': 'true' }),
      el('span', { text: f && f.type === 'application/pdf' ? 'Memuatkan PDF…' : f ? 'Memampatkan gambar…' : 'Menyediakan slip…' })));
    const s = await prepareSlip(f);
    const errEl = (store === 'reup' ? $('#reupForm') : $('#regForm')).querySelector(`[${store === 'reup' ? 'data-rerr' : 'data-err'}="${errKey}"]`);
    if (s.error) { previewBox.replaceChildren(); errEl.textContent = s.error; errEl.hidden = false; if (store === 'reup') S.reup.slip = null; else S.slip = null; input.value = ''; return; }
    try { gsv3InspectSlip_({ mime: s.mime, base64: s.base64 }); } catch (e) { previewBox.replaceChildren(); errEl.textContent = e.gsv3Fields?.slip || e.message; errEl.hidden = false; input.value = ''; return; }
    errEl.hidden = true;
    if (store === 'reup') S.reup.slip = s; else { S.slip = s; S.submitKey = ''; }
    previewBox.replaceChildren(el('div', { class: 'pr-slip-in' },
      s.preview ? el('img', { src: s.preview, alt: 'Pratonton slip bayaran' }) : el('span', { class: 'pr-file', text: 'PDF · ' + s.name }),
      el('p', { class: 'help' }, el('span', { class: 'pr-slip-ok', text: '✓ Slip sedia.' }), ' Saiz dihantar: ' + (s.size / 1024 / 1024).toFixed(2) + ' MB')));
  }

  /* ---------------- Langkah 9: semak & hantar ---------------- */
  function renderReview() {
    const p = buildPayload(false), yes = v => v === 'YA' ? 'Ya' : v === 'TIDAK' ? 'Tidak' : '—';
    const rel = { IBU: 'Ibu', BAPA: 'Bapa', PENJAGA: 'Penjaga' };
    let idx = 0;
    const sec = (n, title, rows) => el('section', { class: 'pr-rv pr-stagger', style: '--i:' + (idx++) },
      el('header', {}, el('b', {}, el('span', { class: 'bm-step-n', text: String(n) }), title), el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Edit', 'aria-label': 'Edit ' + title, onclick: () => go(n) })),
      el('dl', {}, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v || '—' })])));
    $('#review').replaceChildren(
      sec(2, 'Batch', [['Batch', S.batch?.name], ['Tarikh', S.batch ? fmtDate(S.batch.startAt) : ''], ['Yuran', S.batch ? gsv3FormatSen_(S.batch.feeSen) : '']]),
      sec(3, 'Penjaga', [['Nama', p.guardian.fullName], ['Hubungan', rel[p.guardian.relationship]], ['WhatsApp', p.guardian.phone], ['E-mel Google', S.email]]),
      sec(4, 'Anak', [['Nama', p.child.fullName], ['Jantina', p.child.gender === 'L' ? 'Lelaki' : 'Perempuan'], ['Tarikh lahir', fmtDay(p.child.birthDate)], ['Umur pada hari program', $('#ageOut').textContent], ['Sekolah', p.child.school]]),
      sec(5, 'Kesihatan & alahan', [['Alahan', yes(p.health.allergyHas) + (p.health.allergyDetails ? ': ' + p.health.allergyDetails : '')], ['Kesihatan', yes(p.health.healthHas) + (p.health.healthDetails ? ': ' + p.health.healthDetails : '')]]),
      sec(6, 'Hubungan kecemasan', [['Nama', p.emergency.fullName], ['Hubungan', p.emergency.relationship], ['Telefon', p.emergency.phone]]),
      sec(7, 'Kebenaran', [['Penyertaan', p.consent.participation ? 'Dibenarkan' : 'BELUM'], ['Gambar/video', yes(p.consent.media)]]),
      sec(8, 'Bayaran', [['Pemegang akaun', p.payment.payerName], ['Tarikh', fmtDay(p.payment.paidOn)], ['No. rujukan', p.payment.reference], ['Slip', S.slip ? (S.slip.mime === 'application/pdf' ? 'PDF' : 'Gambar') + ' · ' + (S.slip.size / 1024 / 1024).toFixed(2) + ' MB' : 'BELUM']]));
    $('#submitErr').hidden = true;
  }
  async function submit() {
    // Semak semua langkah sekali lagi sebelum hantar.
    for (let n = 3; n <= 8; n++) { const e = stepErrors(n); if (Object.keys(e).length) { await go(n); showErrors(e); focusFirstError(); return; } }
    const pl = buildPayload(true);
    // Kunci idempotensi diikat pada kandungan: kandungan sama -> kunci sama (cuba semula selamat); diubah -> kunci baharu.
    const sig = JSON.stringify(buildPayload(false)) + '|' + (S.slip ? S.slip.base64.length + S.slip.base64.slice(-64) : '');
    if (!S.submitKey || S.submitSig !== sig) { S.submitKey = 'sub' + hex(14); S.submitSig = sig; }
    const btn = $('#nextBtn');
    S.busy = true; busy(btn, true, 'Menghantar…'); $('#submitErr').hidden = true;
    // Kunci Edit/Kembali semasa menghantar; mesej proses sebenar (tiada peratus rekaan).
    const locks = [$('#backBtn'), ...$$('#review button')].filter(b => !b.disabled);
    locks.forEach(b => { b.disabled = true; }); $('#review').classList.add('is-locked');
    sending('Menghantar pendaftaran dan slip ke pelayan…');
    const slow = setTimeout(() => sending('Masih menunggu jawapan pelayan. Sambungan mungkin perlahan; jangan tutup halaman ini.'), 9000);
    let r, tries = 0;
    try {
      for (;;) {
        r = await mutateWith(S.submitKey, 'v3.regSubmit', [pl, S.submitKey], 120000);
        if (!r.ok && r.code === 'IN_PROGRESS' && tries++ < 6) {
          sending('Pelayan masih memproses pendaftaran ini. Menyemak semula (' + tries + ')…');
          await new Promise(res => setTimeout(res, 4000)); continue;
        }
        break;
      }
    } finally {
      clearTimeout(slow); sending('');
      locks.forEach(b => { b.disabled = false; }); $('#review').classList.remove('is-locked');
      S.busy = false; busy(btn, false);
    }
    if (r.ok) {
      S.lastDone = true; stopHold();
      $('#doneNo').textContent = r.data.registrationNo;
      $('#doneText').textContent = 'Status: ' + r.data.statusLabel + '. Admin akan menyemak slip anda. Simpan No. Daftar ini untuk check-in pada hari program.';
      $('#doneDlg').showModal(); $('#doneRecords').focus();
      confetti($('#doneDlg .bm-sheet-body'));
      if (S.profile) { const p = await call('v3.parentProfile'); if (p.ok) { S.profile = p.data; fillKids(); } }
      return;
    }
    const box = $('#submitErr');
    if (r.fields && routeServerErrors(r.fields)) { toast(r.error || 'Semak semula medan yang ditanda.'); return; }
    // 6 Dis: ralat teknikal storan dipaparkan dalam bahasa mudah.
    const FRIENDLY = { STORAGE_FORBIDDEN: 'Slip anda belum dapat disimpan kerana masalah tetapan di pihak penganjur. Maklumat anda masih ada di skrin ini. Sila cuba semula sebentar lagi atau hubungi urusetia.',
      STORAGE_NOT_PRIVATE: 'Slip anda belum dapat disimpan dengan selamat. Maklumat anda masih ada. Sila hubungi urusetia.' };
    box.replaceChildren(el('p', { text: FRIENDLY[r.code] || r.error || 'Pendaftaran belum dihantar.' }));
    if (r.uncertain || r.code === 'NETWORK' || r.code === 'STORAGE_UNAVAILABLE' || r.code === 'BUSY' || r.code === 'IN_PROGRESS')
      box.append(el('p', { text: 'Tekan "Hantar pendaftaran" sekali lagi. Ia selamat: sistem mengenal pasti penghantaran yang sama dan tidak akan mendaftar dua kali.' }));
    if (r.code === 'DUPLICATE') box.append(el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Lihat Rekod Anak Saya', onclick: () => go(10) }));
    if (r.code === 'QUOTA_FULL' || r.code === 'REG_CLOSED') { box.append(el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Pilih batch lain', onclick: () => { S.batch = null; stopHold(); go(2); } })); }
    if (r.code === 'IDEMPOTENCY_MISMATCH') S.submitKey = '';
    box.hidden = false; box.focus?.();
  }

  /* ---------------- Langkah 10: Rekod Anak Saya ---------------- */
  async function loadRecords() {
    const box = $('#records');
    box.replaceChildren(el('p', { class: 'help', text: 'Memuatkan rekod…' }));
    const r = await call('v3.myRecords', '');
    if (!r.ok) { box.replaceChildren(el('p', { class: 'pr-empty', text: r.error || 'Rekod gagal dimuatkan.' })); return; }
    if (!r.data.participants.length) { box.replaceChildren(el('p', { class: 'pr-empty', text: 'Belum ada anak didaftar dengan akaun ini.' })); return; }
    box.replaceChildren(...r.data.participants.map((p, idx) => el('article', { class: 'pr-kid pr-stagger', style: '--i:' + idx, 'data-kid': p.participantId },
      el('h3', { text: p.fullName }), el('p', { class: 'help', text: (p.gender === 'L' ? 'Lelaki' : 'Perempuan') + ' · ' + p.ageToday + ' tahun · ' + (p.school || '') }),
      ...p.registrations.map(reg => el('div', { class: 'pr-reg', 'data-reg': reg.registrationNo },
        el('div', { class: 'pr-reg-top' }, el('b', { text: reg.batchName }), el('span', { class: 'pr-st ' + reg.status, text: reg.statusLabel })),
        el('div', { class: 'pr-nums' }, el('span', {}, 'No. Daftar ', el('b', { text: reg.registrationNo })),
          reg.receiptNo ? el('span', {}, 'No. Resit ', el('b', { text: reg.receiptNo })) : null, el('span', {}, 'Yuran ', el('b', { text: gsv3FormatSen_(reg.feeSen) }))),
        reg.status === 'PAYMENT_REJECTED' ? el('div', {},
          el('p', { class: 'pr-reason', text: 'Sebab ditolak: ' + reg.rejectReason }),
          el('p', { class: 'help', text: 'Hantar slip baharu sebelum ' + fmtDate(reg.rejectDeadline) + '. Selepas itu pendaftaran dibatalkan dan tempat dilepaskan.' }),
          el('button', { type: 'button', class: 'btn btn-primary btn-sm btn-3d', 'data-act': 'reupload', text: 'Hantar slip baharu', onclick: () => openReup(reg) })) : null,
        reg.status === 'PENDING_PAYMENT' ? el('p', { class: 'help', text: 'Slip cubaan ' + reg.payments.length + ' sedang disemak oleh admin.' }) : null,
        reg.payments.length > 1 ? el('p', { class: 'help', text: 'Sejarah slip: ' + reg.payments.map(x => '#' + x.attemptNo + ' ' + (x.status === 'REJECTED' ? 'ditolak' : x.status === 'VERIFIED' ? 'disahkan' : 'menunggu')).join(', ') }) : null,
        reg.status !== 'CANCELLED' ? el('div', { class: 'pr-docs' },
          el('button', { type: 'button', class: 'btn btn-outline btn-sm', 'data-doc': 'DAFTAR', text: 'Slip daftar (PDF)', onclick: e => downloadDoc(reg, 'DAFTAR', e.currentTarget) }),
          reg.receiptNo ? el('button', { type: 'button', class: 'btn btn-outline btn-sm', 'data-doc': 'RESIT', text: 'Resit (PDF)', onclick: e => downloadDoc(reg, 'RESIT', e.currentTarget) }) : null,
          reg.certificateNo ? el('button', { type: 'button', class: 'btn btn-primary btn-sm', 'data-doc': 'SIJIL', text: 'Sijil (PDF)', onclick: e => downloadDoc(reg, 'SIJIL', e.currentTarget) }) : null) : null)))));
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
  /** r4: muat turun PDF (slip daftar / resit / sijil) melalui skrip; dijana atas permintaan, tiada pautan Drive. */
  async function downloadDoc(reg, kind, btn) {
    if (btn.disabled) return;
    const old = btn.textContent; btn.disabled = true; btn.textContent = 'Menjana PDF…';
    try {
      const r = await call('v3.docPdf', reg.registrationId, kind);
      if (!r.ok) { docNote(btn, 'Gagal: ' + (r.error || 'Dokumen gagal dijana.') + (r.code ? ' (' + r.code + ')' : '')); return; }
      savePdf(r.data.base64, r.data.fileName, btn);
    } finally { btn.disabled = false; btn.textContent = old; }
  }
  function openReup(reg) {
    S.reup = { reg, slip: null, key: '' };
    $('#reupForm').reset(); $('#rPreview').replaceChildren(); $('#reupErr').hidden = true;
    $$('#reupForm [data-rerr]').forEach(p => { p.hidden = true; });
    $('#reupKicker').textContent = reg.registrationNo + ' · ' + reg.batchName;
    $('#reupReason').textContent = 'Sebab ditolak: ' + reg.rejectReason;
    $('#rDate').value = todayMyt();
    $('#reupDlg').showModal(); $('#rName').focus();
  }
  async function submitReup(e) {
    e.preventDefault();
    if (S.busy) return;
    const f = $('#reupForm');
    const payment = { payerName: f.querySelector('[data-r="payment.payerName"]').value, paidOn: f.querySelector('[data-r="payment.paidOn"]').value, reference: f.querySelector('[data-r="payment.reference"]').value };
    const errs = {}; gsv3ValidatePaymentPart_(payment, Date.now(), errs);
    if (!S.reup.slip) errs.slip = 'Sila muat naik slip baharu.';
    $$('#reupForm [data-rerr]').forEach(p => { const m = errs[p.dataset.rerr]; p.textContent = m || ''; p.hidden = !m; });
    if (Object.keys(errs).length) return;
    const sig = JSON.stringify(payment) + S.reup.slip.base64.length;
    if (!S.reup.key || S.reup.sig !== sig) { S.reup.key = 'rup' + hex(14); S.reup.sig = sig; }
    const btn = $('#reupSubmit'); S.busy = true; busy(btn, true, 'Menghantar…');
    let r, tries = 0;
    for (;;) {
      r = await mutateWith(S.reup.key, 'v3.slipReupload', [S.reup.reg.registrationId, { payment, slip: { mime: S.reup.slip.mime, base64: S.reup.slip.base64 } }, S.reup.key], 120000);
      if (!r.ok && r.code === 'IN_PROGRESS' && tries++ < 6) { await new Promise(res => setTimeout(res, 4000)); continue; }
      break;
    }
    S.busy = false; busy(btn, false);
    if (!r.ok) {
      if (r.fields) $$('#reupForm [data-rerr]').forEach(p => { const m = r.fields[p.dataset.rerr]; if (m) { p.textContent = m; p.hidden = false; } });
      const box = $('#reupErr'); box.textContent = (r.error || 'Slip belum dihantar.') + (r.uncertain ? ' Tekan Hantar sekali lagi; ia selamat (tiada pendua).' : ''); box.hidden = false; return;
    }
    $('#reupDlg').close();
    toast('Slip baharu dihantar. Status: ' + r.data.statusLabel + '.', 'ok');
    await loadRecords();
  }

  /* ---------------- Mula ---------------- */
  function init() {
    setupRail();
    if (QA_CFG) { $('#envText').textContent = 'MOD QA · deployment staging berasingan · batch [QA] sahaja · data ujian'; }
    else if (!DEMO && CFG.env === 'production') { $('#envRibbon').hidden = true; }
    if (DEMO) {
      $('#envChip').hidden = false; $('#envChip').textContent = 'DEMO'; $('#envChip').classList.add('demo');
      $('#envRibbon').classList.add('demo'); $('#envText').textContent = 'MOD DEMO · data rekaan sahaja · tiada sambungan Google';
      $('#demoIds').hidden = false;
      $$('[data-demo-id]').forEach(b => { b.disabled = true; }); // diaktifkan selepas nonce pelayan sedia
      $$('[data-demo-id]').forEach(btn => btn.addEventListener('click', () => {
        const a = S.pendingGoogle; if (!a) return;
        loginMsg('Membuka pengesahan Google (tiruan)…');
        window.GSV3_DEMO.googleCredential(a.nonce, btn.dataset.demoId).then(credential => onCredential({ credential }));
      }));
    } else if (!ENDPOINT) {
      const n = $('#configNote'); n.hidden = false;
      n.textContent = 'Pendaftaran dalam talian belum dibuka. Sila ikuti makluman rasmi Generasi Sunnah.';
      if (LOCAL_HOST) n.append(' ', el('a', { href: '?demo=1', text: 'Buka mod demo' }));
      $('#gisWait').textContent = 'Pendaftaran belum dibuka.';
    }
    $('#nextBtn').addEventListener('click', onNext);
    $('#backBtn').addEventListener('click', onBack);
    $('#recordsBtn').addEventListener('click', () => go(10));
    $('#logoutBtn').addEventListener('click', logout);
    $('#regForm').addEventListener('submit', e => e.preventDefault());
    $('#regForm').addEventListener('change', e => { if (e.target.type === 'radio') syncWhen(); if (e.target.dataset.f === 'child.birthDate') updateAge(); });
    $('#regForm').addEventListener('input', e => { const k = e.target.dataset.f || e.target.name; const p = k && document.querySelector(`#regForm [data-err="${k}"]`); if (p && !p.hidden) { p.hidden = true; e.target.removeAttribute('aria-invalid'); } });
    $('#kidPick').addEventListener('change', onKidPick);
    $('#pFile').addEventListener('change', () => onSlipChosen($('#pFile'), $('#slipPreview'), 'slip', 'reg'));
    $('#rFile').addEventListener('change', () => onSlipChosen($('#rFile'), $('#rPreview'), 'slip', 'reup'));
    $('#reupForm').addEventListener('submit', submitReup);
    $('#doneRecords').addEventListener('click', () => { $('#doneDlg').close(); resetForAnother(); S.lastDone = true; void go(10); });
    $('#doneAnother').addEventListener('click', () => { $('#doneDlg').close(); resetForAnother(); void go(2); });
    $$('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close('cancel')));
    window.addEventListener('beforeunload', e => { if (S.token && S.step >= 3 && S.step <= 9) { e.preventDefault(); e.returnValue = ''; } });
    syncWhen();
    void go(1);
    if (DEMO || ENDPOINT) void checkPortal().then(ok => { if (ok) void prepareGoogle(); });
  }
  /** r3.1: status suis Pentadbir (awam). Dikunci -> tiada log masuk; ditutup -> log masuk untuk lihat rekod sahaja. */
  async function checkPortal() {
    const r = await rpc('v3.portalStatus');
    S.portal = r.ok ? r.data : null;
    const n = $('#configNote');
    if (!r.ok || !r.data.allowed) {
      n.hidden = false; n.textContent = 'Pendaftaran dalam talian belum dibuka. Sila ikuti makluman rasmi Generasi Sunnah.';
      $('#gisWait').textContent = 'Pendaftaran belum dibuka.'; $('#demoIds').hidden = true;
      return false;
    }
    if (!r.data.open) { n.hidden = false; n.textContent = 'Pendaftaran baharu ditutup buat masa ini. Ibu bapa yang sudah mendaftar boleh log masuk untuk melihat rekod dan menghantar semula slip yang ditolak.'; }
    return true;
  }
  function loadScripts(list) {
    return list.reduce((p, src) => p.then(() => new Promise((res, rej) => {
      const s = el('script', { src: src + '?v=20261205-r3-2' }); s.onload = res; s.onerror = () => rej(new Error(src)); document.head.append(s);
    })), Promise.resolve());
  }
  if (DEMO) loadScripts(['../gas/GsV3MemoryStore.js', '../gas/GsV3Service.js', '../gas/GsV3Parent.js', '../gas/GsV3Docs.js', '../gas/GsV3Auth.js', '../gas/GsV3Api.js', '../admin/gsv3-demo.js'])
    .then(init, err => { loginMsg('Mod demo gagal dimuatkan: ' + err.message, 'bad'); });
  else init();
})();
