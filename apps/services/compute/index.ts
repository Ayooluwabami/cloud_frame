import {body,id,validate,send,type Context} from '../../api/http.js';
export async function handle({req,res,path,method,service,actor,key,correlationId}:Context){
   const launch=path.match(/^[/]v1[/]projects[/]([^/]+)[/]launch$/);
   if(launch&&method==='POST'){
    send(res,202,await service.launch(actor,id(launch[1]),key,validate('launch',await body(req)),correlationId));return;
   }
   const route=path.match(/^\/v1\/projects\/([^/]+)\/(instances|volumes)(?:\/([^/]+))?(?:\/(actions))?$/);
   if(route){
    const projectId=id(route[1]);const collection=route[2];const resourceId=route[3]?id(route[3]):undefined;
    if(collection==='instances'){
     if(!resourceId&&method==='GET'){send(res,200,{items:await service.instances(actor,projectId)});return;}
     if(!resourceId&&method==='POST'){send(res,202,await service.createInstance(actor,projectId,key,validate('instance',await body(req)),correlationId));return;}
     if(resourceId&&!route[4]&&method==='GET'){send(res,200,await service.instance(actor,projectId,resourceId));return;}
     if(resourceId&&!route[4]&&method==='DELETE'){validate('delete',await body(req));send(res,202,await service.action(actor,projectId,resourceId,key,'delete',correlationId));return;}
     if(resourceId&&route[4]&&method==='POST'){const input=validate('action',await body(req));send(res,202,await service.action(actor,projectId,resourceId,key,input.action,correlationId));return;}
    }
   }
}
