import {compatibility} from './p256-review.js';
import {memoryTrial,offlineMemory} from './memory-trial.js';
import {readFileSync} from 'node:fs';
import {transaction,type DB} from './database.js';
import {type Actor,authorize,ApiError} from './service.js';
import {OPERATOR,uuidPattern} from '../contracts/schemas.js';
import {readTimeHistory} from './time-health.js';
import {readinessStates} from './offline-policy.js';
import {freshnessMs} from './pairing.js';

type Check='pending'|'passed'|'expired'|'invalid'|'failed'|'renew';
const stamp=(s:unknown):s is string=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;

// Expose only allowlisted outcomes. Never forward the CLI output, file paths or fingerprints.
export function summarizePreflight(id:string,report:any,now=Date.now()){
 const missing=report===null;
 const valid=report?.hostId===id&&stamp(report.checkedUtc)&&Date.parse(report.checkedUtc)<=now;
 const age=valid?now-Date.parse(report.checkedUtc):Infinity;
 const field=(name:string):Check=>{
  if(missing)return 'pending';
  if(!valid)return 'invalid';
  const value=report.checks?.[name];
  if(value===undefined||value==='pending')return 'pending';
  if(value?.failed)return 'failed';
  if(age>=freshnessMs)return 'expired';
  if(name==='ssh')return typeof value==='string'&&/^SHA256:[a-zA-Z0-9+/]{43}$/.test(value)?'passed':'invalid';
  if(name==='clock'){
   if(!Number.isFinite(value?.ageMs)||value.ageMs<0||value.fresh!==true||age+value.ageMs>=freshnessMs)return 'expired';
   return value.withinTarget===true&&Number.isFinite(value.worstMs)&&value.worstMs>=0&&value.worstMs<5000?'passed':'failed';
  }
  const expiry=Date.parse(value?.expires);
  if(!Number.isFinite(expiry)||!value?.fingerprint)return 'invalid';
  if(expiry<=now)return 'expired';
  return expiry-now<=7*86400000?'renew':'passed';
 };
 return {checkedUtc:valid?report.checkedUtc as string:null,clock:field('clock'),ssh:field('ssh'),client:field('client'),server:field('server')};
}

function preflight(id:string){
 try{return summarizePreflight(id,JSON.parse(readFileSync('.local/pairing/'+id+'/preflight.json','utf8')));}
 catch(e){return summarizePreflight(id,(e as NodeJS.ErrnoException).code==='ENOENT'?null:{});}
}
function survey(id:string){
 try{return offlineMemory(id,JSON.parse(readFileSync('.local/pairing/'+id+'/memory-survey.json','utf8')));}
 catch{return null;}
}
export async function readiness(db:DB,actor:Actor,id:string){
 return transaction(db,async c=>{
  await authorize(c,actor);
  if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Operator required.');
  if(!uuidPattern.test(id))throw new ApiError(404,'NOT_FOUND','Unknown host.');
  const host=(await c.query(`SELECT label,fingerprint IS NOT NULL AS paired,
   coalesce(received_at>now()-interval '90 seconds',false) AS online FROM infrastructure_hosts WHERE id=$1`,[id])).rows[0];
  if(!host)throw new ApiError(404,'NOT_FOUND','Unknown host.');
  const events=(await c.query(`SELECT kind,occurred_at AS "at" FROM (
   SELECT kind,occurred_at FROM host_events WHERE host_id=$1 AND kind IN ('registered','reassessed','paired','revoked','offline')
   UNION ALL SELECT action AS kind,created_at AS occurred_at FROM audit_events
   WHERE target_id=$1 AND action IN ('host.active','host.draining','host.maintenance')
  ) e ORDER BY occurred_at DESC LIMIT 20`,[id])).rows;
  const readings=(await c.query(`SELECT measurement->>'observedUtc' AS "observedUtc",
   (measurement->>'availableMiB')::float8 AS "availableMiB",
   (measurement->>'uptimeSeconds')::float8 AS "uptimeSeconds",
   (extract(epoch FROM occurred_at)*1000)::float8 AS "receivedMs"
   FROM host_events WHERE host_id=$1 AND kind='heartbeat' AND measurement IS NOT NULL
   AND event_no>coalesce((SELECT max(event_no) FROM host_events WHERE host_id=$1 AND kind IN ('paired','revoked')),0)
   ORDER BY event_no DESC LIMIT 60`,[id])).rows;
  const timing=readTimeHistory(id),checks=preflight(id);
  const states=readinessStates(host,timing.samples.some(s=>s.intervalResult==='automatic'&&s.valid),checks.clock==='passed');
  return {states,offlineMemory:survey(id),p256:compatibility(id,host.label),memoryTrial:memoryTrial(readings),id,label:host.label,asOf:new Date().toISOString(),schedulable:false,livePairingAuthorized:false,
   ...timing,checks,events};
 });
}
