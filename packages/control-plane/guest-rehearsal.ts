// Offline evidence only. This module cannot mount a filesystem or signal a process.
import {supervisionDecision} from './qemu-preview.js';
import {lifecycle,rehearse} from './boot-probe.js';
import type {Sample} from './vm-simulation.js';

export type OverlayObservation={
 diskReadOnly:boolean;lowerReadOnly:boolean;rootType:string;
 upperType:string;workType:string;sameFilesystem:boolean;distinctDirectories:boolean;
 limitMiB:number;usedMiB:number;writeProbeVolatile:boolean;
};
export function overlayFault(o:OverlayObservation|null){
 if(!o||o.rootType!=='overlay')return 'overlay missing';
 if(o.diskReadOnly!==true||o.lowerReadOnly!==true)return 'writable base';
 if(o.upperType!=='tmpfs'||o.workType!=='tmpfs'||o.sameFilesystem!==true||
    o.distinctDirectories!==true||o.writeProbeVolatile!==true)return 'unsafe overlay';
 if(!Number.isSafeInteger(o.limitMiB)||o.limitMiB<=0||o.limitMiB>64||
    !Number.isFinite(o.usedMiB)||o.usedMiB<0||o.usedMiB>=o.limitMiB)return 'overlay capacity';
 return null;
}
export type Frame=Sample & {consoleReady:boolean;attended:boolean;ac:boolean;overlay:OverlayObservation|null};
export function guestRehearsal(pre:Sample[],frames:Frame[],offDelay:number|null,recovered:boolean,baseUnchanged:boolean){
 const start=pre.at(-1)?.elapsed??0;
 let ready=false;
 let stop:string|undefined;
 const observed:Sample[]=[];
 for(const f of frames){
  const age=f.elapsed-start;
  const monitor=supervisionDecision(age,f.consoleReady,f.attended,f.ac,f.healthy);
  const fault=f.consoleReady===true?overlayFault(f.overlay):ready?'console lost':null;
  if(fault)stop='abort '+fault;
  else if(monitor.startsWith('stop ')&&monitor!=='stop time limit')stop='abort '+monitor.slice(5);
  else if(age>=180&&!ready&&(age>180||f.consoleReady!==true))stop='abort console timeout';
  observed.push(stop?{...f,healthy:false}:f);
  ready ||= f.consoleReady===true;
  if(stop||age>=300)break;
 }
 const result=rehearse(pre,observed,offDelay);
 // Keep any earlier memory or timing abort. Never allow later good data to erase a failure.
 const last=observed.at(-1);
 const previous=observed.at(-2)?.elapsed??start;
 if(stop&&last&&result.state==='abort monitoring'&&result.at===previous&&
    last.elapsed>previous&&last.elapsed-previous<=6){
  result.state=stop;
  result.at=last.elapsed;
 }
 const review=lifecycle(result,recovered);
 if(review.shutdown==='off confirmed'&&baseUnchanged!==true){
  review.stages.push('retain artifacts','operator review');
  review.outcome='disk integrity unresolved';
 }
 return {...review,mode:'synthetic only',bootAllowed:false};
}
