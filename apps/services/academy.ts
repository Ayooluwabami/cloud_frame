import {Academy} from '../../packages/control-plane/academy.js';
import {submitLearning,verifyCertificate} from '../../packages/control-plane/learning.js';
import {body,id,validate,send,type Context} from '../api/http.js';
export async function handle({req,res,path,method,service,actor,key}:Context){
 const academy=new Academy(service.db);
   const certificate=path.match(/^[/]v1[/]academy[/]certificates[/]([^/]+)$/);
   if(certificate&&method==='GET'){
    send(res,200,await verifyCertificate(service.db,actor,id(certificate[1])));return;
   }
   if(path==='/v1/academy/learning'&&method==='POST'){
    send(res,200,await submitLearning(service.db,actor,key,validate('learning',await body(req))));return;
   }
   if(path==='/v1/academy'){
    if(method==='GET'){send(res,200,await academy.read(actor));return;}
    if(method==='POST'){send(res,200,await academy.change(actor,key,validate('academy',await body(req))));return;}
   }
}
