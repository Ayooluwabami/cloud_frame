import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,lstatSync,writeFileSync} from 'node:fs';
import {request,type Server,type RequestListener} from 'node:http';
import {checkName} from './registry.js';

export function token(dir:string,name:string,kind:'gateway'|'operator'){
 const path=dir+'/'+checkName(name)+'.'+kind;
 try{writeFileSync(path,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}
 catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
 const info=lstatSync(path);
 if(!info.isFile()||info.uid!==process.getuid?.()||(info.mode&0o077))throw Error('Unsafe local token');
 const value=readFileSync(path,'utf8');
 if(!/^[0-9a-f]{64}$/.test(value))throw Error('Invalid local token');
 return value;
}
function valid(input:unknown,key:string){
 return typeof input==='string'&&Buffer.byteLength(input)===key.length&&timingSafeEqual(Buffer.from(input),Buffer.from(key));
}
export function instrument(app:Server,name:string,operator:string,peer:string|undefined,probe:()=>Promise<void>,edge?:Server){
 const stats={requests:0,failures:0,denied:0,totalMs:0};
 const samples:number[]=[];
 function track(res:import('node:http').ServerResponse){
  const start=performance.now();
  res.once('finish',()=>{
   const elapsed=performance.now()-start;
   if(res.statusCode>=500)stats.failures++;
   samples[stats.requests++%512]=elapsed;
   stats.totalMs+=elapsed;
  });
 }
 function percentile(q:number){
  if(!samples.length)return null;
  const sorted=[...samples].sort((a,b)=>a-b);
  return Number(sorted[Math.ceil(q*sorted.length)-1]!.toFixed(2));
 }
 edge?.prependListener('request',(_req,res)=>track(res));
 const handlers=app.listeners('request') as RequestListener[];
 app.removeAllListeners('request');
 app.on('request',async(req,res)=>{
  const internal=req.url?.startsWith('/internal/');
  if(!internal&&!edge)track(res);
  const credential=req.headers['x-cf-service'];
  delete req.headers['x-cf-service'];
  if(!valid(credential,operator)&&(internal||!peer||!valid(credential,peer))){
   stats.denied++;res.writeHead(401).end();return;
  }
  if(req.method==='GET'&&['/internal/live','/internal/ready','/internal/metrics'].includes(req.url??'')){
   let ready=true;
   if(req.url==='/internal/ready')try{await probe();}catch{ready=false;}
   res.writeHead(ready?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});
   res.end(JSON.stringify({name,mode:'simulation',ok:ready,rssMiB:Math.ceil(process.memoryUsage().rss/1048576),uptime:Math.floor(process.uptime()),...stats,p95Ms:percentile(.95),p99Ms:percentile(.99),samples:samples.length}));return;
  }
  for(const handler of handlers)handler(req,res);
 });
}
export function inspect(dir:string,name:string,what:string,timeout=10000){
 if(!['live','ready','metrics','report'].includes(what))throw Error('Unknown probe');
 const key=token(dir,name,'operator');
 return new Promise<string>((resolve,reject)=>{
  const req=request({socketPath:dir+'/'+name+'.sock',path:'/internal/'+what,headers:{'x-cf-service':key}},res=>{
   let result='';res.setEncoding('utf8');
   res.on('data',s=>result+=s);
   res.on('error',reject);
   res.on('end',()=>res.statusCode===200?resolve(result):reject(Error(name+' unavailable: '+res.statusCode)));
  });
  req.setTimeout(timeout,()=>req.destroy(Error('Probe timed out')));
  req.on('error',reject);req.end();
 });
}
