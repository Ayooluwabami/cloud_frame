import {placement,projectCapacity} from './orchestration.js';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction,type DB} from './database.js';
import {flavour,NODE,OPERATOR} from '../contracts/schemas.js';
export class ApiError extends Error {constructor(public status:number, public code:string, message:string){super(message);}}
export type Actor = {id:string;digest?:string};
type Deployment={image:string;environment:Record<string,string>};
type AppCommand=
 | ({action:'create';name:string}&Deployment)
 | ({action:'deploy';id:string}&Deployment)
 | {action:'rollback';id:string;revision:number}
 | {action:'start'|'stop'|'restart'|'delete';id:string};
type Infrastructure=
 | {action:'createNetwork';name:string}
 | {action:'createVolume';name:string;sizeMiB:number}
 | {action:'deleteNetwork';id:string}
 | {action:'deleteVolume';id:string}
 | {action:'connect'|'disconnect'|'attach'|'detach';id:string;instanceId:string};
type Disk={name:string;sizeMiB:number};
type Recipe={imageId:string;disks:Disk[]};
type LibraryInput=
 | {action:'template';name:string;imageId:string;dataMiB:number}
 | {action:'image'|'snapshot';name:string;instanceId:string}
 | {action:'remove';id:string};
async function capture(c:PoolClient,projectId:string,id:string):Promise<Recipe>{
 const vm=(await c.query(`SELECT image_id,observed_state,desired_state,
  EXISTS(SELECT 1 FROM operations WHERE resource_id=$1 AND state IN ('queued','running','reconciling')) busy
  FROM resources WHERE id=$1 AND project_id=$2`,[id,projectId])).rows[0];
 if(!vm)throw new ApiError(404,'NOT_FOUND','Instance not found.');
 if(vm.busy||vm.observed_state!=='stopped'||vm.desired_state!=='stopped')
  throw new ApiError(409,'INVALID_STATE','Stop the source instance and wait for completion.');
 const disks=(await c.query(`SELECT name,size_mib AS "sizeMiB" FROM volumes
  WHERE project_id=$1 AND instance_id=$2 AND NOT boot ORDER BY id`,[projectId,id])).rows;
 return {imageId:vm.image_id,disks};
}
export type InstanceInput = {name:string;imageId:string;flavourId:string;volumePolicy?:string};
function canonical(v:unknown):string {
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(v && typeof v==='object')return '{'+Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+':'+canonical(x)).join(',')+'}';
 return JSON.stringify(v);
}
export async function authorize(c:PoolClient,actor:Actor,projectId?:string,need:'read'|'write'|'owner'='read'){
 const account=(await c.query(`SELECT a.label FROM actors a LEFT JOIN account_keys k ON k.actor_id=a.id
  WHERE a.id=$1 AND a.active AND ($2::text IS NULL OR k.digest=$2)`,[actor.id,actor.digest??null])).rows[0];
 if(!account)throw new ApiError(401,'UNAUTHENTICATED','Access key is unavailable.');
 if(!projectId)return account.label;
 const role=(await c.query('SELECT role FROM project_access WHERE project_id=$1 AND actor_id=$2',[projectId,actor.id])).rows[0]?.role;
 if(!role)throw new ApiError(404,'NOT_FOUND','Project not found.');
 if(role!=='owner'&&(need==='owner'||(need==='write'&&role!=='editor')))
  throw new ApiError(403,'FORBIDDEN','Your project role does not permit this action.');
 return role;
}
export async function audit(c:PoolClient,actor:Actor,projectId:string|null,action:string,id:string,correlationId:string){
 await c.query('INSERT INTO audit_events(actor_id,project_id,action,target_id,correlation_id) VALUES($1,$2,$3,$4,$5)',[actor.id,projectId,action,id,correlationId]);
}
export async function replay(c:PoolClient,actor:Actor,scope:string,key:string,payload:unknown){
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
export async function remember(c:PoolClient,actor:Actor,scope:string,key:string,hash:string,response:unknown){
 await c.query('INSERT INTO idempotency_keys(actor_id,scope,key,request_hash,response) VALUES($1,$2,$3,$4,$5)',[actor.id,scope,key,hash,JSON.stringify(response)]);
}
export async function sample(c:PoolClient,projectId:string,reason:string){
 await c.query(`INSERT INTO usage_samples(project_id,reason,cpu,memory_mib,disk_mib,cpu_limit,memory_limit_mib,disk_limit_mib)
  SELECT project_id,$2,cpu,memory_mib,disk_mib,cpu_limit,memory_limit_mib,disk_limit_mib
  FROM project_usage WHERE project_id=$1`,[projectId,reason]);
}
const usageFields=`cpu,memory_mib AS "memoryMiB",disk_mib AS "diskMiB",cpu_limit AS "cpuLimit",
 memory_limit_mib AS "memoryLimitMiB",disk_limit_mib AS "diskLimitMiB"`;
type Limits={cpuLimit:number;memoryLimitMiB:number;diskLimitMiB:number};
export async function capacity(c:PoolClient,projectId:string,cpu:number,memory:number,disk:number,kind:'vm'|'container'='vm'){
 const target=await placement(c,kind);
 const p=(await c.query('SELECT * FROM projects WHERE id=$1',[projectId])).rows[0];
 const n=(await c.query('SELECT * FROM nodes WHERE id=$1',[NODE])).rows[0];
 if(!n?.enabled)throw new ApiError(503,'NODE_UNAVAILABLE','Simulation node is unavailable.');
 for(const [column,id,limit] of [['project_id',projectId,p],['node_id',NODE,n]] as const){
  const used=(await c.query(`SELECT coalesce(sum(cpu),0)::int cpu,coalesce(sum(memory_mib),0)::int memory,coalesce(sum(disk_mib),0)::int disk FROM allocations WHERE ${column}=$1`,[id])).rows[0];
  const project=column==='project_id';
  if(used.cpu+cpu>(project?limit.cpu_limit:limit.cpu_capacity) || used.memory+memory>(project?limit.memory_limit_mib:limit.memory_capacity_mib) || used.disk+disk>(project?limit.disk_limit_mib:limit.disk_capacity_mib)){
   throw new ApiError(project?409:503,project?'QUOTA_EXCEEDED':'CAPACITY_UNAVAILABLE',project?'Project quota is exhausted. Retained disks still count.':'Simulation node capacity is exhausted.');
  }
 }
 return target.nodeId;
}
export class ControlPlane {
 constructor(public db:DB){}
 async identifyKey(value:string):Promise<Actor>{
  const digest=createHash('sha256').update(value).digest('hex');
  const row=(await this.db.query('SELECT actor_id FROM account_keys WHERE digest=$1',[digest])).rows[0];
  if(!row)throw new ApiError(401,'UNAUTHENTICATED','Invalid access key.');
  return {id:row.actor_id,digest};
 }
 async profile(actor:Actor){
  return transaction(this.db,async c=>({id:actor.id,name:await authorize(c,actor),operator:actor.id===OPERATOR}));
 }
 async accounts(actor:Actor){
  return transaction(this.db,async c=>{
   await authorize(c,actor);
   if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Operator access required.');
   return (await c.query('SELECT username,active FROM account_keys JOIN actors ON actors.id=actor_id ORDER BY username')).rows;
  });
 }
 async manageAccount(actor:Actor,key:string,input:{username:string;action:'create'|'rotate'|'disable'},trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor);
   if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Operator access required.');
   const scope='POST /v1/accounts';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return {...r.existing,accessKey:null};
   const {username,action}=input;
   const existing=(await c.query('SELECT actor_id FROM account_keys WHERE username=$1',[username])).rows[0];
   if(action==='create'&&existing)throw new ApiError(409,'NAME_TAKEN','Account already exists.');
   if(action!=='create'&&!existing)throw new ApiError(404,'NOT_FOUND','Account not found.');
   const id=existing?.actor_id??randomUUID();
   const active=action!=='disable';
   const accessKey=active?randomBytes(32).toString('base64url'):null;
   const digest=accessKey?createHash('sha256').update(accessKey).digest('hex'):null;
   if(!existing)await c.query('INSERT INTO actors(id,label) VALUES($1,$2)',[id,username]);
   else await c.query('UPDATE actors SET active=$2 WHERE id=$1',[id,active]);
   await c.query(`INSERT INTO account_keys(actor_id,username,digest) VALUES($1,$2,$3)
    ON CONFLICT(actor_id) DO UPDATE SET digest=excluded.digest`,[id,username,digest]);
   await audit(c,actor,null,'account.'+action,id,trace);
   await remember(c,actor,scope,key,r.hash,{username,active});
   return {username,active,accessKey};
  });
 }
 async members(actor:Actor,projectId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'owner');
   return (await c.query(`SELECT username,role FROM project_members JOIN account_keys USING(actor_id)
    WHERE project_id=$1 ORDER BY username`,[projectId])).rows;
  });
 }
 async membership(actor:Actor,projectId:string,key:string,input:{username:string;role:'viewer'|'editor'|'remove'},trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'owner');
   const scope='POST /v1/projects/'+projectId+'/members';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return r.existing;
   const target=(await c.query('SELECT actor_id FROM account_keys WHERE username=$1',[input.username])).rows[0]?.actor_id;
   if(!target)throw new ApiError(404,'NOT_FOUND','Account not found.');
   if(target===actor.id)throw new ApiError(409,'OWNER_FIXED','The owner cannot be reassigned.');
   if(input.role==='remove'){
    const result=await c.query('DELETE FROM project_members WHERE project_id=$1 AND actor_id=$2',[projectId,target]);
    if(!result.rowCount)throw new ApiError(404,'NOT_FOUND','Member not found.');
   }else{
    await c.query(`INSERT INTO project_members(project_id,actor_id,role) VALUES($1,$2,$3)
     ON CONFLICT(project_id,actor_id) DO UPDATE SET role=excluded.role`,[projectId,target,input.role]);
   }
   await audit(c,actor,projectId,'membership.'+input.role,target,trace);
   await remember(c,actor,scope,key,r.hash,input);
   return input;
  });
 }
 async assertActor(actor:Actor){return transaction(this.db,async c=>{await authorize(c,actor);});}
 async createProject(actor:Actor,key:string,input:{name:string},correlationId:string){
  return transaction(this.db,async c=>{await authorize(c,actor);const scope='POST /v1/projects';const r=await replay(c,actor,scope,key,input);if(r.existing)return r.existing;
   const id=randomUUID();await c.query('INSERT INTO projects(id,owner_id,name,cpu_limit,memory_limit_mib,disk_limit_mib) VALUES($1,$2,$3,2,2048,8192)',[id,actor.id,input.name]);
   const result={id,name:input.name};await remember(c,actor,scope,key,r.hash,result);await audit(c,actor,id,'project.create',id,correlationId);return result;
  });
 }
 async usage(actor:Actor,projectId:string){
  return transaction(this.db,async c=>{
   const role=await authorize(c,actor,projectId);
   const current=(await c.query(`SELECT ${usageFields} FROM project_usage WHERE project_id=$1`,[projectId])).rows[0];
   const history=(await c.query(`SELECT ${usageFields},reason,recorded_at AS "recordedAt"
    FROM usage_samples WHERE project_id=$1 ORDER BY id DESC LIMIT 20`,[projectId])).rows;
   return {current,history,role,capacity:await projectCapacity(c,current),canEdit:role==='owner'&&actor.id===OPERATOR};
  });
 }
 async quota(actor:Actor,projectId:string,key:string,input:Limits,correlationId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'owner');
   if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Operator access required.');
   const scope='POST /v1/projects/'+projectId+'/quota';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return r.existing;
   const {cpuLimit:cpu,memoryLimitMiB:ram,diskLimitMiB:disk}=input;
   const used=(await c.query('SELECT * FROM project_usage WHERE project_id=$1',[projectId])).rows[0];
   const node=(await c.query('SELECT * FROM nodes WHERE id=$1',[NODE])).rows[0];
   if(cpu<used.cpu||ram<used.memory_mib||disk<used.disk_mib)
    throw new ApiError(409,'BELOW_RESERVED','Limits must cover current reservations, including retained disks.');
   if(!node||cpu>node.cpu_capacity||ram>node.memory_capacity_mib||disk>node.disk_capacity_mib)
    throw new ApiError(409,'ABOVE_CAPACITY','Limits exceed simulation node capacity.');
   await c.query('UPDATE projects SET cpu_limit=$2,memory_limit_mib=$3,disk_limit_mib=$4 WHERE id=$1',[projectId,cpu,ram,disk]);
   await sample(c,projectId,'quota');
   await audit(c,actor,projectId,'project.quota',projectId,correlationId);
   await remember(c,actor,scope,key,r.hash,input);
   return input;
  });
 }
 async projects(actor:Actor){return transaction(this.db,async c=>{await authorize(c,actor);return (await c.query('SELECT id,name,cpu_limit AS "cpuLimit",memory_limit_mib AS "memoryLimitMiB",disk_limit_mib AS "diskLimitMiB"  ,x.role FROM projects JOIN project_access x ON x.project_id=projects.id WHERE x.actor_id=$1 ORDER BY created_at',[actor.id])).rows;});}
 async createInstance(actor:Actor,projectId:string,key:string,input:InstanceInput,correlationId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'write');const payload={...input,volumePolicy:input.volumePolicy??'retain-on-stop'};const scope=`POST /v1/projects/${projectId}/instances`;
   const r=await replay(c,actor,scope,key,payload);if(r.existing)return r.existing;
   const result=await this.provision(c,actor,projectId,input.name,{imageId:input.imageId,disks:[]},null,correlationId);
   await remember(c,actor,scope,key,r.hash,result);return result;
  });
 }
 private async provision(c:PoolClient,actor:Actor,projectId:string,name:string,recipe:Recipe,source:string|null,trace:string){
  const total=recipe.disks.reduce((sum,d)=>sum+d.sizeMiB,flavour.diskMiB);
  const nodeId=await capacity(c,projectId,flavour.cpu,flavour.memoryMiB,total);
  const id=randomUUID();
  await c.query(`INSERT INTO resources(id,project_id,node_id,name,image_id,flavour_id,launch_source,desired_state,observed_state)
   VALUES($1,$2,$3,$4,$5,$6,$7,'running','absent')`,[id,projectId,nodeId,name,recipe.imageId,flavour.id,source]);
  await c.query(`INSERT INTO volumes(id,project_id,instance_id,size_mib,state) VALUES($1,$2,$3,$4,'attached')`,[randomUUID(),projectId,id,flavour.diskMiB]);
  for(const disk of recipe.disks){
   await c.query(`INSERT INTO volumes(id,project_id,instance_id,size_mib,state,name,boot,node_id)
    VALUES($1,$2,$3,$4,'attached',$5,false,$6)`,[randomUUID(),projectId,id,disk.sizeMiB,disk.name,nodeId]);
  }
  await c.query('INSERT INTO reservations(resource_id,project_id,node_id,cpu,memory_mib,disk_mib) VALUES($1,$2,$3,$4,$5,$6)',[id,projectId,nodeId,flavour.cpu,flavour.memoryMiB,flavour.diskMiB]);
  return this.enqueue(c,actor,projectId,id,'create',trace);
 }
 async applications(actor:Actor,projectId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId);
   return (await c.query(`SELECT a.id,a.name,a.state,a.container_id AS "containerId",a.revision,d.image,
    ARRAY(SELECT jsonb_object_keys(d.environment) ORDER BY 1) AS variables
    FROM applications a JOIN deployments d ON (d.app_id,d.revision)=(a.id,a.revision)
    WHERE a.project_id=$1 ORDER BY a.name`,[projectId])).rows;
  });
 }
 async applicationHistory(actor:Actor,projectId:string,id:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId);
   if(!(await c.query('SELECT 1 FROM applications WHERE project_id=$1 AND id=$2',[projectId,id])).rowCount)
    throw new ApiError(404,'NOT_FOUND','Application not found.');
   const deployments=(await c.query(`SELECT revision,image,created_at AS "createdAt",
    ARRAY(SELECT jsonb_object_keys(environment) ORDER BY 1) AS variables
    FROM deployments WHERE app_id=$1 ORDER BY revision DESC LIMIT 20`,[id])).rows;
   const logs=(await c.query(`SELECT revision,container_id AS "containerId",message,created_at AS "createdAt"
    FROM application_logs WHERE app_id=$1 ORDER BY id DESC LIMIT 100`,[id])).rows;
   return {deployments,logs};
  });
 }
 async application(actor:Actor,projectId:string,key:string,input:AppCommand,trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'write');
   const scope='POST /v1/projects/'+projectId+'/applications';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return r.existing;
   const id=input.action==='create'?randomUUID():input.id;
   const app=input.action==='create'?null:(await c.query('SELECT * FROM applications WHERE id=$1 AND project_id=$2',[id,projectId])).rows[0];
   if(input.action!=='create'&&!app)throw new ApiError(404,'NOT_FOUND','Application not found.');
   const {action}=input;
   if((action==='start'&&app.state==='running')||(['stop','restart'].includes(action)&&app.state!=='running')||
      (action==='delete'&&app.state!=='stopped'))
    throw new ApiError(409,'INVALID_STATE','Check container state. Stop before deletion.');
   let revision=app?.revision??0;
   let container=app?.container_id??randomUUID();
   const state=action==='delete'?'deleted':action==='stop'?'stopped':'running';
   if(state==='running'&&app?.state!=='running')await capacity(c,projectId,1,256,0,'container');
   let release:Deployment|undefined;
   if(input.action==='rollback'){
    if(input.revision>=revision)throw new ApiError(409,'INVALID_REVISION','Select an earlier deployment.');
    release=(await c.query('SELECT image,environment FROM deployments WHERE app_id=$1 AND revision=$2',[id,input.revision])).rows[0];
    if(!release)throw new ApiError(404,'NOT_FOUND','Deployment not found.');
   }else if(input.action==='create'||input.action==='deploy')release=input;
   if(release){revision++;container=randomUUID();}
   if(input.action==='create'){
    const inserted=await c.query(`INSERT INTO applications(id,project_id,node_id,name,revision,state,container_id)
     VALUES($1,$2,$3,$4,1,'running',$5) ON CONFLICT DO NOTHING`,[id,projectId,NODE,input.name,container]);
    if(!inserted.rowCount)throw new ApiError(409,'NAME_TAKEN','Application name already in use.');
   }else if(action==='delete'){
    await c.query('DELETE FROM applications WHERE id=$1',[id]);
   }else{
    await c.query('UPDATE applications SET state=$2,revision=$3,container_id=$4 WHERE id=$1',[id,state,revision,container]);
   }
   if(release)await c.query('INSERT INTO deployments(app_id,revision,image,environment) VALUES($1,$2,$3,$4)',
    [id,revision,release.image,JSON.stringify(release.environment)]);
   if(state!=='deleted'){
    const messages=[input.action==='rollback'?'Restored revision '+input.revision:'Container event: '+action];
    if(state==='running'){
     const image=release?.image??(await c.query('SELECT image FROM deployments WHERE app_id=$1 AND revision=$2',[id,revision])).rows[0].image;
     messages.push(image.startsWith('sim-web')?'Simulated web server ready':'Simulated worker waiting for jobs');
    }
    for(const message of messages)await c.query(`INSERT INTO application_logs(app_id,revision,container_id,message)
     VALUES($1,$2,$3,$4)`,[id,revision,container,message]);
   }
   const result={id,state,revision};
   await sample(c,projectId,'application '+action);
   await audit(c,actor,projectId,'application.'+action,id,trace);
   await remember(c,actor,scope,key,r.hash,result);
   return result;
  });
 }
 async library(actor:Actor,projectId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId);
   return (await c.query(`SELECT id,kind,name,source_id AS "sourceId",image_id AS "imageId",disks,created_at AS "createdAt"
    FROM launch_library WHERE project_id=$1 ORDER BY created_at DESC,id`,[projectId])).rows;
  });
 }
 async saveLibrary(actor:Actor,projectId:string,key:string,input:LibraryInput,trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'write');
   const scope='POST /v1/projects/'+projectId+'/library';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return r.existing;
   const id=input.action==='remove'?input.id:randomUUID();
   if(input.action==='remove'){
    if(!(await c.query('DELETE FROM launch_library WHERE id=$1 AND project_id=$2',[id,projectId])).rowCount)
     throw new ApiError(404,'NOT_FOUND','Library item not found.');
   }else{
    const recipe=input.action==='template'
     ?{imageId:input.imageId,disks:input.dataMiB?[{name:'Data',sizeMiB:input.dataMiB}]:[]}
     :await capture(c,projectId,input.instanceId);
    const inserted=await c.query(`INSERT INTO launch_library(id,project_id,kind,name,source_id,image_id,disks)
     VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
     [id,projectId,input.action,input.name,input.action==='template'?null:input.instanceId,
      recipe.imageId,JSON.stringify(input.action==='image'?[]:recipe.disks)]);
    if(!inserted.rowCount)throw new ApiError(409,'NAME_TAKEN','Choose another name for this library item.');
   }
   await audit(c,actor,projectId,'library.'+input.action,id,trace);
   await remember(c,actor,scope,key,r.hash,{id});
   return {id};
  });
 }
 async launch(actor:Actor,projectId:string,key:string,input:{action:'clone'|'launch';name:string;id:string},trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'write');
   const scope='POST /v1/projects/'+projectId+'/launch';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return r.existing;
   const recipe=input.action==='clone'?await capture(c,projectId,input.id):
    (await c.query('SELECT kind,image_id AS "imageId",disks FROM launch_library WHERE id=$1 AND project_id=$2',[input.id,projectId])).rows[0];
   if(!recipe)throw new ApiError(404,'NOT_FOUND','Library item not found.');
   const kind=input.action==='clone'?'clone':recipe.kind;
   const result=await this.provision(c,actor,projectId,input.name,recipe,kind+'/'+input.id,trace);
   await audit(c,actor,projectId,'launch.'+kind,result.resourceId,trace);
   await remember(c,actor,scope,key,r.hash,result);
   return result;
  });
 }
 private async enqueue(c:PoolClient,actor:Actor,projectId:string,resourceId:string,action:string,correlationId:string){
  const id=randomUUID();await c.query('INSERT INTO operations(id,project_id,resource_id,actor_id,action) VALUES($1,$2,$3,$4,$5)',[id,projectId,resourceId,actor.id,action]);
  if(action==='create'||action==='start')await sample(c,projectId,action+' requested');
  await audit(c,actor,projectId,`instance.${action}`,resourceId,correlationId);
  return {operationId:id,resourceId,state:'queued',statusUrl:`/v1/operations/${id}`};
 }
 async action(actor:Actor,projectId:string,id:string,key:string,action:'start'|'stop'|'restart'|'delete',correlationId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'write');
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
 async instances(actor:Actor,projectId:string){return transaction(this.db,async c=>{await authorize(c,actor,projectId);return (await c.query('SELECT id,name,image_id AS "imageId",launch_source AS "launchSource",desired_state AS "desiredState",observed_state AS "observedState",created_at AS "createdAt" FROM resources WHERE project_id=$1 ORDER BY created_at',[projectId])).rows;});}
 async instance(actor:Actor,projectId:string,id:string){const rows=await this.instances(actor,projectId);const r=rows.find(r=>r.id===id);if(!r)throw new ApiError(404,'NOT_FOUND','Instance not found.');return r;}
 async networks(actor:Actor,projectId:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId);
   return (await c.query(`SELECT n.id,n.name,n.subnet::text AS subnet,
    coalesce(json_agg(json_build_object('instanceId',l.instance_id,'address',host(n.subnet::inet+l.slot))
     ORDER BY l.slot) FILTER(WHERE l.slot IS NOT NULL),'[]') AS leases
    FROM networks n LEFT JOIN ip_leases l ON n.id=l.network_id
    WHERE n.project_id=$1 GROUP BY n.id ORDER BY n.subnet`,[projectId])).rows;
  });
 }
 async infrastructure(actor:Actor,projectId:string,key:string,input:Infrastructure,trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId,'write');
   const scope='POST /v1/projects/'+projectId+'/infrastructure';
   const replayed=await replay(c,actor,scope,key,input);
   if(replayed.existing)return replayed.existing;
   const target='id' in input?input.id:randomUUID();
   let address:string|null=null;
   if(input.action==='createNetwork'){
    const inserted=await c.query(`INSERT INTO networks(id,project_id,name,subnet)
     SELECT $1,$2,$3,candidate FROM
      (SELECT (inet '10.42.0.0/28'+i*16)::cidr AS candidate FROM generate_series(0,255) i) pool
     WHERE NOT EXISTS(SELECT 1 FROM networks WHERE project_id=$2 AND subnet=candidate)
     ORDER BY candidate LIMIT 1 ON CONFLICT DO NOTHING`,[target,projectId,input.name]);
    if(!inserted.rowCount)throw new ApiError(409,'NETWORK_CONFLICT','Choose another name or free a subnet.');
   }else if(input.action==='createVolume'){
    await capacity(c,projectId,0,0,input.sizeMiB);
    await c.query(`INSERT INTO volumes(id,project_id,name,size_mib,state,boot,node_id)
     VALUES($1,$2,$3,$4,'retained',false,$5)`,[target,projectId,input.name,input.sizeMiB,NODE]);
    await sample(c,projectId,'volume created');
   }else{
    const network=['connect','disconnect','deleteNetwork'].includes(input.action);
    const row=(await c.query(network?'SELECT * FROM networks WHERE id=$1 AND project_id=$2':
     'SELECT * FROM volumes WHERE id=$1 AND project_id=$2',[target,projectId])).rows[0];
    if(!row)throw new ApiError(404,'NOT_FOUND','Resource not found.');
    if(input.action==='deleteNetwork'){
     if((await c.query('SELECT 1 FROM ip_leases WHERE network_id=$1',[target])).rowCount)
      throw new ApiError(409,'IN_USE','Disconnect all instances first.');
     await c.query('DELETE FROM networks WHERE id=$1',[target]);
    }else if(input.action==='deleteVolume'){
     if(row.instance_id)throw new ApiError(409,'IN_USE','Detach the volume first.');
     await c.query('DELETE FROM volumes WHERE id=$1',[target]);
     await sample(c,projectId,'volume deleted');
    }else{
     const vm=(await c.query(`SELECT observed_state,desired_state,EXISTS(
      SELECT 1 FROM operations WHERE resource_id=$1 AND state IN ('queued','running','reconciling')) AS busy
      FROM resources WHERE id=$1 AND project_id=$2`,[input.instanceId,projectId])).rows[0];
     if(!vm)throw new ApiError(404,'NOT_FOUND','Instance not found.');
     if(vm.busy||vm.observed_state!=='stopped'||vm.desired_state!=='stopped')
      throw new ApiError(409,'INVALID_STATE','Stop the instance and wait for completion first.');
     if(input.action==='connect'){
      const lease=await c.query(`INSERT INTO ip_leases(project_id,network_id,instance_id,slot)
       SELECT $1,$2,$3,i FROM generate_series(2,14) i WHERE NOT EXISTS
       (SELECT 1 FROM ip_leases WHERE network_id=$2 AND slot=i)
       ORDER BY i LIMIT 1 ON CONFLICT DO NOTHING RETURNING host($4::inet+slot) AS address`,
       [projectId,target,input.instanceId,row.subnet]);
      if(!lease.rowCount)throw new ApiError(409,'IP_UNAVAILABLE','Instance already connected or subnet full.');
      address=lease.rows[0].address;
     }else if(input.action==='disconnect'){
      if(!(await c.query('DELETE FROM ip_leases WHERE network_id=$1 AND instance_id=$2',[target,input.instanceId])).rowCount)
       throw new ApiError(409,'NOT_CONNECTED','This connection no longer exists.');
     }else{
      const attach=input.action==='attach';
      if(row.boot||(attach?row.instance_id!==null:row.instance_id!==input.instanceId))
       throw new ApiError(409,'VOLUME_CONFLICT','Check the attachment. System disks cannot be detached.');
      await c.query('UPDATE volumes SET instance_id=$2,state=$3 WHERE id=$1',
       [target,attach?input.instanceId:null,attach?'attached':'retained']);
     }
    }
   }
   const result={id:target,address};
   await audit(c,actor,projectId,'infrastructure.'+input.action,target,trace);
   await remember(c,actor,scope,key,replayed.hash,result);
   return result;
  });
 }
 async volumes(actor:Actor,projectId:string){return transaction(this.db,async c=>{await authorize(c,actor,projectId);return (await c.query('SELECT id,name,boot,instance_id AS "instanceId",size_mib AS "sizeMiB",state FROM volumes WHERE project_id=$1 ORDER BY id',[projectId])).rows;});}
 async history(actor:Actor,projectId:string,kind:'operations'|'audit'){
  return transaction(this.db,async c=>{
   await authorize(c,actor,projectId);
   const query=kind==='operations'
    ? `SELECT id AS "operationId",resource_id AS "resourceId",action,state,attempts,
       error_code AS "errorCode",created_at AS "createdAt",completed_at AS "completedAt"
       FROM operations WHERE project_id=$1 ORDER BY created_at DESC,id DESC`
    : `SELECT id::text AS "eventId",actor_id AS "actorId",action,target_id AS "targetId",
       correlation_id AS "correlationId",created_at AS "createdAt"
       FROM audit_events WHERE project_id=$1 ORDER BY audit_events.id DESC`;
   return (await c.query(query,[projectId])).rows;
  });
 }
 async operation(actor:Actor,id:string){return transaction(this.db,async c=>{await authorize(c,actor);const row=(await c.query('SELECT o.id AS "operationId",o.resource_id AS "resourceId",o.action,o.state,o.attempts,o.error_code AS "errorCode",o.created_at AS "createdAt",o.completed_at AS "completedAt" FROM operations o JOIN projects p ON p.id=o.project_id WHERE o.id=$1 AND EXISTS(SELECT 1 FROM project_access WHERE project_id=p.id AND actor_id=$2)',[id,actor.id])).rows[0];if(!row)throw new ApiError(404,'NOT_FOUND','Operation not found.');return row;});}
}
