/**
 * Generasi Sunnah V3 — Stor Google Sheets (spreadsheet V3 STAGING yang berasingan).
 * Setiap jadual = satu tab dengan baris header tepat seperti GSV3_TABLES. Header berubah => gagal tertutup.
 * Nilai disimpan sebagai teks/nombor biasa; tiada formula; tiada pergantungan kedudukan baris untuk ID.
 */
function gsv3SheetStore_(spreadsheet) {
  if (!spreadsheet || typeof spreadsheet.getSheetByName !== 'function') throw new Error('Spreadsheet V3 tidak sah.');
  gsv3AssertNotProductionSheet_(spreadsheet);
  const cache = {};
  const tab = function (table) {
    const d = GSV3_TABLES[table];
    if (!d) throw new Error('Jadual tidak dikenali: ' + table);
    if (cache[table]) return cache[table];
    const sh = spreadsheet.getSheetByName(d.sheet);
    if (!sh) throw GsV3Error('NOT_CONFIGURED', 'Tab ' + d.sheet + ' belum wujud. Jalankan gsv3SetupStaging() dahulu.');
    const head = sh.getRange(1, 1, 1, d.columns.length).getValues()[0].map(String);
    if (head.some(function (h, i) { return h !== d.columns[i]; })) throw GsV3Error('INTEGRITY', 'Header ' + d.sheet + ' telah berubah. Operasi dihentikan.');
    cache[table] = { d: d, sh: sh };
    return cache[table];
  };
  const toCell = function (v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'number') return v;
    const s = String(v);
    // Cegah suntikan formula daripada input pengguna.
    // r3: termasuk tab/CR di hadapan (OWASP CSV injection) dan ruang sebelum aksara formula.
    return /^[\s]*[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) && !/^\+\d{8,15}$/.test(s) ? "'" + s : s;
  };
  const fromRow = function (d, row) {
    const o = {};
    d.columns.forEach(function (c, i) {
      let v = row[i];
      if (v instanceof Date) v = gsv3FormatMyt_(v.getTime());
      if (v === 'TRUE') v = true; else if (v === 'FALSE') v = false;
      o[c] = v;
    });
    return o;
  };
  const rows = function (t) {
    const n = t.sh.getLastRow() - 1;
    if (n < 1) return [];
    return t.sh.getRange(2, 1, n, t.d.columns.length).getValues();
  };
  const store = {
    kind: 'sheets',
    list: function (table) { const t = tab(table); return rows(t).filter(function (r) { return String(r[0]) !== ''; }).map(function (r) { return fromRow(t.d, r); }); },
    get: function (table, id) {
      const t = tab(table);
      const r = rows(t).find(function (x) { return String(x[0]) === String(id); });
      return r ? fromRow(t.d, r) : null;
    },
    insert: function (table, record) {
      const t = tab(table);
      if (!record[t.d.key]) throw new Error('Kunci rekod tiada.');
      if (rows(t).some(function (x) { return String(x[0]) === String(record[t.d.key]); })) throw new Error('Kunci pendua: ' + record[t.d.key]);
      t.sh.appendRow(t.d.columns.map(function (c) { return toCell(record[c]); }));
      return record;
    },
    update: function (table, id, record) {
      const t = tab(table);
      if (record[t.d.key] !== id) throw new Error('Kunci rekod tidak boleh diubah.');
      const all = rows(t);
      const i = all.findIndex(function (x) { return String(x[0]) === String(id); });
      if (i < 0) throw new Error('Rekod tidak dijumpai: ' + id);
      t.sh.getRange(i + 2, 1, 1, t.d.columns.length).setValues([t.d.columns.map(function (c) { return toCell(record[c]); })]);
      return record;
    },
    getMeta: function (key) { const m = store.get('META', key); return m ? String(m.value) : null; },
    setMeta: function (key, value) {
      const m = store.get('META', key);
      const rec = { metaKey: key, value: String(value), updatedAt: gsv3FormatMyt_(Date.now()) };
      if (m) store.update('META', key, rec); else store.insert('META', rec);
    }
  };
  return store;
}

/** Kunci keselamatan: V3 staging TIDAK BOLEH menulis ke spreadsheet GS26 production. */
const GSV3_PRODUCTION_DENYLIST = Object.freeze(['1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc']);
function gsv3AssertNotProductionSheet_(spreadsheet) {
  const id = typeof spreadsheet.getId === 'function' ? String(spreadsheet.getId()) : '';
  if (!id || GSV3_PRODUCTION_DENYLIST.indexOf(id) >= 0) throw GsV3Error('PRODUCTION_LOCK', 'Spreadsheet GS26 production dikunci daripada V3. Gunakan spreadsheet staging berasingan.');
  for (const name of GSV3_FORBIDDEN_SHEETS) {
    if (spreadsheet.getSheetByName(name)) throw GsV3Error('PRODUCTION_LOCK', 'Spreadsheet ini mengandungi tab GS26 "' + name + '". V3 enggan beroperasi.');
  }
}
