// Pure preview. No adapter, executable path, user options or process launcher.
import {isDeepStrictEqual} from 'node:util';
import {proposal} from './vm-simulation.js';
import {reviewProbe,rehearse,lifecycle} from './boot-probe.js';

export function qemuPlan(){
 return {...proposal(512),provider:'qemu-tcg',architecture:'x86_64',machine:'pc',
  accelerator:'tcg',translationThreads:1,maxVcpus:1,maxMemoryMiB:512,
  disk:{slot:0,format:'raw',bytes:12*1024**3,readOnly:true,backingAllowed:false,source:'disposable-copy'},
  console:'local serial',networkDevices:0,shares:false,usbPassthrough:false,
  userConfig:false,defaultDevices:false,reboot:false,hostProcessAllowed:false};
}
export function validatePlan(plan:unknown){
 if(!isDeepStrictEqual(plan,qemuPlan()))throw Error('Only the fixed offline QEMU profile is supported');
}
export function qemuReview(hostId:string,survey:unknown,inventory:Record<string,unknown>,digest:string|null,now=Date.now()){
 const base=reviewProbe(hostId,survey,inventory,now);
 // Replace only Hyper-V prerequisites. No alteration to the Hyper-V review.
 const gaps=base.checksOutstanding.filter(k=>!['hypervisorPresent','managementAvailable','managementAccess'].includes(k));
 for(const k of ['standardUser','windowsX64','qemuPresent','executionPermitted','privateDirectory',
  'bundleVerified','readOnlyGuestVerified','tcgOverheadMeasured']){
  if(inventory[k]!==true)gaps.push(k);
 }
 if(!digest||!/^[a-f0-9]{64}$/.test(digest))gaps.push('executable integrity');
 return {...base,supervision:supervision(inventory),config:qemuPlan(),checksOutstanding:gaps,executableSha256:digest};
}
export function qemuRehearsals(plan:unknown){
 validatePlan(plan);
 const sample=(elapsed:number,available:number)=>({elapsed,uptime:600+elapsed,available,
  commitPercent:55,pagingPressure:false,healthy:true});
 const baseline=Array.from({length:11},(_,i)=>sample(i*30,2800));
 const run=Array.from({length:60},(_,i)=>sample(305+i*5,2032));
 const trial=(samples:typeof run,delay:number|null,recovered:boolean,started=true)=>{
  const result=lifecycle(rehearse(baseline,started?samples:[],delay),recovered);
  if(!started&&result.state==='model baseline met'){
   return {...result,config:qemuPlan(),state:'startup failed',stages:['preflight','startup rejected','retain artifacts']};
  }
  return {...result,config:qemuPlan()};
 };
 return [
  trial(run,20,true),
  trial([sample(305,1500)],12,true),
  trial([sample(305,1900)],null,false),
  trial(run,20,false),
  trial([],null,false,false)
 ];
}

// Evidence for a future attended rehearsal. This does not authorize execution.
export function supervision(evidence:Record<string,unknown>){
 const required=['operatorPresent','acConnected','awakeWindow','independentStopReady',
  'baselineFresh','readOnlyGuestVerified','restoreVerified','bundleVerified','privateDirectory'] as const;
 return {pending:required.filter(k=>evidence[k]!==true),bootAllowed:false,
  sampleEverySeconds:5,bootDeadlineSeconds:180,shutdownRequestSeconds:300,
  shutdownTimeoutSeconds:60,repeatAllowed:false};
}

export function supervisionDecision(seconds:number,consoleReady:boolean,attended:boolean,
 acConnected:boolean,watchdogHealthy:boolean){
 if(!Number.isSafeInteger(seconds)||seconds<0||watchdogHealthy!==true)return 'stop monitoring fault';
 if(attended!==true||acConnected!==true)return 'stop supervision lost';
 if(seconds>=300)return 'stop time limit';
 if(seconds>=180&&consoleReady!==true)return 'stop console timeout';
 return consoleReady===true?'inspect offline guest':'await serial console';
}
