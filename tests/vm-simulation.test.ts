import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proposal,simulate,sizes,type Sample} from '../packages/control-plane/vm-simulation.js';
const point=(elapsed:number,available=2560):Sample=>({elapsed,uptime:500+elapsed,available,commitPercent:60,pagingPressure:false,healthy:true});
const baseline=(mib=2560)=>Array.from({length:11},(_,i)=>point(i*30,mib));
test('separate synthetic boundaries never authorize dispatch',()=>{
 for(const size of sizes){
  const floor=size+2048;
  assert.equal(proposal(size).floorMiB,floor);
  assert.equal(simulate(size,baseline(floor)).state,'model baseline met');
  assert.equal(simulate(size,baseline(floor-1)).state,'baseline blocked');
  assert.equal(simulate(size,baseline(floor)).config.dispatchAllowed,false);
 }
 assert.throws(()=>proposal(256 as never));
 assert.equal(simulate(512,baseline(2522)).state,'baseline blocked');
 assert.equal(simulate(768,baseline(2700)).state,'baseline blocked');
});
test('reject interrupted, incomplete or pressured baselines',()=>{
 for(const patch of [{uptime:1},{elapsed:170},{available:2559},{healthy:false},
  {commitPercent:80},{pagingPressure:true},{available:NaN}]){
  const pre=baseline(); Object.assign(pre[5]!,patch);
  assert.notEqual(simulate(512,pre).state,'model baseline met');
 }
 assert.equal(simulate(512,baseline().slice(1)).state,'baseline incomplete');
});
test('runtime simulation latches first stop and fails closed on telemetry loss',()=>{
 const state=(...run:Sample[])=>simulate(512,baseline(),run).state;
 assert.equal(state(point(305,1535),point(310)),'abort critical');
 assert.equal(state({...point(305),commitPercent:90}),'abort critical');
 assert.equal(state(point(307)),'abort monitoring');
 assert.equal(state({...point(305),healthy:false}),'abort monitoring');
 assert.equal(state(point(305)),'abort missing observations');
 for(const patch of [{available:1791},{commitPercent:85},{pagingPressure:true}]){
  assert.equal(state(...[305,310,315,320].map(t=>({...point(t),...patch}))),'abort pressure');
 }
 assert.equal(state(...Array.from({length:60},(_,i)=>point(305+i*5,i===1?1600:1900))),'stop time limit');
});
