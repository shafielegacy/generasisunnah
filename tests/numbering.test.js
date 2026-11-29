'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const src=fs.readFileSync(__dirname+'/../gas/GsNumbering.gs','utf8');
let n=0;
function test(name,fn){fn();n++;console.log('PASS '+name);}
function fresh(){
 const p=new Map();let id=0,writeFault=false,copyFault=false;
 const vals=[Array(20).fill(''),Array(20).fill('')];
 vals[0][2]='Nama penuh';vals[0][18]='No_Resit';vals[0][19]='No_Sijil';
 vals[1][0]='29/11/2026 14:00:00';vals[1][1]='uji';vals[1][2]='UJIAN';
 let formula=false;
 const ss={getId:()=> 'prod',getSheetByName:name=>name==='Daftar GS'?sh:null};
 const sh={getParent:()=>ss,getName:()=> 'Daftar GS',getSheetId:()=>771151197,getLastRow:()=>vals.length,getLastColumn:()=>20,
  getRange(r,c,nr=1,nc=1){return {getDisplayValues:()=>vals.slice(r-1,r-1+nr).map(x=>x.slice(c-1,c-1+nc)),
   getDisplayValue:()=>String(vals[r-1][c-1]),getFormulas:()=>Array.from({length:nr},()=>Array(nc).fill(formula?'=ARRAYFORMULA()':'')),
   setValues(a){if(writeFault)throw Error('write failure');a.forEach((row,i)=>row.forEach((v,j)=>{vals[r-1+i][c-1+j]=v;}));return this;},
   copyTo(){if(copyFault)throw Error('copy failure');formula=false;}};}};
 const props={getProperty:k=>p.has(k)?p.get(k):null,setProperty(k,v){p.set(k,String(v));return props;},deleteProperty:k=>p.delete(k)};
 const x={console,Date,GS_CFG_:{spreadsheetId:'prod'},Logger:{log(){}},PropertiesService:{getScriptProperties:()=>props},
  SpreadsheetApp:{openById:()=>ss,flush(){},CopyPasteType:{PASTE_VALUES:'values'}},
  Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),getUuid:()=> 'qa-'+(++id)},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}};
 vm.createContext(x);vm.runInContext(src,x);
 x.p=p;x.vals=vals;x.c={ss,sh,cR:19,cS:20,cN:3};x.sh=sh;x.ss=ss;
 x.failWrite=v=>{writeFault=v;};x.setFormula=v=>{formula=v;};x.failCopy=v=>{copyFault=v;};
 p.set('FREEZE_STATE','DONE');p.set('GSN_LAST_ISSUED','151');return x;
}
test('R0151 reserved even with no records',()=>assert.equal(fresh().gsnNext_([],0),152));
test('highest existing number and durable counter both respected',()=>{let x=fresh();assert.equal(x.gsnNext_([['GS26_R0200']],170),201);assert.equal(x.gsnNext_([],221),222);});
test('corrupt counter fails closed',()=>assert.throws(()=>fresh().gsnNext_([],'bad'),/Counter/));
test('all existing valid pairs accepted and mismatch rejected',()=>{let x=fresh();assert.equal(x.gsnCheckMap_([['GS26_R0001','GS26_S0001','A']]).length,0);assert.equal(x.gsnCheckMap_([['GS26_R0001','GS26_S0002','A']]).length,1);});
test('duplicate receipts rejected',()=>{let x=fresh();assert(x.gsnCheckMap_([['GS26_R0001','GS26_S0001','A'],['GS26_R0001','GS26_S0001','B']]).some(v=>v.includes('pendua')));});
test('real allocation writes a permanent pair from 152',()=>{let x=fresh(),r=x.gsnAssignAt_(x.c,2,'t');assert.equal(r.receipt,'GS26_R0152');assert.equal(x.vals[1][19],'GS26_S0152');assert.equal(x.p.get('GSN_LAST_ISSUED'),'152');});
test('duplicate event never consumes a second number',()=>{let x=fresh();x.gsnAssignAt_(x.c,2,'t');assert.equal(x.gsnAssignAt_(x.c,2,'t').assigned,false);assert.equal(x.p.get('GSN_LAST_ISSUED'),'152');});
test('deleting highest row cannot reuse issued number',()=>{let x=fresh();x.gsnAssignAt_(x.c,2,'t');x.vals[1][18]='';x.vals[1][19]='';x.vals[1][2]='NEW PERSON';assert.equal(x.gsnAssignAt_(x.c,2,'t').receipt,'GS26_R0153');});
test('sheet write failure keeps reservation and retry uses it',()=>{let x=fresh();x.failWrite(true);assert.throws(()=>x.gsnAssignAt_(x.c,2,'t'),/write failure/);assert.equal(x.p.get('GSN_LAST_ISSUED'),'152');x.failWrite(false);assert.equal(x.gsnAssignAt_(x.c,2,'t').receipt,'GS26_R0152');});
test('partial certificate cannot be overwritten',()=>{let x=fresh();x.vals[1][19]='GS26_S0099';assert.throws(()=>x.gsnAssignAt_(x.c,2,'t'),/Pasangan/);assert.equal(x.p.get('GSN_LAST_ISSUED'),'151');});
test('formula barrier rejects new assignment',()=>{let x=fresh();x.setFormula(true);assert.throws(()=>x.gsnAssignAt_(x.c,2,'t'),/belum sedia/);});
test('new snapshot commits chunks and validates checksum',()=>{let x=fresh(),s=x.gsnSnapshotData_(x.c);x.gsnSaveSnap_(s);assert.deepEqual(JSON.parse(JSON.stringify(x.gsnLoadSnap_())),JSON.parse(JSON.stringify(s)));});
test('missing snapshot chunk fails closed',()=>{let x=fresh();x.gsnSaveSnap_(x.gsnSnapshotData_(x.c));const m=JSON.parse(x.p.get('GSN_SNAPSHOT_MANIFEST'));x.p.delete('GSN_SNAP_'+m.generation+'_0');assert.throws(()=>x.gsnLoadSnap_(),/hilang/);});
test('tampered snapshot rejected',()=>{let x=fresh();x.gsnSaveSnap_(x.gsnSnapshotData_(x.c));const m=JSON.parse(x.p.get('GSN_SNAPSHOT_MANIFEST'));x.p.set('GSN_SNAP_'+m.generation+'_0','bad');assert.throws(()=>x.gsnLoadSnap_(),/Checksum/);});
test('recovery refuses changed identity before any write',()=>{let x=fresh();x.gsnSaveSnap_(x.gsnSnapshotData_(x.c));x.p.set('FREEZE_STATE','SNAPSHOTTED');x.vals[1][2]='CHANGED';assert.throws(()=>x.gsnResumeFreeze(),/Identiti/);});
test('recovery refuses newer allocated numbers',()=>{let x=fresh();x.gsnSaveSnap_(x.gsnSnapshotData_(x.c));x.p.set('FREEZE_STATE','SNAPSHOTTED');x.p.set('GSN_LAST_ISSUED','152');assert.throws(()=>x.gsnResumeFreeze(),/Nombor baharu/);});
test('rollback can never reintroduce ARRAYFORMULA',()=>assert.throws(()=>fresh().gsnRollback(),/tidak dibenarkan/));
test('only a genuine matching installable event is accepted',()=>{let x=fresh();x.p.set('GSN_TRIGGER_UID','real');assert.throws(()=>x.gsnOnFormSubmit({range:x.sh.getRange(2,1),source:x.ss,triggerUid:'wrong'}),/Event installable/);});
console.log(n+' numbering tests passed; offline checks only.');
