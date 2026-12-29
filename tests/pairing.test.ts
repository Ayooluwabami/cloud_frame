import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareClocks} from '../packages/control-plane/pairing.js';
const start=Date.parse('2026-12-28T12:00:00.000Z');
const iso=(delta:number)=>new Date(start+delta).toISOString();
const data={hostId:'test',startUtc:iso(0),endUtc:iso(2000),elapsedMs:2000,windowsUtc:iso(1200)};
test('bounds Windows minus Mac offset using both capture endpoints',()=>{
 assert.deepEqual(compareClocks(data,'test',start+3000),{minMs:-800,maxMs:1200,worstMs:1200,ageMs:1000,withinTarget:true,fresh:true});
 for(const delta of [-3000,5000])assert.equal(compareClocks({...data,windowsUtc:iso(delta)},'test',start+3000).withinTarget,false);
});
test('clock evidence cannot transfer between hosts or survive stale or stepped clocks',()=>{
 assert.throws(()=>compareClocks(data,'other'));
 assert.throws(()=>compareClocks({...data,elapsedMs:5000},'test'));
 assert.throws(()=>compareClocks({...data,windowsUtc:'invalid'},'test'));
 assert.equal(compareClocks(data,'test',start+302000).fresh,false);
 assert.equal(compareClocks(data,'test',start).fresh,false);
});
import {comparePhoto} from '../packages/control-plane/pairing.js';
test('offline photo uses Mac capture time, strict margin and independent host validation',()=>{
 const photo={method:'photo' as const,hostId:'test',macUtc:iso(0),windowsUtc:iso(-89)};
 const result=comparePhoto(photo,'test',start+2000);
 assert.equal(result.offsetMs,-89);assert(result.withinTarget&&result.fresh&&result.diagnosticOnly);
 assert(!comparePhoto({...photo,windowsUtc:iso(4000)},'test',start).withinTarget);
 assert(!comparePhoto(photo,'test',start+300000).fresh);
 assert.throws(()=>comparePhoto(photo,'wrong'));
});

import {compareRelay,requestTemplate} from '../packages/control-plane/pairing.js';
test('relay timing keeps transport uncertainty and does not infer drift from a slow exchange',()=>{
 const evidence={hostId:'dell',sentUtc:iso(0),receivedUtc:iso(10614),windowsUtc:iso(9819)};
 const result=compareRelay(evidence,'dell',start+12000);
 assert.equal(result.minMs,-795);assert.equal(result.maxMs,9819);
 assert.equal(result.verdict,'inconclusive');assert(result.diagnosticOnly);
 assert.equal(compareRelay({...evidence,windowsUtc:iso(-5000)},'dell').verdict,'outside');
 assert.equal(compareRelay({...evidence,receivedUtc:iso(2000),windowsUtc:iso(1000)},'dell').verdict,'inside');
 assert.throws(()=>compareRelay({...evidence,receivedUtc:iso(-1)},'dell'));
});
test('client request template binds a non-exportable user key to one host URI',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const inf=requestTemplate(id,'demo');
 assert(inf.includes('URL=urn:cloud-frame:host:'+id));
 assert(inf.includes('Exportable = FALSE'));assert(inf.includes('1.3.6.1.5.5.7.3.2'));
 assert.throws(()=>requestTemplate(id,'bad\nlabel'));
});

import {timeHealth} from '../packages/control-plane/time-health.js';
test('Windows sync health counts distinct successes, resets on errors and expires independently of skew',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const a={hostId:id,source:'time.windows.com',observedUtc:iso(100),lastSyncUtc:iso(0),leap:0,error:0,stratum:5};
 const repeat={...a,observedUtc:iso(200)},b={...a,observedUtc:iso(400),lastSyncUtc:iso(350)};
 const bad={...a,observedUtc:iso(300),error:2};
 assert.equal(timeHealth(id,[a,repeat],start+500).state,'recovering');
 assert.equal(timeHealth(id,[a,b],start+500).state,'repeated-sync');
 const adaptive={...b,polling:'adaptive' as const};
 assert.equal(timeHealth(id,[a,adaptive],start+500).state,'recovering');
 assert.equal(timeHealth(id,[a,adaptive],start+500).polling,'adaptive');
 assert.equal(timeHealth(id,[a,{...b,source:'different.example'}],start+500).successfulSyncs,1);
 assert.equal(timeHealth(id,[a,b,{...a,observedUtc:iso(450)}],start+500).successfulSyncs,1);
 assert.equal(timeHealth(id,[a,bad],start+500).state,'unhealthy');
 assert.equal(timeHealth(id,[a,bad,b],start+500).successfulSyncs,1);
 assert.equal(timeHealth(id,[a,b],start+300400).state,'expired');
 assert.throws(()=>timeHealth(id,[b,a]));
 assert.throws(()=>timeHealth(id,[{...a,hostId:'other'}]));
});

import {summarizePreflight} from '../packages/control-plane/readiness.js';
test('readiness summarizes only approved results and expires each check from its actual sample',()=>{
 const report={hostId:'test',checkedUtc:iso(0),checks:{
  clock:{ageMs:299500,worstMs:4999,withinTarget:true,fresh:true},ssh:'SHA256:'+'A'.repeat(43),
  client:{failed:'do not expose private paths'},server:{expires:iso(86400000),fingerprint:'secret-marker'}
 }};
 const checks=summarizePreflight('test',report,start+100);
 assert.deepEqual(checks,{checkedUtc:iso(0),clock:'passed',ssh:'passed',client:'failed',server:'renew'});
 assert.equal(summarizePreflight('test',report,start+500).clock,'expired');
 assert.equal(summarizePreflight('test',report,start+300000).ssh,'expired');
 assert.equal(summarizePreflight('other',report,start).server,'invalid');
 assert.equal(summarizePreflight('test',null,start).client,'pending');
 assert.equal(summarizePreflight('test',report,start-1).clock,'invalid');
});

import {memoryTrial} from '../packages/control-plane/memory-trial.js';
test('memory evidence requires a sustained five minutes on both clocks and a single boot',()=>{
 const readings=Array.from({length:11},(_,i)=>({observedUtc:iso(-30000*i),receivedMs:start-30000*i,availableMiB:3072,uptimeSeconds:500-i*30}));
 assert.equal(memoryTrial([],start).state,'pending');
 assert.equal(memoryTrial(readings,start).state,'met');
 assert.equal(memoryTrial(readings,start+45001).state,'expired');
 assert.equal(memoryTrial(readings.slice(0,10),start).state,'collecting');
 assert.equal(memoryTrial(readings.filter((_,i)=>i!==5),start).seconds,120);
 assert.equal(memoryTrial(readings.map((r,i)=>i===0?{...r,availableMiB:3071}:r),start).state,'below');
 assert.equal(memoryTrial(readings.map((r,i)=>i===3?{...r,availableMiB:3071}:r),start).seconds,60);
 assert.equal(memoryTrial(readings.map((r,i)=>i===2?{...r,uptimeSeconds:700}:r),start).seconds,30);
 assert.equal(memoryTrial(readings.map((r,i)=>({...r,receivedMs:start-1000*i})),start).state,'collecting');
});

test('an uninterrupted automatic poll requires explicit evidence and a healthy new exchange within the interval',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const a={hostId:id,source:'time.windows.com',observedUtc:iso(100),lastSyncUtc:iso(0),leap:0,error:0,stratum:5,polling:'adaptive' as const};
 const b={...a,observedUtc:iso(400),lastSyncUtc:iso(350)};
 const poll={...b,intervalStartUtc:iso(150),intervalResult:'automatic' as const};
 assert.equal(timeHealth(id,[a,b],start+500).intervalResult,'unverified');
 assert.equal(timeHealth(id,[a,poll],start+500).intervalResult,'automatic');
 assert.equal(timeHealth(id,[a,{...poll,intervalResult:'interrupted'}],start+500).intervalResult,'interrupted');
 assert.equal(timeHealth(id,[a,{...poll,intervalResult:'no_sync',lastSyncUtc:iso(0)}],start+500).intervalResult,'no_sync');
 for(const invalid of [{...poll,error:2},{...poll,lastSyncUtc:iso(150)},{...poll,polling:'fixed' as const},
   {...poll,intervalStartUtc:iso(450)},{...poll,intervalResult:'no_sync' as const},{...poll,intervalStartUtc:'bad'}])
  assert.throws(()=>timeHealth(id,[a,invalid],start+500));
});

import {checkClientProfile,enforceOffline,readinessStates} from '../packages/control-plane/offline-policy.js';
test('clock history never authorizes pairing, receiving or scheduling',()=>{
 for(const action of ['pair','listen'])assert.throws(()=>enforceOffline(action));
 enforceOffline('register');
 const state=readinessStates({paired:false,online:true},true,true);
 assert.deepEqual(state,{registered:true,clockVerified:true,comparisonFresh:true,sshReady:false,certificateReady:false,paired:false,online:false,schedulable:false});
 assert.equal(readinessStates({paired:true,online:true},true,false).schedulable,false);
});
test('decoded CSR rejects wrong identity, duplicate SAN, weaker key, digest or extra usage',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const fields={subject:'CN=demo',san:'URI:urn:cloud-frame:host:'+id,algorithm:'ec',curve:'prime256v1',bits:256,digest:'sha256',usage:'Digital Signature',eku:'1.3.6.1.5.5.7.3.2'};
 checkClientProfile(id,'demo',fields);
 for(const bad of [{san:''},{san:fields.san+', DNS:other'},{san:fields.san+'2'},{subject:'CN=other'},{algorithm:'rsa',bits:3072},{bits:2048},{digest:'sha1'},{usage:'Digital Signature, Key Encipherment'},{eku:fields.eku+',serverAuth'}])
  assert.throws(()=>checkClientProfile(id,'demo',{...fields,...bad}));
 assert(requestTemplate(id,'demo').includes('Microsoft Platform Crypto Provider'));
});

import {reviewCandidate,p256Review} from '../packages/control-plane/p256-review.js';
test('P-256 offline review never grants live admission and distinguishes named curves',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const fields={subject:'CN=demo',san:'URI:urn:cloud-frame:host:'+id,algorithm:'ec',bits:256,curve:'prime256v1',digest:'sha256',usage:'Digital Signature',eku:'1.3.6.1.5.5.7.3.2'};
 assert.equal(reviewCandidate(id,'demo',fields).csrAuthorized,false);
 assert.doesNotThrow(()=>checkClientProfile(id,'demo',fields));
 for(const bad of [{curve:'secp256k1'},{curve:undefined},{bits:384},{algorithm:'rsa'},{san:''},{subject:'CN=other'},{digest:'sha1'},{eku:'1.3.6.1.5.5.7.3.1'}])
  assert.throws(()=>reviewCandidate(id,'demo',{...fields,...bad}));
 const result=p256Review();
 assert.equal(result.csrAuthorized,false);
 assert.equal(result.handshakeTested,false);
 assert.equal(result.macPrimitivesVerified,result.signatureVerified&&result.tlsContext);
});

import {windowsEvidence} from '../packages/control-plane/p256-review.js';
test('P-256 evidence is host-specific, historical and never imports authority',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const record={hostId:id,observedUtc:iso(0),tpmParameters:true,providerAdvertised:true,agentReviewed:true,csrAuthorized:true};
 const result=windowsEvidence(id,record,start);
 assert.equal(result.agentReviewed,true);
 assert.equal(result.agentBuild,'unknown');
 assert.equal(windowsEvidence(id,{...record,agentSha256:'0'.repeat(64)},start).agentBuild,'different');
 assert(!('csrAuthorized' in result));
 for(const bad of [{hostId:'other'},{providerAdvertised:'true'},{observedUtc:iso(1)},{observedUtc:'bad'}])
  assert.equal(windowsEvidence(id,{...record,...bad},start).observedUtc,null);
});

import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
test('Windows agent checks require matching source and six exact acknowledgement outcomes',()=>{
 const id='00000000-0000-4000-8000-000000000001';
 const script=readFileSync('apps/host-agent/CloudFrame-Agent.ps1');
 const agentSha256=createHash('sha256').update(script).digest('hex');
 const accepted={true:true,false:false,stringTrue:false,one:false,null:false,missing:false};
 const agentCheck={sha256:agentSha256,verifiedUtc:iso(100),syntax:true,preview:true,backup:true,accepted};
 const record={hostId:id,observedUtc:iso(0),tpmParameters:true,providerAdvertised:true,agentReviewed:true,agentSha256,agentCheck};
 const check=(changes:object)=>windowsEvidence(id,{...record,...changes},start+200).agentCheck;
 assert.equal(check({})?.verified,true);
 assert.equal(check({agentCheck:{...agentCheck,sha256:'0'.repeat(64)}}),null);
 assert.equal(check({agentSha256:'0'.repeat(64)}),null);
 assert.equal(check({agentCheck:{...agentCheck,verifiedUtc:iso(300)}}),null);
 assert.equal(check({agentCheck:{...agentCheck,accepted:{...accepted,one:'false'}}}),null);
 assert.equal(check({agentCheck:{...agentCheck,accepted:{...accepted,stringTrue:true}}})?.passed,5);
 assert.equal(check({agentCheck:{...agentCheck,preview:false}})?.verified,false);
 assert(script.toString().includes('$response.accepted -isnot [bool] -or !$response.accepted'));
});

import {reviewedRequest} from '../packages/control-plane/p256-review.js';
test('offline CSR receipt is bound to request bytes, label and host, never issuance',()=>{
 const der=Buffer.from('synthetic receipt binding only');
 const receipt={hostId:'id',label:'demo',verifiedUtc:'2020-01-01T00:00:00.000Z',signatureVerified:true,
  profile:'ECDSA-P256-SHA256',certificateSigningAuthorized:false,sha256:createHash('sha256').update(der).digest('hex')};
 assert.equal(reviewedRequest('id','demo',receipt,der),'verified');
 assert.equal(reviewedRequest('id','demo',receipt,Buffer.from('other')),'invalid');
 for(const bad of [{label:'other'},{hostId:'other'},{signatureVerified:'true'},{certificateSigningAuthorized:true},{profile:'rsa'}])
  assert.equal(reviewedRequest('id','demo',{...receipt,...bad},der),'invalid');
});

import {checkLeafWindow,checkRequestKey} from '../packages/control-plane/offline-policy.js';
test('leaf lifetime and renewal boundaries apply to both TLS roles',()=>{
 const day=86400000;
 assert.equal(checkLeafWindow(start,start+30*day,start).rotationDue,false);
 assert.equal(checkLeafWindow(start,start+30*day,start+23*day).rotationDue,true);
 for(const [a,b] of [[start,start+30*day+1],[start+1,start+day],[start-day,start],[NaN,start+day]] as const)
  assert.throws(()=>checkLeafWindow(a,b,start));
});
test('client certificate binding requires the full reviewed public key digest',()=>{
 checkRequestKey('a'.repeat(64),'a'.repeat(64));
 assert.throws(()=>checkRequestKey('a'.repeat(64),'b'.repeat(64)));
 assert.throws(()=>checkRequestKey('',''));
 assert.equal(p256Review().activeProfile,'ECDSA-P256-SHA256');
});

import {offlineMemory} from '../packages/control-plane/memory-trial.js';
test('offline memory survey tracks continuous RAM without granting live readiness',()=>{
 const rows=Array.from({length:11},(_,i)=>[iso(i*30000),3072,100+i*30]);
 const read=(values:unknown)=>offlineMemory('demo',{hostId:'demo',rows:values},start+300000);
 assert.equal(read(rows)?.sustained,true);
 assert.equal(read(rows)?.countsTowardLiveReadiness,false);
 assert.equal(read(rows.slice(1))?.sustained,false);
 assert.equal(read(rows.filter((_,i)=>i!==5))?.seconds,120);
 assert.equal(read([...rows.slice(0,10),[iso(300000),3071,400]])?.gapMiB,1);
 assert.equal(read([...rows.slice(0,10),[iso(300000),3072,2]])?.seconds,0);
 assert.equal(read([...rows,rows[10]]),null);
 assert.equal(read([[iso(0),'4096',10]]),null);
 assert.equal(offlineMemory('other',{hostId:'demo',rows}),null);
});

test('memory comparison reports the pre-restart baseline without carrying over earlier uptime',()=>{
 const read=(rows:unknown[])=>offlineMemory('host',{hostId:'host',rows},start+600000);
 const pre=[iso(0),979,395735];
 assert.equal(read([pre,[iso(30000),3100,395765]])?.priorBootMiB,null);
 const restart=read([pre,[iso(180000),3400,60],[iso(210000),3100,90]]);
 assert.equal(restart?.priorBootMiB,979);
 assert.equal(restart?.changeMiB,2121);
 assert.equal(restart?.seconds,30);
 assert.equal(restart?.sustained,false);
 assert.equal(read([pre,[iso(30000),4000,395700]])?.priorBootMiB,null);
});

import {memoryComparison} from '../packages/control-plane/memory-trial.js';
test('memory comparison separates an operator baseline from restart and stability evidence',()=>{
 const rows:[string,number,number][]=[[iso(0),900,1],[iso(30000),1500,31],[iso(150000),3100,151],[iso(180000),1400,181]];
 assert.deepEqual(memoryComparison(rows,iso(30000)),{baselineUtc:iso(30000),baselineMiB:1500,
  latestMiB:1400,deltaMiB:-100,lowestAfterMiB:1400,peakAfterMiB:3100,samplesAfter:2,belowTarget:1});
 assert.equal(memoryComparison(rows,iso(180000)),null);
 assert.equal(memoryComparison(rows,iso(1)),null);
 assert.equal(memoryComparison([...rows,[iso(210000),3200,2]],iso(0)),null);
 assert.equal(memoryComparison([...rows,[iso(210000),3200,200]],iso(0)),null);
});
