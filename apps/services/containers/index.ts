import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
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
}
