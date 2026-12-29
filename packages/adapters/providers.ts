import {NODE} from '../contracts/schemas.js';
import type {Command,RuntimeAdapter} from './simulated.js';

export const providers=[
 {id:'simulation',execution:true,workloads:['vm','container','lab']},
 {id:'hyper-v',execution:false,workloads:['vm']},
 {id:'linux',execution:false,workloads:['container','lab']}
] as const;
export type Provider=typeof providers[number]['id'];
export type Workload='vm'|'container'|'lab';
export function plan(provider:Provider,workload:Workload){
 const target=providers.find(p=>p.id===provider);
 if(!target||!target.workloads.some(k=>k===workload))throw Error('Unsupported workload');
 return {provider,workload,execution:target.execution};
}
const states={create:'running',start:'running',restart:'running',stop:'stopped',delete:'deleted'} as const;
export type Action=keyof typeof states;
// Only the local worker can deliver an already authorized, leased operation.
export async function dispatch(adapter:RuntimeAdapter,nodeId:string,command:Command){
 if(nodeId!==NODE||!Object.hasOwn(states,command.action)||states[command.action]!==command.desiredState)
  throw Error('Invalid simulation dispatch');
 return adapter.apply(command);
}

// Preview adapters deliberately expose no apply method or executable instructions.
type Preview={provider:Provider;workload:Workload;isolation:string;network:string;ttlMinutes:number|null;requirements:string[]};
interface PlanningAdapter {preview(workload:Workload):Preview}
export class HyperVPreview implements PlanningAdapter{
 preview(workload:Workload):Preview{
  plan('hyper-v',workload);
  return {provider:'hyper-v',workload,isolation:'Debian guest',network:'Internal NAT',ttlMinutes:null,
   requirements:['Verified restore','Approved Hyper-V trial','3 GiB free for five minutes','1 vCPU, 1 GiB RAM, 12 GiB dynamic disk']};
 }
}
export class LinuxPreview implements PlanningAdapter{
 preview(workload:Workload):Preview{
  plan('linux',workload);
  return {provider:'linux',workload,isolation:'Rootless container inside guest',network:'Private, no published ports',
   ttlMinutes:workload==='lab'?30:null,requirements:['Validated Linux guest','CPU and memory limits','Isolation review',
   ...(workload==='lab'?['Disposable volume','Expiry cleanup test']:[])]};
 }
}
export function previews(){
 return [new HyperVPreview().preview('vm'),new LinuxPreview().preview('container'),new LinuxPreview().preview('lab')];
}
