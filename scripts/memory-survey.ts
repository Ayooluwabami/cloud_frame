import {readFileSync,writeFileSync,renameSync,mkdirSync,statSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {database} from '../packages/control-plane/database.js';
import {config} from '../packages/control-plane/config.js';
import {uuidPattern} from '../packages/contracts/schemas.js';
import {offlineMemory,memoryComparison} from '../packages/control-plane/memory-trial.js';
const [id,file,baselineUtc]=process.argv.slice(2);
if(!id||!uuidPattern.test(id)||!file||statSync(file).size>16384)throw Error('Supply HOST_UUID and a memory survey JSON file under 16 KiB');
const input=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const result=offlineMemory(id,input);
if(!result)throw Error('Invalid memory survey or host mismatch');
const comparison=baselineUtc?memoryComparison(input.rows,baselineUtc):null;
if(baselineUtc&&!comparison)throw Error('Expected a baseline UTC followed by readings from the same boot');
const db=database(config().url);
try{
 const host=(await db.query("SELECT assessment->>'installedMiB' AS installed FROM infrastructure_hosts WHERE id=$1",[id])).rows[0];
 if(!host||input.rows.some((row:[string,number,number])=>row[1]>Number(host.installed)))
  throw Error('Unknown host or reading exceeds registered memory');
 const dir='.local/pairing/'+id,target=dir+'/memory-survey.json';
 mkdirSync(dir,{recursive:true,mode:0o700});
 try{
  const previous=offlineMemory(id,JSON.parse(readFileSync(target,'utf8')));
  if(previous&&previous.observedUtc>=result.observedUtc)throw Error('A survey with the same or newer timestamp already exists');
 }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const temp=target+'.'+randomUUID()+'.tmp';
 writeFileSync(temp,JSON.stringify({hostId:id,rows:input.rows})+'\n',{mode:0o600,flag:'wx'});
 renameSync(temp,target);
 console.log(result);
 if(comparison)console.log({comparison});
}finally{await db.end();}
