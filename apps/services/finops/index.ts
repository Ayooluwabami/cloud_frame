import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
   const resources=path.match(/^[/]v1[/]projects[/]([^/]+)[/](usage|quota|cleanup-preview)$/);
   if(resources?.[2]==='usage'&&method==='GET'){
    send(res,200,await service.usage(actor,id(resources[1])));return;
   }
   if(resources?.[2]==='quota'&&method==='POST'){
    send(res,200,await service.quota(actor,id(resources[1]),key,validate('quota',await body(req)),correlationId));return;
   }
}
