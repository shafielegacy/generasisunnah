/* Generasi Sunnah V3 r6 — check-in kendiri ibu bapa (No. Daftar + 4 digit telefon). Tiada log masuk; pelayan semak tarikh. */
(function () {
  'use strict';
  const CFG = window.GSV3_PARENT_CONFIG || {};
  const ENDPOINT = CFG.endpoint || '';
  const $ = id => document.getElementById(id);
  const form = $('ciForm'), no = $('ciNo'), phone = $('ciPhone'), btn = $('ciBtn'), out = $('ciOut');
  const rid = () => 'ci-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  try { const q = new URLSearchParams(location.search).get('no'); if (q && /^[A-Za-z0-9-]{1,20}$/.test(q)) no.value = q.toUpperCase(); } catch (_) { /* abai */ }
  phone.addEventListener('input', () => { phone.value = phone.value.replace(/\D/g, '').slice(0, 4); });
  function show(kind, title, text) {
    out.hidden = false; out.className = 'ci-out ' + kind; out.textContent = '';
    const b = document.createElement('b'); b.textContent = title; out.appendChild(b);
    if (text) out.appendChild(document.createTextNode(text));
    out.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  async function send(body) {
    if (!ENDPOINT) return { ok: false, code: 'NOT_CONFIGURED', error: 'Check-in belum dibuka.' };
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'follow', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body), signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (_) {
      return { ok: false, code: 'NETWORK', error: 'Sambungan terputus. Semak internet dan tekan Check-in sekali lagi.' };
    } finally { clearTimeout(t); }
  }
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const n = no.value.trim().toUpperCase(), p = phone.value.trim();
    if (!n) { show('err', 'Langkah 1', 'Masukkan No. Daftar peserta.'); no.focus(); return; }
    if (!/^\d{4}$/.test(p)) { show('err', 'Langkah 2', 'Masukkan 4 digit terakhir nombor telefon penjaga.'); phone.focus(); return; }
    if (btn.disabled) return;
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    const label = btn.textContent; btn.textContent = '';
    const sp = document.createElement('span'); sp.className = 'ci-spin'; sp.setAttribute('aria-hidden', 'true');
    btn.append(sp, 'Sedang semak…');
    try {
      const r = await send({ action: 'v3.checkinSelf', args: [n, p], requestId: rid() });
      if (r && r.ok) {
        const d = r.data;
        const when = String(d.checkedInAt || '').slice(11, 16);
        if (d.already) show('warn', 'Kehadiran sudah direkod', d.name + ' · ' + d.batchName + ' · Hari ' + d.dayNo + (when ? ' (jam ' + when + ')' : '') + '. Tiada tindakan lagi diperlukan.');
        else show('ok', 'Check-in berjaya ✓', d.name + ' · ' + d.batchName + ' · Hari ' + d.dayNo + (when ? ' · jam ' + when : '') + '. Terima kasih!');
        phone.value = '';
      } else {
        show(r && r.code === 'NETWORK' ? 'warn' : 'err', 'Check-in tidak berjaya', (r && r.error) || 'Ralat tidak dijangka. Cuba lagi.');
      }
    } finally {
      btn.textContent = label; btn.disabled = false; btn.removeAttribute('aria-busy');
    }
  });
})();
