import {verifyCertificate} from '../../../packages/control-plane/learning.js';
import {id,send,type Context} from '../../api/http.js';
export async function handle({res,path,method,service,actor}:Context){
   const certificate=path.match(/^[/]v1[/]academy[/]certificates[/]([^/]+)$/);
   if(certificate&&method==='GET'){
    send(res,200,await verifyCertificate(service.db,actor,id(certificate[1])));return;
   }
}
