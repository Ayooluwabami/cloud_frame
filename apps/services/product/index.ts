import {containerImages,images,flavour} from '../../../packages/contracts/schemas.js';
import {send,type Context} from '../../api/http.js';
export async function handle({res,path,method}:Context){
   if(path==='/v1/catalogue'&&method==='GET'){send(res,200,{mode:'simulation',images,containerImages,flavours:[flavour]});return;}
}
