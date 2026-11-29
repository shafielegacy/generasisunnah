'use strict';
// Offline QA: card and list use ONE source and ONE matching rule; orphans/duplicates are
// reported, never counted; corrections live in an append-only tab and never edit KEHADIRAN_GS.
// Fixture = shape of Batch 1 Hari 1 on 29 Nov 2026 (70 registered, 69 rows, R0004 x2, R0151 orphan).
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const gs=fs.readFileSync(path.resolve(__dirname,'..','gas/Code.gs'),'utf8');
let n=0;function test(label,fn){fn();console.log('PASS',label);n++;}
const pad=i=>'GS26_R'+String(i).padStart(4,'0');
// 70 Batch 1 participants: R0001..R0067, plus R0077, R0149, R0150 (no Hari 1 record), all batch 1.
const ROSTER=[...Array.from({length:67},(_,i)=>pad(i+1)),'GS26_R0077','GS26_R0149','GS26_R0150'];
const ROWS=()=>{const r=ROSTER.slice(0,67).map((x,i)=>['id'+i,'b1d1',x]);
  r.push(['dupAmmar','b1d1','GS26_R0004']);r.push(['dummy1229','b1d1','GS26_R0151']);
  r.push(['d2','b1d2','GS26_R0077']);return r;};
const CORR_HEAD=['Pembetulan_ID','Tindakan','Sesi','Checkin_ID_Asal','No_Resit_Betul','Sebab_Bukti','Disahkan_Oleh','Waktu'];
function fresh(corr){
  const c={Date,console};vm.createContext(c);vm.runInContext(gs,c);
  c.__rows=ROWS();c.__roster=ROSTER;c.__corr=corr;
  vm.runInContext(`
    function mkSheet(getRows,width){return {getLastRow:()=>getRows().length,
      getRange:(r,col,nr,nc)=>({getDisplayValues:()=>getRows().slice(r-1,r-1+nr).map(x=>x.slice(col-1,col-1+nc))})};}
    var appended=[];
    var att=mkSheet(()=>[['Checkin_ID','Sesi','No_Resit','Waktu_Checkin','Kaedah','Direkod_Oleh','Nota']].concat(__rows.map(x=>x.concat(['','','','']))));
    att.appendRow=r=>{appended.push(r);__rows.push([r[0],r[1],r[2]]);};
    var corrSheet=__corr?mkSheet(()=>__corr):null;
    var ss={getSheetByName:n=>n==='KEHADIRAN_PEMBETULAN'?corrSheet:null};
    att.getParent=()=>ss;
    gsAttendance_=()=>att;
    SpreadsheetApp={openById:()=>ss,flush(){}};
    ScriptApp={getService:()=>({getUrl:()=>''})};
    LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})};
    Utilities={getUuid:()=>'uuid'};
    gsStaff_=()=>{};gsOpen_=()=>true;gsRequireEvent_=k=>gsSession_(k);
    gsRoster_=()=>__roster.map(r=>({receipt:r,name:'P '+r,batch:1,phoneDigits:'0120000000'}));
  `,c);
  return c;}
const snap=(c,q='')=>JSON.parse(JSON.stringify(c.gsStaffSnapshot('t','b1d1',q)));
const listCount=s=>s.people.filter(p=>p.present).length;

test('BEFORE fix reproduced: raw unique = 68 (card lama), sepadan = 67 (filter lama)',()=>{const s=snap(fresh());
  assert.equal(s.audit.rawRecords,69);assert.equal(s.audit.uniqueReceipts,68);assert.equal(s.audit.duplicates,1);});
test('card == list: kedua-dua 67 / 70, 3 belum hadir',()=>{const s=snap(fresh());
  assert.equal(s.total,70);assert.equal(s.present,67);assert.equal(listCount(s),67);
  assert.equal(s.people.filter(p=>!p.present).map(p=>p.receipt).join(),'GS26_R0077,GS26_R0149,GS26_R0150');});
test('orphan R0151 dilaporkan, tidak dikira',()=>{const s=snap(fresh());assert.deepEqual(s.audit.orphans,['GS26_R0151']);});
test('sesi lain (b1d2) tidak bocor ke b1d1',()=>{const s=snap(fresh());assert.equal(s.people.find(p=>p.receipt==='GS26_R0077').present,false);});
test('carian tidak mengubah kad',()=>{const s=snap(fresh(),'R0150');assert.equal(s.present,67);assert.equal(s.people.length,1);});
test('tiada tab pembetulan = tiada perubahan (serasi dengan production sekarang)',()=>{const s=snap(fresh(null));assert.equal(s.present,67);});
test('pembetulan: PADAN_SEMULA + BATAL + PENGESAHAN -> 70/70, KEHADIRAN_GS tidak diubah',()=>{
  const corr=[CORR_HEAD,
    ['P1','PADAN_SEMULA','b1d1','id66','GS26_R0150','QR 08:14 = slip lama Adeeb','OWNER','29/11/2026'],
    ['P2','BATAL','b1d1','dummy1229','','PESERTA DUMMY','OWNER','29/11/2026'],
    ['P3','PENGESAHAN','b1d1','','GS26_R0067','OWNER sahkan hadir','OWNER','29/11/2026'],
    ['P4','PENGESAHAN','b1d1','','GS26_R0077','OWNER sahkan hadir','OWNER','29/11/2026'],
    ['P5','PENGESAHAN','b1d1','','GS26_R0149','OWNER sahkan hadir','OWNER','29/11/2026']];
  const c=fresh(corr);const before=JSON.stringify(c.__rows);const s=snap(c);
  assert.equal(s.present,70);assert.equal(listCount(s),70);assert.deepEqual(s.audit.orphans,[]);
  assert.equal(s.audit.remapped,1);assert.equal(s.audit.dropped,1);assert.equal(s.audit.attested,3);
  assert.equal(JSON.stringify(c.__rows),before);});
test('PENGESAHAN untuk sesi lain tidak dikira',()=>{
  const c=fresh([CORR_HEAD,['P1','PENGESAHAN','b1d2','','GS26_R0149','x','OWNER','29/11/2026 13:00:00']]);assert.equal(snap(c).present,67);});
test('tindakan tidak dikenali gagal tertutup',()=>{
  const c=fresh([CORR_HEAD,['P1','HADIR_SEMUA','b1d1','','GS26_R0149','x','OWNER','29/11/2026 13:00:00']]);assert.throws(()=>snap(c),/Pembetulan tidak lengkap/);});
test('header pembetulan berubah -> gagal tertutup',()=>{
  const c=fresh([['X'].concat(CORR_HEAD.slice(1))]);assert.throws(()=>c.gsStaffSnapshot('t','b1d1',''),/Header KEHADIRAN_PEMBETULAN/);});
test('tulis: dedup ikut set efektif (resit dipadan semula dianggap sudah hadir)',()=>{
  const c=fresh([CORR_HEAD,['P1','PADAN_SEMULA','b1d1','id66','GS26_R0150','x','OWNER','29/11/2026 13:00:00']]);
  vm.runInContext("gsSession_=k=>({key:k,batch:1})",c);
  const r=c.gsWriteCheckin_('b1d1','GS26_R0150','URUS SETIA','URUS SETIA');assert.equal(r.already,true);
  assert.equal(vm.runInContext('appended.length',c),0);});
console.log(`\n${n} reconciliation tests passed.`);

test('PENGESAHAN_OWNER diterima dengan sumber, pelulus dan waktu',()=>{
  const c=fresh([CORR_HEAD,['P6','PENGESAHAN_OWNER','b1d1','','GS26_R0149','OWNER mengesahkan maklumat urusetia','OWNER Burn','29/11/2026 13:00:00']]);
  assert.equal(snap(c).present,68);assert.equal(snap(c).audit.attested,1);});
test('pengesahan tanpa bukti atau waktu ditolak',()=>{
  for(const ix of [5,6,7]){const row=['P7','PENGESAHAN_OWNER','b1d1','','GS26_R0149','x','OWNER','29/11/2026'];
    row[ix]='';assert.throws(()=>snap(fresh([CORR_HEAD,row])),/Pembetulan tidak lengkap/);}});
test('PADAN_SEMULA tidak boleh menukar rekod sesi lain',()=>{
  const c=fresh([CORR_HEAD,['P8','PADAN_SEMULA','b1d2','id66','GS26_R0150','x','OWNER','29/11/2026']]);
  assert.throws(()=>snap(c),/Rekod asal pembetulan tidak sepadan/);});
test('dua pembetulan untuk satu rekod asal ditolak',()=>{
  const c=fresh([CORR_HEAD,['P9','PADAN_SEMULA','b1d1','id66','GS26_R0150','x','OWNER','29/11/2026'],
    ['P10','BATAL','b1d1','id66','','x','OWNER','29/11/2026']]);
  assert.throws(()=>snap(c),/Pembetulan bercanggah/);});
test('Dummy dalam roster juga dikecualikan daripada statistik rasmi',()=>{
  const c=fresh();c.__roster.push('GS26_R0151');const s=snap(c);
  assert.equal(s.total,70);assert.equal(s.present,67);assert.equal(s.people.some(p=>p.receipt==='GS26_R0151'),false);});
console.log('16 reconciliation tests passed.');
