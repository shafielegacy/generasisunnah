'use strict';
// Hasilkan v3/gas/dist/GsV3Bundle.gs: SATU fail untuk ditampal ke projek Apps Script V3 yang TERIKAT pada
// spreadsheet V3 staging. Jalankan: node v3/gas/build-bundle.js  (ujian memastikan dist sentiasa terkini)
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const DIR = __dirname;
const FILES = ['GsV3Schema.js', 'GsV3Domain.js', 'GsV3ParentDomain.js', 'GsV3Service.js', 'GsV3Parent.js', 'GsV3Pdf.js', 'GsV3Docs.js', 'GsV3Attendance.js', 'GsV3Auth.js', 'GsV3Api.js', 'GsV3SheetStore.js', 'GsV3Drive.js', 'GsV3Main.js', 'GsV3QaSelfTest.js'];
function build() {
  const parts = FILES.map(f => '// ===== ' + f + ' =====\n' + fs.readFileSync(path.join(DIR, f), 'utf8').trimEnd() + '\n');
  const body = parts.join('\n');
  const digest = crypto.createHash('sha256').update(body).digest('hex').slice(0, 16);
  return '/* Generasi Sunnah V3 STAGING — himpunan pelayan (dijana, JANGAN sunting terus; sunting v3/gas/*.js).\n' +
    ' * Tampal ke: spreadsheet "GS V3 STAGING" > Extensions > Apps Script (projek TERIKAT). BUKAN projek GS26.\n' +
    ' * Kandungan sha256/16: ' + digest + '\n */\n' + body;
}
if (require.main === module) {
  fs.writeFileSync(path.join(DIR, 'dist', 'GsV3Bundle.gs'), build());
  console.log('dist/GsV3Bundle.gs dikemas kini');
}
module.exports = { build, FILES };
