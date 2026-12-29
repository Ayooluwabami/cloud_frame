import {createServer} from 'node:https';
import type {TLSSocket} from 'node:tls';
import type {DB} from '../../packages/control-plane/database.js';
import {heartbeat} from '../../packages/control-plane/hosts.js';
import {uuidPattern} from '../../packages/contracts/schemas.js';

export function receiver(db:DB,tls:{ca:Buffer;cert:Buffer;key:Buffer}){
 return createServer({...tls,minVersion:'TLSv1.2',rejectUnauthorized:true,requestCert:true,requestTimeout:10000},async(req,res)=>{
  const finish=(status:number)=>{res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'application/json','Connection':'close'});res.end(JSON.stringify({accepted:status===200}));};
  try{
   const socket=req.socket as TLSSocket;
   const fingerprint=socket.getPeerCertificate().fingerprint256;
   if(!socket.authorized||!fingerprint)return finish(403);
   const id=req.url?.match(/^[/]agent[/]v1[/]hosts[/]([^/]+)[/]heartbeat$/)?.[1];
   if(req.method!=='POST'||!id||!uuidPattern.test(id))return finish(404);
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return finish(415);
   const chunks:Buffer[]=[];
   let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    if(size>2048)return finish(413);
    chunks.push(chunk);
   }
   let report:unknown;
   try{report=JSON.parse(Buffer.concat(chunks).toString());}catch{return finish(400);}
   finish(await heartbeat(db,id,fingerprint,report));
  }catch{finish(500);}
 });
}
