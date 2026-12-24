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
beforeEach(async()=>{await db.query('TRUNCATE audit_events,idempotency_keys,simulated_vms,operations,reservations,volumes,resources,projects RESTART IDENTITY CASCADE');await db.query('UPDATE actors SET active=true');await db.query('UPDATE nodes SET enabled=true,cpu_capacity=4,memory_capacity_mib=4096,disk_capacity_mib=32768');});
test('migration can run twice without losing existing projects',async()=>{const p=await project();await migrate(db);assert.equal((await service.projects(actor))[0]?.id,p.id);});
test('project → VM → stop → start → restart → delete retains disk and frees compute',async()=>{
 const p=await project();const op=await create(p.id);assert.equal(op.state,'queued');await drain();assert.equal((await service.operation(actor,op.operationId)).state,'succeeded');
 for(const action of ['stop','start','restart','delete'] as const){const job=await service.action(actor,p.id,op.resourceId,key(),action,'test');await drain();assert.equal((await service.operation(actor,job.operationId)).state,'succeeded');}
 assert.equal((await service.instance(actor,p.id,op.resourceId)).observedState,'deleted');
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
 const p=await project(),a=await create(p.id);const failing=new Worker(db,{apply:async()=>{throw new Error('unreachable');}});for(let i=0;i<5;i++){await failing.tick();await expire();}assert.equal(await failing.tick(),false);const op=await service.operation(actor,a.operationId);assert.equal(op.errorCode,'RECONCILIATION_REQUIRED');assert.equal(op.state,'reconciling');assert.equal((await db.query('SELECT cpu FROM reservations')).rows[0].cpu,1);
});
test('API enforces authentication, JSON schema, origin, errors and asynchronous workflow',async()=>{
 const cfg=config();const request=async(path:string,method='GET',value?:unknown,extra:Record<string,string>={})=>{const res=await fetch(base+path,{method,headers:{Authorization:`Bearer ${cfg.operator}`,'Content-Type':'application/json','Idempotency-Key':key(),...extra},...(value?{body:JSON.stringify(value)}:{})});return {status:res.status,body:await res.json()};};
 assert.equal((await fetch(base+'/v1/projects')).status,401);
 assert.equal((await request('/v1/projects','POST',{name:'safe',owner_id:OTHER})).status,422);
 assert.equal((await request('/v1/projects','GET',undefined,{Origin:'https://untrusted.example'})).status,403);
 const p=await request('/v1/projects','POST',{name:'API project'});assert.equal(p.status,201);conforms('ProjectCreated',p.body);
 conforms('Health',(await request('/healthz')).body);conforms('Catalogue',(await request('/v1/catalogue')).body);
 conforms('Project',(await request('/v1/projects')).body.items[0]);
 const bad=await request(`/v1/projects/${p.body.id}/instances`,'POST',{...input,imageId:'unapproved'});assert.equal(bad.status,422);
 const accepted=await request(`/v1/projects/${p.body.id}/instances`,'POST',input);assert.equal(accepted.status,202);assert.equal(accepted.body.state,'queued');conforms('Accepted',accepted.body);await worker.tick();const completed=await request(accepted.body.statusUrl);assert.equal(completed.body.state,'succeeded');conforms('Operation',completed.body);
 conforms('Instance',(await request(`/v1/projects/${p.body.id}/instances/${accepted.body.resourceId}`)).body);
 conforms('Volume',(await request(`/v1/projects/${p.body.id}/volumes`)).body.items[0]);conforms('Error',bad.body);
 assert.equal((await request(accepted.body.statusUrl,'GET',undefined,{Authorization:`Bearer ${cfg.other}`})).status,404);
 const invalid=await fetch(base+'/v1/projects',{method:'POST',headers:{Authorization:`Bearer ${cfg.operator}`,'Content-Type':'application/json'},body:'{'});assert.equal(invalid.status,400);
 const oversized=await fetch(base+'/v1/projects',{method:'POST',headers:{Authorization:`Bearer ${cfg.operator}`,'Content-Type':'application/json'},body:JSON.stringify({name:'x'.repeat(9000)})});assert.equal(oversized.status,413);
 await db.query('UPDATE actors SET active=false WHERE id=$1',[OPERATOR]);assert.equal((await request('/v1/catalogue')).status,401);
});
