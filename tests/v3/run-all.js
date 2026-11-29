'use strict';
// Jalankan SEMUA ujian (GS26 sedia ada + V3) dan cetak ringkasan PASS/FAIL. Luar talian; tiada akses production.
// node tests/v3/run-all.js
const { spawnSync } = require('node:child_process'), path = require('node:path'), fs = require('node:fs');
const root = path.join(__dirname, '..', '..');
const suites = [...fs.readdirSync(path.join(root, 'tests')).filter(f => f.endsWith('.test.js')).map(f => 'tests/' + f),
  ...fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).map(f => 'tests/v3/' + f)];
let bad = 0;
for (const s of suites) {
  const r = spawnSync(process.execPath, [s], { cwd: root, encoding: 'utf8', timeout: 300000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const pass = (out.match(/^PASS /gm) || []).length, fail = (out.match(/^FAIL /gm) || []).length;
  const ok = r.status === 0 && fail === 0;
  if (!ok) bad++;
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + s.padEnd(42) + ' ' + pass + ' lulus' + (fail ? ', ' + fail + ' gagal' : '') + (r.status ? ' (exit ' + r.status + ')' : ''));
  if (!ok) console.log(out.split('\n').filter(l => /^FAIL|Error/.test(l)).slice(0, 8).join('\n'));
}
console.log(bad ? bad + ' suite GAGAL' : 'SEMUA ' + suites.length + ' suite PASS');
process.exitCode = bad ? 1 : 0;
