import {createServer,request} from 'node:http';
import {route} from '../routes.js';

export function gateway(socket:(name:string)=>string,peer?:(name:string)=>string){
 return createServer((req,res)=>{
  const fail=(status=503)=>{
   if(res.headersSent){res.destroy();return;}
   res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
   res.end(JSON.stringify({code:status===503?'SERVICE_UNAVAILABLE':'INVALID_REQUEST'}));
  };
  const path=req.url??'';
  if(!path.startsWith('/')||path.startsWith('//')||path.includes('\\'))return fail(400);
  const target=new URL(path,'http://localhost').pathname;
  if(target.startsWith('/internal/'))return fail(404);
  const headers:Record<string,string>={};
  for(const field of ['host','origin','authorization','content-type','idempotency-key']){
   const value=req.headers[field];
   if(typeof value==='string')headers[field]=value;
  }
  if(route(target)==='frontend')delete headers.authorization;
  if(peer){
   try{headers['x-cf-service']=peer(route(target));}catch{return fail();}
  }
  const upstream=request({socketPath:socket(route(target)),path,method:req.method,headers,agent:false},reply=>{
   res.writeHead(reply.statusCode??502,reply.headers);
   reply.on('error',()=>res.destroy());
   reply.pipe(res);
  });
  upstream.setTimeout(15000,()=>upstream.destroy());
  upstream.on('error',()=>fail());
  res.on('close',()=>upstream.destroy());
  req.on('error',()=>upstream.destroy());
  req.pipe(upstream);
 });
}
