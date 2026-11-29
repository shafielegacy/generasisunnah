/**
 * GS26 permanent numbering — owner-controlled production migration.
 * Writes only No_Resit / No_Sijil. Attendance, payments and AutoCrat outputs are never written.
 * Existing public web-app deployment is independent; installable triggers execute project HEAD.
 */
var GSN_CFG={SHEET:'Daftar GS',H_RESIT:'No_Resit',H_SIJIL:'No_Sijil',H_NAMA:'Nama penuh',FLOOR_NEXT:152,
  QA_SHEET:'GS26_NUMBERING_QA',QA_KEY:'GS26-NUMBERING-QA-20261129'};
function gsnProps_(){return PropertiesService.getScriptProperties();}
function gsnFmtR_(n){return 'GS26_R'+String(n).padStart(4,'0');}
function gsnFmtS_(n){return 'GS26_S'+String(n).padStart(4,'0');}
function gsnParseR_(s){var m=/^GS26_R(\d{4,})$/.exec(String(s||''));return m?Number(m[1]):null;}
function gsnHash_(v){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(v))
  .map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');}
function gsnNext_(rows,last){
  var max=Math.max(GSN_CFG.FLOOR_NEXT-1,Number(last||0));
  if(!Number.isSafeInteger(max))throw new Error('Counter tidak sah.');
  rows.forEach(function(r){var n=gsnParseR_(r[0]);if(n!==null)max=Math.max(max,n);});
  return max+1;
}
function gsnCheckMap_(rows){
  var errors=[],seen={};
  rows.forEach(function(r,i){
    var res=String(r[0]||''),cert=String(r[1]||''),name=String(r[2]||'').trim();
    if(!res&&!cert)return;
    var n=gsnParseR_(res);
    if(n===null||!Number.isSafeInteger(n)||cert!==gsnFmtS_(n))errors.push('Pasangan tidak sah pada baris '+(i+2));
    if(!name)errors.push('Nombor tanpa nama pada baris '+(i+2));
    if(seen[res])errors.push('Nombor pendua '+res);seen[res]=true;
  });return errors;
}
function gsnCtx_(sheet,recovery){
  var ss=SpreadsheetApp.openById(GS_CFG_.spreadsheetId),sh=sheet||ss.getSheetByName(GSN_CFG.SHEET);
  if(!sh||sh.getParent().getId()!==ss.getId())throw new Error('Spreadsheet penomboran tidak sepadan.');
  var h=sh.getRange(1,1,1,Math.max(20,sh.getLastColumn())).getDisplayValues()[0];
  if(h[2]!==GSN_CFG.H_NAMA||(!recovery&&(h[18]!==GSN_CFG.H_RESIT||h[19]!==GSN_CFG.H_SIJIL)))throw new Error('Header C/S/T tidak sepadan.');
  return {ss:ss,sh:sh,cN:3,cR:19,cS:20,isQa:sh.getName()===GSN_CFG.QA_SHEET};
}
function gsnRead_(c){
  var n=Math.max(0,c.sh.getLastRow()-1);if(!n)return [];
  var st=c.sh.getRange(2,19,n,2).getDisplayValues(),names=c.sh.getRange(2,3,n,1).getDisplayValues();
  return st.map(function(r,i){return [r[0],r[1],names[i][0]];});
}
function gsnIdentity_(c,row){return gsnHash_(c.sh.getRange(row,1,1,18).getDisplayValues()[0]);}
function gsnIsFormula_(c){return c.sh.getRange(1,19,Math.max(1,c.sh.getLastRow()),2).getFormulas()
  .some(function(r){return r.some(function(f){return !!f;});});}
function gsnAutomationOff_(ss){
  var sh=ss.getSheetByName('DO NOT DELETE - AutoCrat Job Settings');if(!sh)throw new Error('Tetapan AutoCrat tidak dijumpai.');
  var v=sh.getDataRange().getDisplayValues(),h=v[0],cf=h.indexOf('Run On Form Trigger'),ct=h.indexOf('Run On Time Trigger');
  if(cf<0||ct<0)throw new Error('Header trigger AutoCrat tidak sepadan.');
  if(v.slice(1).some(function(r){return r[0]&&(String(r[cf]).toUpperCase()==='TRUE'||String(r[ct]).toUpperCase()==='TRUE');}))
    throw new Error('Job AutoCrat masih automatik; hentikan dahulu.');
}
function gsnSnapshotData_(c){
  var n=c.sh.getLastRow(),a=c.sh.getRange(1,1,n,18).getDisplayValues();
  return {version:2,spreadsheet:c.ss.getId(),sheet:c.sh.getSheetId(),rows:n,
    pairs:c.sh.getRange(1,19,n,2).getDisplayValues(),identities:a.map(gsnHash_),createdAt:new Date().toISOString()};
}
function gsnSnapshotFingerprint_(s){return gsnHash_([s.spreadsheet,s.sheet,s.rows,s.pairs,s.identities]);}
function gsnSaveSnap_(snap){
  var p=gsnProps_(),json=JSON.stringify(snap),generation=Utilities.getUuid().replace(/-/g,''),parts=[];
  for(var i=0;i<json.length;i+=1500)parts.push(json.slice(i,i+1500));
  parts.forEach(function(part,i){p.setProperty('GSN_SNAP_'+generation+'_'+i,part);});
  var manifest={generation:generation,count:parts.length,hash:gsnHash_(json)};
  p.setProperty('GSN_SNAPSHOT_MANIFEST',JSON.stringify(manifest));
  if(JSON.stringify(gsnLoadSnap_())!==json)throw new Error('Snapshot gagal disahkan. Tiada freeze dibenarkan.');
}
function gsnLoadSnap_(){
  var p=gsnProps_(),raw=p.getProperty('GSN_SNAPSHOT_MANIFEST');if(!raw)throw new Error('Tiada snapshot pemulihan.');
  var m=JSON.parse(raw),json='';
  for(var i=0;i<m.count;i++){var part=p.getProperty('GSN_SNAP_'+m.generation+'_'+i);if(part===null)throw new Error('Kepingan snapshot hilang.');json+=part;}
  if(gsnHash_(json)!==m.hash)throw new Error('Checksum snapshot tidak sepadan.');return JSON.parse(json);
}
function gsnHistoricalCheck_(c,snap){
  var now=gsnRead_(c),byReceipt={},errors=gsnCheckMap_(now),ids=now.length?c.sh.getRange(2,1,now.length,18).getDisplayValues().map(gsnHash_):[];
  now.forEach(function(r,i){if(r[0])byReceipt[r[0]]={cert:r[1],identity:ids[i]};});
  snap.pairs.slice(1).forEach(function(pair,i){
    if(!pair[0])return;
    var x=byReceipt[pair[0]];
    if(!x||x.cert!==pair[1]||x.identity!==snap.identities[i+1])errors.push('Pemetaan sejarah berubah: '+pair[0]);
  });return errors;
}
function gsnFreezeDryRun(){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    var c=gsnCtx_();gsnAutomationOff_(c.ss);
    var rows=gsnRead_(c),errors=gsnCheckMap_(rows);
    if(rows.some(function(r){return String(r[2]||'').trim()&&!r[0];}))errors.push('Peserta lama tanpa nombor.');
    if(errors.length)throw new Error(errors.join('; '));
    var snap=gsnSnapshotData_(c),fp=gsnSnapshotFingerprint_(snap);
    gsnProps_().setProperty('GSN_DRYRUN_FP',fp);
    Logger.log(JSON.stringify({dryRun:'PASS',numbered:rows.filter(function(r){return !!r[0];}).length,formula:gsnIsFormula_(c),
      next:gsnFmtR_(gsnNext_(rows,gsnProps_().getProperty('GSN_LAST_ISSUED'))),fingerprint:fp}));
    return true;
  }finally{lock.releaseLock();}
}
function gsnFreezeApply(){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    var c=gsnCtx_(),p=gsnProps_(),state=p.getProperty('FREEZE_STATE')||'';
    if(state==='DONE')throw new Error('Sudah beku; gunakan gsnSelfTest.');
    if(state)throw new Error('Freeze belum lengkap; gunakan gsnResumeFreeze.');
    gsnAutomationOff_(c.ss);
    var snap=gsnSnapshotData_(c),rows=gsnRead_(c),errors=gsnCheckMap_(rows);
    if(errors.length||gsnSnapshotFingerprint_(snap)!==p.getProperty('GSN_DRYRUN_FP'))throw new Error('Dry-run tidak sepadan; jalankan semula.');
    if(!gsnIsFormula_(c))throw new Error('Tiada formula untuk dibekukan.');
    gsnSaveSnap_(snap);
    p.setProperty('GSN_LAST_ISSUED',String(gsnNext_(rows,p.getProperty('GSN_LAST_ISSUED'))-1));
    p.setProperty('FREEZE_STATE','SNAPSHOTTED');
    var rg=c.sh.getRange(1,19,snap.rows,2);
    rg.copyTo(rg,SpreadsheetApp.CopyPasteType.PASTE_VALUES,false);
    SpreadsheetApp.flush();
    if(gsnIsFormula_(c)||JSON.stringify(rg.getDisplayValues())!==JSON.stringify(snap.pairs)||gsnHistoricalCheck_(c,snap).length)
      throw new Error('Freeze tidak lengkap; gunakan gsnResumeFreeze.');
    p.setProperty('FREEZE_STATE','DONE');
    Logger.log(JSON.stringify({freeze:'PASS',numbered:rows.filter(function(r){return !!r[0];}).length,
      snapshotVerified:true,lastIssued:Number(p.getProperty('GSN_LAST_ISSUED')),headers:rg.getDisplayValues()[0]}));
  }finally{lock.releaseLock();}
}
function gsnResumeFreeze(){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    var c=gsnCtx_(null,true),p=gsnProps_(),snap=gsnLoadSnap_();
    if(snap.sheet!==c.sh.getSheetId()||snap.spreadsheet!==c.ss.getId())throw new Error('Snapshot sumber tidak sepadan.');
    if(p.getProperty('FREEZE_STATE')==='DONE'){
      var errors=gsnHistoricalCheck_(c,snap);if(errors.length)throw new Error(errors.join('; '));
      Logger.log('RECOVERY VERIFIED: DONE, tiada penulisan.');return;
    }
    var a=c.sh.getRange(1,1,snap.rows,18).getDisplayValues().map(gsnHash_);
    if(JSON.stringify(a)!==JSON.stringify(snap.identities))throw new Error('Identiti/susunan berubah; recovery ditolak sebelum menulis.');
    if(Number(p.getProperty('GSN_LAST_ISSUED'))>gsnNext_(snap.pairs.slice(1),151)-1)throw new Error('Nombor baharu telah dikeluarkan; recovery posisi ditolak.');
    var rg=c.sh.getRange(1,19,snap.rows,2),now=rg.getDisplayValues();
    if(now.some(function(r,i){return r.some(function(v,j){return v&&v!==snap.pairs[i][j];});}))throw new Error('Nilai bercanggah; semakan manual diperlukan.');
    if(gsnIsFormula_(c))rg.copyTo(rg,SpreadsheetApp.CopyPasteType.PASTE_VALUES,false);
    if(gsnIsFormula_(c))throw new Error('Formula masih aktif; recovery tidak menulis ganti array.');
    rg.setValues(snap.pairs);SpreadsheetApp.flush();
    if(gsnHistoricalCheck_(c,snap).length)throw new Error('Recovery gagal disahkan.');
    p.setProperty('FREEZE_STATE','DONE');Logger.log('RECOVERY PASS: nombor statik dipulihkan daripada snapshot.');
  }finally{lock.releaseLock();}
}
function gsnRollback(){throw new Error('Rollback kepada ARRAYFORMULA tidak dibenarkan. Gunakan gsnResumeFreeze untuk recovery statik sahaja.');}
function gsnAssignAt_(c,row,triggerUid){
  if(gsnProps_().getProperty('FREEZE_STATE')!=='DONE'||gsnIsFormula_(c))throw new Error('Penomboran belum sedia.');
  if(row<2||row>c.sh.getLastRow())throw new Error('Baris pencetus tidak sah.');
  var rows=gsnRead_(c),errors=gsnCheckMap_(rows),target=rows[row-2];
  if(errors.length)throw new Error(errors.join('; '));
  if(!target||!String(target[2]||'').trim())return {assigned:false};
  if(target[0]||target[1]){
    if(!target[0]||target[1]!==gsnFmtS_(gsnParseR_(target[0])))throw new Error('Pasangan separa; tidak ditulis ganti.');
    return {assigned:false,receipt:target[0]};
  }
  var p=gsnProps_(),identity=gsnIdentity_(c,row),key='GSN_PENDING_'+c.sh.getSheetId()+'_'+identity;
  var pending=p.getProperty(key),u=pending?JSON.parse(pending):null;
  if(!u){
    var n=gsnNext_(rows,p.getProperty('GSN_LAST_ISSUED'));
    u={n:n,r:gsnFmtR_(n),s:gsnFmtS_(n),identity:identity,sheet:c.sh.getSheetId(),state:'RESERVED'};
    p.setProperty('GSN_LAST_ISSUED',String(n)); // reserve BEFORE the sheet write; gaps are never reused
    p.setProperty(key,JSON.stringify(u));
  }
  if(rows.some(function(r,i){return i!==row-2&&(r[0]===u.r||r[1]===u.s);}))throw new Error('Nombor tempahan bercanggah.');
  c.sh.getRange(row,19,1,2).setValues([[u.r,u.s]]);SpreadsheetApp.flush();
  if(JSON.stringify(c.sh.getRange(row,19,1,2).getDisplayValues()[0])!==JSON.stringify([u.r,u.s]))throw new Error('Penulisan tidak pasti; tempahan dikekalkan.');
  u.state='WRITTEN';u.triggerUid=String(triggerUid||'');u.at=new Date().toISOString();
  p.setProperty('GSN_ISSUED_'+u.n,JSON.stringify(u));p.deleteProperty(key);
  return {assigned:true,receipt:u.r,certificate:u.s};
}
function gsnOnFormSubmit(e){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    var p=gsnProps_(),uid=p.getProperty('GSN_TRIGGER_UID');
    if(!e||!e.range||!e.source||String(e.source.getId())!==GS_CFG_.spreadsheetId||String(e.triggerUid||'')!==uid)
      throw new Error('Event installable form-submit tidak sah.');
    var sh=e.range.getSheet(),isMain=sh.getName()===GSN_CFG.SHEET;
    var isQa=p.getProperty('GSN_QA_ENABLED')==='true'&&String(sh.getSheetId())===p.getProperty('GSN_QA_SHEET_ID')&&sh.getName()===GSN_CFG.QA_SHEET;
    if(!isMain&&!isQa)return;
    var c=gsnCtx_(sh),row=e.range.getRow(),name=sh.getRange(row,3).getDisplayValue();
    if(e.values&&String(e.values[2]||'')!==name)throw new Error('Baris telah bergerak sejak form-submit; tiada nombor diberi.');
    if(isQa&&(sh.getRange(row,2).getDisplayValue()!==GSN_CFG.QA_KEY||!/^UJIAN PENOMBORAN GS26 0[12]$/.test(name)||Number(p.getProperty('GSN_QA_COUNT')||0)>=2))
      throw new Error('Rekod QA di luar pengasingan yang diluluskan.');
    var result=gsnAssignAt_(c,row,uid),proof={triggerUid:uid,source:sh.getSheetId(),row:row,isQa:isQa,result:result,at:new Date().toISOString()};
    p.setProperty('GSN_LAST_EVENT',JSON.stringify(proof));
    if(isQa&&result.assigned){var proofs=JSON.parse(p.getProperty('GSN_QA_PROOFS')||'[]');proofs.push(proof);
      p.setProperty('GSN_QA_PROOFS',JSON.stringify(proofs));p.setProperty('GSN_QA_COUNT',String(proofs.length));}
    Logger.log(JSON.stringify(proof));
  }finally{lock.releaseLock();}
}
function gsnAssignMissing(){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{var c=gsnCtx_(),rows=gsnRead_(c),count=0;
    rows.forEach(function(r,i){if(r[2]&&!r[0]){if(gsnAssignAt_(c,i+2,'MANUAL_RECOVERY').assigned)count++;}});
    Logger.log('Nombor diberikan: '+count);
  }finally{lock.releaseLock();}
}
function gsnInstallTriggers(){
  var c=gsnCtx_(),p=gsnProps_();
  if(p.getProperty('FREEZE_STATE')!=='DONE'||gsnIsFormula_(c)||Number(p.getProperty('GSN_LAST_ISSUED'))<151)throw new Error('Freeze/counter belum disahkan.');
  var matches=ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='gsnOnFormSubmit';});
  matches.forEach(function(t){if(t.getTriggerSourceId()!==GS_CFG_.spreadsheetId||t.getEventType()!==ScriptApp.EventType.ON_FORM_SUBMIT)throw new Error('Trigger penomboran sumber berbeza; tidak dipadam secara automatik.');});
  while(matches.length>1)ScriptApp.deleteTrigger(matches.pop());
  var t=matches[0]||ScriptApp.newTrigger('gsnOnFormSubmit').forSpreadsheet(c.ss).onFormSubmit().create();
  p.setProperty('GSN_TRIGGER_UID',t.getUniqueId());
  Logger.log(JSON.stringify({trigger:'PASS',count:1,handler:t.getHandlerFunction(),source:t.getTriggerSourceId(),uid:t.getUniqueId()}));
}
function gsnSelfTest(){
  var c=gsnCtx_(),p=gsnProps_(),rows=gsnRead_(c),errors=gsnCheckMap_(rows),state=p.getProperty('FREEZE_STATE');
  if(state==='DONE'){if(gsnIsFormula_(c))errors.push('Formula masih wujud.');errors=errors.concat(gsnHistoricalCheck_(c,gsnLoadSnap_()));}
  if(errors.length)throw new Error(errors.join('; '));
  Logger.log(JSON.stringify({selfTest:'PASS',formula:gsnIsFormula_(c),state:state,
    numbered:rows.filter(function(r){return !!r[0];}).length,next:gsnFmtR_(gsnNext_(rows,p.getProperty('GSN_LAST_ISSUED'))),
    counter:p.getProperty('GSN_LAST_ISSUED'),triggerUid:p.getProperty('GSN_TRIGGER_UID')}));
}
function gsnQaEnable(){
  var c=gsnCtx_(),p=gsnProps_();gsnAutomationOff_(c.ss);
  if(p.getProperty('FREEZE_STATE')!=='DONE')throw new Error('Freeze dahulu.');
  var sh=c.ss.getSheetByName(GSN_CFG.QA_SHEET);
  if(!sh||sh.getLastRow()>1||sh.getRange(1,2).getDisplayValue()!=='QA_KEY'||sh.getRange(1,3).getDisplayValue()!==GSN_CFG.H_NAMA)throw new Error('Tab respons QA tidak sepadan atau sudah berisi.');
  if(sh.getMaxColumns()<20)sh.insertColumnsAfter(sh.getMaxColumns(),20-sh.getMaxColumns());
  sh.getRange(1,19,1,2).setValues([[GSN_CFG.H_RESIT,GSN_CFG.H_SIJIL]]);
  p.setProperty('GSN_QA_SHEET_ID',String(sh.getSheetId()));p.setProperty('GSN_QA_COUNT','0');
  p.setProperty('GSN_QA_PROOFS','[]');p.setProperty('GSN_QA_ENABLED','true');
  Logger.log(JSON.stringify({qa:'READY',sheet:sh.getSheetId(),expectedKey:GSN_CFG.QA_KEY,maxResponses:2}));
}
function gsnQaVerifyAndClose(){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    var p=gsnProps_(),ss=SpreadsheetApp.openById(GS_CFG_.spreadsheetId),sh=ss.getSheetByName(GSN_CFG.QA_SHEET);
    if(!sh||String(sh.getSheetId())!==p.getProperty('GSN_QA_SHEET_ID'))throw new Error('Sumber QA tidak sepadan.');
    var c=gsnCtx_(sh),rows=gsnRead_(c),proofs=JSON.parse(p.getProperty('GSN_QA_PROOFS')||'[]');
    if(rows.length!==2||proofs.length!==2||proofs.some(function(x){return x.triggerUid!==p.getProperty('GSN_TRIGGER_UID')||!x.result.assigned;}))throw new Error('Dua event form-submit sebenar belum lengkap.');
    var before=sh.getRange(2,1,2,20).getDisplayValues(),map=function(a){return a.map(function(r){return [gsnHash_(r.slice(0,18)),r[18],r[19]];}).sort(function(a,b){return a[0].localeCompare(b[0]);});};
    var fp=gsnHash_(map(before)),counter=p.getProperty('GSN_LAST_ISSUED');
    if(sh.getFilter())throw new Error('Filter QA sedia ada; tidak diubah.');
    sh.getRange(2,1,2,20).sort({column:3,ascending:false});
    var filter=sh.getRange(1,1,3,20).createFilter();
    filter.setColumnFilterCriteria(3,SpreadsheetApp.newFilterCriteria().whenTextEqualTo('UJIAN PENOMBORAN GS26 02').build());
    SpreadsheetApp.flush();
    if(gsnHash_(map(sh.getRange(2,1,2,20).getDisplayValues()))!==fp)throw new Error('Pemetaan berubah selepas sort/filter.');
    filter.remove();sh.getRange(2,1,2,20).sort({column:3,ascending:true});
    var again=gsnAssignAt_(c,2,'IDEMPOTENCE_QA');
    if(again.assigned||p.getProperty('GSN_LAST_ISSUED')!==counter)throw new Error('Idempotensi/counter gagal.');
    if(gsnCheckMap_(gsnRead_(c)).length)throw new Error('Pasangan QA tidak sah.');
    p.setProperty('GSN_QA_ENABLED','false');p.setProperty('GSN_QA_VERIFIED',new Date().toISOString());
    Logger.log(JSON.stringify({liveQa:'PASS',actualFormTriggerEvents:proofs.length,triggerUid:p.getProperty('GSN_TRIGGER_UID'),
      numbers:gsnRead_(c).map(function(r){return r.slice(0,2);}),sortFilter:'PASS',idempotence:'PASS',next:gsnFmtR_(Number(counter)+1)}));
    sh.hideSheet();
  }finally{lock.releaseLock();}
}
