/**
 * GS26: tutup Google Form pendaftaran secara automatik bila Batch 2 capai kuota.
 * Arahan owner 30 Nov 2026 ("capai je kuota terus tutup dan takleh bukak pon GF").
 *
 * - Baca sahaja tab DASHBOARD KUOTA: B4 = pendaftaran semasa Batch 2, C4 = kuota. Tiada tulisan ke sheet.
 * - Borang TIDAK dibuka semula secara automatik. Jika kuota dinaikkan, buka borang secara manual di Google Forms.
 * - Trigger: onFormSubmit spreadsheet + semakan setiap 5 minit. Hanya trigger dengan handler gsqSemakKuota
 *   disentuh; trigger lain (contoh gsnOnFormSubmit penomboran) TIDAK disentuh.
 * - Tidak dipanggil oleh doPost/doGet; deployment web app sedia ada tidak terjejas.
 * Pasang: jalankan gsqPasang() sekali dari editor. Berhenti: jalankan gsqBuang().
 */
var GSQ_SHEET_ID = '1YOlKCIfBd6FNJji6p4SjQtuBQOqr3zVFbtC2Nj1mwvc';
var GSQ_TAB = 'DASHBOARD KUOTA';
var GSQ_SEL_DAFTAR = 'B4';
var GSQ_SEL_KUOTA = 'C4';
var GSQ_HANDLER = 'gsqSemakKuota';
var GSQ_MESEJ_TUTUP = 'Pendaftaran Generasi Sunnah 2026 Batch 2 (5–6 Disember 2026) telah PENUH. Terima kasih atas sokongan anda.';

function gsqSemakKuota() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var ss = SpreadsheetApp.openById(GSQ_SHEET_ID);
    SpreadsheetApp.flush();
    var tab = ss.getSheetByName(GSQ_TAB);
    if (!tab) return;
    var daftar = Number(tab.getRange(GSQ_SEL_DAFTAR).getValue());
    var kuota = Number(tab.getRange(GSQ_SEL_KUOTA).getValue());
    if (!kuota || isNaN(daftar)) return;
    if (daftar < kuota) return;
    var form = FormApp.openByUrl(ss.getFormUrl());
    if (!form.isAcceptingResponses()) return;
    form.setCustomClosedFormMessage(GSQ_MESEJ_TUTUP);
    form.setAcceptingResponses(false);
    console.log('GSQ: borang ditutup ' + daftar + '/' + kuota);
  } finally {
    lock.releaseLock();
  }
}

function gsqTriggerSendiri_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === GSQ_HANDLER; });
}

/** Jalankan sekali dari editor. Selamat dijalankan semula (tiada trigger pendua). */
function gsqPasang() {
  gsqTriggerSendiri_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger(GSQ_HANDLER).forSpreadsheet(GSQ_SHEET_ID).onFormSubmit().create();
  ScriptApp.newTrigger(GSQ_HANDLER).timeBased().everyMinutes(5).create();
  gsqSemakKuota();
  return gsqTriggerSendiri_().length + ' trigger gsqSemakKuota aktif';
}

/** Buang trigger skrip ini sahaja. Borang dan trigger lain tidak disentuh. */
function gsqBuang() {
  gsqTriggerSendiri_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
}
