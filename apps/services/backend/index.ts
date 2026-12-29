import {body,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
   if(path==='/v1/projects'){
    if(method==='GET'){send(res,200,{items:await service.projects(actor)});return;}
    if(method==='POST'){send(res,201,await service.createProject(actor,key,validate('project',await body(req)),correlationId));return;}
   }
}
