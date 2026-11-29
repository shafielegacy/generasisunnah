/* Generasi Sunnah V3 — Pengurus Batch (frontend admin).
 * - Pengesahan medan menggunakan GsV3Domain.js yang SAMA dengan backend (pelayan tetap berautoriti).
 * - Token sesi + CSRF disimpan dalam memori tab sahaja (tidak dalam localStorage/URL).
 * - Google Identity Services initCodeClient (popup) + state sekali guna + pengesah PKCE dalam tab,
 *   diadaptasi daripada corak UPKK Admin G23.2. Tiada token/klien UPKK digunakan.
 * - ?demo=1 menggunakan backend tiruan dalam pelayar (gsv3-demo.js) dengan data rekaan sahaja.
 */
(() => {
  'use strict';
  const CFG = window.GSV3_CONFIG || {};
  const DEMO = new URLSearchParams(location.search).get('demo') === '1';
  const ENDPOINT_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const S = { token: '', csrf: '', role: '', email: '', batches: [], filter: 'ALL', q: '', pendingGoogle: null, preparing: null, busy: false };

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
    $('#toasts').append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 3800);
  }
  function busy(btn, on) { if (!btn) return; btn.classList.toggle('is-busy', on); btn.disabled = on; }

  /* ---------------- Pengangkutan RPC ---------------- */
  async function rpc(action, ...args) {
    const body = { action, args, requestId: rid() };
    if (DEMO) return window.GSV3_DEMO.rpc(body);
    if (!ENDPOINT_RE.test(String(CFG.endpoint || ''))) return { ok: false, code: 'NOT_CONFIGURED', error: 'Endpoint V3 staging belum dikonfigurasi.' };
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const res = await fetch(CFG.endpoint, { method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'follow',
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

  /* ---------------- Google Sign-In ---------------- */
  function loadGis() {
    if (window.google?.accounts?.oauth2?.initCodeClient) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: true });
      const t = setTimeout(() => { s.remove(); reject(new Error('timeout')); }, 15000);
      s.onload = () => { clearTimeout(t); window.google?.accounts?.oauth2?.initCodeClient ? resolve() : reject(new Error('gis')); };
      s.onerror = () => { clearTimeout(t); reject(new Error('gis')); };
      document.head.append(s);
    });
  }
  /** Sediakan state + pengesah SEBELUM klik supaya popup dibuka terus daripada gerak isyarat pengguna. */
  async function prepareGoogle() {
    if (S.preparing) return S.preparing;
    if (S.token) return;
    S.preparing = prepareGoogleNow();
    try { await S.preparing; } finally { S.preparing = null; }
  }
  async function prepareGoogleNow() {
    $('#googleBtn').disabled = true;
    try {
      if (!DEMO) await loadGis();
      const verifier = hex(32);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const at = Date.now();
      const r = await rpc('v3.authBegin', challenge, 'STAFF');
      if (!r.ok || !/^gsv3-[a-f0-9]{64}$/.test(r.data?.state || '') || !/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(r.data?.clientId || '')) {
        loginMsg(r.error || 'Log masuk Google belum tersedia.', 'bad'); return;
      }
      S.pendingGoogle = { state: r.data.state, clientId: r.data.clientId, verifier, expiresAt: at + r.data.expiresIn * 1000 - 15000 };
    } catch (_) {
      loginMsg('Google Identity Services tidak dapat dimuatkan. Semak sambungan dan cuba lagi.', 'bad');
    } finally { $('#googleBtn').disabled = false; }
  }
  async function exchange(attempt, code) {
    loginMsg('Mengesahkan akaun…');
    const r = await rpc('v3.authExchange', attempt.state, attempt.verifier, code);
    if (!r.ok) { loginMsg(r.error, 'bad'); void prepareGoogle(); return; }
    enter(r.data);
  }
  function beginGoogle(demoId) {
    if (S.token || S.busy) return;
    const attempt = S.pendingGoogle;
    if (!attempt || Date.now() >= attempt.expiresAt) {
      // Live: popup mesti dibuka terus daripada klik, jadi minta pengguna tekan semula selepas sedia.
      // Demo: tiada popup sebenar, jadi teruskan sebaik sahaja state tersedia.
      loginMsg('Menyediakan sesi Google…' + (DEMO ? '' : ' tekan sekali lagi.'));
      const p = prepareGoogle();
      if (DEMO) p.then(() => { if (S.pendingGoogle) beginGoogle(demoId); });
      return;
    }
    S.pendingGoogle = null;
    loginMsg('Membuka pengesahan Google…');
    if (DEMO) {
      window.GSV3_DEMO.googleCode(attempt.state, demoId || 'admin').then(code => exchange(attempt, code));
      return;
    }
    try {
      window.google.accounts.oauth2.initCodeClient({
        client_id: attempt.clientId, scope: 'openid email', ux_mode: 'popup', state: attempt.state, include_granted_scopes: false,
        callback: resp => {
          if (resp?.error || typeof resp?.code !== 'string' || resp.state !== attempt.state) { loginMsg('Pengesahan Google dibatalkan.', 'bad'); void prepareGoogle(); return; }
          void exchange(attempt, resp.code);
        },
        error_callback: err => { loginMsg(err?.type === 'popup_failed_to_open' ? 'Pelayar menyekat tetingkap Google. Benarkan pop-up dan cuba lagi.' : 'Pengesahan Google dibatalkan.', 'bad'); void prepareGoogle(); }
      }).requestCode();
    } catch (_) { loginMsg('Google Sign-In gagal dimulakan.', 'bad'); void prepareGoogle(); }
  }
  function loginMsg(text, tone) { const m = $('#loginMsg'); m.textContent = text || ''; m.className = 'bm-msg' + (tone ? ' ' + tone : ''); }

  function enter(sess) {
    Object.assign(S, { token: sess.token, csrf: sess.csrf, role: sess.role, email: sess.email });
    $('#loginView').hidden = true; $('#dashView').hidden = false; $('#userBox').hidden = false;
    $('#userEmail').textContent = sess.email; $('#userRole').textContent = sess.role;
    $('#userAvatar').textContent = (sess.email || '?').slice(0, 1).toUpperCase();
    $('#newBtn').hidden = S.role !== 'ADMIN';
    $('#readonlyNote').hidden = S.role !== 'URUSETIA';
    loginMsg('');
    void refresh();
  }
  function leave(message) {
    Object.assign(S, { token: '', csrf: '', role: '', email: '', batches: [] });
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
    const nodes = [head, el('div', { class: 'bm-badges', style: 'justify-content:flex-start' }, type), meta];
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
    return el('article', { class: 'bm-card' + (legacy ? ' legacy' : ''), 'data-batch': b.batchId, 'aria-label': b.name }, nodes);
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
    box.append(el('button', { type: 'button', class: 'btn btn-sm btn-outline', 'data-act': 'audit', text: 'Audit', onclick: () => showAudit(b) }));
    return box;
  }

  /* ---------------- Pengesahan sensitif ---------------- */
  function confirmSensitive({ title, batchId, body, okLabel, danger }) {
    const dlg = $('#confirmDlg'), input = $('#cInput'), ok = $('#cOk');
    $('#cTitle').textContent = title; $('#cId').textContent = batchId;
    $('#cBody').replaceChildren(...[].concat(body).map(x => typeof x === 'string' ? el('p', { text: x }) : x));
    ok.textContent = okLabel || 'Sahkan'; ok.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary'); ok.disabled = true;
    input.value = '';
    input.oninput = () => { ok.disabled = input.value.trim().toUpperCase() !== batchId; };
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
      toast('Status tindakan tidak pasti. Senarai dimuat semula. Jangan ulang sebelum menyemak.', 'warn');
      void refresh(); return true;
    }
    return false;
  }

  async function changeStatus(b, to) {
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
    if (!r.ok) { toast(r.error); if (r.code === 'STALE') void refresh(); return; }
    toast(`${b.batchId}: status kini ${GSV3_STATUS_LABELS[r.data.status]}.`, 'ok');
    void refresh();
  }
  async function removeBatch(b) {
    const confirm = await confirmSensitive({ title: 'Padam batch?', batchId: b.batchId, okLabel: 'Padam', danger: true,
      body: [el('p', {}, el('b', { text: b.name })), 'Batch tanpa rekod peserta akan dibuang daripada senarai. Batch_ID tidak akan digunakan semula dan log audit dikekalkan.'] });
    if (!confirm) return;
    const r = await mutate('v3.batchDelete', b.batchId, b.version, confirm);
    if (uncertain(r)) return;
    if (!r.ok) { toast(r.error); void refresh(); return; }
    toast(`${b.batchId} dipadam.`, 'ok'); void refresh();
  }
  async function showAudit(b) {
    $('#aTitle').textContent = b.batchId + ' · ' + b.name;
    $('#auditList').replaceChildren(el('li', { text: 'Memuatkan…' }));
    $('#auditDlg').showModal();
    const r = await call('v3.audit', b.batchId);
    $('#auditList').replaceChildren(...(r.ok ? (r.data.length ? r.data.map(a => el('li', {},
      el('b', { text: a.action.replace('BATCH_', '').replace('_', ' ') + ' · ' + fmtDate(a.at) }), el('span', { text: a.actorEmail + ' (' + a.actorRole + ')' }),
      el('code', { text: a.afterJson }))) : [el('li', { text: 'Tiada rekod audit.' })]) : [el('li', { text: r.error })]));
  }

  /* ---------------- Borang cipta/sunting ---------------- */
  const FORM_FIELDS = ['name', 'programmeYear', 'programmeType', 'startAt', 'endAt', 'registrationOpensAt', 'registrationClosesAt', 'quota', 'feeMyr', 'venue', 'notes'];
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
    const v = b ? gsv3BatchToInput_(b) : { name: '', programmeYear: String(now.getUTCFullYear() + 1), programmeType: 'DAY_PROGRAMME', startAt: '', endAt: '', registrationOpensAt: '', registrationClosesAt: '', quota: '', feeMyr: '', venue: '', notes: '' };
    for (const k of FORM_FIELDS) {
      if (k === 'programmeType') f.querySelectorAll('input[name="programmeType"]').forEach(r => { r.checked = r.value === v.programmeType; r.disabled = !!(b && b.stats.totalRecords > 0); });
      else f.elements[k].value = v[k] === undefined || v[k] === null ? '' : String(v[k]);
    }
    $('#formKicker').textContent = b ? 'Sunting batch' : 'Batch baharu';
    $('#formTitle').textContent = b ? b.name : 'Cipta batch';
    $('#formId').hidden = !b; $('#formId').textContent = b ? 'Batch_ID ' + b.batchId + ' (kekal) · versi ' + b.version : '';
    f.querySelector('#formSubmit .btn-label').textContent = b ? 'Simpan perubahan' : 'Simpan sebagai draf';
    showErrors(null);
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
      r = await mutate('v3.batchUpdate', editing.batchId, patch, editing.version, '');
      if (!r.ok && r.code === 'CONFIRM_REQUIRED') {
        busy(btn, false);
        const reasons = String(r.fields?._confirm || '').split(/(?<=\.)\s+/).filter(Boolean);
        const confirm = await confirmSensitive({ title: 'Sahkan perubahan sensitif', batchId: editing.batchId, okLabel: 'Simpan perubahan',
          body: [el('ul', {}, reasons.map(x => el('li', { text: x })))] });
        if (!confirm) return;
        busy(btn, true);
        r = await mutate('v3.batchUpdate', editing.batchId, patch, editing.version, confirm);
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
    toast(editing ? `${r.data.batchId} dikemas kini (versi ${r.data.version}).` : `Batch ${r.data.batchId} dicipta sebagai draf.`, 'ok');
    void refresh();
  }

  /* ---------------- Mula ---------------- */
  function init() {
    if (DEMO) {
      $('#envRibbon').classList.add('demo');
      $('#envText').textContent = 'MOD DEMO · data rekaan sahaja · tiada sambungan Google atau GS26';
      $('#envChip').textContent = 'DEMO'; $('#envChip').classList.add('demo');
      $('#demoIds').hidden = false; $('#googleBtn').hidden = true;
      $$('[data-demo-id]').forEach(btn => btn.addEventListener('click', () => beginGoogle(btn.dataset.demoId)));
    } else if (!ENDPOINT_RE.test(String(CFG.endpoint || ''))) {
      const n = $('#configNote'); n.hidden = false;
      n.append('Endpoint V3 staging belum dikonfigurasi dalam gsv3-config.js. ', el('a', { href: '?demo=1', text: 'Buka mod demo' }), ' untuk menyemak antara muka dengan data rekaan.');
      $('#googleBtn').disabled = true;
    }
    $('#googleBtn').addEventListener('click', () => beginGoogle());
    $('#logoutBtn').addEventListener('click', logout);
    $('#refreshBtn').addEventListener('click', refresh);
    $('#newBtn').addEventListener('click', () => openForm());
    $('#search').addEventListener('input', e => { S.q = e.target.value; render(); });
    $('#batchForm').addEventListener('submit', submitForm);
    $$('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close('cancel')));
    if (DEMO || ENDPOINT_RE.test(String(CFG.endpoint || ''))) void prepareGoogle();
  }
  /** Mod demo: muat backend tiruan (fail GAS yang sama + gsv3-demo.js) secara berurutan. */
  function loadScripts(list) {
    return list.reduce((p, src) => p.then(() => new Promise((res, rej) => {
      const s = el('script', { src: src + '?v=20261129-v3bm-1' }); s.onload = res; s.onerror = () => rej(new Error(src)); document.head.append(s);
    })), Promise.resolve());
  }
  if (DEMO) loadScripts(['../gas/GsV3MemoryStore.js', '../gas/GsV3Service.js', '../gas/GsV3Auth.js', '../gas/GsV3Api.js', './gsv3-demo.js'])
    .then(init, err => { loginMsg('Mod demo gagal dimuatkan: ' + err.message, 'bad'); });
  else init();
})();
