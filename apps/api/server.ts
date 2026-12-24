import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Ajv} from 'ajv';
import {ControlPlane,ApiError,type Actor} from '../../packages/control-plane/service.js';
import {projectInput,instanceInput,actionInput,deleteInput,uuidPattern,OPERATOR,OTHER,flavour} from '../../packages/contracts/schemas.js';
const ajv=new Ajv({allErrors:true});
const validators={project:ajv.compile(projectInput),instance:ajv.compile(instanceInput),action:ajv.compile(actionInput),delete:ajv.compile(deleteInput)};
function validate(kind:keyof typeof validators,input:unknown):any {
 if(!validators[kind](input))throw new ApiError(422,'VALIDATION_FAILED',`Invalid ${kind} request. Check the API schema.`);return input;
}
async function body(req:IncomingMessage){
 let size=0;const chunks:Buffer[]=[];
 for await(const chunk of req){size+=chunk.length;if(size>8192)throw new ApiError(413,'PAYLOAD_TOO_LARGE','Request limit is 8 KiB.');chunks.push(chunk);}
 if(!size)return {};
 if(!req.headers['content-type']?.startsWith('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Use application/json.');
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new ApiError(400,'INVALID_JSON','Request body is not valid JSON.');}
}
function send(res:ServerResponse,status:number,value:unknown){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
function identify(req:IncomingMessage,tokens:{operator:string;other:string}):Actor{
 const provided=req.headers.authorization?.replace(/^Bearer /,'')??'';
 for(const [token,id] of [[tokens.operator,OPERATOR],[tokens.other,OTHER]]){
  if(token && timingSafeEqual(createHash('sha256').update(provided).digest(),createHash('sha256').update(token).digest()))return {id:id!};
 }
 throw new ApiError(401,'UNAUTHENTICATED','Use a local development access token.');
}
function id(value:string|undefined){if(!value||!uuidPattern.test(value))throw new ApiError(404,'NOT_FOUND','Resource not found.');return value;}
export function server(service:ControlPlane,tokens:{operator:string;other:string}){
 return createServer(async(req,res)=>{
  const correlationId=randomUUID();res.setHeader('X-Correlation-ID',correlationId);
  try{
   const url=new URL(req.url??'/','http://localhost');const path=url.pathname;const method=req.method;
   // Reject cross-origin browser requests; token stays in browser memory, never cookies or URL.
   if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`)throw new ApiError(403,'FORBIDDEN','Cross-origin requests are not supported.');
   if(method==='GET' && ['/','/app.js','/styles.css'].includes(path)){
    const file=path==='/'?'index.html':path.slice(1);const data=await readFile(new URL(`../console/${file}`,import.meta.url));
    res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':'text/css','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(data);return;
   }
   if(path==='/healthz'&&method==='GET'){await service.db.query('SELECT 1');send(res,200,{status:'ok',mode:'simulation'});return;}
   const actor=identify(req,tokens);await service.assertActor(actor);const key=typeof req.headers['idempotency-key']==='string'?req.headers['idempotency-key']:'';
   if(path==='/v1/catalogue'&&method==='GET'){send(res,200,{mode:'simulation',images:[{id:'sim-linux',name:'Simulated Linux'}],flavours:[flavour]});return;}
   if(path==='/v1/projects'){
    if(method==='GET'){send(res,200,{items:await service.projects(actor)});return;}
    if(method==='POST'){send(res,201,await service.createProject(actor,key,validate('project',await body(req)),correlationId));return;}
   }
   const op=path.match(/^\/v1\/operations\/([^/]+)$/);
   if(op&&method==='GET'){send(res,200,await service.operation(actor,id(op[1])));return;}
   const route=path.match(/^\/v1\/projects\/([^/]+)\/(instances|volumes)(?:\/([^/]+))?(?:\/(actions))?$/);
   if(route){
    const projectId=id(route[1]);const collection=route[2];const resourceId=route[3]?id(route[3]):undefined;
    if(collection==='volumes'&&!resourceId&&method==='GET'){send(res,200,{items:await service.volumes(actor,projectId)});return;}
    if(collection==='instances'){
     if(!resourceId&&method==='GET'){send(res,200,{items:await service.instances(actor,projectId)});return;}
     if(!resourceId&&method==='POST'){send(res,202,await service.createInstance(actor,projectId,key,validate('instance',await body(req)),correlationId));return;}
     if(resourceId&&!route[4]&&method==='GET'){send(res,200,await service.instance(actor,projectId,resourceId));return;}
     if(resourceId&&!route[4]&&method==='DELETE'){validate('delete',await body(req));send(res,202,await service.action(actor,projectId,resourceId,key,'delete',correlationId));return;}
     if(resourceId&&route[4]&&method==='POST'){const input=validate('action',await body(req));send(res,202,await service.action(actor,projectId,resourceId,key,input.action,correlationId));return;}
    }
   }
   throw new ApiError(404,'NOT_FOUND','Route not found.');
  }catch(e){const error=e instanceof ApiError?e:new ApiError(500,'INTERNAL_ERROR','Request failed. Check the local service.');
   if(error.status===500)console.error(JSON.stringify({event:'request.failed',correlationId}));
   send(res,error.status,{code:error.code,message:error.message,correlationId});
  }
 });
}
