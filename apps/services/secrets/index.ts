import {DataService} from '../../../packages/control-plane/data.js';
import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
 const dataService=new DataService(service.db);
 const match=path.match(/^[/]v1[/]projects[/]([^/]+)[/]secrets(?:[/]([^/]+))?$/);
 if(!match)return;
 const pid=id(match[1]);
 if(match[2]&&method==='GET')send(res,200,await dataService.reveal(actor,pid,id(match[2]),correlationId));
 if(!match[2]&&method==='POST')send(res,200,await dataService.secret(actor,pid,key,validate('secret',await body(req)),correlationId));
}
