import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
 const match=path.match(/^[/]v1[/]projects[/]([^/]+)[/]library$/);
 if(!match)return;
 const pid=id(match[1]);
 if(method==='GET')send(res,200,{items:await service.library(actor,pid)});
 if(method==='POST')send(res,200,await service.saveLibrary(actor,pid,key,validate('library',await body(req)),correlationId));
}
