import {DataService} from '../../packages/control-plane/data.js';
import {body,id,validate,send,type Context} from '../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
 const dataService=new DataService(service.db);
   const dataRoute=path.match(/^[/]v1[/]projects[/]([^/]+)[/](data|secrets)(?:[/]([^/]+))?$/);
   if(dataRoute){
    const pid=id(dataRoute[1]),secret=dataRoute[2]==='secrets';
    if(method==='GET'&&dataRoute[3]){
     const target=id(dataRoute[3]);
     send(res,200,secret?await dataService.reveal(actor,pid,target,correlationId):await dataService.detail(actor,pid,target));return;
    }
    if(!dataRoute[3]&&method==='GET'&&!secret){send(res,200,await dataService.list(actor,pid));return;}
    if(!dataRoute[3]&&method==='POST'){
     const input=await body(req);
     send(res,200,secret?await dataService.secret(actor,pid,key,validate('secret',input),correlationId):
      await dataService.change(actor,pid,key,validate('data',input),correlationId));return;
    }
   }
}
