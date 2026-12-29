import {Academy} from '../../../packages/control-plane/academy.js';
import {submitLearning} from '../../../packages/control-plane/learning.js';
import {body,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key}:Context){
 const academy=new Academy(service.db);
   if(path==='/v1/academy/learning'&&method==='POST'){
    send(res,200,await submitLearning(service.db,actor,key,validate('learning',await body(req))));return;
   }
   if(path==='/v1/academy'){
    if(method==='GET'){send(res,200,await academy.read(actor));return;}
    if(method==='POST'){send(res,200,await academy.change(actor,key,validate('academy',await body(req))));return;}
   }
}
