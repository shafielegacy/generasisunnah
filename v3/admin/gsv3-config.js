// Generasi Sunnah V3 — konfigurasi persekitaran frontend Pengurus Batch.
// env 'production' = laman live (tiada reben staging). Jangan letak URL GS26 di sini (diuji).
// OAuth client ID TIDAK disimpan di sini; pelayan memulangkannya bersama nonce sekali guna.
window.GSV3_CONFIG = Object.freeze({
  env: 'production',
  // Web app V3 (projek Apps Script TERIKAT pada sheet V3 sahaja; BUKAN GS26). URL ini bukan rahsia.
  // r4: deployment QA berasingan (staging, batch [QA] sahaja). Digunakan HANYA dengan ?qa=1. Kosong = tiada QA.
  qaEndpoint: '',
  endpoint: 'https://script.google.com/macros/s/AKfycbxrgXXgaVRBNVpDUW_48cHySD923iaXudSTL6TIHXA1r8pgHmUL-dKfiUxiw7_9J0wE_A/exec'
});
