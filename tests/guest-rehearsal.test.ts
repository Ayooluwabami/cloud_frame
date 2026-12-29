import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guestRehearsal,overlayFault,type Frame} from '../packages/control-plane/guest-rehearsal.js';
const overlay={diskReadOnly:true,lowerReadOnly:true,rootType:'overlay',upperType:'tmpfs',workType:'tmpfs',
 sameFilesystem:true,distinctDirectories:true,limitMiB:64,usedMiB:12,writeProbeVolatile:true};
const sample=(elapsed:number)=>({elapsed,uptime:100+elapsed,available:3200,commitPercent:35,pagingPressure:false,healthy:true});
const pre=Array.from({length:11},(_,i)=>sample(30*i));
const run=():Frame[]=>Array.from({length:60},(_,i)=>({...sample(305+5*i),available:2200,
 consoleReady:i>=5,attended:true,ac:true,overlay}));
test('requires a bounded volatile upper and read-only backing',()=>{
 assert.equal(overlayFault(null),'overlay missing');
 for(const patch of [{diskReadOnly:false},{lowerReadOnly:false},{workType:'ext4'},{sameFilesystem:false},
  {distinctDirectories:false},{writeProbeVolatile:false},{limitMiB:65},{usedMiB:NaN},{usedMiB:64}])
  assert.ok(overlayFault({...overlay,...patch}));
});
test('loss of supervision or overlay latches shutdown despite later good readings',()=>{
 for(const patch of [{overlay:null},{overlay:{...overlay,usedMiB:64}},{attended:false},{ac:false},{consoleReady:false}]){
  const f=run();Object.assign(f[8]!,patch);
  const result=guestRehearsal(pre,f,60,true,true);
  assert.equal(result.outcome,'aborted');
  assert.equal(result.retryAllowed||result.deleteAllowed||result.bootAllowed,false);
 }
});
test('first console deadline, failed poweroff and base integrity fail closed',()=>{
 assert.equal(guestRehearsal(pre,run(),60,true,true).outcome,'simulation complete');
 assert.equal(guestRehearsal(pre,run(),61,true,true).outcome,'unresolved');
 assert.equal(guestRehearsal(pre,run(),20,true,false).outcome,'disk integrity unresolved');
 const late=run().map(f=>({...f,consoleReady:f.elapsed>480}));
 assert.equal(guestRehearsal(pre,late,10,true,true).state,'abort console timeout');
 const low=run();low[0]!.available=1200;low[9]!.ac=false;
 assert.equal(guestRehearsal(pre,low,1,true,true).state,'abort critical');
});
