import {readFileSync} from 'node:fs';
import {X509Certificate} from 'node:crypto';
import {database} from '../packages/control-plane/database.js';
import {config} from '../packages/control-plane/config.js';
import {offline,register,bindAgent} from '../packages/control-plane/hosts.js';
import {receiver} from '../apps/host-agent/receiver.js';
const [action,id,file]=process.argv.slice(2);
import {enforceOffline} from '../packages/control-plane/offline-policy.js';
enforceOffline(action);
const db=database(config().url);
try{
 if(action==='register'&&id&&file){
  const input=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  console.log('Blocked host registered',await register(db,id,input));
 }else if(action==='offline'&&id&&file){
  await offline(db,id,JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
  console.log('Offline evidence recorded. Connectivity unchanged.');
 }else if(action==='pair'&&id&&file){
  const cert=new X509Certificate(readFileSync(file));
  if(cert.ca||Date.parse(cert.validTo)<=Date.now()||Date.parse(cert.validFrom)>Date.now())throw Error('Expected current client leaf certificate');
  await bindAgent(db,id,cert.fingerprint256);
  console.log('Client certificate paired');
 }else if(action==='revoke'&&id){
  await bindAgent(db,id,null);
  console.log('Agent access revoked');
 }else if(action==='listen'){
  const pem=(name:string)=>readFileSync('.local/host-tls/'+name+'.pem');
  const server=receiver(db,{ca:pem('client-ca'),key:pem('server-key'),cert:pem('server')});
  server.listen(4311,'127.0.0.1',()=>console.log('Telemetry only · https://127.0.0.1:4311'));
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.once('close',resolve);
   for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close());});
 }else throw Error('Use register LABEL FILE, offline UUID FILE, pair UUID CLIENT_CERT, revoke UUID or listen');
}finally{await db.end();}
