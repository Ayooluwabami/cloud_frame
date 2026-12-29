import type {PoolClient} from 'pg';
import {NODE,OPERATOR,flavour} from '../contracts/schemas.js';
import {plan,providers,previews,type Workload} from '../adapters/providers.js';
import {transaction,type DB} from './database.js';
import {ApiError,authorize,audit,replay,remember,type Actor} from './service.js';

export const lifecycleInput={type:'object',additionalProperties:false,required:['action'],
 properties:{action:{type:'string',enum:['drain','maintenance','resume']}}};
export async function placement(c:PoolClient,workload:Workload){
 const row=(await c.query(`SELECT n.enabled,coalesce(m.mode,'active') mode FROM nodes n
  LEFT JOIN host_modes m USING(id) WHERE n.id=$1`,[NODE])).rows[0];
 if(!row?.enabled||row.mode!=='active')throw new ApiError(503,'NODE_UNAVAILABLE','Simulation node is unavailable or draining.');
 return {...plan('simulation',workload),nodeId:NODE};
}
async function pool(c:PoolClient){
 const r=(await c.query(`SELECT n.enabled,coalesce(m.mode,'active') mode,
 n.cpu_capacity-coalesce(sum(cpu),0)::int cpu,n.memory_capacity_mib-coalesce(sum(memory_mib),0)::int memory,
 n.disk_capacity_mib-coalesce(sum(disk_mib),0)::int disk,
 (SELECT count(*)::int FROM academy_sessions WHERE expires_at>clock_timestamp()) labs,
 (SELECT count(*)::int FROM allocations WHERE node_id=$1 AND (cpu>0 OR memory_mib>0)) workloads
 FROM nodes n LEFT JOIN host_modes m USING(id) LEFT JOIN allocations a ON a.node_id=n.id
 WHERE n.id=$1 GROUP BY n.id,m.mode`,[NODE])).rows[0];
 const accepting=r.enabled&&r.mode==='active';
 const slots=Math.max(0,Math.floor(Math.min(r.cpu/flavour.cpu,r.memory/flavour.memoryMiB,r.disk/flavour.diskMiB)));
 return {id:NODE,mode:r.mode,accepting,labs:r.labs,workloads:r.workloads,tinySlots:accepting?slots:0,providers,previews:previews()};
}
export async function inventory(db:DB){return transaction(db,pool);}
export async function transition(db:DB,actor:Actor,id:string,key:string,input:{action:string},trace:string){
 return transaction(db,async c=>{
  await authorize(c,actor);
  if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Operator required.');
  if(id!==NODE&&!(await c.query('SELECT id FROM infrastructure_hosts WHERE id=$1',[id])).rowCount)
   throw new ApiError(404,'NOT_FOUND','Unknown host.');
  const scope='POST /v1/hosts/'+id+'/lifecycle';
  const prior=await replay(c,actor,scope,key,input);
  if(prior.existing)return prior.existing;
  const current=(await c.query('SELECT mode FROM host_modes WHERE id=$1',[id])).rows[0]?.mode??'active';
  const mode=input.action==='resume'?'active':input.action==='drain'?'draining':'maintenance';
  if(mode==='maintenance'&&current!=='draining')throw new ApiError(409,'DRAIN_REQUIRED','Drain first.');
  if(mode==='maintenance'&&id===NODE){
   const state=await pool(c);
   if(state.labs||state.workloads)throw new ApiError(409,'HOST_BUSY','Stop workloads and finish or expire active labs first.');
  }
  await c.query('INSERT INTO host_modes VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET mode=excluded.mode',[id,mode]);
  await audit(c,actor,null,'host.'+mode,id,trace);
  const result={id,mode};
  await remember(c,actor,scope,key,prior.hash,result);
  return result;
 });
}

export async function projectCapacity(c:PoolClient,current:{
 cpu:number;memoryMiB:number;diskMiB:number;cpuLimit:number;memoryLimitMiB:number;diskLimitMiB:number
}){
 const quotaSlots=Math.max(0,Math.floor(Math.min(
  (current.cpuLimit-current.cpu)/flavour.cpu,
  (current.memoryLimitMiB-current.memoryMiB)/flavour.memoryMiB,
  (current.diskLimitMiB-current.diskMiB)/flavour.diskMiB)));
 const shared=await pool(c);
 const availableSlots=Math.min(quotaSlots,shared.tinySlots);
 const constraint=!shared.accepting?'paused':!quotaSlots?'quota':shared.tinySlots<quotaSlots?'shared':'none';
 return {flavourId:flavour.id,quotaSlots,availableSlots,constraint};
}
