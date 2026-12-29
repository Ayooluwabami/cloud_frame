import {dispatch} from '../../packages/adapters/providers.js';
import {expireLabs} from '../../packages/control-plane/academy.js';
import {randomUUID} from 'node:crypto';
import {transaction,type DB} from '../../packages/control-plane/database.js';
import type {RuntimeAdapter} from '../../packages/adapters/simulated.js';
import {sample} from '../../packages/control-plane/service.js';
import {scheduledBackup} from '../../packages/control-plane/data.js';
export class Worker {
 private nextCheck=0;
 constructor(private db:DB,private adapter:RuntimeAdapter){}
 async tick(){
  if(Date.now()>=this.nextCheck){
   this.nextCheck=Date.now()+5000;
   await expireLabs(this.db);
   await scheduledBackup(this.db);
  }
  const owner=randomUUID();
  const job=await transaction(this.db,async c=>{
   await c.query(`INSERT INTO worker_poll(last_poll) VALUES(now())
    ON CONFLICT(singleton) DO UPDATE SET last_poll=excluded.last_poll
    WHERE worker_poll.last_poll < now()-interval '2 seconds'`);
   const row=(await c.query("SELECT * FROM operations WHERE attempts<5 AND (state='queued' OR (state IN ('running','reconciling') AND lease_until<now())) ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED")).rows[0];
   if(!row)return null;
   const resource=(await c.query('UPDATE resources SET generation=generation+1 WHERE id=$1 RETURNING generation,desired_state,node_id',[row.resource_id])).rows[0];
   await c.query("UPDATE operations SET state='running',lease_owner=$2,lease_until=now()+interval '5 seconds',attempts=attempts+1,generation=$3 WHERE id=$1",[row.id,owner,resource.generation]);
   return {...row,nodeId:resource.node_id,generation:resource.generation,desiredState:resource.desired_state};
  });
  if(!job)return false;
  try {
   const result=await dispatch(this.adapter,job.nodeId,{resourceId:job.resource_id,generation:job.generation,action:job.action,desiredState:job.desiredState});
   if(result.state!==job.desiredState)throw new Error('UNKNOWN_OUTCOME');
   await transaction(this.db,async c=>{
    const current=(await c.query('SELECT lease_owner,generation FROM operations WHERE id=$1',[job.id])).rows[0];
    if(current.lease_owner!==owner || current.generation!==job.generation)return;
    await c.query('UPDATE resources SET observed_state=$2 WHERE id=$1 AND generation=$3',[job.resource_id,result.state,job.generation]);
    if(result.state==='stopped'||result.state==='deleted')await c.query('UPDATE reservations SET cpu=0,memory_mib=0 WHERE resource_id=$1',[job.resource_id]);
    if(result.state==='stopped'||result.state==='deleted')await sample(c,job.project_id,result.state);
    if(result.state==='deleted')await c.query('DELETE FROM ip_leases WHERE instance_id=$1',[job.resource_id]);
    if(result.state==='deleted')await c.query("UPDATE volumes SET boot=false,state='retained',instance_id=NULL WHERE instance_id=$1",[job.resource_id]);
    await c.query("UPDATE operations SET state='succeeded',error_code=NULL,completed_at=now(),lease_until=NULL WHERE id=$1",[job.id]);
    await c.query('INSERT INTO audit_events(actor_id,project_id,action,target_id,correlation_id) VALUES($1,$2,$3,$4,$5)',[job.actor_id,job.project_id,`operation.${job.action}.succeeded`,job.resource_id,job.id]);
   });
  }catch{
   await transaction(this.db,async c=>{
    const updated=await c.query("UPDATE operations SET state='reconciling',error_code=CASE WHEN attempts>=5 THEN 'RECONCILIATION_REQUIRED' ELSE 'UNKNOWN_OUTCOME' END WHERE id=$1 AND lease_owner=$2 RETURNING resource_id",[job.id,owner]);
    if(updated.rowCount){
     await c.query(`INSERT INTO audit_events(actor_id,project_id,action,target_id,correlation_id)
       SELECT actor_id,project_id,'operation.'||action||'.'||lower(error_code),resource_id,id::text
       FROM operations WHERE id=$1`,[job.id]);
    }
    if(updated.rowCount)await c.query("UPDATE resources SET observed_state='unknown' WHERE id=$1 AND generation=$2",[job.resource_id,job.generation]);
   });
  }
  return true;
 }
}
export function startWorker(worker:Worker,onError:(e:unknown)=>void){
 let busy=false;
 const timer=setInterval(()=>{if(busy)return;busy=true;worker.tick().catch(onError).finally(()=>{busy=false;});},300);
 return async()=>{clearInterval(timer);while(busy)await new Promise(r=>setTimeout(r,20));};
}
