import {randomUUID,randomBytes,webcrypto,createHmac} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import type {PoolClient} from 'pg';
import {transaction,type DB} from './database.js';
import {ApiError,authorize,audit,capacity,sample,replay,remember,type Actor} from './service.js';
import {NODE} from '../contracts/schemas.js';

type Command=
 |{action:'database'|'bucket';name:string}
 |{action:'put';id:string;key:string;value:string}
 |{action:'removeEntry';id:string;key:string}
 |{action:'start'|'stop'|'delete'|'backup';id:string}
 |{action:'schedule';id:string;interval:'hourly'|'daily'|'off'}
 |{action:'restore';id:string;backupId:string;name:string};
type SecretCommand={action:'create';name:string;value:string}|{action:'rotate';id:string;value:string}|{action:'delete';id:string};
const missing=()=>new ApiError(404,'NOT_FOUND','Project data not found.');
async function store(c:PoolClient,project:string,id:string){
 const row=(await c.query('SELECT * FROM data_stores WHERE project_id=$1 AND id=$2',[project,id])).rows[0];
 if(!row)throw missing();
 return row;
}
export const overdueSeconds=60;
async function backup(c:PoolClient,id:string,scheduled:boolean){
 const backupId=randomUUID();
 await c.query(`INSERT INTO store_backups(id,store_id,scheduled,contents)
 SELECT $1,$2,$3,coalesce(jsonb_object_agg(name,value),'{}'::jsonb) FROM store_entries WHERE store_id=$2`,[backupId,id,scheduled]);
 await c.query(`DELETE FROM store_backups WHERE id IN
 (SELECT id FROM store_backups WHERE store_id=$1 ORDER BY created_at DESC,id DESC OFFSET 7)`,[id]);
 return backupId;
}
export async function scheduledBackup(db:DB){
 return transaction(db,async c=>{
  const due=(await c.query('SELECT * FROM data_stores WHERE next_run<=now() ORDER BY next_run LIMIT 1 FOR UPDATE')).rows[0];
  if(!due)return false;
  const id=await backup(c,due.id,true);
  await c.query(`UPDATE data_stores SET next_run=now()+CASE WHEN schedule='daily' THEN interval '24 hours' ELSE interval '1 hour' END WHERE id=$1`,[due.id]);
  await c.query("INSERT INTO audit_events(project_id,action,target_id,correlation_id) VALUES($1,'backup.scheduled',$2,$3)",[due.project_id,due.id,id]);
  return true;
 });
}
export class DataService{
 constructor(private db:DB,private keyPath='.local/vault.key'){}
 async list(actor:Actor,project:string){
  return transaction(this.db,async c=>{
   const role=await authorize(c,actor,project);
   const stores=(await c.query(`SELECT id,name,kind,active,schedule,next_run AS "nextRun",
    coalesce(next_run<=now()-make_interval(secs=>$2),false) AS overdue,
    (SELECT max(created_at) FROM store_backups WHERE store_id=s.id) AS "lastBackup",
    (SELECT max(created_at) FROM store_backups WHERE store_id=s.id AND scheduled) AS "lastAutomatic",
    (SELECT count(*)::int FROM store_entries WHERE store_id=s.id) AS entries
    FROM data_stores s WHERE project_id=$1 ORDER BY kind,name`,[project,overdueSeconds])).rows;
   const secrets=role==='owner'?(await c.query(`SELECT id,name,version,updated_at AS "updatedAt"
    FROM project_secrets WHERE project_id=$1 ORDER BY name`,[project])).rows:[];
   return {stores,secrets};
  });
 }
 async detail(actor:Actor,project:string,id:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,project);
   const row=await store(c,project,id);
   const entries=row.active?(await c.query('SELECT name AS key,value FROM store_entries WHERE store_id=$1 ORDER BY name',[id])).rows:[];
   const backups=(await c.query(`SELECT id,scheduled,created_at AS "createdAt" FROM store_backups
    WHERE store_id=$1 ORDER BY created_at DESC,id DESC`,[id])).rows;
   return {entries,backups};
  });
 }
 async change(actor:Actor,project:string,key:string,input:Command,trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,project,'write');
   const scope='POST /v1/projects/'+project+'/data';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return r.existing;
   let id='id' in input?input.id:randomUUID();
   const row='id' in input?await store(c,project,id):null;
   let backupId:string|null=null;
   switch(input.action){
    case 'database':case 'bucket':case 'restore':{
     const kind=input.action==='restore'?row.kind:input.action;
     const running=kind==='database'&&input.action!=='restore';
     await capacity(c,project,running?1:0,running?256:0,8);
     id=randomUUID();
     const inserted=await c.query(`INSERT INTO data_stores(id,project_id,node_id,name,kind,active)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[id,project,NODE,input.name,kind,running||kind==='bucket']);
     if(!inserted.rowCount)throw new ApiError(409,'NAME_TAKEN','Choose a unique store name.');
     if(input.action==='restore'){
      const found=await c.query('SELECT 1 FROM store_backups WHERE id=$1 AND store_id=$2',[input.backupId,input.id]);
      if(!found.rowCount)throw missing();
      await c.query(`INSERT INTO store_entries(store_id,name,value)
       SELECT $1,k.key,k.value FROM store_backups b CROSS JOIN LATERAL jsonb_each_text(b.contents) k WHERE b.id=$2`,[id,input.backupId]);
      backupId=input.backupId;
     }
     break;
    }
    case 'start':case 'stop':{
     const start=input.action==='start';
     if(row.kind!=='database'||row.active===start)throw new ApiError(409,'INVALID_STATE','Check the database state.');
     if(start)await capacity(c,project,1,256,0);
     await c.query('UPDATE data_stores SET active=$2 WHERE id=$1',[id,start]);
     break;
    }
    case 'put':case 'removeEntry':{
     if(!row.active)throw new ApiError(409,'STOPPED','Start the database first.');
     if(input.action==='removeEntry'){
      if(!(await c.query('DELETE FROM store_entries WHERE store_id=$1 AND name=$2',[id,input.key])).rowCount)throw missing();
     }else{
      if(row.kind==='bucket'&&(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.value)||Buffer.from(input.value,'base64').length>4096))
       throw new ApiError(422,'INVALID_OBJECT','Use a base64 object up to 4 KiB.');
      if(Buffer.byteLength(input.value)>6000)throw new ApiError(422,'INVALID_VALUE','Entry too large.');
      await c.query(`INSERT INTO store_entries(store_id,name,value) VALUES($1,$2,$3)
       ON CONFLICT(store_id,name) DO UPDATE SET value=excluded.value`,[id,input.key,input.value]);
      if((await c.query('SELECT count(*)::int AS n FROM store_entries WHERE store_id=$1',[id])).rows[0].n>64)
       throw new ApiError(409,'STORE_FULL','Each simulated store holds up to 64 entries.');
     }
     break;
    }
    case 'backup':backupId=await backup(c,id,false);break;
    case 'schedule':
     await c.query(`UPDATE data_stores SET schedule=$2,next_run=CASE $2 WHEN 'daily' THEN now()+interval '24 hours'
      WHEN 'hourly' THEN now()+interval '1 hour' ELSE NULL END WHERE id=$1`,[id,input.interval]);break;
    case 'delete':
     if(row.kind==='database'&&row.active)throw new ApiError(409,'INVALID_STATE','Stop the database before deletion.');
     await c.query('DELETE FROM data_stores WHERE id=$1',[id]);break;
   }
   if(['database','bucket','restore','start','stop','delete'].includes(input.action))await sample(c,project,'data '+input.action);
   await audit(c,actor,project,'data.'+input.action,id,trace);
   const result={id,backupId};
   await remember(c,actor,scope,key,r.hash,result);
   return result;
  });
 }
 private async vault(c:PoolClient){
  let material:Buffer;
  try{material=readFileSync(this.keyPath);}
  catch(error){
   if((error as NodeJS.ErrnoException).code!=='ENOENT'||(await c.query('SELECT 1 FROM project_secrets LIMIT 1')).rowCount)
    throw new ApiError(503,'KEY_UNAVAILABLE','Local vault key unavailable.');
   mkdirSync('.local',{recursive:true,mode:0o700});
   material=randomBytes(64);
   writeFileSync(this.keyPath,material,{mode:0o600,flag:'wx'});
  }
  if(material.length!==64)throw new ApiError(503,'KEY_UNAVAILABLE','Invalid local vault key.');
  const encryption=await webcrypto.subtle.importKey('raw',material.subarray(0,32),'AES-GCM',false,['encrypt','decrypt']);
  return {encryption,mac:material.subarray(32)};
 }
 async secret(actor:Actor,project:string,key:string,input:SecretCommand,trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,project,'owner');
   const scope='POST /v1/projects/'+project+'/secrets';
   const vault=await this.vault(c);
   const payload='value' in input?{...input,value:createHmac('sha256',vault.mac).update(input.value).digest('hex')}:input;
   const r=await replay(c,actor,scope,key,payload);
   if(r.existing)return r.existing;
   const id=input.action==='create'?randomUUID():input.id;
   if(input.action==='delete'){
    if(!(await c.query('DELETE FROM project_secrets WHERE project_id=$1 AND id=$2',[project,id])).rowCount)throw missing();
   }else{
    const nonce=randomBytes(12);
    const encrypted=await webcrypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:Buffer.from(project+':'+id)},vault.encryption,Buffer.from(input.value));
    const values=[project,id,nonce,Buffer.from(encrypted)];
    if(input.action==='create'){
     const inserted=await c.query(`INSERT INTO project_secrets(project_id,id,nonce,ciphertext,name)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[...values,input.name]);
     if(!inserted.rowCount)throw new ApiError(409,'NAME_TAKEN','Secret name already exists.');
    }else if(!(await c.query(`UPDATE project_secrets SET nonce=$3,ciphertext=$4,version=version+1,updated_at=now()
     WHERE project_id=$1 AND id=$2`,values)).rowCount)throw missing();
   }
   await audit(c,actor,project,'secret.'+input.action,id,trace);
   await remember(c,actor,scope,key,r.hash,{id});
   return {id};
  });
 }
 async reveal(actor:Actor,project:string,id:string,trace:string){
  return transaction(this.db,async c=>{
   await authorize(c,actor,project,'owner');
   const row=(await c.query('SELECT nonce,ciphertext FROM project_secrets WHERE project_id=$1 AND id=$2',[project,id])).rows[0];
   if(!row)throw missing();
   const vault=await this.vault(c);
   const value=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:row.nonce,additionalData:Buffer.from(project+':'+id)},vault.encryption,row.ciphertext);
   await audit(c,actor,project,'secret.reveal',id,trace);
   return {value:Buffer.from(value).toString('utf8')};
  });
 }
}
