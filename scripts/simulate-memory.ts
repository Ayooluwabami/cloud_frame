import {proposal,sizes,simulate} from '../packages/control-plane/vm-simulation.js';
const levels=process.argv.slice(2).map(Number);
if(!levels.length||levels.some(n=>!Number.isSafeInteger(n)||n<0||n>8053))
 throw Error('Supply available MiB values in the Dell usable range 0–8053');
console.log('Synthetic constant-memory scenarios only. No live readiness or dispatch.');
console.table(levels.flatMap(available=>sizes.map(size=>{
 const p=proposal(size);
 const pre=Array.from({length:11},(_,i)=>({elapsed:i*30,uptime:600+i*30,
  available,commitPercent:60,pagingPressure:false,healthy:true}));
 return {available,guest:size,floor:p.floorMiB,margin:available-p.floorMiB,
  afterOverhead:available-size-p.overheadMiB,scenario:simulate(size,pre).state};
})));
