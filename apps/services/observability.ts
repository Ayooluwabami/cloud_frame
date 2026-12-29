import {id,send,type Context} from '../api/http.js';
export async function handle({res,path,method,service,actor}:Context){
   const history=path.match(/^[/]v1[/]projects[/]([^/]+)[/](operations|audit)$/);
   if(history&&method==='GET'){
    const items=await service.history(actor,id(history[1]),history[2]==='audit'?'audit':'operations');
    send(res,200,{items});return;
   }
   const op=path.match(/^\/v1\/operations\/([^/]+)$/);
   if(op&&method==='GET'){send(res,200,await service.operation(actor,id(op[1])));return;}
}
