// Generasi Sunnah V3 — konfigurasi portal ibu bapa (r3).
// ENDPOINT SENGAJA KOSONG: portal ibu bapa BELUM dilepaskan (perlu OWNER GO). Pelayan production juga menolak semua
// tindakan ibu bapa (FEATURE_DISABLED, dikunci dalam kod). QA: jalankan di localhost dengan ?demo=1, atau set
// localStorage 'gsv3QaEndpoint' kepada URL /exec deployment STAGING (localhost sahaja; diabaikan di laman awam).
// 6 Dis 2026: OWNER GO Burn — portal disambung ke backend V3 production. Pendaftaran baharu hanya apabila ADMIN
// menekan Buka di Pentadbir (suis pelayan, lalai TUTUP). Endpoint sama dengan Pentadbir (projek GAS terikat sheet V3).
window.GSV3_PARENT_CONFIG = Object.freeze({
  env: 'production',
  endpoint: 'https://script.google.com/macros/s/AKfycbxrgXXgaVRBNVpDUW_48cHySD923iaXudSTL6TIHXA1r8pgHmUL-dKfiUxiw7_9J0wE_A/exec',
  // r4: deployment QA berasingan; digunakan HANYA dengan ?qa=1 (pelayan QA menerima batch [QA] sahaja).
  qaEndpoint: ''
});
