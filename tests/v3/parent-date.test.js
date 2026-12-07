'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../../v3/daftar/gsv3-parent.js'), 'utf8');
const util = source.slice(source.indexOf('  const dateOnly ='), source.indexOf('  const todayMyt ='));
const enter = source.slice(source.indexOf('  async function enter('), source.indexOf('  function leave('));
const fillKids = source.slice(source.indexOf('  function fillKids('), source.indexOf('  function onKidPick('));
async function run(birthDate, expected) {
  const elements = Object.fromEntries(['#userBox','#userEmail','#userAvatar','#kidPickBox','#kidPick'].map(id => [id, { replaceChildren(...options) { this.options = options; } }]));
  const context = { Intl, Date, String, clearTimeout, S: {}, elements, step: 0,
    gsv3ValidDate_: d => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0,10) === d,
    $: id => elements[id], loginMsg() {}, prefillGuardian() {},
    el: (tag, props) => ({tag, ...props}), go: async n => { context.step = n; },
    call: async () => ({ok:true,data:{guardian:null,children:[{participantId:'dummy',fullName:'Anak Ujian',birthDate}]}})
  };
  vm.createContext(context);
  vm.runInContext(util + '\n' + fillKids + '\n' + enter + '\nthis.enter = enter; this.fmtDay = fmtDay;', context);
  await context.enter({token:'test',csrf:'test',email:'dummy@example.test'});
  assert.equal(context.step, 10, 'existing parent must reach records');
  assert.equal(context.S.profile.children[0].birthDate, expected);
  assert.ok(elements['#kidPick'].options[1].text.includes(expected ? '2016' : '—'));
}
(async () => {
  for (const [value, expected] of [
    ['2016-01-01', '2016-01-01'],
    ['2016-01-01T00:00:00+08:00', '2016-01-01'],
    ['2016-01-01T00:00:00.000Z', '2016-01-01'],
    ['2016-02-30', ''],
    ['', ''],
    ['invalid', '']
  ]) await run(value, expected);
  console.log('PASS: 6 returning-parent date cases reach Rekod Anak Saya without throwing');
})().catch(e => { console.error(e); process.exitCode = 1; });
