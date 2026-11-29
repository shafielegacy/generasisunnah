/**
 * Generasi Sunnah V3 — Stor dalam memori (ujian luar talian dan mod demo pelayar SAHAJA).
 * Antara muka sama dengan GsV3SheetStore: list/get/insert/update/getMeta/setMeta.
 * Rekod disalin (deep copy) masuk/keluar supaya pemanggil tidak boleh mengubah stor secara tidak sengaja.
 */
function gsv3MemoryStore_(seed) {
  const data = {};
  const meta = {};
  const copy = function (x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); };
  const def = function (table) {
    const d = GSV3_TABLES[table];
    if (!d) throw new Error('Jadual tidak dikenali: ' + table);
    if (!data[table]) data[table] = [];
    return d;
  };
  const store = {
    kind: 'memory',
    list: function (table) { def(table); return copy(data[table]); },
    get: function (table, id) {
      const d = def(table);
      const r = data[table].find(function (x) { return x[d.key] === id; });
      return r ? copy(r) : null;
    },
    insert: function (table, record) {
      const d = def(table);
      const id = record[d.key];
      if (!id) throw new Error('Kunci rekod tiada: ' + d.key);
      if (data[table].some(function (x) { return x[d.key] === id; })) throw new Error('Kunci pendua: ' + id);
      const clean = {};
      d.columns.forEach(function (c) { clean[c] = record[c] === undefined ? '' : record[c]; });
      data[table].push(copy(clean));
      store.writes++;
      return copy(clean);
    },
    update: function (table, id, record) {
      const d = def(table);
      const i = data[table].findIndex(function (x) { return x[d.key] === id; });
      if (i < 0) throw new Error('Rekod tidak dijumpai: ' + id);
      if (record[d.key] !== id) throw new Error('Kunci rekod tidak boleh diubah.');
      const clean = {};
      d.columns.forEach(function (c) { clean[c] = record[c] === undefined ? '' : record[c]; });
      data[table][i] = copy(clean);
      store.writes++;
      return copy(clean);
    },
    getMeta: function (key) { return Object.prototype.hasOwnProperty.call(meta, key) ? meta[key] : null; },
    setMeta: function (key, value) { meta[key] = String(value); store.writes++; },
    writes: 0
  };
  if (seed) Object.keys(seed).forEach(function (t) { seed[t].forEach(function (r) { store.insert(t, r); }); });
  store.writes = 0;
  return store;
}

/** Kunci tiruan: mengesan jika kod cuba masuk semula ke bahagian kritikal (bukti penyirian). */
function gsv3MemoryLock_() {
  const lock = { held: false, acquired: 0, refuseNext: false,
    withLock: function (fn) {
      if (lock.refuseNext) { lock.refuseNext = false; throw GsV3Error('BUSY', 'Sistem sedang sibuk. Cuba lagi sebentar.'); }
      if (lock.held) throw new Error('LOCK VIOLATION: bahagian kritikal dimasuki serentak');
      lock.held = true; lock.acquired++;
      try { return fn(); } finally { lock.held = false; }
    } };
  return lock;
}
