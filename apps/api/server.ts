import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {ControlPlane,ApiError} from '../../packages/control-plane/service.js';
import {identify,send} from './http.js';
import {frontend} from '../services/frontend/index.js';
import {route} from '../services/routes.js';
const handlers={
 secrets:()=>import('../services/secrets/index.js'),
 memberships:()=>import('../services/memberships/index.js'),
 certificates:()=>import('../services/certificates/index.js'),
 audit:()=>import('../services/audit/index.js'),
 library:()=>import('../services/library/index.js'),
 platform:()=>import('../services/platform/index.js'),
 academy:()=>import('../services/academy/index.js'),
 identity:()=>import('../services/identity/index.js'),
 data:()=>import('../services/data/index.js'),
 containers:()=>import('../services/containers/index.js'),
 compute:()=>import('../services/compute/index.js'),
 networking:()=>import('../services/networking/index.js'),
 sre:()=>import('../services/sre/index.js'),
 product:()=>import('../services/product/index.js'),
 backend:()=>import('../services/backend/index.js'),
 recovery:()=>import('../services/recovery/index.js'),
 finops:()=>import('../services/finops/index.js'),
 observability:()=>import('../services/observability/index.js'),
 storage:()=>import('../services/storage/index.js'),
};
export function server(service:ControlPlane,tokens:{operator:string;other:string},only?:string){
 return createServer(async(req,res)=>{
  const correlationId=randomUUID();res.setHeader('X-Correlation-ID',correlationId);
  try{
   const url=new URL(req.url??'/','http://localhost');const path=url.pathname;const method=req.method;
   // Reject cross-origin browser requests; token stays in browser memory, never cookies or URL.
   if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`)throw new ApiError(403,'FORBIDDEN','Cross-origin requests are not supported.');

   const owner=route(path);
   if(only && owner!==only)throw new ApiError(404,'NOT_FOUND','Route not found.');
   if(owner==='frontend'){
    await frontend(path,method,res);
    if(res.writableEnded)return;
    throw new ApiError(404,'NOT_FOUND','Asset not found.');
   }
   if(path==='/healthz'&&method==='GET'){await service.db.query('SELECT 1');send(res,200,{status:'ok',mode:'simulation'});return;}
   const actor=await identify(service,req,tokens);await service.assertActor(actor);const key=typeof req.headers['idempotency-key']==='string'?req.headers['idempotency-key']:'';

   const {handle}=await handlers[owner]();
   await handle({req,res,path,method,service,actor,key,correlationId});
   if(res.writableEnded)return;
   throw new ApiError(404,'NOT_FOUND','Route not found.');
  }catch(e){const error=e instanceof ApiError?e:new ApiError(500,'INTERNAL_ERROR','Request failed. Check the local service.');
   if(error.status===500)console.error(JSON.stringify({event:'request.failed',correlationId}));
   send(res,error.status,{code:error.code,message:error.message,correlationId});
  }
 });
}
