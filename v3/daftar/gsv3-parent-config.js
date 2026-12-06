// Generasi Sunnah V3 — konfigurasi portal ibu bapa (r3).
// ENDPOINT SENGAJA KOSONG: portal ibu bapa BELUM dilepaskan (perlu OWNER GO). Pelayan production juga menolak semua
// tindakan ibu bapa (FEATURE_DISABLED, dikunci dalam kod). QA: jalankan di localhost dengan ?demo=1, atau set
// localStorage 'gsv3QaEndpoint' kepada URL /exec deployment STAGING (localhost sahaja; diabaikan di laman awam).
window.GSV3_PARENT_CONFIG = Object.freeze({
  env: 'staging',
  endpoint: '',
  // r4: deployment QA berasingan; digunakan HANYA dengan ?qa=1 (pelayan QA menerima batch [QA] sahaja).
  qaEndpoint: ''
});
