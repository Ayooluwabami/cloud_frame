import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {config} from '../packages/control-plane/config.js';
import {database} from '../packages/control-plane/database.js';
import {ControlPlane} from '../packages/control-plane/service.js';
import {Worker} from '../apps/worker/worker.js';
import {SimulatedAdapter} from '../packages/adapters/simulated.js';
import {cleanupPreview} from '../packages/control-plane/cleanup.js';
import {status} from '../packages/control-plane/status.js';
import {OPERATOR} from '../packages/contracts/schemas.js';
import {namespace,prepare,discardFixture,drainEvents} from '../apps/services/isolation.js';
import {stateful} from '../apps/services/registry.js';
test('isolated owners, denied writes, committed events, rollback and duplicate delivery',async()=>{
 const url=config().url,admin=database(url),prefix=namespace();
 const pools:ReturnType<typeof database>[]=[];
 try{
  const urls=await prepare(admin,url,prefix);
  const db=(n:string)=>{const pool=database(urls[n]!);pools.push(pool);return pool;};
  for(const n of stateful){
   const pool=db(n);
   assert.equal((await pool.query('SELECT current_user AS name')).rows[0].name,prefix+'_'+n+'_app');
   await pool.query('SELECT 1 FROM actors');
  }
  const backend=db('backend'),obs=db('observability'),product=db('product');
  await assert.rejects(product.query('DELETE FROM projects'),{code:'42501'});
  await assert.rejects(backend.query('SELECT * FROM project_secrets'),{code:'42501'});
  await assert.rejects(db('data').query('SELECT ciphertext FROM project_secrets'),{code:'42501'});
  const actor={id:OPERATOR};
  const project=await new ControlPlane(backend).createProject(actor,randomUUID(),{name:'Test project'},'fixture');
  assert.equal(await drainEvents(obs),1);
  const c=await backend.connect();
  try{
   await c.query('BEGIN');
   await c.query("INSERT INTO audit_events(actor_id,action,target_id,correlation_id) VALUES($1,'test',$1,'rollback')",[OPERATOR]);
   await c.query('ROLLBACK');
  }finally{c.release();}
  assert.equal(await drainEvents(obs),0);
  await admin.query('INSERT INTO '+prefix+'_observability.outbox SELECT id,action,now() FROM '+prefix+'_observability.inbox');
  assert.equal(await drainEvents(obs),0);
  assert.equal((await obs.query('SELECT * FROM inbox')).rowCount,1);
  assert.equal((await new ControlPlane(backend).projects(actor)).length,1);
  await new ControlPlane(db('finops')).usage(actor,project.id);
  await status(db('sre'));
  await cleanupPreview(db('recovery'),actor,project.id);
  await assert.rejects(db('recovery').query('SELECT ciphertext FROM project_secrets'),{code:'42501'});
  await new ControlPlane(db('compute')).createInstance(actor,project.id,randomUUID(),{name:'fixture',imageId:'sim-linux',flavourId:'sim-tiny'},'fixture');
  const worker=db('worker');
  assert.equal(await new Worker(worker,new SimulatedAdapter(worker)).tick(),true);
  assert.equal((await new ControlPlane(db('storage')).volumes(actor,project.id)).length,1);
  await assert.rejects(product.query('SELECT * FROM audit_events'),{code:'42501'});
  assert.ok((await drainEvents(obs))!>0);
 }finally{
  await Promise.all(pools.map(p=>p.end()));
  try{await discardFixture(admin,prefix);}finally{await admin.end();}
 }
});
