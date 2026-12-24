import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction,type DB} from './database.js';
import {flavour,NODE} from '../contracts/schemas.js';
export class ApiError extends Error {constructor(public status:number, public code:string, message:string){super(message);}}
export type Actor = {id:string};
export type InstanceInput = {name:string;imageId:string;flavourId:string;volumePolicy?:string};
function canonical(v:unknown):string {
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(v && typeof v==='object')return '{'+Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+':'+canonical(x)).join(',')+'}';
 return JSON.stringify(v);
}
async function authorize(c:PoolClient, actor:Actor, projectId?:string){
 if(!(await c.query('SELECT id FROM actors WHERE id=$1 AND active=true',[actor.id])).rowCount)throw new ApiError(401,'UNAUTHENTICATED','Session is unavailable.');
 if(projectId && !(await c.query('SELECT id FROM projects WHERE id=$1 AND owner_id=$2',[projectId,actor.id])).rowCount)throw new ApiError(404,'NOT_FOUND','Project not found.');
}
async function audit(c:PoolClient,actor:Actor,projectId:string,action:string,id:string,correlationId:string){
 await c.query('INSERT INTO audit_events(actor_id,project_id,action,target_id,correlation_id) VALUES($1,$2,$3,$4,$5)',[actor.id,projectId,action,id,correlationId]);
}
async function replay(c:PoolClient,actor:Actor,scope:string,key:string,payload:unknown){
 if(!/^[A-Za-z0-9._:-]{8,128}$/.test(key))throw new ApiError(422,'VALIDATION_FAILED','Supply an Idempotency-Key of 8–128 permitted characters.');
 const hash=createHash('sha256').update(canonical(payload)).digest('hex');
 const row=(await c.query('SELECT request_hash,response FROM idempotency_keys WHERE actor_id=$1 AND scope=$2 AND key=$3',[actor.id,scope,key])).rows[0];
 if(row && row.request_hash!==hash)throw new ApiError(409,'IDEMPOTENCY_CONFLICT','This key was used for different input.');
 if(row?.response.operationId){
  const op=(await c.query('SELECT state FROM operations WHERE id=$1',[row.response.operationId])).rows[0];
  return {hash,existing:{...row.response,state:op.state}};
 }
 return {hash,existing:row?.response};
}
async function remember(c:PoolClient,actor:Actor,scope:string,key:string,hash:string,response:unknown){
 await c.query('INSERT INTO idempotency_keys(actor_id,scope,key,request_hash,response) VALUES($1,$2,$3,$4,$5)',[actor.id,scope,key,hash,JSON.stringify(response)]);
}
async function capacity(c:PoolClient,projectId:string,cpu:number,memory:number,disk:number){
 const p=(await c.query('SELECT * FROM projects WHERE id=$1',[projectId])).rows[0];
 const n=(await c.query('SELECT * FROM nodes WHERE id=$1',[NODE])).rows[0];
 if(!n?.enabled)throw new ApiError(503,'NODE_UNAVAILABLE','Simulation node is unavailable.');
 for(const [column,id,limit] of [['project_id',projectId,p],['node_id',NODE,n]] as const){
  const used=(await c.query(`SELECT coalesce(sum(cpu),0)::int cpu,coalesce(sum(memory_mib),0)::int memory,coalesce(sum(disk_mib),0)::int disk FROM reservations WHERE ${column}=$1`,[id])).rows[0];
  const project=column==='project_id';
  if(used.cpu+cpu>(project?limit.cpu_limit:limit.cpu_capacity) || used.memory+memory>(project?limit.memory_limit_mib:limit.memory_capacity_mib) || used.disk+disk>(project?limit.disk_limit_mib:limit.disk_capacity_mib)){
   throw new ApiError(project?409:503,project?'QUOTA_EXCEEDED':'CAPACITY_UNAVAILABLE',project?'Project quota is exhausted. Retained disks still count.':'Simulation node capacity is exhausted.');
  }
 }
}
export class ControlPlane {
 constructor(public db:DB){}
 async assertActor(actor:Actor){return transaction(this.db,async c=>{await authorize(c,actor);});}
 async createProject(actor:Actor,key:string,input:{name:string},correlationId:string){
  return transaction(this.db,async c=>{await authorize(c,actor);const scope='POST /v1/projects';const r=await replay(c,actor,scope,key,input);if(r.existing)return r.existing;
   const id=randomUUID();await c.query('INSERT INTO projects(id,owner_id,name,cpu_limit,memory_limit_mib,disk_limit_mib) VALUES($1,$2,$3,2,2048,8192)',[id,actor.id,input.name]);
   const result={id,name:input.name};await remember(c,actor,scope,key,r.hash,result);await audit(c,actor,id,'project.create',id,correlationId);return result;
  });
 }
 async projects(actor:Actor){return transaction(this.db,async c=>{await authorize(c,actor);return (await c.query('SELECT id,name,cpu_limit AS "cpuLimit",memory_limit_mib AS "memoryLimitMiB",disk_limit_mib AS "diskLimitMiB" FROM projects WHERE owner_id=$1 ORDER BY created_at',[actor.id])).rows;});}
 async createInstance(actor:Actor,projectId:string,key:string,input:InstanceInput,correlationId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId);const payload={...input,volumePolicy:input.volumePolicy??'retain-on-stop'};const scope=`POST /v1/projects/${projectId}/instances`;
   const r=await replay(c,actor,scope,key,payload);if(r.existing)return r.existing;
   await capacity(c,projectId,flavour.cpu,flavour.memoryMiB,flavour.diskMiB);
   const id=randomUUID();const volumeId=randomUUID();
   await c.query("INSERT INTO resources(id,project_id,node_id,name,image_id,flavour_id,desired_state,observed_state) VALUES($1,$2,$3,$4,$5,$6,'running','absent')",[id,projectId,NODE,input.name,input.imageId,input.flavourId]);
   await c.query("INSERT INTO volumes(id,project_id,instance_id,size_mib,state) VALUES($1,$2,$3,$4,'attached')",[volumeId,projectId,id,flavour.diskMiB]);
   await c.query('INSERT INTO reservations(resource_id,project_id,node_id,cpu,memory_mib,disk_mib) VALUES($1,$2,$3,$4,$5,$6)',[id,projectId,NODE,flavour.cpu,flavour.memoryMiB,flavour.diskMiB]);
   const result=await this.enqueue(c,actor,projectId,id,'create',correlationId);await remember(c,actor,scope,key,r.hash,result);return result;
  });
 }
 private async enqueue(c:PoolClient,actor:Actor,projectId:string,resourceId:string,action:string,correlationId:string){
  const id=randomUUID();await c.query('INSERT INTO operations(id,project_id,resource_id,actor_id,action) VALUES($1,$2,$3,$4,$5)',[id,projectId,resourceId,actor.id,action]);
  await audit(c,actor,projectId,`instance.${action}`,resourceId,correlationId);
  return {operationId:id,resourceId,state:'queued',statusUrl:`/v1/operations/${id}`};
 }
 async action(actor:Actor,projectId:string,id:string,key:string,action:'start'|'stop'|'restart'|'delete',correlationId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId);
   const resource=(await c.query('SELECT * FROM resources WHERE id=$1 AND project_id=$2',[id,projectId])).rows[0];
   if(!resource)throw new ApiError(404,'NOT_FOUND','Instance not found.');
   const scope=action==='delete'?`DELETE /v1/projects/${projectId}/instances/${id}`:`POST /v1/projects/${projectId}/instances/${id}/actions`;
   const payload=action==='delete'?{volumePolicy:'retain'}:{action};const r=await replay(c,actor,scope,key,payload);if(r.existing)return r.existing;
   if((await c.query("SELECT id FROM operations WHERE resource_id=$1 AND state IN ('queued','running','reconciling')",[id])).rowCount)throw new ApiError(409,'RESOURCE_BUSY','Wait for the active operation to reconcile.');
   if(resource.observed_state==='deleted')throw new ApiError(409,'INVALID_STATE','Instance is deleted; retained volumes remain.');
   if(resource.observed_state==='unknown')throw new ApiError(409,'INVALID_STATE','Instance needs reconciliation.');
   if(action==='restart' && resource.observed_state!=='running')throw new ApiError(409,'INVALID_STATE','Restart requires a running instance.');
   if(action==='start' && resource.observed_state==='stopped'){
    await capacity(c,projectId,flavour.cpu,flavour.memoryMiB,0);
    await c.query('UPDATE reservations SET cpu=$2,memory_mib=$3 WHERE resource_id=$1',[id,flavour.cpu,flavour.memoryMiB]);
   }
   await c.query('UPDATE resources SET desired_state=$2 WHERE id=$1',[id,action==='delete'?'deleted':action==='stop'?'stopped':'running']);
   const result=await this.enqueue(c,actor,projectId,id,action,correlationId);await remember(c,actor,scope,key,r.hash,result);return result;
  });
 }
 async instances(actor:Actor,projectId:string){return transaction(this.db,async c=>{await authorize(c,actor,projectId);return (await c.query('SELECT id,name,desired_state AS "desiredState",observed_state AS "observedState",created_at AS "createdAt" FROM resources WHERE project_id=$1 ORDER BY created_at',[projectId])).rows;});}
 async instance(actor:Actor,projectId:string,id:string){const rows=await this.instances(actor,projectId);const r=rows.find(r=>r.id===id);if(!r)throw new ApiError(404,'NOT_FOUND','Instance not found.');return r;}
 async volumes(actor:Actor,projectId:string){return transaction(this.db,async c=>{await authorize(c,actor,projectId);return (await c.query('SELECT id,instance_id AS "instanceId",size_mib AS "sizeMiB",state FROM volumes WHERE project_id=$1 ORDER BY id',[projectId])).rows;});}
 async operation(actor:Actor,id:string){return transaction(this.db,async c=>{await authorize(c,actor);const row=(await c.query('SELECT o.id AS "operationId",o.resource_id AS "resourceId",o.action,o.state,o.attempts,o.error_code AS "errorCode",o.created_at AS "createdAt",o.completed_at AS "completedAt" FROM operations o JOIN projects p ON p.id=o.project_id WHERE o.id=$1 AND p.owner_id=$2',[id,actor.id])).rows[0];if(!row)throw new ApiError(404,'NOT_FOUND','Operation not found.');return row;});}
}
