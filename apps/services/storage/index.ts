import {id,send,type Context} from '../../api/http.js';
export async function handle({res,path,method,service,actor}:Context){
   const route=path.match(/^\/v1\/projects\/([^/]+)\/(instances|volumes)(?:\/([^/]+))?(?:\/(actions))?$/);
   if(route){
    const projectId=id(route[1]);const collection=route[2];const resourceId=route[3]?id(route[3]):undefined;
    if(collection==='volumes'&&!resourceId&&method==='GET'){send(res,200,{items:await service.volumes(actor,projectId)});return;}
   }
}
