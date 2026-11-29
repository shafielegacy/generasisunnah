'use strict';
// Offline QA: public self-check-in limiter (counts FAILED phone matches only) and
// "already recorded" after staff check-in, even while the receipt is rate-limited.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const gs=fs.readFileSync(path.resolve(__dirname,'..','gas/Code.gs'),'utf8');
let n=0;function test(label,fn){fn();console.log('PASS',label);n++;}
function fresh(){
  const c={Date,console};vm.createContext(c);vm.runInContext(gs,c);
  vm.runInContext(
    "var store={};var puts=[];CacheService={getScriptCache:()=>({get:k=>store[k]===undefined?null:store[k],put:(k,v,t)=>{store[k]=v;puts.push([k,v,t]);},remove:k=>{delete store[k];}})};"+
    "Utilities={getUuid:()=>'uuid',computeDigest:(a,s)=>Array.from(String(s)).map(ch=>ch.charCodeAt(0)),DigestAlgorithm:{SHA_256:1}};"+
    "var rows=[];LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})};SpreadsheetApp={flush(){},openById:()=>({})};"+
    "gsAttendance_=()=>({getLastRow:()=>rows.length+1,getRange:()=>({getDisplayValues:()=>rows.map(r=>['id',r[0],r[1]])}),appendRow(r){rows.push([r[1],r[2]]);}});"+
    "gsRoster_=()=>[{receipt:'GS26_R0144',batch:1,phoneDigits:'0123456789',name:'QA'}];gsOpen_=()=>true;gsStaff_=()=>{};gsDay_=()=>'2026-11-29';",c);
  return c;}
const self=(c,last4='6789')=>c.gsSelfCheckin({receipt:'GS26_R0144',last4});
const rows=c=>vm.runInContext('rows.length',c);
const fails=(c,k)=>{for(let i=0;i<k;i++)assert.throws(()=>self(c,'1111'),/tidak dapat disahkan/);};

test('successful and "already" attempts are NOT counted',()=>{const c=fresh();
  assert.equal(self(c).already,false);for(let i=0;i<20;i++)assert.equal(self(c).already,true);
  assert.equal(vm.runInContext('puts.length',c),0);assert.equal(rows(c),1);});
test('8 wrong phone attempts allowed, 9th blocked',()=>{const c=fresh();fails(c,8);
  assert.throws(()=>self(c,'1111'),/Terlalu banyak percubaan/);assert.equal(rows(c),0);});
test('blocked attempts do not extend the window (no extra cache.put)',()=>{const c=fresh();fails(c,8);
  const before=vm.runInContext('puts.length',c);for(let i=0;i<5;i++)assert.throws(()=>self(c,'1111'),/Terlalu banyak/);
  assert.equal(vm.runInContext('puts.length',c),before);});
test('blocked + correct details + NOT recorded -> still blocked, no write',()=>{const c=fresh();fails(c,8);
  assert.throws(()=>self(c),/Terlalu banyak percubaan/);assert.equal(rows(c),0);});
test('blocked parent, staff checks in, parent retries -> "already", still ONE row',()=>{const c=fresh();fails(c,8);
  assert.equal(c.gsStaffCheckin('t','b1d2','GS26_R0144','Meja 1').ok,true);assert.equal(rows(c),1);
  const r=self(c);assert.equal(r.ok,true);assert.equal(r.already,true);assert.equal(rows(c),1);});
test('blocked + wrong phone after staff check-in -> blocked message (no attendance leak)',()=>{const c=fresh();fails(c,8);
  c.gsStaffCheckin('t','b1d2','GS26_R0144','');assert.throws(()=>self(c,'1111'),/Terlalu banyak percubaan/);});
test('not blocked: staff check-in then parent -> "already", ONE row',()=>{const c=fresh();
  c.gsStaffCheckin('t','b1d2','GS26_R0144','');const r=self(c);assert.equal(r.already,true);assert.equal(rows(c),1);});
test('cache TTL for failures is 900 s',()=>{const c=fresh();fails(c,1);assert.equal(vm.runInContext('puts[0][2]',c),900);});
console.log(`\n${n} rate-limit tests passed.`);
