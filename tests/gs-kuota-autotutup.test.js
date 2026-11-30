'use strict';
// Luar talian (mock): gas/GsKuotaAutoTutup.gs tutup borang bila Batch 2 capai kuota, tidak buka semula,
// dan hanya menyentuh trigger gsqSemakKuota (trigger penomboran gsnOnFormSubmit kekal).
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function test(name, f) { try { f(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }

function setup({ daftar, kuota, accepting = true, triggers = [] }) {
  const st = { accepting, closedMsg: null, triggers: triggers.slice(), created: [], deleted: [], cells: { B4: daftar, C4: kuota } };
  const form = { isAcceptingResponses: () => st.accepting, setAcceptingResponses: v => { st.accepting = v; }, setCustomClosedFormMessage: m => { st.closedMsg = m; } };
  const ss = { getSheetByName: n => n === 'DASHBOARD KUOTA' ? { getRange: a => ({ getValue: () => st.cells[a] }) } : null, getFormUrl: () => 'https://docs.google.com/forms/d/x/edit' };
  const builder = h => { const b = { forSpreadsheet: () => b, onFormSubmit: () => b, timeBased: () => b, everyMinutes: () => b, create: () => { const t = { getHandlerFunction: () => h }; st.triggers.push(t); st.created.push(h); return t; } }; return b; };
  const ctx = vm.createContext({
    console: { log() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { openById: () => ss, flush() {} },
    FormApp: { openByUrl: () => form },
    ScriptApp: { getProjectTriggers: () => st.triggers.slice(), deleteTrigger: t => { st.triggers = st.triggers.filter(x => x !== t); st.deleted.push(t.getHandlerFunction()); }, newTrigger: builder }
  });
  vm.runInContext(read('gas/GsKuotaAutoTutup.gs'), ctx);
  return { st, ctx };
}
const trig = h => ({ getHandlerFunction: () => h });

test('masih ada tempat (80/90): borang kekal dibuka', () => { const { st, ctx } = setup({ daftar: 80, kuota: 90 }); ctx.gsqSemakKuota(); assert.equal(st.accepting, true); });
test('capai kuota (90/90): borang ditutup dengan mesej PENUH', () => { const { st, ctx } = setup({ daftar: 90, kuota: 90 }); ctx.gsqSemakKuota(); assert.equal(st.accepting, false); assert.match(st.closedMsg, /PENUH/); });
test('lebih kuota (91/90): borang ditutup', () => { const { st, ctx } = setup({ daftar: 91, kuota: 90 }); ctx.gsqSemakKuota(); assert.equal(st.accepting, false); });
test('tidak pernah buka semula borang yang ditutup (kuota dinaikkan)', () => { const { st, ctx } = setup({ daftar: 80, kuota: 100, accepting: false }); ctx.gsqSemakKuota(); assert.equal(st.accepting, false); });
test('sel kuota kosong: tiada tindakan', () => { const { st, ctx } = setup({ daftar: 90, kuota: '' }); ctx.gsqSemakKuota(); assert.equal(st.accepting, true); });
test('gsqPasang: trigger gsnOnFormSubmit tidak disentuh; 2 trigger gsqSemakKuota tanpa pendua', () => {
  const gsn = trig('gsnOnFormSubmit');
  const { st, ctx } = setup({ daftar: 80, kuota: 90, triggers: [gsn, trig('gsqSemakKuota')] });
  ctx.gsqPasang(); ctx.gsqPasang();
  assert.ok(st.triggers.includes(gsn));
  assert.ok(!st.deleted.includes('gsnOnFormSubmit'));
  assert.equal(st.triggers.filter(t => t.getHandlerFunction() === 'gsqSemakKuota').length, 2);
});
test('gsqBuang: hanya buang trigger sendiri', () => { const gsn = trig('gsnOnFormSubmit'); const { st, ctx } = setup({ daftar: 1, kuota: 9, triggers: [gsn, trig('gsqSemakKuota')] }); ctx.gsqBuang(); assert.deepEqual(st.triggers, [gsn]); });
test('tiada pertembungan nama global dengan Code.gs / GsNumbering.gs', () => {
  const names = s => new Set([...s.matchAll(/^(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]));
  const prod = new Set([...names(read('gas/Code.gs')), ...names(read('gas/GsNumbering.gs'))]);
  const mine = [...names(read('gas/GsKuotaAutoTutup.gs'))];
  assert.deepEqual(mine.filter(n => prod.has(n)), []);
  assert.ok(mine.every(n => /^(gsq|GSQ_)/.test(n)), 'semua nama berawalan gsq/GSQ_');
});
test('tidak menulis ke sheet', () => { assert.doesNotMatch(read('gas/GsKuotaAutoTutup.gs'), /setValue|appendRow|insertRow|deleteRow|clear\(/); });

console.log(fail ? `FAILED: ${fail} gagal, ${pass} lulus` : `OK: ${pass} lulus (luar talian, mock; bukan bukti integrasi)`);
process.exit(fail ? 1 : 0);
