import type {PoolClient} from 'pg';
import {ApiError} from './service.js';
import {readTimeHealth} from './time-health.js';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {Ajv} from 'ajv';
import {transaction,type DB} from './database.js';
import {uuidPattern} from '../contracts/schemas.js';

const number={type:'integer',minimum:0,maximum:Number.MAX_SAFE_INTEGER};
const text={type:'string',minLength:1,maxLength:180};
function shape(properties:Record<string,unknown>){
 return {type:'object',properties,required:Object.keys(properties),additionalProperties:false};
}
const ajv=new Ajv();
export const baseline=shape({observedUtc:text,model:text,cores:number,threads:number,installedMiB:number,
 availableMiB:number,freeBytes:number,blockers:{type:'array',items:text,maxItems:32}});
export const telemetry=shape({version:{const:1},sampleId:{type:'string',pattern:uuidPattern.source},
 observedUtc:{type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}[.][0-9]{3}Z$'},
 availableMiB:number,freeBytes:number,cpuPercent:{type:'integer',minimum:0,maximum:100},uptimeSeconds:number});
const validBaseline=ajv.compile(baseline),validSample=ajv.compile(telemetry);
export async function register(db:DB,label:string,report:any){
 const h=report.hardware,r=report.availableResources;
 const assessment={observedUtc:report.observedUtc,model:h.model,cores:h.cores,threads:h.threads,
  installedMiB:h.installedMiB,availableMiB:r.availableMiB,freeBytes:r.volumeFreeBytes,blockers:report.blockers};
 if(!/^[a-z][a-z0-9-]{1,39}$/.test(label)||report.schemaVersion!==1||report.kind!=='manual_assessment'||
  report.schedulable!==false||!validBaseline(assessment)||!Number.isFinite(Date.parse(assessment.observedUtc)))
  throw Error('Invalid manual host assessment');
 return transaction(db,async c=>{
  const prior=(await c.query('SELECT * FROM infrastructure_hosts WHERE label=$1',[label])).rows[0];
  if(prior&&isDeepStrictEqual(prior.assessment,assessment))return prior.id as string;
  if(prior&&Date.parse(prior.assessment.observedUtc)>=Date.parse(assessment.observedUtc))throw Error('Outdated or conflicting assessment');
  const id:string=prior?.id??randomUUID();
  await c.query('INSERT INTO infrastructure_hosts(id,label,assessment) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET assessment=excluded.assessment',[id,label,assessment]);
  await c.query('INSERT INTO host_events(host_id,kind) VALUES($1,$2)',[id,prior?'reassessed':'registered']);
  return id;
 });
}
export async function bindAgent(db:DB,id:string,fingerprint:string|null){
 return transaction(db,async c=>{
  const row=(await c.query('SELECT fingerprint FROM infrastructure_hosts WHERE id=$1',[id])).rows[0];
  if(!row)throw Error('Unknown host');
  if(row.fingerprint===fingerprint)return;
  await c.query('UPDATE infrastructure_hosts SET fingerprint=$2,sample=NULL,received_at=NULL WHERE id=$1',[id,fingerprint]);
  await c.query('INSERT INTO host_events(host_id,kind) VALUES($1,$2)',[id,fingerprint?'paired':'revoked']);
 });
}
export function heartbeatTimeValid(stamp:string,nowMs:number){
 const time=Date.parse(stamp);
 return Number.isFinite(time)&&new Date(time).toISOString()===stamp&&Math.abs(nowMs-time)<=60_000;
}
export async function heartbeat(db:DB,id:string,fingerprint:string,sample:any){
 return transaction(db,async c=>{
  const row=(await c.query('SELECT sample FROM infrastructure_hosts WHERE id=$1 AND fingerprint=$2',[id,fingerprint])).rows[0];
  if(!row)return 403;
  if(!validSample(sample))return 422;
  const stamp=String(sample.observedUtc);
  if(!heartbeatTimeValid(stamp,Date.now()))return 422;
  if(isDeepStrictEqual(row.sample,sample))return 200;
  if(row.sample&&stamp<=row.sample.observedUtc)return 409;
  const added=await c.query("INSERT INTO host_events(host_id,kind,sample_id,measurement) VALUES($1,'heartbeat',$2,$3) ON CONFLICT DO NOTHING",[id,sample.sampleId,sample]);
  if(!added.rowCount)return 409;
  await c.query('UPDATE infrastructure_hosts SET sample=$2,received_at=clock_timestamp() WHERE id=$1',[id,sample]);
  return 200;
 });
}
export async function hosts(db:DB){
 const result=await db.query(`SELECT id,label,assessment,sample,received_at AS "lastSeen",
 CASE WHEN fingerprint IS NULL THEN 'unpaired' WHEN received_at IS NULL THEN 'waiting'
 WHEN received_at>now()-interval '90 seconds' THEN 'online' ELSE 'stale' END AS connection,
 false AS schedulable,coalesce(m.mode,'active') mode,
 coalesce((SELECT jsonb_agg(jsonb_build_object('source',kind,'sample',measurement) ORDER BY stamp)
 FROM (SELECT kind,measurement,measurement->>'observedUtc' stamp FROM host_events
 WHERE host_id=h.id AND measurement IS NOT NULL ORDER BY measurement->>'observedUtc' DESC LIMIT 60) recent),'[]') history
 FROM infrastructure_hosts h LEFT JOIN host_modes m USING(id) ORDER BY label`);
 return {items:result.rows.map(row=>({...row,windowsTime:readTimeHealth(row.id),...analytics(row.history,row.connection)}))};
}

export async function offline(db:DB,id:string,sample:any){
 return transaction(db,c=>recordOffline(c,id,sample));
}
export async function recordOffline(c:PoolClient,id:string,sample:any){
 if(!validSample(sample)||!Number.isFinite(Date.parse(String(sample.observedUtc)))||
  new Date(String(sample.observedUtc)).toISOString()!==sample.observedUtc)
  throw new ApiError(422,'INVALID_PREVIEW','Invalid telemetry');
 const prior=(await c.query('SELECT kind,measurement FROM host_events WHERE host_id=$1 AND sample_id=$2',[id,sample.sampleId])).rows[0];
 if(prior){
  if(prior.kind==='offline'&&isDeepStrictEqual(prior.measurement,sample))return false;
  throw new ApiError(409,'SAMPLE_CONFLICT','Sample ID conflict');
 }
 await c.query("INSERT INTO host_events(host_id,kind,sample_id,measurement) VALUES($1,'offline',$2,$3)",[id,sample.sampleId,sample]);
 return true;
}
type Point={source:string;sample:{observedUtc:string;availableMiB:number;freeBytes:number;cpuPercent:number;uptimeSeconds:number}};
export function analytics(history:Point[],connection:string){
 const alerts:string[]=[];
 if(connection!=='online')alerts.push('Agent '+connection);
 const live=history.filter(p=>p.source==='heartbeat').map(p=>p.sample);
 const last=live.at(-1);
 if(last&&connection==='online'){
  if(last.availableMiB<3072)alerts.push('Available RAM below 3 GiB');
  if(last.cpuPercent>=90)alerts.push('CPU at or above 90%');
 }
 // Estimate the five-minute trend only on a continuous, same-boot live window.
 let forecastMiB:number|null=null;
 const window=live.slice(-11);
 if(last&&connection==='online'&&window.length===11&&window.every((r,i)=>{
  if(!i)return true;
  const prev=window[i-1]!,gap=Date.parse(r.observedUtc)-Date.parse(prev.observedUtc);
  return gap>=20000&&gap<=45000&&r.uptimeSeconds>prev.uptimeSeconds;
 })){
  const first=window[0]!;
  const elapsed=Date.parse(last.observedUtc)-Date.parse(first.observedUtc);
  forecastMiB=Math.max(0,Math.round(last.availableMiB+(last.availableMiB-first.availableMiB)*300000/elapsed));
 }
 return {alerts,forecastMiB};
}
