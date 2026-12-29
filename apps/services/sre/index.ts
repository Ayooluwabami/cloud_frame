import {ApiError} from '../../../packages/control-plane/service.js';
import {OPERATOR} from '../../../packages/contracts/schemas.js';
import {status} from '../../../packages/control-plane/status.js';
import {id,send,type Context} from '../../api/http.js';
export async function handle({res,path,method,service,actor}:Context){
   if(path==='/v1/status/departments'&&method==='GET'){
    if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Local operator access required.');
    const {collect}=await import('./departments.js');
    send(res,200,await collect());return;
   }
   if(path==='/v1/status'&&method==='GET'){
    if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Local operator access required.');
    send(res,200,await status(service.db));return;
   }
}
