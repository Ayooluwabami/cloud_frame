import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewProbe,rehearse} from '../packages/control-plane/boot-probe.js';
const now=Date.parse('2026-12-29T16:00:00Z');
const inventory={hostId:'test',observedUtc:new Date(now).toISOString(),availableMiB:2560,diskFreeGiB:32,
 acConnected:true,awakeWindow:true,hypervisorPresent:true,managementAvailable:true,managementAccess:true,
 restoreVerified:true,imageVerified:true,shutdownVerified:true,watchdogVerified:true,provisioningAllowed:true};
const survey={hostId:'test',rows:Array.from({length:11},(_,i)=>[new Date(now-300000+i*30000).toISOString(),3072,500+i*30])};
test('complete evidence cannot activate a physical probe',()=>{
 const r=reviewProbe('test',survey,inventory,now);
 assert.deepEqual(r.checksOutstanding,[]);
 assert.equal(r.config.dispatchAllowed||r.provisioningAllowed||r.pairingAllowed||r.schedulable,false);
 assert.equal(r.memory.countsTowardLiveReadiness,false);
 assert.equal(r.mandatoryBeforeAnyTrial.length,2);
});
test('invalid, missing, stale and cross-host evidence is blocked',()=>{
 const check=(patch:object)=>reviewProbe('test',survey,{...inventory,...patch},now);
 assert.throws(()=>check({hostId:'other'}));
 assert.throws(()=>check({observedUtc:'bad'}));
 assert.throws(()=>check({observedUtc:new Date(now+6000).toISOString()}));
 assert.throws(()=>reviewProbe('other',survey,inventory,now));
 assert.deepEqual(check({managementAvailable:'true',restoreVerified:null,watchdogVerified:false,
  diskFreeGiB:31.9,availableMiB:2559,observedUtc:new Date(now-300001).toISOString()}).checksOutstanding,
 ['managementAvailable','restoreVerified','watchdogVerified','disk headroom','snapshot RAM','refresh inventory']);
});
test('rehearsal requires eleven observations and a timely shutdown confirmation',()=>{
 const sample=(elapsed:number)=>({elapsed,uptime:100+elapsed,available:3072,commitPercent:40,healthy:true,pagingPressure:false});
 const pre=Array.from({length:11},(_,i)=>sample(i*30));
 assert.equal(rehearse(Array.from({length:10},(_,i)=>sample(i*34)),[],20).state,'baseline incomplete');
 const run=Array.from({length:60},(_,i)=>sample(305+i*5));
 assert.equal(rehearse(pre,run,60).shutdown,'off confirmed');
 for(const delay of [null,61,-1,NaN]){
  const r=rehearse(pre,run.slice(0,1),delay);
  assert.equal(r.shutdown,'operator intervention');
  assert.equal(r.retryAllowed||r.deleteAllowed,false);
 }
 assert.equal(rehearse([],run,1).shutdown,'no simulated boot');
});

import {lifecycle} from '../packages/control-plane/boot-probe.js';
test('recovery never turns a critical stop into a successful boot',()=>{
 const sample=(elapsed:number)=>({elapsed,uptime:elapsed+10,available:3000,commitPercent:50,pagingPressure:false,healthy:true});
 const pre=Array.from({length:11},(_,i)=>sample(i*30));
 const run=[{...sample(305),available:1200}];
 assert.equal(lifecycle(rehearse(pre,run,60),true).outcome,'aborted');
 assert.equal(lifecycle(rehearse(pre,run,null),true).outcome,'unresolved');
 assert.equal(lifecycle(rehearse(pre,run,2),false).outcome,'recovery pending');
 assert.equal(lifecycle(rehearse([],run,2),true).outcome,'held');
});
