// Pure offline model. Never imported by admission, placement or the host agent.
export type Size = 512 | 768 | 1024;
export const sizes = [512,768,1024] as const;
export function proposal(size:Size){
 if(!sizes.includes(size))throw Error('Unknown guest size');
 const reserveMiB=1536, overheadMiB=256, contingencyMiB=256;
 return {guestMiB:size, reserveMiB, overheadMiB, contingencyMiB,
  floorMiB:size+reserveMiB+overheadMiB+contingencyMiB,
  profile:size===1024?'standard-reference':'experimental',
  vcpu:1,diskGiB:12,memory:'static',network:'disconnected',dispatchAllowed:false} as const;
}
export type Sample={elapsed:number;uptime:number;available:number;commitPercent:number;
 pagingPressure:boolean;healthy:boolean};
function valid(s:Sample){
 return !!s && [s.elapsed,s.uptime,s.available].every(v=>Number.isSafeInteger(v)&&v>=0)
  && Number.isFinite(s.commitPercent)&&s.commitPercent>=0&&s.commitPercent<=100
  && typeof s.pagingPressure==='boolean'&&s.healthy===true;
}
export function simulate(size:Size,pre:Sample[],run:Sample[]=[]){
 const config=proposal(size);
 const result=(state:string,at?:number)=>({config,state,at});
 const first=pre[0];
 if(!first)return result('missing baseline');
 let prev:Sample|undefined;
 for(const s of pre){
  if(!valid(s)||s.available<config.floorMiB||s.commitPercent>=80||s.pagingPressure)
   return result('baseline blocked');
  if(prev&&(s.elapsed<=prev.elapsed||s.elapsed-prev.elapsed>35||s.uptime<=prev.uptime))
   return result('baseline gap');
  if(Math.abs(s.uptime-first.uptime-(s.elapsed-first.elapsed))>2)return result('clock disagreement');
  prev=s;
 }
 if(pre.length<11||!prev||Math.min(prev.elapsed-first.elapsed,prev.uptime-first.uptime)<300)
  return result('baseline incomplete');
 if(!run.length)return result('model baseline met');
 const start=prev.elapsed;
 let pressureSince:number|undefined;
 for(const s of run){
  if(!valid(s)||s.elapsed<=prev.elapsed||s.elapsed-prev.elapsed>6||s.uptime<=prev.uptime||
    Math.abs(s.uptime-first.uptime-(s.elapsed-first.elapsed))>2)
   return result('abort monitoring',prev.elapsed);
  if(s.available<config.reserveMiB||s.commitPercent>=90)return result('abort critical',s.elapsed);
  if(s.pagingPressure||s.available<config.reserveMiB+config.contingencyMiB||s.commitPercent>=85){
   pressureSince??=s.elapsed;
   if(s.elapsed-pressureSince>=15)return result('abort pressure',s.elapsed);
  }else pressureSince=undefined;
  if(s.elapsed-start>=300)return result('stop time limit',s.elapsed);
  prev=s;
 }
 return result('abort missing observations',prev.elapsed);
}
