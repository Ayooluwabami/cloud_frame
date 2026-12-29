import {DataService} from '../../../packages/control-plane/data.js';
import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
 const dataService=new DataService(service.db);
 const match=path.match(/^[/]v1[/]projects[/]([^/]+)[/]data(?:[/]([^/]+))?$/);
 if(!match)return;
 const pid=id(match[1]);
 if(method==='GET')send(res,200,match[2]?await dataService.detail(actor,pid,id(match[2])):await dataService.list(actor,pid));
 if(!match[2]&&method==='POST')send(res,200,await dataService.change(actor,pid,key,validate('data',await body(req)),correlationId));
}
