import {cleanupPreview} from '../../../packages/control-plane/cleanup.js';
import {id,send,type Context} from '../../api/http.js';
export async function handle({res,path,method,service,actor}:Context){
   const resources=path.match(/^[/]v1[/]projects[/]([^/]+)[/](usage|quota|cleanup-preview)$/);
   if(resources?.[2]==='cleanup-preview'&&method==='GET'){
    send(res,200,await cleanupPreview(service.db,actor,id(resources[1])));return;
   }
}
