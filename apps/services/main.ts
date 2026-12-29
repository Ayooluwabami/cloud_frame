import {mkdir,lstat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {names,stateful} from './registry.js';
import {token,instrument,inspect} from './runtime.js';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {reports,reportServer} from './reports.js';
import {gateway} from './gateway/index.js';
import {config} from '../../packages/control-plane/config.js';

process.umask(0o077);
const name=process.argv[2]??'';

const dir=resolve('.local/services');
const socket=(id:string)=>dir+'/'+id+'.sock';
if(name==='all'){
 const children=names.map(id=>fork(fileURLToPath(import.meta.url),[id],{stdio:'inherit'}));
 let stopping=false;
 function stop(code:number){
  if(stopping)return;
  stopping=true;process.exitCode=code;
  for(const child of children)child.kill('SIGTERM');
 }
 for(const child of children){
  child.on('exit',()=>{if(!stopping)process.exitCode=1;});
  child.on('error',()=>{process.exitCode=1;});
 }
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>stop(0));

}else{
 if(!names.includes(name))throw Error('Choose all or '+names.join(', '));
 await mkdir(dir,{recursive:true,mode:0o700});
 const info=await lstat(dir);
 if(!info.isDirectory()||info.uid!==process.getuid?.()||(info.mode&0o077))throw Error('Unsafe service directory');
 if(process.argv[3]){console.log(await inspect(dir,name,process.argv[3]));process.exit(0);}
 let close=async()=>{};
 let probe=async()=>{};
 const isolated=process.env.CF_ISOLATED==='1';
 if(isolated){
  // Never load the migration DSN into a released service environment.
  const {parseEnv}=await import('node:util');
  const {existsSync}=await import('node:fs');
  const env=existsSync('.env')?parseEnv(await readFile('.env','utf8')):{};
  for(const key of ['DEV_OPERATOR_TOKEN','DEV_OTHER_TOKEN','PORT'])
   if(env[key]&&!process.env[key])process.env[key]=env[key];
  delete process.env.DATABASE_URL;
 }
 function settings(){
  if(!isolated)return config();
  const operator=process.env.DEV_OPERATOR_TOKEN,other=process.env.DEV_OTHER_TOKEN,port=Number(process.env.PORT??4310);
  if(!operator||!other||operator.length<32||other.length<32||operator===other||!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid simulation environment');
  return {operator,other,port};
 }
 let failures=0;
 async function runtimeDb(){
  const {default:pg}=await import('pg');
  let connectionString:string;
  if(isolated){
   const prefix=await readFile('.local/split-profile/ready','utf8');
   connectionString=await readFile('.local/split-profile/'+name,'utf8');
   const u=new URL(connectionString);
   if(!/^cf_test_[a-f0-9]{16}$/.test(prefix)||u.username!==prefix+'_'+name+'_app'||!['127.0.0.1','localhost','[::1]'].includes(u.hostname))throw Error('Invalid profile');
  }else connectionString=config().url;
  const db=new pg.Pool({connectionString,max:2,connectionTimeoutMillis:5000,statement_timeout:8000});
  db.on('error',()=>{failures++;});
  probe=async()=>{
   await db.query('SELECT 1 FROM actors LIMIT 1');
   if(failures)throw Error('Background work failed');
  };
  close=()=>db.end();
  await probe();
  return db;
 }
 async function build(){
  if(name==='gateway')return gateway(socket,n=>token(dir,n,'gateway'));
  if(name==='worker'){
   const {Worker,startWorker}=await import('../worker/worker.js');
   const {SimulatedAdapter}=await import('../../packages/adapters/simulated.js');
   const db=await runtimeDb();
   const stop=startWorker(new Worker(db,new SimulatedAdapter(db)),()=>{failures++;});
   close=async()=>{await stop();await db.end();};
   return createServer((_req,res)=>res.writeHead(404).end());
  }
  if(Object.hasOwn(reports,name)){
   const id=name as keyof typeof reports;
   probe=async()=>{await reports[id]();};
   return reportServer(id);
  }
  if(name==='frontend'){
   const {frontend,checkAssets}=await import('./frontend/index.js');
   probe=async()=>{await checkAssets();};
   return createServer(async(req,res)=>{
    if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host){res.writeHead(403).end();return;}
    try{
     await frontend(new URL(req.url??'/','http://localhost').pathname,req.method,res);
     if(!res.writableEnded)res.writeHead(404).end();
    }catch{res.writeHead(500).end();}
   });
  }
  const {server}=await import('../api/server.js');
  const {ControlPlane}=await import('../../packages/control-plane/service.js');
  const cfg=settings();
  const db=await runtimeDb();
  if(isolated&&name==='observability'){
   const {drainEvents}=await import('./isolation.js');
   let busy=false;
   const timer=setInterval(async()=>{
    if(busy)return;
    busy=true;
    try{await drainEvents(db);failures=0;}catch{failures++;}finally{busy=false;}
   },1000);
   close=async()=>{clearInterval(timer);await db.end();};
  }
  return server(new ControlPlane(db),cfg,name);
 }
 const app=await build();
 app.on('listening',()=>console.log(name+' ready (local simulation only)'));
 const monitor=name==='gateway'?createServer((_req,res)=>res.writeHead(404).end()):app;
 instrument(monitor,name,token(dir,name,'operator'),stateful.includes(name)&&name!=='worker'||name==='frontend'?token(dir,name,'gateway'):undefined,probe,monitor===app?undefined:app);
 if(name==='gateway'){
  const port=settings().port;
  if(port===4311)throw Error('Reserved receiver port');
  monitor.listen(socket(name));
  app.listen(port,'127.0.0.1');
 }else app.listen(socket(name));
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{if(monitor!==app)monitor.close();app.close(()=>void close());});
}
