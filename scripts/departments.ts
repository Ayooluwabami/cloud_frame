import {readFile,lstat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {names} from '../apps/services/registry.js';
import {inspect} from '../apps/services/runtime.js';
const filter=process.argv[2];
const dir=resolve('.local/services');
const rows=await Promise.all(names.map(async name=>{
 const workspace=name==='worker'?'apps/worker':'apps/services/'+name;
 const {department}=JSON.parse(await readFile(workspace+'/package.json','utf8'));
 if(filter&&filter!==department)return;
 const base={department,name};
 try{
  if(!(await lstat(dir+'/'+name+'.sock')).isSocket())throw Error();
  const metrics=JSON.parse(await inspect(dir,name,'metrics'));
  const ready=await inspect(dir,name,'ready').then(()=>true,()=>false);
  return {...base,state:ready?'ready':'degraded',requests:metrics.requests,errors:metrics.failures,denied:metrics.denied,
   p95Ms:metrics.p95Ms,p99Ms:metrics.p99Ms,meanMs:metrics.requests?Math.round(metrics.totalMs/metrics.requests):null};
 }catch{return {...base,state:'unreachable'};}
}));
const selected=rows.filter(r=>r!==undefined).sort((a,b)=>a.department.localeCompare(b.department));
if(!selected.length)throw Error('Unknown department');
console.table(selected);
if(selected.some(row=>row.state!=='ready'))process.exitCode=1;
