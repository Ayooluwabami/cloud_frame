import {mkdir,lstat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {domains} from './routes.js';
import {reports,reportServer} from './reports.js';
import {gateway} from './gateway.js';
import {config} from '../../packages/control-plane/config.js';

process.umask(0o077);
const name=process.argv[2]??'';
const names=[...domains,...Object.keys(reports),'gateway','worker'];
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
  child.on('exit',()=>stop(1));
  child.on('error',()=>stop(1));
 }
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>stop(0));
}else if(name==='worker'){
 await import('../worker/main.js');
}else{
 if(!names.includes(name))throw Error('Choose all or '+names.join(', '));
 await mkdir(dir,{recursive:true,mode:0o700});
 const info=await lstat(dir);
 if(!info.isDirectory()||info.uid!==process.getuid?.()||(info.mode&0o077))throw Error('Unsafe service directory');
 let close=async()=>{};
 async function build(){
  if(name==='gateway')return gateway(socket);
  if(Object.hasOwn(reports,name))return reportServer(name as keyof typeof reports);
  if(name==='frontend'){
   const {createServer}=await import('node:http');
   const {frontend}=await import('./frontend.js');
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
  const {default:pg}=await import('pg');
  const cfg=config();
  const db=new pg.Pool({connectionString:cfg.url,max:2,connectionTimeoutMillis:5000});
  close=()=>db.end();
  return server(new ControlPlane(db),cfg,name);
 }
 const app=await build();
 app.on('listening',()=>console.log(name+' ready (local simulation only)'));
 if(name==='gateway'){
  const port=config().port;
  if(port===4311)throw Error('Reserved receiver port');
  app.listen(port,'127.0.0.1');
 }else app.listen(socket(name));
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>app.close(()=>void close()));
}
