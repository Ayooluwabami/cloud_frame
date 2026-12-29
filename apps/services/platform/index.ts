import {receivePreview} from '../../../packages/control-plane/host-exchange.js';
import {readiness} from '../../../packages/control-plane/readiness.js';
import {inventory,transition} from '../../../packages/control-plane/orchestration.js';
import {hosts} from '../../../packages/control-plane/hosts.js';
import {ApiError} from '../../../packages/control-plane/service.js';
import {OPERATOR} from '../../../packages/contracts/schemas.js';
import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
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
}
