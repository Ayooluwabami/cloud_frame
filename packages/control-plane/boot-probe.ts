import {offlineMemory} from './memory-trial.js';
import {proposal,simulate,type Sample} from './vm-simulation.js';

const config=proposal(512);
const checks=['acConnected','awakeWindow','hypervisorPresent','managementAvailable',
 'managementAccess','restoreVerified','imageVerified','shutdownVerified','watchdogVerified'] as const;

// The operator supplies observations only. Never trust an input launch flag.
export function reviewProbe(hostId:string,survey:unknown,inventory:Record<string,unknown>,now=Date.now()){
 const memory=offlineMemory(hostId,survey,now);
 if(!memory||inventory.hostId!==hostId)throw Error('Invalid survey or host mismatch');
 const stamp=inventory.observedUtc;
 if(typeof stamp!=='string'||!Number.isFinite(Date.parse(stamp))||
  new Date(stamp).toISOString()!==stamp||Date.parse(stamp)>now+5000)throw Error('Invalid observation time');
 const gaps:string[]=checks.filter(key=>inventory[key]!==true);
 const free=inventory.diskFreeGiB,ram=inventory.availableMiB;
 if(typeof free!=='number'||!Number.isFinite(free)||free<config.diskGiB+20)gaps.push('disk headroom');
 if(typeof ram!=='number'||!Number.isSafeInteger(ram)||ram<config.floorMiB)gaps.push('snapshot RAM');
 if(now-Date.parse(stamp)>300000)gaps.push('refresh inventory');
 if(!memory.sustained)gaps.push('standard memory survey');
 return {mode:'offline review only',hostId,observedUtc:stamp,config,guest:'Debian amd64, headless',
  memory,checksOutstanding:gaps,mandatoryBeforeAnyTrial:['fresh monitored baseline','separate owner approval'],
  pairingAllowed:false,provisioningAllowed:false,schedulable:false};
}

// Synthetic shutdown confirmations. No platform API, timeout callback or retry.
export function rehearse(pre:Sample[],runtime:Sample[],offAfterSeconds:number|null){
 const decision=simulate(512,pre,runtime);
 const stopped=decision.state.startsWith('abort ')||decision.state==='stop time limit';
 const verified=stopped&&offAfterSeconds!==null&&Number.isFinite(offAfterSeconds)
  &&offAfterSeconds>=0&&offAfterSeconds<=60;
 return {...decision,shutdown:!stopped?'no simulated boot':verified?'off confirmed':'operator intervention',
  retryAllowed:false,deleteAllowed:false};
}

// Model the guest lifecycle and a manual recovery review. No platform adapter.
export function lifecycle(result:ReturnType<typeof rehearse>,hostRecovered:boolean){
 const stages=['preflight'];
 if(result.shutdown==='no simulated boot')return {...result,stages:[...stages,'held'],outcome:'held'};
 stages.push('simulated boot','monitoring','shutdown requested');
 if(result.shutdown!=='off confirmed')
  return {...result,stages:[...stages,'retain artifacts','operator review'],outcome:'unresolved'};
 stages.push('off confirmed');
 if(hostRecovered!==true)
  return {...result,stages:[...stages,'operator review'],outcome:'recovery pending'};
 stages.push('host recovered');
 return {...result,stages,outcome:result.state==='stop time limit'?'simulation complete':'aborted'};
}
