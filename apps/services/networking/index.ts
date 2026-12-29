import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
   const infra=path.match(/^[/]v1[/]projects[/]([^/]+)[/](networks|infrastructure)$/);
   if(infra?.[2]==='networks'&&method==='GET'){send(res,200,{items:await service.networks(actor,id(infra[1]))});return;}
   if(infra?.[2]==='infrastructure'&&method==='POST'){
    send(res,200,await service.infrastructure(actor,id(infra[1]),key,validate('infrastructure',await body(req)),correlationId));return;
   }
}
