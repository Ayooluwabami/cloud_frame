import {id,send,type Context} from '../../api/http.js';
export async function handle({res,path,method,service,actor}:Context){
   const history=path.match(/^[/]v1[/]projects[/]([^/]+)[/]audit$/);
   if(history&&method==='GET'){
    const items=await service.history(actor,id(history[1]),'audit');
    send(res,200,{items});return;
   }
}
