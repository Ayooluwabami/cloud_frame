import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Ajv2020} from 'ajv/dist/2020.js';
import addFormatsImport from 'ajv-formats';
const responseAjv=new Ajv2020({strict:false});
(addFormatsImport as unknown as (a:Ajv2020)=>void)(responseAjv);
responseAjv.addSchema({...JSON.parse(readFileSync('packages/contracts/openapi.json','utf8')),$id:'cloudframe'});
function conforms(name:string,value:unknown){const validate=responseAjv.compile({$ref:`cloudframe#/components/schemas/${name}`});assert(validate(value),JSON.stringify(validate.errors));}
import {config} from '../packages/control-plane/config.js';
import {database,migrate,type DB} from '../packages/control-plane/database.js';
import {ControlPlane,ApiError} from '../packages/control-plane/service.js';
import {OPERATOR,OTHER,NODE} from '../packages/contracts/schemas.js';
import {SimulatedAdapter} from '../packages/adapters/simulated.js';
import {Worker} from '../apps/worker/worker.js';
import {server} from '../apps/api/server.js';
import type {Server} from 'node:http';
const schema='cf_test_'+randomUUID().replaceAll('-','');let admin:DB,db:DB,service:ControlPlane,worker:Worker,adapter:SimulatedAdapter,app:Server,base:string;
const actor={id:OPERATOR},other={id:OTHER},key=()=>randomUUID(),input={name:'example',imageId:'sim-linux',flavourId:'sim-tiny'};
async function project(who=actor){return service.createProject(who,key(),{name:'Test project'},'test');}
async function create(p:string){return service.createInstance(actor,p,key(),input,'test');}
async function drain(){for(let i=0;i<30;i++){if(!await worker.tick())break;}}
async function expire(){await db.query("UPDATE operations SET lease_until=now()-interval '1 second' WHERE state IN ('running','reconciling')");}
before(async()=>{const cfg=config();admin=database(cfg.url);await admin.query(`CREATE SCHEMA ${schema}`);db=database(cfg.url,schema);await migrate(db);service=new ControlPlane(db);adapter=new SimulatedAdapter(db);worker=new Worker(db,adapter);app=server(service,cfg);await new Promise<void>(r=>app.listen(0,'127.0.0.1',r));const address=app.address();assert(address&&typeof address==='object');base=`http://127.0.0.1:${address.port}`;});
after(async()=>{if(app)await new Promise<void>((r,j)=>app.close(e=>e?j(e):r()));if(db)await db.end();if(admin){await admin.query(`DROP SCHEMA ${schema} CASCADE`);await admin.end();}});
beforeEach(async()=>{await db.query('TRUNCATE learning_paths,learning_attempts,course_certificates,academy_sessions,academy_progress,audit_events,idempotency_keys,simulated_vms,operations,reservations,volumes,resources,projects RESTART IDENTITY CASCADE');await db.query('UPDATE actors SET active=true');await db.query('UPDATE nodes SET enabled=true,cpu_capacity=4,memory_capacity_mib=4096,disk_capacity_mib=32768');});
test('migration can run twice without losing existing projects',async()=>{const p=await project();await migrate(db);assert.equal((await service.projects(actor))[0]?.id,p.id);});
test('project → VM → stop → start → restart → delete retains disk and frees compute',async()=>{
 const p=await project();const op=await create(p.id);assert.equal(op.state,'queued');await drain();assert.equal((await service.operation(actor,op.operationId)).state,'succeeded');
 for(const action of ['stop','start','restart','delete'] as const){const job=await service.action(actor,p.id,op.resourceId,key(),action,'test');await drain();assert.equal((await service.operation(actor,job.operationId)).state,'succeeded');}
 assert.equal((await service.instance(actor,p.id,op.resourceId)).observedState,'deleted');
 const history=await service.history(actor,p.id,'operations');
 assert.deepEqual(history.map(o=>o.action),['delete','restart','start','stop','create']);
 const events=await service.history(actor,p.id,'audit');
 assert.equal(events.length,11);
 assert.equal(events[0].action,'operation.delete.succeeded');
 assert.equal(events[0].correlationId,history[0].operationId);
 assert.equal(events[0].targetId,op.resourceId);
 const v=(await service.volumes(actor,p.id))[0];assert.equal(v.state,'retained');assert.equal(v.instanceId,null);
 const r=(await db.query('SELECT cpu,memory_mib,disk_mib FROM reservations WHERE resource_id=$1',[op.resourceId])).rows[0];assert.deepEqual(r,{cpu:0,memory_mib:0,disk_mib:2048});
});
test('replayed request returns original operation and current state; changed input conflicts',async()=>{
 const p=await project(),k=key();const a=await service.createInstance(actor,p.id,k,input,'test');await drain();const b=await service.createInstance(actor,p.id,k,{...input,volumePolicy:'retain-on-stop'},'test');assert.equal(a.operationId,b.operationId);assert.equal(b.state,'succeeded');
 await assert.rejects(service.createInstance(actor,p.id,k,{...input,name:'different'},'test'),(e:unknown)=>e instanceof ApiError&&e.code==='IDEMPOTENCY_CONFLICT');assert.equal((await service.instances(actor,p.id)).length,1);
});
test('parallel duplicate requests allocate only once',async()=>{const p=await project(),k=key();const results=await Promise.all(Array.from({length:8},()=>service.createInstance(actor,p.id,k,input,'test')));assert.equal(new Set(results.map(x=>x.resourceId)).size,1);assert.equal((await db.query('SELECT * FROM reservations')).rowCount,1);});
test('parallel admission cannot oversubscribe project quota or leak partial intents',async()=>{
 const p=await project();const result=await Promise.allSettled(Array.from({length:8},()=>create(p.id)));assert.equal(result.filter(x=>x.status==='fulfilled').length,2);assert.equal((await service.instances(actor,p.id)).length,2);assert.equal((await db.query('SELECT * FROM operations')).rowCount,2);assert.equal((await db.query('SELECT * FROM reservations')).rowCount,2);
});
test('node capacity applies across projects and disabled node creates no intent',async()=>{
 await db.query('UPDATE nodes SET cpu_capacity=1 WHERE id=$1',[NODE]);const p=await project(),q=await project();await create(p.id);await assert.rejects(create(q.id),(e:unknown)=>e instanceof ApiError&&e.code==='CAPACITY_UNAVAILABLE');await db.query('UPDATE nodes SET enabled=false');await assert.rejects(create(q.id),(e:unknown)=>e instanceof ApiError&&e.code==='NODE_UNAVAILABLE');assert.equal((await service.instances(actor,q.id)).length,0);
});
test('start rechecks quota after other workloads consume released capacity',async()=>{
 const p=await project();const a=await create(p.id);await drain();await service.action(actor,p.id,a.resourceId,key(),'stop','test');await drain();await create(p.id);await create(p.id);await drain();await assert.rejects(service.action(actor,p.id,a.resourceId,key(),'start','test'),(e:unknown)=>e instanceof ApiError&&e.code==='QUOTA_EXCEEDED');assert.equal((await service.instance(actor,p.id,a.resourceId)).observedState,'stopped');
});
test('unrelated actor cannot list resources, poll, mutate or replay; revoked actor loses access',async()=>{
 const p=await project(),k=key();const a=await service.createInstance(actor,p.id,k,input,'test');
 for(const request of [()=>service.instances(other,p.id),()=>service.volumes(other,p.id),()=>service.operation(other,a.operationId),()=>service.createInstance(other,p.id,k,input,'test'),()=>service.action(other,p.id,a.resourceId,key(),'delete','test')])await assert.rejects(request(),(e:unknown)=>e instanceof ApiError&&e.status===404);
 await db.query('UPDATE actors SET active=false WHERE id=$1',[OPERATOR]);await assert.rejects(service.createInstance(actor,p.id,k,input,'test'),(e:unknown)=>e instanceof ApiError&&e.status===401);
});
test('conflicting lifecycle action blocked; duplicate delete remains idempotent',async()=>{
 const p=await project(),a=await create(p.id);await assert.rejects(service.action(actor,p.id,a.resourceId,key(),'delete','test'),(e:unknown)=>e instanceof ApiError&&e.code==='RESOURCE_BUSY');await drain();const k=key();const d=await service.action(actor,p.id,a.resourceId,k,'delete','test');await drain();assert.equal((await service.action(actor,p.id,a.resourceId,k,'delete','test')).operationId,d.operationId);
});
test('unknown outcome retains reservation; new worker reconciles existing allocation',async()=>{
 const p=await project(),a=await create(p.id);const crashing=new Worker(db,{apply:async command=>{await adapter.apply(command);throw new Error('transport lost after allocation');}});await crashing.tick();assert.equal((await service.operation(actor,a.operationId)).state,'reconciling');assert.equal((await db.query('SELECT cpu FROM reservations')).rows[0].cpu,1);await expire();await new Worker(db,new SimulatedAdapter(db)).tick();assert.equal((await service.operation(actor,a.operationId)).state,'succeeded');assert.equal((await db.query('SELECT * FROM simulated_vms')).rowCount,1);
});
test('stale paused worker cannot overwrite later generation or resurrect a deleted resource',async()=>{
 const p=await project(),a=await create(p.id);let resume!:()=>void,entered!:()=>void;const ready=new Promise<void>(r=>entered=r);const pause=new Promise<void>(r=>resume=r);
 const stale=new Worker(db,{apply:async cmd=>{entered();await pause;return adapter.apply(cmd);}});const running=stale.tick();await ready;await expire();await worker.tick();await service.action(actor,p.id,a.resourceId,key(),'delete','test');await worker.tick();resume();await running;assert.equal((await service.instance(actor,p.id,a.resourceId)).observedState,'deleted');assert.equal((await db.query('SELECT state FROM simulated_vms')).rows[0].state,'deleted');
});
test('bounded retries quarantine unknown allocation without freeing quota',async()=>{
 const p=await project(),a=await create(p.id);const failing=new Worker(db,{apply:async()=>{throw new Error('unreachable');}});for(let i=0;i<5;i++){await failing.tick();await expire();}assert.equal(await failing.tick(),false);const op=await service.operation(actor,a.operationId);assert.equal(op.errorCode,'RECONCILIATION_REQUIRED');
 const events=await service.history(actor,p.id,'audit');
 assert.equal(events[0].action,'operation.create.reconciliation_required');
 assert.equal(events.filter(e=>e.action.endsWith('.unknown_outcome')).length,4);
 assert.equal(op.state,'reconciling');assert.equal((await db.query('SELECT cpu FROM reservations')).rows[0].cpu,1);
});
test('API enforces authentication, JSON schema, origin, errors and asynchronous workflow',async()=>{
 const cfg=config();const request=async(path:string,method='GET',value?:unknown,extra:Record<string,string>={})=>{const res=await fetch(base+path,{method,headers:{Authorization:`Bearer ${cfg.operator}`,'Content-Type':'application/json','Idempotency-Key':key(),...extra},...(value?{body:JSON.stringify(value)}:{})});return {status:res.status,body:await res.json()};};
 assert.equal((await fetch(base+'/v1/status')).status,401);
 const denied=await request('/v1/status','GET',undefined,{Authorization:'Bearer '+cfg.other});
 assert.equal(denied.status,403);conforms('Error',denied.body);
 assert.equal((await fetch(base+'/v1/status/departments')).status,401);
 assert.equal((await request('/v1/status/departments','GET',undefined,{Authorization:'Bearer '+cfg.other})).status,403);
 conforms('DepartmentStatus',(await request('/v1/status/departments')).body);
 conforms('SimulationStatus',(await request('/v1/status')).body);
 assert.equal((await fetch(base+'/v1/projects')).status,401);
 assert.equal((await request('/v1/projects','POST',{name:'safe',owner_id:OTHER})).status,422);
 assert.equal((await request('/v1/projects','GET',undefined,{Origin:'https://untrusted.example'})).status,403);
 const p=await request('/v1/projects','POST',{name:'API project'});assert.equal(p.status,201);conforms('ProjectCreated',p.body);
 const root='/v1/projects/'+p.body.id;
 assert.equal((await request(root+'/quota','POST',{cpuLimit:0})).status,422);
 const limits={cpuLimit:2,memoryLimitMiB:2048,diskLimitMiB:8192};
 conforms('Quota',(await request(root+'/quota','POST',limits)).body);
 await create(p.body.id);
 conforms('Usage',(await request(root+'/usage')).body);
 assert.equal((await request(root+'/usage','GET',undefined,{Authorization:'Bearer '+cfg.other})).status,404);
 for(const [route,schemaName] of [['operations','Operation'],['audit','AuditEvent']] as const){
  const path='/v1/projects/'+p.body.id+'/'+route;
  const result=await request(path);
  assert.equal(result.status,200);
  conforms(schemaName,result.body.items[0]);
  assert.equal((await request(path,'GET',undefined,{Authorization:'Bearer '+cfg.other})).status,404);
 }
 await drain();
 conforms('Health',(await request('/healthz')).body);conforms('Catalogue',(await request('/v1/catalogue')).body);
 conforms('Project',(await request('/v1/projects')).body.items[0]);
 const template={action:'template',name:'Starter',imageId:'sim-ubuntu',dataMiB:256};
 assert.equal((await request(root+'/library','POST',{...template,imageId:'external'})).status,422);
 conforms('LibraryResult',(await request(root+'/library','POST',template)).body);
 conforms('LibraryItem',(await request(root+'/library')).body.items[0]);
 const bad=await request(`/v1/projects/${p.body.id}/instances`,'POST',{...input,imageId:'unapproved'});assert.equal(bad.status,422);
 const accepted=await request(`/v1/projects/${p.body.id}/instances`,'POST',input);assert.equal(accepted.status,202);assert.equal(accepted.body.state,'queued');conforms('Accepted',accepted.body);await worker.tick();const completed=await request(accepted.body.statusUrl);assert.equal(completed.body.state,'succeeded');conforms('Operation',completed.body);
 conforms('Instance',(await request(`/v1/projects/${p.body.id}/instances/${accepted.body.resourceId}`)).body);
 conforms('Volume',(await request(`/v1/projects/${p.body.id}/volumes`)).body.items[0]);conforms('Error',bad.body);
 assert.equal((await request(accepted.body.statusUrl,'GET',undefined,{Authorization:`Bearer ${cfg.other}`})).status,404);
 const invalid=await fetch(base+'/v1/projects',{method:'POST',headers:{Authorization:`Bearer ${cfg.operator}`,'Content-Type':'application/json'},body:'{'});assert.equal(invalid.status,400);
 const oversized=await fetch(base+'/v1/projects',{method:'POST',headers:{Authorization:`Bearer ${cfg.operator}`,'Content-Type':'application/json'},body:JSON.stringify({name:'x'.repeat(9000)})});assert.equal(oversized.status,413);
 await db.query('UPDATE actors SET active=false WHERE id=$1',[OPERATOR]);assert.equal((await request('/v1/catalogue')).status,401);
});

test('legacy upgrade preserves projects and rejects unknown history atomically',async()=>{
 const p=await project();
 await db.query('DROP TABLE host_modes,host_events,infrastructure_hosts,learning_paths,learning_attempts,course_certificates,academy_sessions,academy_progress,launch_library; ALTER TABLE resources DROP COLUMN launch_source; DROP VIEW project_access,project_usage; DROP VIEW allocations; DROP TABLE project_secrets,store_backups,store_entries,data_stores; DROP TABLE application_logs,deployments,applications; DROP TABLE ip_leases,networks; ALTER TABLE volumes DROP COLUMN boot,DROP COLUMN name,DROP COLUMN node_id,DROP CONSTRAINT volumes_check; DROP TABLE project_members,account_keys; DROP TABLE usage_samples,worker_poll; DELETE FROM schema_migrations WHERE version>=2; ALTER TABLE schema_migrations DROP COLUMN checksum');
 await db.query('INSERT INTO schema_migrations(version) VALUES(99)');
 await assert.rejects(migrate(db),/Unsupported legacy/);
 await db.query('DELETE FROM schema_migrations WHERE version=99');
 await Promise.all([migrate(db),migrate(db)]);
 assert.equal((await service.projects(actor))[0]?.id,p.id);
 const {rows}=await db.query('SELECT checksum FROM schema_migrations WHERE version=1');
 assert.match(rows[0].checksum,/^[a-f0-9]{64}$/);
 await db.query("UPDATE schema_migrations SET checksum='changed' WHERE version=1");
 await assert.rejects(migrate(db),/history mismatch/);
 assert.equal((await db.query('SELECT checksum FROM schema_migrations WHERE version=1')).rows[0].checksum,'changed');
 await db.query('UPDATE schema_migrations SET checksum=$1 WHERE version=1',[rows[0].checksum]);
});

import {status} from '../packages/control-plane/status.js';
test('monitor reports stale polls, queue delay, capacity and exhausted leases without releasing reservations',async()=>{
 await worker.tick();
 assert.deepEqual((await status(db)).alerts,[]);
 await create((await project()).id);
 await db.query("UPDATE worker_poll SET last_poll=now()-interval '1 minute'");
 await db.query("UPDATE operations SET created_at=now()-interval '1 minute'");
 await db.query('UPDATE nodes SET cpu_capacity=1');
 const delayed=await status(db);
 conforms('SimulationStatus',delayed);
 assert.equal(delayed.attention[0].reason,'delayed');
 assert.ok(delayed.attention[0].ageSeconds>=60);
 assert.equal(delayed.attention[0].cpu,1);
 assert.equal(delayed.queued,1);
 await db.query("UPDATE operations SET state='reconciling', attempts=4, lease_until=now()+interval '1 minute'");
 assert.equal((await status(db)).attention[0].reason,'retry_wait');
 await db.query("UPDATE operations SET lease_until=now()-interval '1 minute'");
 assert.equal((await status(db)).attention[0].reason,'retry_due');
 await db.query("UPDATE operations SET state='running',attempts=5,lease_until=now()+interval '1 minute'");
 assert.deepEqual((await status(db)).attention,[]);
 assert.equal(delayed.available.cpu,0);
 assert.deepEqual(delayed.alerts,['No recent worker poll','Queue delay','Insufficient capacity for sim-tiny']);
 await db.query("UPDATE operations SET state='running', attempts=5, lease_until=now()-interval '1 minute'");
 assert.equal(await worker.tick(),false);
 const stuck=await status(db);
 assert.equal(stuck.exhausted,1);
 conforms('SimulationStatus',stuck);
 assert.equal(stuck.attention[0].reason,'exhausted');
 assert.equal(stuck.attention[0].operationId,delayed.attention[0].operationId);
 assert.deepEqual(stuck.alerts,['Reconciliation required','Insufficient capacity for sim-tiny']);
 assert.equal(stuck.available.cpu,0);
});

test('quota changes are scoped, bounded and replay safe across retained storage',async()=>{
 const p=await project(),q=await project(other),k=key();
 const limits={cpuLimit:1,memoryLimitMiB:512,diskLimitMiB:4096};
 await assert.rejects(service.quota(other,q.id,key(),limits,'test'),{status:403});
 await assert.rejects(service.quota(actor,q.id,key(),limits,'test'),{status:404});
 await assert.rejects(service.quota(actor,p.id,key(),{...limits,cpuLimit:5},'test'),{code:'ABOVE_CAPACITY'});
 await service.quota(actor,p.id,k,limits,'test');
 const job=await create(p.id);
 await assert.rejects(create(p.id),{code:'QUOTA_EXCEEDED'});
 await drain();
 await service.action(actor,p.id,job.resourceId,key(),'delete','test');
 assert.equal((await service.usage(actor,p.id)).current.cpu,1);
 await drain();
 await assert.rejects(service.quota(actor,p.id,key(),{...limits,diskLimitMiB:1024},'test'),{code:'BELOW_RESERVED'});
 await service.quota(actor,p.id,key(),{...limits,cpuLimit:3},'test');
 await service.quota(actor,p.id,k,limits,'test');
 const report=await service.usage(actor,p.id);
 assert.equal(report.current.cpuLimit,3);
 assert.equal(report.current.diskMiB,2048);
 assert.deepEqual(report.history.map(s=>[s.reason,s.cpu]),[['quota',0],['deleted',0],['create requested',1],['quota',0]]);
 assert.equal((await service.history(actor,p.id,'audit')).filter(e=>e.action==='project.quota').length,2);
});

test('managed keys, project roles, replay after downgrade and account revocation',async()=>{
 const adminToken=config().operator,p=await project(),root='/v1/projects/'+p.id;
 async function call(token:string,path:string,data?:unknown,k=key()){
  const res=await fetch(base+path,{method:data?'POST':'GET',headers:{
   Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':k
  },body:JSON.stringify(data)});
  return {status:res.status,data:await res.json()};
 }
 const username='test_member',account={username,action:'create'},requestKey=key();
 const created=await call(adminToken,'/v1/accounts',account,requestKey);
 assert.equal(created.status,200);conforms('AccountResult',created.data);
 const token=created.data.accessKey;
 assert.equal((await call(adminToken,'/v1/accounts',account,requestKey)).data.accessKey,null);
 assert.equal((await db.query('SELECT 1 FROM idempotency_keys WHERE response::text LIKE $1',['%'+token+'%'])).rowCount,0);
 conforms('Profile',(await call(token,'/v1/me')).data);
 assert.equal((await call(token,'/v1/accounts',account)).status,403);
 assert.equal((await call(token,root+'/usage')).status,404);
 const setRole=(role:string)=>call(adminToken,root+'/members',{username,role});
 assert.equal((await setRole('editor')).status,200);
 assert.equal((await call(token,root+'/cleanup-preview')).status,403);
 conforms('Member',(await call(adminToken,root+'/members')).data.items[0]);
 assert.equal((await call(token,'/v1/projects')).data.items[0].role,'editor');
 assert.equal((await call(token,root+'/members',{username,role:'editor'})).status,403);
 const k=key(),result=await call(token,root+'/instances',input,k);
 assert.equal(result.status,202);
 const path=result.data.statusUrl;
 await setRole('viewer');
 assert.equal((await call(token,root+'/cleanup-preview')).status,403);
 assert.equal((await call(token,root+'/applications',{action:'create',image:'sim-web:1',name:'blocked',environment:{}})).status,403);
 assert.equal((await call(token,root+'/library',{action:'image',name:'Sample',instanceId:result.data.resourceId})).status,403);
 assert.equal((await call(token,root+'/launch',{action:'clone',name:'Copy',id:result.data.resourceId})).status,403);
 assert.equal((await call(token,path)).status,200);
 assert.equal((await call(token,root+'/instances',input,k)).status,403);
 assert.equal((await call(token,root+'/instances/'+result.data.resourceId+'/actions',{action:'stop'})).status,403);
 await setRole('remove');
 assert.equal((await call(token,path)).status,404);
 assert.equal((await call(token,root+'/audit')).status,404);
 const replacement=await call(adminToken,'/v1/accounts',{username,action:'rotate'});
 assert.equal((await call(token,'/v1/me')).status,401);
 assert.equal((await call(replacement.data.accessKey,'/v1/me')).status,200);
 await call(adminToken,'/v1/accounts',{username,action:'disable'});
 assert.equal((await call(replacement.data.accessKey,'/v1/me')).status,401);
});

test('network leases, exclusive data disks, retention and release are project scoped',async()=>{
 const p=await project(),q=await project();
 const change=(data:Parameters<ControlPlane['infrastructure']>[3],k=key())=>service.infrastructure(actor,p.id,k,data,'test');
 const net=await change({action:'createNetwork',name:'private'});
 const second=await change({action:'createNetwork',name:'other'});
 assert.deepEqual((await service.networks(actor,p.id)).map(n=>n.subnet),['10.42.0.0/28','10.42.0.16/28']);
 const disk=await change({action:'createVolume',name:'data',sizeMiB:1024});
 const a=(await create(p.id)).resourceId,b=(await create(p.id)).resourceId;
 await drain();
 const attach={action:'attach',id:disk.id,instanceId:a} as const;
 await assert.rejects(change(attach),{code:'INVALID_STATE'});
 await assert.rejects(service.infrastructure(actor,q.id,key(),attach,'test'),{status:404});
 await assert.rejects(change({action:'createVolume',name:'large',sizeMiB:4096}),{code:'QUOTA_EXCEEDED'});
 for(const vm of [a,b])await service.action(actor,p.id,vm,key(),'stop','test');
 await drain();
 const connect={action:'connect',id:net.id,instanceId:a} as const;
 const k=key();
 const [first,next]=await Promise.all([change(connect,k),change({...connect,instanceId:b})]);
 assert.notEqual(first.address,next.address);
 assert.equal((await change(connect,k)).address,first.address);
 await assert.rejects(change({...connect,id:second.id}),{code:'IP_UNAVAILABLE'});
 await assert.rejects(change({action:'deleteNetwork',id:net.id}),{code:'IN_USE'});
 await change(attach);
 await assert.rejects(change({...attach,instanceId:b}),{code:'VOLUME_CONFLICT'});
 await assert.rejects(change({action:'deleteVolume',id:disk.id}),{code:'IN_USE'});
 const boot=(await service.volumes(actor,p.id)).find(v=>v.boot&&v.instanceId===a);
 await assert.rejects(change({...attach,action:'detach',id:boot.id}),{code:'VOLUME_CONFLICT'});
 await change({...attach,action:'detach'});
 await change({...attach,instanceId:b});
 await change({...connect,action:'disconnect'});
 await service.action(actor,p.id,b,key(),'delete','test');
 await drain();
 assert.equal((await service.networks(actor,p.id))[0].leases.length,0);
 assert.equal((await service.usage(actor,p.id)).current.diskMiB,5120);
 await change({action:'deleteVolume',id:disk.id});
 await change({action:'deleteNetwork',id:net.id});
 assert.equal((await service.usage(actor,p.id)).current.diskMiB,4096);
 assert.equal((await status(db)).available.diskMiB,28672);
});

test('library captures independent configurations and enforces capacity, ownership and replay',async()=>{
 const p=await project(),q=await project();
 const save=(data:Parameters<ControlPlane['saveLibrary']>[3])=>service.saveLibrary(actor,p.id,key(),data,'test');
 const template=await save({action:'template',imageId:'sim-debian',dataMiB:512,name:'Lab'});
 const launch=(id:string,action:'clone'|'launch'='launch',k=key())=>service.launch(actor,p.id,k,{id,action,name:'Copy'},'test');
 const source=(await launch(template.id)).resourceId;
 await drain();
 await assert.rejects(launch(source,'clone'),{code:'INVALID_STATE'});
 await service.action(actor,p.id,source,key(),'stop','test');await drain();
 const image=await save({action:'image',name:'Base',instanceId:source});
 const snapshot=await save({action:'snapshot',name:'Before',instanceId:source});
 const items=await service.library(actor,p.id);

 assert.deepEqual(items.find(i=>i.id===image.id).disks,[]);
 assert.deepEqual(items.find(i=>i.id===snapshot.id).disks,[{name:'Data',sizeMiB:512}]);
 await assert.rejects(service.launch(actor,q.id,key(),{id:snapshot.id,action:'launch',name:'Cross'},'test'),{status:404});
 const k=key(),clone=await launch(source,'clone',k);
 await drain();
 const disks=await service.volumes(actor,p.id);
 assert.equal(new Set(disks.map(d=>d.id)).size,4);
 assert.equal(disks.filter(d=>d.instanceId===clone.resourceId).length,2);
 await service.action(actor,p.id,source,key(),'delete','test');await drain();
 assert.equal((await launch(source,'clone',k)).resourceId,clone.resourceId);
 const restored=await launch(snapshot.id);await drain();
 const vm=await service.instance(actor,p.id,restored.resourceId);
 assert.equal(vm.imageId,'sim-debian');
 assert.equal(vm.launchSource,'snapshot/'+snapshot.id);
 await save({action:'remove',id:snapshot.id});
 await assert.rejects(launch(snapshot.id),{status:404});
 await assert.rejects(launch(image.id),{code:'QUOTA_EXCEEDED'});
 assert.equal((await service.usage(actor,p.id)).current.diskMiB,7680);
 assert.equal((await service.instances(actor,p.id)).length,3);
});

test('application deployment, rollback, logs, access controls and shared capacity',async()=>{
 const p=await project(),q=await project(),cfg=config(),path='/v1/projects/'+p.id+'/applications';
 const request=async(url:string,body?:object,k=key(),token=cfg.operator)=>{
  const res=await fetch(base+url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':k},body:JSON.stringify(body)});
  return {code:res.status,data:await res.json()};
 };
 const secret='private-value-test',first={action:'create',image:'sim-web:1',name:'demo',environment:{REGION:secret}};
 assert.equal((await request(path,{...first,image:'external:latest'})).code,422);
 assert.equal((await request(path,{...first,environment:{'invalid key':'x'}})).code,422);
 const k=key(),result=await request(path,first,k);
 assert.equal(result.code,200);conforms('ApplicationResult',result.data);
 const id=result.data.id,history=path+'/'+id+'/history';
 assert.deepEqual((await request(path,first,k)).data,result.data);
 assert.equal((await request(path,{...first,environment:{}},k)).code,409);
 assert.equal((await request(history,undefined,key(),cfg.other)).code,404);
 await assert.rejects(service.applicationHistory(actor,q.id,id),{status:404});
 const original=(await request(path)).data.items[0];
 conforms('Application',original);
 assert.deepEqual(original.variables,['REGION']);
 assert.equal((await request(path,{action:'delete',id})).code,409);
 assert.equal((await request(path,{action:'deploy',id,image:'sim-worker:1',environment:{QUEUE:'example'}})).data.revision,2);
 assert.equal((await request(path,{action:'rollback',id,revision:1})).data.revision,3);
 const current=(await request(path)).data.items[0];
 assert.notEqual(current.containerId,original.containerId);
 assert.equal(current.image,first.image);
 assert.equal((await db.query('SELECT environment FROM deployments WHERE app_id=$1 AND revision=3',[id])).rows[0].environment.REGION,secret);
 const events=(await request(history)).data;
 conforms('ApplicationHistory',events);
 assert.deepEqual(events.deployments.map((d:any)=>d.revision),[3,2,1]);
 assert.equal(events.logs.length,6);
 assert(!JSON.stringify([current,events,await service.history(actor,p.id,'audit')]).includes(secret));
 assert.equal((await service.usage(actor,p.id)).current.memoryMiB,256);
 assert.equal((await request(path,{action:'restart',id})).code,200);
 await request(path,{action:'stop',id});
 assert.equal((await service.usage(actor,p.id)).current.cpu,0);
 await create(p.id);await create(p.id);
 assert.equal((await request(path,{action:'start',id})).code,409);
 assert.equal((await request(path,{action:'delete',id})).code,200);
 assert.equal((await request(history)).code,404);
});

import {DataService,scheduledBackup} from '../packages/control-plane/data.js';
test('database and binary bucket recovery, scheduling, retention and isolation',async()=>{
 const p=await project(),q=await project(),data=new DataService(db);
 const change=(input:Parameters<DataService['change']>[3])=>data.change(actor,p.id,key(),input,'test');
 const {id}=await change({action:'database',name:'sample'});
 await change({action:'put',id,key:'record',value:'before'});
 await change({action:'schedule',id,interval:'hourly'});
 assert.equal(await scheduledBackup(db),false);
 await db.query("UPDATE data_stores SET next_run=now()-interval '1 day' WHERE id=$1",[id]);
 await Promise.all([new Worker(db,adapter).tick(),new Worker(db,adapter).tick()]);
 const {backups}=await data.detail(actor,p.id,id);
 assert.equal(backups.length,1);assert.equal(backups[0].scheduled,true);
 await change({action:'put',id,key:'record',value:'after'});
 const restore=await change({action:'restore',id,backupId:backups[0].id,name:'copy'});
 assert.equal((await data.detail(actor,p.id,restore.id)).entries.length,0);
 await change({action:'start',id:restore.id});
 assert.equal((await data.detail(actor,p.id,restore.id)).entries[0].value,'before');
 assert.equal((await data.detail(actor,p.id,id)).entries[0].value,'after');
 await assert.rejects(create(p.id),{code:'QUOTA_EXCEEDED'});
 await assert.rejects(data.detail(actor,q.id,id),{status:404});
 const bucket=await change({action:'bucket',name:'files'});
 await assert.rejects(change({action:'restore',id:bucket.id,backupId:backups[0].id,name:'wrong'}),{status:404});
 await change({action:'put',id:bucket.id,key:'blob',value:'AP8='});
 for(let i=0;i<8;i++)await change({action:'backup',id:bucket.id});
 const copies=(await data.detail(actor,p.id,bucket.id)).backups;
 assert.equal(copies.length,7);
 const restored=await change({action:'restore',id:bucket.id,backupId:copies[0].id,name:'more'});
 assert.equal((await data.detail(actor,p.id,restored.id)).entries[0].value,'AP8=');
 assert.equal((await service.usage(actor,p.id)).current.diskMiB,32);
 await change({action:'schedule',id,interval:'off'});
 assert.equal((await db.query('SELECT next_run FROM data_stores WHERE id=$1',[id])).rows[0].next_run,null);
});
test('secret encryption, owner-only reveal, rotation, replay and deletion',async()=>{
 const cfg=config(),p=await project(),root='/v1/projects/'+p.id;
 const request=async(path:string,body?:object,k=key(),token=cfg.operator)=>{
  const res=await fetch(base+root+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':k},body:JSON.stringify(body)});
  return {status:res.status,data:await res.json(),cache:res.headers.get('cache-control')};
 };
 const value=randomUUID(),create={action:'create',name:'API_KEY',value},k=key();
 const result=await request('/secrets',create,k);
 assert.equal(result.status,200);conforms('SecretResult',result.data);
 assert.deepEqual((await request('/secrets',create,k)).data,result.data);
 const id=result.data.id,path='/secrets/'+id;
 const read=await request(path);assert.equal(read.data.value,value);assert.equal(read.cache,'no-store');
 const list=(await request('/data')).data;conforms('Stores',list);
 assert.equal(list.secrets.length,1);
 assert(!JSON.stringify([list,(await request('/audit')).data,(await db.query('SELECT * FROM idempotency_keys')).rows]).includes(value));
 const ciphertext=(await db.query('SELECT ciphertext FROM project_secrets WHERE id=$1',[id])).rows[0].ciphertext;
 assert(!ciphertext.includes(Buffer.from(value)));
 await request('/secrets',{action:'rotate',id,value:'replacement'});
 assert.equal((await request(path)).data.value,'replacement');
 assert.equal((await request(path,undefined,key(),cfg.other)).status,404);
 await request('/secrets',{action:'delete',id});
 assert.equal((await request(path)).status,404);
});

test('backup monitoring separates missing copies from missed schedules and clears after recovery',async()=>{
 const p=await project(),q=await project(other),data=new DataService(db);
 const change=(body:Parameters<DataService['change']>[3])=>data.change(actor,p.id,key(),body,'monitor');
 const {id}=await change({action:'bucket',name:'photos'});
 await data.change(other,q.id,key(),{action:'database',name:'private'},'monitor');
 await change({action:'schedule',id,interval:'daily'});
 const summary=async()=>status(db);
 assert.deepEqual((await summary()).backups,{stores:2,scheduled:1,overdue:0,withoutCopy:2});
 await db.query("UPDATE data_stores SET next_run=now()-interval '10 seconds' WHERE id=$1",[id]);
 assert.equal((await summary()).backups.overdue,0);
 await db.query("UPDATE data_stores SET next_run=now()-interval '2 minutes' WHERE id=$1",[id]);
 await change({action:'backup',id});
 const report=await summary();
 assert.deepEqual(report.backups,{stores:2,scheduled:1,overdue:1,withoutCopy:1});
 assert(report.alerts.includes('Overdue backup schedules: 1'));
 const visible=await data.list(actor,p.id);
 assert.equal(visible.stores.length,1);
 assert.equal(visible.stores[0].overdue,true);
 assert(visible.stores[0].lastBackup);
 assert.equal(visible.stores[0].lastAutomatic,null);
 conforms('Stores',JSON.parse(JSON.stringify(visible)));
 await scheduledBackup(db);
 const recovered=(await data.list(actor,p.id)).stores[0];
 assert(recovered.lastAutomatic);
 assert.equal(recovered.overdue,false);
 assert.equal((await summary()).backups.overdue,0);
});

import {Academy} from '../packages/control-plane/academy.js';
test('Academy grades all twelve sandbox workflows and keeps personal progress after replay',async()=>{
 const cfg=config();
 async function request(body?:object,k=key(),token=cfg.operator){
  const response=await fetch(base+'/v1/academy',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':k},body:JSON.stringify(body)});
  const data=await response.json();
  if(response.ok)conforms(body?'AcademyResult':'Academy',data);
  return {status:response.status,data};
 }
 assert.equal((await fetch(base+'/v1/academy')).status,401);
 const solutions={compute:['create','start','stop'],network:['network','stop','connect','start'],deploy:['web','local','deploy'],
  rollback:['release','inspect','rollback'],backup:['backup','change','hourly'],restore:['restore','start','read'],
  roles:['viewer','readtest','writetest'],rotation:['rotate','probe','update','reconnect'],
  volumes:['pause','detach','attach','boot','verify'],objects:['upload','preview','publish'],
  queue:['poll','resume','poll','drain'],capacity:['idle','admit']};
 assert.equal((await request()).data.labs.length,12);
 for(const [lab,steps] of Object.entries(solutions)){
  assert.equal((await request({action:'begin',lab})).status,200);
  const id=(await request()).data.session.id;
  assert.equal((await request({action:'check',id})).status,409);
  assert.equal((await request({action:'run',id,step:'invalid'})).status,422);
  assert.equal((await request({action:'check',id},key(),cfg.other)).status,404);
  for(const step of steps)assert.equal((await request({action:'run',id,step})).status,200);
  const k=key();
  assert.equal((await request({action:'check',id},k)).status,200);
  assert.equal((await request({action:'check',id},k)).status,200);
  assert.equal((await request()).data.session,null);
 }
 assert.equal((await request()).data.progress.length,12);
 assert.equal((await request(undefined,key(),cfg.other)).data.progress.length,0);
});
test('one sandbox per learner, durable resume, reset and expiry without project changes',async()=>{
 const academy=new Academy(db),p=await project(),vm=await create(p.id);
 await drain();
 const start=()=>academy.change(actor,key(),{action:'begin',lab:'compute'});
 const starts=await Promise.allSettled([start(),start()]);
 assert.equal(starts.filter(s=>s.status==='fulfilled').length,1);
 const {id,expiresAt}= (await academy.read(actor)).session;
 await academy.change(actor,key(),{action:'run',id,step:'create'});
 assert.equal((await new Academy(db).read(actor)).session.state.VM,'Stopped');
 await academy.change(actor,key(),{action:'reset',id});
 const reset=(await academy.read(actor)).session;
 assert.equal(reset.state.VM,'Absent');assert.deepEqual(reset.expiresAt,expiresAt);
 await academy.change(other,key(),{action:'begin',lab:'restore'});
 await db.query("UPDATE academy_sessions SET expires_at=now()-interval '1 minute' WHERE id=$1",[id]);
 assert.equal((await academy.read(actor)).session,null);
 await assert.rejects(academy.change(actor,key(),{action:'run',id,step:'create'}),{status:404});
 await new Worker(db,adapter).tick();
 assert.equal((await db.query('SELECT 1 FROM academy_sessions WHERE id=$1',[id])).rowCount,0);
 assert.equal((await academy.read(other)).session.lab,'restore');
 assert.equal((await service.instance(actor,p.id,vm.resourceId)).observedState,'running');
 assert.equal((await service.usage(actor,p.id)).current.diskMiB,2048);
});

test('Academy enforces prerequisites, scores privately and issues one durable certificate per course',async()=>{
 const cfg=config();
 async function request(body?:object,k=key(),token=cfg.operator){
  const res=await fetch(base+'/v1/academy'+(body?'/learning':''),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':k},body:JSON.stringify(body)});
  const data=await res.json();
  if(res.ok)conforms(body?'LearningResult':'Academy',data);
  return {code:res.status,data};
 }
 const first=(await request()).data.learning;
 assert(!JSON.stringify(first).includes('"correct"'));
 assert.equal(first.certificates.length,0);
 await request({action:'path',path:'operations'});
 const quiz={action:'quiz',course:'foundations',answers:[1,0,2]};
 const final={action:'assessment',course:'foundations',answers:[1,0,2,0]};
 assert.equal((await request({...quiz,answers:[0]})).code,422);
 assert.equal((await request({...quiz,score:3})).code,422);
 assert.equal((await request(final)).code,409);
 const k=key();
 await request(quiz,k);await request(quiz,k);
 assert.equal((await request(final)).code,409);
 await db.query("INSERT INTO academy_progress(actor_id,lab) VALUES($1,'compute'),($1,'network')",[OPERATOR]);
 await request({...final,answers:[2,2,1,1]});
 assert.equal((await request()).data.learning.certificates.length,0);
 const passes=await Promise.all([request(final),request({...final,answers:[1,0,2,2]})]);
 assert(passes.every(r=>r.code===200));
 const report=(await request()).data.learning;
 assert.equal(report.path,'operations');
 assert.equal(report.certificates.length,1);
 assert.equal(report.scores.find((s:any)=>s.kind==='quiz').attempts,1);
 assert.equal(report.scores.find((s:any)=>s.kind==='assessment').best,4);
 const second=(await request(undefined,key(),cfg.other)).data.learning;
 assert.equal(second.path,'delivery');assert.equal(second.certificates.length,0);assert.equal(second.scores.length,0);
});

test('expanded paths and authenticated certificate lookup',async()=>{
 const cfg=config();
 async function submit(body:object){
  const res=await fetch(base+'/v1/academy/learning',{method:'POST',headers:{Authorization:'Bearer '+cfg.operator,'Content-Type':'application/json','Idempotency-Key':key()},body:JSON.stringify(body)});
  assert.equal(res.status,200);return res.json();
 }
 const academy=new Academy(db),catalogue=await academy.read(actor);
 assert.equal(catalogue.learning.paths.length,5);
 assert.equal(catalogue.learning.courses.length,6);
 for(const path of catalogue.learning.paths){
  await submit({action:'path',path:path.id});
  assert.equal((await academy.read(actor)).learning.path,path.id);
 }
 const answers={access:[[1,0,2],[0,1,2,1]],storage:[[0,2,1],[1,0,2,1]],reliability:[[0,2,1],[1,2,0,1]]};
 for(const [course,[quiz,final]] of Object.entries(answers)){
  const item=catalogue.learning.courses.find(c=>c.id===course)!;
  for(const lab of item.labs)await db.query('INSERT INTO academy_progress(actor_id,lab) VALUES($1,$2)',[actor.id,lab]);
  assert((await submit({action:'quiz',course,answers:quiz})).notice.includes('3/3 passed'));
  assert((await submit({action:'assessment',course,answers:final})).notice.includes('4/4 passed'));
 }
 const certificates=(await academy.read(actor)).learning.certificates;
 assert.equal(certificates.length,3);
 const url=base+'/v1/academy/certificates/';
 const headers={Authorization:'Bearer '+cfg.other};
 assert.equal((await fetch(url+certificates[0].id)).status,401);
 for(const id of [key(),'invalid'])assert.equal((await fetch(url+id,{headers})).status,404);
 for(const cert of certificates){
  const res=await fetch(url+cert.id,{headers});
  assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
  const result=await res.json();conforms('CertificateRecord',result);
  assert.equal(result.id,cert.id);assert.equal(result.course,catalogue.learning.courses.find(c=>c.id===cert.course)?.title);
  assert.equal(result.recipient,cert.recipient);assert.equal(result.issuedAt,cert.issuedAt.toISOString());
 }
});

import {register,bindAgent,heartbeat,hosts} from '../packages/control-plane/hosts.js';
import {receiver} from '../apps/host-agent/receiver.js';
import {X509Certificate} from 'node:crypto';
import {request as httpsRequest} from 'node:https';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
test('manual host stays outside simulated capacity and accepts only paired mTLS telemetry',async t=>{
 const assessment={kind:'manual_assessment',schemaVersion:1,observedUtc:new Date().toISOString(),schedulable:false,
  hardware:{model:'Test',cores:4,threads:8,installedMiB:8192},availableResources:{availableMiB:900,volumeFreeBytes:8000},blockers:['Backup']};
 const nodes=await db.query('SELECT * FROM nodes');
 const id=await register(db,'test-host',assessment);
 assert.equal(await register(db,'test-host',assessment),id);
 const cfg=config();
 const get=(token:string)=>fetch(base+'/v1/hosts',{headers:{Authorization:'Bearer '+token}});
 assert.equal((await get(cfg.other)).status,403);
 const read=async()=>{const res=await get(cfg.operator);assert.equal(res.status,200);const result=(await res.json()).items[0];conforms('Host',result);return result;};
 assert.equal((await read()).connection,'unpaired');
 const cwd=mkdtempSync(tmpdir()+'/cf-host-');
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const ssl=(...args:string[])=>execFileSync('openssl',args,{cwd,stdio:'pipe'});
 const pem=(name:string)=>readFileSync(cwd+'/'+name);
 ssl('req','-new','-x509','-nodes','-newkey','rsa:2048','-keyout','ca.key','-out','ca','-subj','/CN=TestCA','-days','1','-addext','basicConstraints=critical,CA:TRUE');
 for(const name of ['localhost','agent']){
  ssl('req','-new','-nodes','-newkey','rsa:2048','-keyout',name+'.key','-out',name+'.csr','-subj','/CN='+name);
  ssl('x509','-req','-in',name+'.csr','-CA','ca','-CAkey','ca.key','-CAcreateserial','-out',name,'-days','1');
 }
 const listener=receiver(db,{ca:pem('ca'),cert:pem('localhost'),key:pem('localhost.key')});
 await new Promise<void>(resolve=>listener.listen(0,'127.0.0.1',resolve));
 t.after(()=>{listener.close();});
 const address=listener.address();assert(address&&typeof address==='object');
 const send=(sample:object,auth=true)=>new Promise<number|undefined>((resolve,reject)=>{
  const req=httpsRequest({host:'127.0.0.1',servername:'localhost',port:address.port,path:'/agent/v1/hosts/'+id+'/heartbeat',
   method:'POST',agent:false,headers:{'Content-Type':'application/json'},ca:pem('ca'),...(auth?{cert:pem('agent'),key:pem('agent.key')}:{})},
   res=>{res.resume();resolve(res.statusCode);});
  req.on('error',reject);req.end(JSON.stringify(sample));
 });
 const sample={version:1,sampleId:key(),observedUtc:new Date().toISOString(),cpuPercent:10,freeBytes:9000,availableMiB:1000,uptimeSeconds:900};
 await assert.rejects(send(sample,false));
 assert.equal(await send(sample),403);
 const fp=new X509Certificate(pem('agent')).fingerprint256;
 await bindAgent(db,id,fp);
 assert.equal((await read()).connection,'waiting');
 assert.equal(await send({...sample,schedulable:true}),422);
 assert.equal(await send({...sample,observedUtc:new Date(Date.now()-120000).toISOString()}),422);
 assert.equal(await send(sample),200);
 const trial=async()=>{
  const response=await fetch(base+'/v1/hosts/'+id+'/readiness',{headers:{Authorization:'Bearer '+cfg.operator}});
  const report=await response.json();conforms('HostReadiness',report);return report.memoryTrial;
 };
 assert.equal((await trial()).state,'below');
 const live=await read();
 assert.equal(live.connection,'online');assert.equal(live.schedulable,false);assert.deepEqual(live.sample,sample);
 assert.equal(await send(sample),200);
 assert.equal(await send({...sample,availableMiB:999}),409);
 assert.equal((await read()).lastSeen,live.lastSeen);
 assert.equal((await db.query("SELECT * FROM host_events WHERE kind='heartbeat'")).rowCount,1);
 await db.query("UPDATE infrastructure_hosts SET received_at=now()-interval '100 seconds'");
 assert.equal((await read()).connection,'stale');
 await bindAgent(db,id,null);
 assert.equal(await send(sample),403);
 assert.equal((await hosts(db)).items[0].sample,null);
 assert.equal((await trial()).state,'pending');
 assert.deepEqual((await db.query('SELECT * FROM nodes')).rows,nodes.rows);
});

import {offline,analytics,heartbeatTimeValid} from '../packages/control-plane/hosts.js';
import {dispatch,plan} from '../packages/adapters/providers.js';
test('operator drains admission, finishes existing work and resumes with audited replay',async()=>{
 const cfg=config(),academy=new Academy(db);
 const change=(action:string,k=key(),token=cfg.operator,id=NODE)=>fetch(base+'/v1/hosts/'+id+'/lifecycle',{
  method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':k},body:JSON.stringify({action})});
 const get=async()=>{
  const res=await fetch(base+'/v1/hosts',{headers:{Authorization:'Bearer '+cfg.operator}});
  const data=await res.json();conforms('Hosts',data);return data.simulation;
 };
 const p=await project(),vm=await create(p.id);await drain();
 await academy.change(actor,key(),{action:'begin',lab:'compute'});
 const session=(await academy.read(actor)).session;
 assert.equal(session.runtime,'simulation');
 assert.equal((await change('drain',key(),cfg.other)).status,403);
 assert.equal((await change('maintenance')).status,409);
 assert.equal((await change('activate')).status,422);
 const k=key();
 assert.equal((await change('drain',k)).status,200);
 assert.equal((await get()).tinySlots,0);
 assert.equal((await service.usage(actor,p.id)).capacity.constraint,'paused');
 await assert.rejects(create(p.id),/draining/);
 await assert.rejects(academy.change(other,key(),{action:'begin',lab:'network'}),/draining/);
 assert.equal((await change('maintenance')).status,409);
 await service.action(actor,p.id,vm.resourceId,key(),'stop','test');await drain();
 assert.equal((await change('maintenance')).status,409);
 await academy.change(actor,key(),{action:'end',id:session.id});
 assert.equal((await change('maintenance')).status,200);
 assert.equal((await change('drain',k)).status,200);
 assert.equal((await get()).mode,'maintenance');
 assert.equal((await change('resume')).status,200);
 assert((await get()).tinySlots>0);
 assert.equal((await db.query("SELECT * FROM audit_events WHERE action='host.draining'")).rowCount,1);
});
test('physical adapters cannot execute and offline evidence never counts as a live sample',async()=>{
 assert.equal(plan('hyper-v','vm').execution,false);
 assert.equal(plan('linux','lab').execution,false);
 assert.throws(()=>plan('linux','vm'));
 const id=await register(db,'preview',{kind:'manual_assessment',schemaVersion:1,observedUtc:new Date().toISOString(),schedulable:false,
  hardware:{model:'Preview',cores:4,threads:8,installedMiB:8192},availableResources:{availableMiB:900,volumeFreeBytes:8000},blockers:[]});
 await assert.rejects(dispatch(adapter,id,{resourceId:key(),generation:'1',action:'start',desiredState:'running'}));
 const sample={version:1,sampleId:key(),observedUtc:new Date().toISOString(),cpuPercent:71,freeBytes:9000,availableMiB:1046,uptimeSeconds:900};
 await offline(db,id,sample);await offline(db,id,sample);
 await assert.rejects(offline(db,id,{...sample,cpuPercent:10}));
 const item=(await hosts(db)).items.find(h=>h.id===id);
 assert.equal(item.history.length,1);assert.equal(item.lastSeen,null);assert.equal(item.schedulable,false);
 assert.equal(item.forecastMiB,null);
 const history=Array.from({length:11},(_,i)=>({source:'heartbeat',sample:{...sample,availableMiB:2000-i*10,uptimeSeconds:i*30,observedUtc:new Date(i*30000).toISOString()}}));
 assert.equal(analytics(history,'online').forecastMiB,1800);
 assert.equal(analytics(history,'stale').forecastMiB,null);
 assert.equal(analytics(history,'online').alerts.length,1);
});

test('heartbeat accepts exactly sixty seconds of skew in both directions and rejects invalid UTC dates',()=>{
 const now=Date.parse('2026-03-01T00:00:00.000Z');
 for(const direction of [-1,1]){
  assert(heartbeatTimeValid(new Date(now+direction*60000).toISOString(),now));
  assert(!heartbeatTimeValid(new Date(now+direction*60001).toISOString(),now));
 }
 assert(!heartbeatTimeValid('2026-02-29T00:00:00.000Z',now));
 assert(!heartbeatTimeValid('invalid',now));
});

test('host readiness is operator-only and returns a safe report without credential data',async()=>{
 const cfg=config();
 const id=await register(db,'readiness-test',{kind:'manual_assessment',schemaVersion:1,observedUtc:new Date().toISOString(),schedulable:false,
  hardware:{model:'Test',cores:2,threads:4,installedMiB:8192},availableResources:{availableMiB:1000,volumeFreeBytes:9000},blockers:['Backup']});
 const url=base+'/v1/hosts/'+id+'/readiness';
 const headers={Authorization:'Bearer '+cfg.operator};
 assert.equal((await fetch(url)).status,401);
 assert.equal((await fetch(url,{headers:{Authorization:'Bearer '+cfg.other}})).status,403);
 assert.equal((await fetch(url.replace(id,key()),{headers})).status,404);
 await bindAgent(db,id,'never-return-this-fingerprint');
 await bindAgent(db,id,null);
 const response=await fetch(url,{headers});
 assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 const body=await response.json();
 conforms('HostReadiness',body);
 assert.equal(body.livePairingAuthorized,false);assert.equal(body.schedulable,false);
 assert.equal(body.checks.ssh,'pending');assert.equal(body.samples.length,0);
 assert.equal(body.windowsTime.state,'unknown');
 assert.deepEqual(body.events.map((e:{kind:string})=>e.kind),['revoked','paired','registered']);
 assert(!JSON.stringify(body).includes('never-return-this-fingerprint'));
});

test('cleanup preview preserves uncertain reservations and all data without mutating the project',async()=>{
 const p=await project(),cfg=config(),url=base+'/v1/projects/'+p.id+'/cleanup-preview';
 const request=async(token=cfg.operator)=>fetch(url,{headers:{Authorization:'Bearer '+token}});
 assert.equal((await request(cfg.other)).status,404);
 const vm=await create(p.id);
 const data=new DataService(db);
 const store=await data.change(actor,p.id,key(),{action:'database',name:'private-db'},'test');
 await data.change(actor,p.id,key(),{action:'put',id:store.id,key:'key',value:'private-data'},'test');
 await data.change(actor,p.id,key(),{action:'backup',id:store.id},'test');
 const prior=await service.usage(actor,p.id);
 const report=await (await request()).json();
 conforms('CleanupPreview',report);
 assert.equal(report.previewOnly,true);
 assert.deepEqual(report.released,{cpu:1,memoryMiB:256,diskMiB:0});
 assert.deepEqual(report.remaining,{cpu:1,memoryMiB:512,diskMiB:2056});
 assert.equal(report.retained.backups,1);
 assert.equal(report.workloads[0].recommendation,'review');
 assert(!JSON.stringify(report).includes('private-data'));
 assert.deepEqual(await service.usage(actor,p.id),prior);
 await drain();
 const settled=await (await request()).json();
 assert.equal(settled.released.cpu,2);
 assert.equal(settled.remaining.diskMiB,2056);
 await service.action(actor,p.id,vm.resourceId,key(),'delete','test');
 await drain();
 const retained=await (await request()).json();
 assert.equal(retained.volumes[0].state,'retained');
 assert.equal(retained.remaining.diskMiB,2056);
 assert.equal(retained.workloads.length,1);
});

test('project placement hints respect quota, shared reservations and disabled nodes',async()=>{
 const p=await project(),q=await project();
 const read=async()=>(await service.usage(actor,p.id)).capacity;
 assert.deepEqual(await read(),{flavourId:'sim-tiny',availableSlots:2,quotaSlots:2,constraint:'none'});
 await db.query('UPDATE nodes SET cpu_capacity=2 WHERE id=$1',[NODE]);
 await create(q.id);
 assert.deepEqual(await read(),{flavourId:'sim-tiny',availableSlots:1,quotaSlots:2,constraint:'shared'});
 await create(p.id);
 assert.equal((await read()).availableSlots,0);
 await db.query('UPDATE nodes SET enabled=false WHERE id=$1',[NODE]);
 assert.equal((await read()).constraint,'paused');
 await db.query('UPDATE nodes SET cpu_capacity=4,enabled=true WHERE id=$1',[NODE]);
 await create(p.id);
 assert.equal((await read()).constraint,'quota');
});

test('offline synthetic host records enforce binding, replay, audit and revocation without a receiver',async()=>{
 const assessment={kind:'manual_assessment',schemaVersion:1,observedUtc:new Date().toISOString(),schedulable:false,
  hardware:{model:'Fixture',cores:4,threads:8,installedMiB:8192},availableResources:{availableMiB:900,volumeFreeBytes:8000},blockers:['Backup']};
 const id=await register(db,'offline-test',assessment);
 const sample={version:1,sampleId:key(),observedUtc:new Date(Date.now()-2000).toISOString(),cpuPercent:10,freeBytes:9000,availableMiB:1000,uptimeSeconds:900};
 await bindAgent(db,id,'fixture-only');
 assert.equal(await heartbeat(db,id,'wrong',sample),403);
 assert.equal(await heartbeat(db,id,'fixture-only',{...sample,observedUtc:new Date(Date.now()+65000).toISOString()}),422);
 assert.equal(await heartbeat(db,id,'fixture-only',sample),200);
 const before=(await hosts(db)).items[0];
 assert.equal(await heartbeat(db,id,'fixture-only',sample),200);
 assert.equal(await heartbeat(db,id,'fixture-only',{...sample,observedUtc:new Date().toISOString()}),409);
 assert.equal(await heartbeat(db,id,'fixture-only',{...sample,sampleId:key(),observedUtc:new Date(Date.now()-5000).toISOString()}),409);
 const after=(await hosts(db)).items[0];
 assert.equal(after.schedulable,false);
 assert.deepEqual(after.lastSeen,before.lastSeen);
 await bindAgent(db,id,null);
 assert.equal(await heartbeat(db,id,'fixture-only',sample),403);
 assert.deepEqual((await db.query('SELECT kind FROM host_events WHERE host_id=$1 ORDER BY event_no',[id])).rows.map(r=>r.kind),['registered','paired','heartbeat','revoked']);
});

test('operator preview exchange is host-bound, idempotent, audited and never promotes a host',async()=>{
 const cfg=config(),id=await register(db,'preview-api',{kind:'manual_assessment',schemaVersion:1,observedUtc:new Date().toISOString(),schedulable:false,
  hardware:{model:'Preview',cores:4,threads:8,installedMiB:8192},availableResources:{availableMiB:900,volumeFreeBytes:8000},blockers:['Backup']});
 const sample={version:1,sampleId:key(),observedUtc:new Date().toISOString(),cpuPercent:71,freeBytes:9000,availableMiB:1046,uptimeSeconds:900};
 const packet={kind:'cloud-frame.preview.v1',hostId:id,sample},k=key();
 const post=(data:object,requestId=key(),token=cfg.operator)=>fetch(base+'/v1/hosts/'+id+'/previews',{method:'POST',
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':requestId},body:JSON.stringify(data)});
 assert.equal((await post(packet,k,cfg.other)).status,403);
 assert.equal((await post({...packet,hostId:key()})).status,422);
 assert.equal((await post({...packet,command:'start'})).status,422);
 assert.equal((await post({...packet,sample:{...sample,observedUtc:'2026-02-31T00:00:00.000Z'}})).status,422);
 const result=await post(packet,k);
 assert.equal(result.status,200);
 const receipt=await result.json();conforms('PreviewReceipt',receipt);
 assert(receipt.stored&&!receipt.schedulable&&!receipt.authenticatedHost&&!receipt.countsTowardLiveReadiness);
 assert.deepEqual(await (await post(packet,k)).json(),receipt);
 assert.equal((await post(packet,k,cfg.other)).status,403);
 assert.equal((await (await post(packet)).json()).stored,false);
 const altered={...packet,sample:{...sample,cpuPercent:1}};
 assert.equal((await post(altered,k)).status,409);
 assert.equal((await post(altered)).status,409);
 assert.equal((await db.query("SELECT * FROM audit_events WHERE action='host.preview.imported' AND target_id=$1",[id])).rowCount,1);
 const state=(await hosts(db)).items.find(h=>h.id===id);
 assert.equal(state.connection,'unpaired');assert.equal(state.lastSeen,null);assert.equal(state.history.length,1);
});
