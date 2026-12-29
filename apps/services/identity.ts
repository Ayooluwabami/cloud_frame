import {body,id,validate,send,type Context} from '../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
   if(path==='/v1/me'&&method==='GET'){send(res,200,await service.profile(actor));return;}
   if(path==='/v1/accounts'){
    if(method==='GET'){send(res,200,{items:await service.accounts(actor)});return;}
    if(method==='POST'){send(res,200,await service.manageAccount(actor,key,validate('account',await body(req)),correlationId));return;}
   }
   const members=path.match(/^[/]v1[/]projects[/]([^/]+)[/]members$/);
   if(members){
    const pid=id(members[1]);
    if(method==='GET'){send(res,200,{items:await service.members(actor,pid)});return;}
    if(method==='POST'){send(res,200,await service.membership(actor,pid,key,validate('member',await body(req)),correlationId));return;}
   }
}
