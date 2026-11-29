// Generasi Sunnah V3 — konfigurasi persekitaran frontend Pengurus Batch.
// Kosong secara lalai: tiada endpoint dikodkan keras. Isikan URL web app V3 STAGING selepas
// deployment (lihat docs/GS_V3_ARCHITECTURE_2026-11-29.md §8). Jangan letak URL GS26 production di sini.
// OAuth client ID TIDAK disimpan di sini; pelayan memulangkannya bersama `state` sekali guna.
window.GSV3_CONFIG = Object.freeze({
  env: 'staging',
  // Web app V3 (projek Apps Script TERIKAT pada sheet V3 sahaja; BUKAN GS26). URL ini bukan rahsia.
  endpoint: 'https://script.google.com/macros/s/AKfycbxrgXXgaVRBNVpDUW_48cHySD923iaXudSTL6TIHXA1r8pgHmUL-dKfiUxiw7_9J0wE_A/exec'
});
