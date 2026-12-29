import {lstat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {inspect} from '../runtime.js';
export const departments=[
 ['Product','product'],['Architecture','architecture'],['Delivery','delivery'],['Frontend','frontend'],
 ['Backend','gateway backend worker'],['Integrations','integrations'],['Compute','compute library'],
 ['Networking','networking'],['Storage','storage'],['Data','data'],['Containers','containers'],
 ['Platform & DevOps','platform devops'],['Reliability','sre'],['Observability','observability audit'],
 ['Recovery','recovery'],['Security','identity memberships secrets'],['Supply chain','supplychain'],
 ['Quality assurance','qa'],['FinOps','finops'],['Documentation','documentation'],['Design','design'],['Academy','academy certificates']
].map(([title,list],i)=>({id:'D'+String(i+1).padStart(2,'0'),title:title!,services:list!.split(' ')}));

type Metrics={requests:number;failures:number;samples:number;p95Ms:number|null;p99Ms:number|null;rssMiB:number;uptime:number};
export function advice(state:string,m:Metrics|null){
 if(!m)return 'Check process and socket';
 if(state!=='ready')return 'Restore readiness first';
 if(m.failures>0&&m.failures/m.requests>=.01)return 'Investigate errors first';
 if(m.samples<50||m.p95Ms===null)return 'Need 50 samples';
 return m.p95Ms>=300?'Review capacity':'Within latency guide';
}
export async function snapshot(dir=resolve('.local/services')){
 const items=await Promise.all(departments.map(async({id,title,services})=>({
  id,title,services:await Promise.all(services.map(async name=>{
   let metrics:Metrics|null=null,state='unreachable';
   try{
    if(!(await lstat(dir+'/'+name+'.sock')).isSocket())throw Error();
    const m=JSON.parse(await inspect(dir,name,'metrics',2000));
    if(m.name!==name||m.mode!=='simulation'||![m.requests,m.failures,m.samples,m.rssMiB,m.uptime].every(n=>Number.isSafeInteger(n)&&n>=0)||
       m.failures>m.requests||m.samples>512||m.samples>m.requests||
       ![m.p95Ms,m.p99Ms].every(n=>m.samples===0?n===null:Number.isFinite(n)&&n>=0))throw Error();
    metrics={requests:m.requests,failures:m.failures,samples:m.samples,p95Ms:m.p95Ms,p99Ms:m.p99Ms,rssMiB:m.rssMiB,uptime:m.uptime};
    state='degraded';
    const ready=JSON.parse(await inspect(dir,name,'ready',3000));
    if(ready.name===name&&ready.ok===true)state='ready';
   }catch{/* Preserve a partial result when only the readiness probe fails. */}
   return {name,state,metrics,advice:advice(state,metrics)};
  }))
 })));
 return {mode:'simulation',observedAt:new Date().toISOString(),items};
}
let pending:ReturnType<typeof snapshot>|undefined;
export function collect(){
 if(!pending)pending=snapshot().finally(()=>{setTimeout(()=>{pending=undefined;},5000).unref();});
 return pending;
}
