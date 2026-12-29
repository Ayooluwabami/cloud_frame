import {receivePreview} from '../../packages/control-plane/host-exchange.js';
import {cleanupPreview} from '../../packages/control-plane/cleanup.js';
import {readiness} from '../../packages/control-plane/readiness.js';
import {inventory,lifecycleInput,transition} from '../../packages/control-plane/orchestration.js';
import {hosts} from '../../packages/control-plane/hosts.js';
import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Ajv} from 'ajv';
import {ControlPlane,ApiError,type Actor} from '../../packages/control-plane/service.js';
import {DataService} from '../../packages/control-plane/data.js';
import {Academy} from '../../packages/control-plane/academy.js';
import {submitLearning,verifyCertificate} from '../../packages/control-plane/learning.js';
import {learningInput,academyInput,dataInput,secretInput,applicationInput,containerImages,libraryInput,launchInput,infrastructureInput,accountInput,memberInput,quotaInput,projectInput,instanceInput,actionInput,deleteInput,uuidPattern,OPERATOR,OTHER,images,flavour} from '../../packages/contracts/schemas.js';
import {status} from '../../packages/control-plane/status.js';
const ajv=new Ajv({allErrors:true});
const validators={lifecycle:ajv.compile(lifecycleInput),learning:ajv.compile(learningInput),academy:ajv.compile(academyInput),data:ajv.compile(dataInput),secret:ajv.compile(secretInput),application:ajv.compile(applicationInput),library:ajv.compile(libraryInput),launch:ajv.compile(launchInput),infrastructure:ajv.compile(infrastructureInput),account:ajv.compile(accountInput),member:ajv.compile(memberInput),quota:ajv.compile(quotaInput),project:ajv.compile(projectInput),instance:ajv.compile(instanceInput),action:ajv.compile(actionInput),delete:ajv.compile(deleteInput)};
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
async function identify(service:ControlPlane,req:IncomingMessage,tokens:{operator:string;other:string}):Promise<Actor>{
 if(!req.headers.authorization?.startsWith('Bearer '))throw new ApiError(401,'UNAUTHENTICATED','Access key required.');
 const provided=req.headers.authorization?.replace(/^Bearer /,'')??'';
 for(const [token,id] of [[tokens.operator,OPERATOR],[tokens.other,OTHER]]){
  if(token && timingSafeEqual(createHash('sha256').update(provided).digest(),createHash('sha256').update(token).digest()))return {id:id!};
 }
 return service.identifyKey(provided);
}
function id(value:string|undefined){if(!value||!uuidPattern.test(value))throw new ApiError(404,'NOT_FOUND','Resource not found.');return value;}
export function server(service:ControlPlane,tokens:{operator:string;other:string}){
 const academy=new Academy(service.db);
 const dataService=new DataService(service.db);
 return createServer(async(req,res)=>{
  const correlationId=randomUUID();res.setHeader('X-Correlation-ID',correlationId);
  try{
   const url=new URL(req.url??'/','http://localhost');const path=url.pathname;const method=req.method;
   // Reject cross-origin browser requests; token stays in browser memory, never cookies or URL.
   if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`)throw new ApiError(403,'FORBIDDEN','Cross-origin requests are not supported.');
   if(method==='GET' && ['/','/app.js','/readiness.js','/styles.css','/dashboard.js','/academy.js','/learning.js','/academy.css','/dashboard.css'].includes(path)){
    const file=path==='/'?'index.html':path.slice(1);const data=await readFile(new URL(`../console/${file}`,import.meta.url));
    res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':'text/css','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(data);return;
   }
   if(path==='/healthz'&&method==='GET'){await service.db.query('SELECT 1');send(res,200,{status:'ok',mode:'simulation'});return;}
   const actor=await identify(service,req,tokens);await service.assertActor(actor);const key=typeof req.headers['idempotency-key']==='string'?req.headers['idempotency-key']:'';
   if(path==='/v1/hosts'&&method==='GET'){
    if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Operator required.');
    send(res,200,{...await hosts(service.db),simulation:await inventory(service.db)});return;
   }
   const previews=path.match(/^[/]v1[/]hosts[/]([^/]+)[/]previews$/);
   if(previews&&method==='POST'){
    send(res,200,await receivePreview(service.db,actor,id(previews[1]),key,{read:()=>body(req)},correlationId));return;
   }
   const review=path.match(/^[/]v1[/]hosts[/]([^/]+)[/]readiness$/);
   if(review&&method==='GET'){
    send(res,200,await readiness(service.db,actor,id(review[1])));return;
   }
   const lifecycle=path.match(/^[/]v1[/]hosts[/]([^/]+)[/]lifecycle$/);
   if(lifecycle&&method==='POST'){
    send(res,200,await transition(service.db,actor,id(lifecycle[1]),key,validate('lifecycle',await body(req)),correlationId));return;
   }
   const certificate=path.match(/^[/]v1[/]academy[/]certificates[/]([^/]+)$/);
   if(certificate&&method==='GET'){
    send(res,200,await verifyCertificate(service.db,actor,id(certificate[1])));return;
   }
   if(path==='/v1/academy/learning'&&method==='POST'){
    send(res,200,await submitLearning(service.db,actor,key,validate('learning',await body(req))));return;
   }
   if(path==='/v1/academy'){
    if(method==='GET'){send(res,200,await academy.read(actor));return;}
    if(method==='POST'){send(res,200,await academy.change(actor,key,validate('academy',await body(req))));return;}
   }
   if(path==='/v1/me'&&method==='GET'){send(res,200,await service.profile(actor));return;}
   if(path==='/v1/accounts'){
    if(method==='GET'){send(res,200,{items:await service.accounts(actor)});return;}
    if(method==='POST'){send(res,200,await service.manageAccount(actor,key,validate('account',await body(req)),correlationId));return;}
   }
   const dataRoute=path.match(/^[/]v1[/]projects[/]([^/]+)[/](data|secrets)(?:[/]([^/]+))?$/);
   if(dataRoute){
    const pid=id(dataRoute[1]),secret=dataRoute[2]==='secrets';
    if(method==='GET'&&dataRoute[3]){
     const target=id(dataRoute[3]);
     send(res,200,secret?await dataService.reveal(actor,pid,target,correlationId):await dataService.detail(actor,pid,target));return;
    }
    if(!dataRoute[3]&&method==='GET'&&!secret){send(res,200,await dataService.list(actor,pid));return;}
    if(!dataRoute[3]&&method==='POST'){
     const input=await body(req);
     send(res,200,secret?await dataService.secret(actor,pid,key,validate('secret',input),correlationId):
      await dataService.change(actor,pid,key,validate('data',input),correlationId));return;
    }
   }
   const apps=path.match(/^[/]v1[/]projects[/]([^/]+)[/]applications(?:[/]([^/]+)[/]history)?$/);
   if(apps){
    const pid=id(apps[1]);
    if(method==='GET'){
     send(res,200,apps[2]?await service.applicationHistory(actor,pid,id(apps[2])):{items:await service.applications(actor,pid)});return;
    }
    if(method==='POST'&&!apps[2]){
     send(res,200,await service.application(actor,pid,key,validate('application',await body(req)),correlationId));return;
    }
   }
   const library=path.match(/^[/]v1[/]projects[/]([^/]+)[/](library|launch)$/);
   if(library){
    const pid=id(library[1]);
    if(library[2]==='library'){
     if(method==='GET'){send(res,200,{items:await service.library(actor,pid)});return;}
     if(method==='POST'){send(res,200,await service.saveLibrary(actor,pid,key,validate('library',await body(req)),correlationId));return;}
    }else if(method==='POST'){
     send(res,202,await service.launch(actor,pid,key,validate('launch',await body(req)),correlationId));return;
    }
   }
   const infra=path.match(/^[/]v1[/]projects[/]([^/]+)[/](networks|infrastructure)$/);
   if(infra?.[2]==='networks'&&method==='GET'){send(res,200,{items:await service.networks(actor,id(infra[1]))});return;}
   if(infra?.[2]==='infrastructure'&&method==='POST'){
    send(res,200,await service.infrastructure(actor,id(infra[1]),key,validate('infrastructure',await body(req)),correlationId));return;
   }
   const members=path.match(/^[/]v1[/]projects[/]([^/]+)[/]members$/);
   if(members){
    const pid=id(members[1]);
    if(method==='GET'){send(res,200,{items:await service.members(actor,pid)});return;}
    if(method==='POST'){send(res,200,await service.membership(actor,pid,key,validate('member',await body(req)),correlationId));return;}
   }
   if(path==='/v1/status'&&method==='GET'){
    if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Local operator access required.');
    send(res,200,await status(service.db));return;
   }
   if(path==='/v1/catalogue'&&method==='GET'){send(res,200,{mode:'simulation',images,containerImages,flavours:[flavour]});return;}
   if(path==='/v1/projects'){
    if(method==='GET'){send(res,200,{items:await service.projects(actor)});return;}
    if(method==='POST'){send(res,201,await service.createProject(actor,key,validate('project',await body(req)),correlationId));return;}
   }
   const resources=path.match(/^[/]v1[/]projects[/]([^/]+)[/](usage|quota|cleanup-preview)$/);
   if(resources?.[2]==='cleanup-preview'&&method==='GET'){
    send(res,200,await cleanupPreview(service.db,actor,id(resources[1])));return;
   }
   if(resources?.[2]==='usage'&&method==='GET'){
    send(res,200,await service.usage(actor,id(resources[1])));return;
   }
   if(resources?.[2]==='quota'&&method==='POST'){
    send(res,200,await service.quota(actor,id(resources[1]),key,validate('quota',await body(req)),correlationId));return;
   }
   const history=path.match(/^[/]v1[/]projects[/]([^/]+)[/](operations|audit)$/);
   if(history&&method==='GET'){
    const items=await service.history(actor,id(history[1]),history[2]==='audit'?'audit':'operations');
    send(res,200,{items});return;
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
