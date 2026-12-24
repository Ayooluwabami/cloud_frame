import {writeFileSync} from 'node:fs';
import {projectInput,instanceInput,actionInput,deleteInput} from '../packages/contracts/schemas.js';
const str={type:'string'}, uuid={type:'string',format:'uuid'};
const obj=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const ref=(name:string)=>({'$ref':`#/components/schemas/${name}`});
const schemas={
 ProjectInput:projectInput,InstanceInput:instanceInput,ActionInput:actionInput,DeleteInput:deleteInput,
 ProjectCreated:obj({id:uuid,name:str}),
 Project:obj({id:uuid,name:str,cpuLimit:{type:'integer'},memoryLimitMiB:{type:'integer'},diskLimitMiB:{type:'integer'}}),
 Instance:obj({id:uuid,name:str,desiredState:{type:'string',enum:['running','stopped','deleted']},observedState:{type:'string',enum:['absent','running','stopped','unknown','deleted']},createdAt:{type:'string',format:'date-time'}}),
 Volume:obj({id:uuid,instanceId:{type:['string','null'],format:'uuid'},sizeMiB:{type:'integer'},state:{type:'string',enum:['attached','retained']}}),
 Accepted:obj({operationId:uuid,resourceId:uuid,state:{type:'string',enum:['queued','running','reconciling','succeeded','failed']},statusUrl:str}),
 Operation:obj({operationId:uuid,resourceId:uuid,action:{type:'string',enum:['create','start','stop','restart','delete']},state:{type:'string',enum:['queued','running','reconciling','succeeded','failed']},attempts:{type:'integer'},errorCode:{type:['string','null']},createdAt:{type:'string',format:'date-time'},completedAt:{type:['string','null'],format:'date-time'}}),
 Error:obj({code:str,message:str,correlationId:uuid}),
 Health:obj({status:{type:'string',enum:['ok']},mode:{type:'string',enum:['simulation']}}),
 Catalogue:obj({mode:{type:'string',enum:['simulation']},images:{type:'array',items:obj({id:str,name:str})},flavours:{type:'array',items:obj({id:str,cpu:{type:'integer'},memoryMiB:{type:'integer'},diskMiB:{type:'integer'}})}}),
};
const json=(schema:unknown)=>({'application/json':{schema}});
function operation(id:string,summary:string,response:unknown,status=200,input?:string){
 return {operationId:id,summary,parameters:input?[{name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',pattern:'^[A-Za-z0-9._:-]{8,128}$'}}]:[],...(input?{requestBody:{required:input!=='DeleteInput',content:json(ref(input))}}:{}),responses:{[status]:{description:status===202?'Accepted; replay returns the original operation with current state':'Success',content:json(response)},default:{description:'Structured error; see docs/design/API.md for status semantics',content:json(ref('Error'))}}};
}
const list=(name:string)=>obj({items:{type:'array',items:ref(name)}});
const param=(name:string)=>({name,in:'path',required:true,schema:uuid});
const paths={
 '/healthz':{get:{...operation('health','Database health',ref('Health')),security:[]}},
 '/v1/catalogue':{get:operation('catalogue','Simulation-only approved catalogue',ref('Catalogue'))},
 '/v1/projects':{get:operation('listProjects','List owned projects',list('Project')),post:operation('createProject','Create an owned project',ref('ProjectCreated'),201,'ProjectInput')},
 '/v1/projects/{projectId}/instances':{parameters:[param('projectId')],get:operation('listInstances','List owned instances including deletion tombstones',list('Instance')),post:operation('createInstance','Reserve capacity and queue a simulated instance',ref('Accepted'),202,'InstanceInput')},
 '/v1/projects/{projectId}/instances/{instanceId}':{parameters:[param('projectId'),param('instanceId')],get:operation('getInstance','Read observed and desired states',ref('Instance')),delete:operation('deleteInstance','Delete simulated instance; retain its volume',ref('Accepted'),202,'DeleteInput')},
 '/v1/projects/{projectId}/instances/{instanceId}/actions':{parameters:[param('projectId'),param('instanceId')],post:operation('instanceAction','Start, stop or restart',ref('Accepted'),202,'ActionInput')},
 '/v1/projects/{projectId}/volumes':{parameters:[param('projectId')],get:operation('listVolumes','List attached and retained simulated volumes',list('Volume'))},
 '/v1/operations/{operationId}':{parameters:[param('operationId')],get:operation('getOperation','Poll an owned durable operation',ref('Operation'))},
};
writeFileSync('packages/contracts/openapi.json',JSON.stringify({openapi:'3.1.0',info:{title:'Cloud Frame local foundation API',version:'0.1.0',description:'Local simulation only. No real VMs, invitations, production IAM or volume deletion. Fixture limits are not hardware measurements.'},servers:[{url:'http://127.0.0.1:4310'}],security:[{localBearer:[]}],paths,components:{securitySchemes:{localBearer:{type:'http',scheme:'bearer',description:'Generated development-only token in local .env; never suitable for invited beta.'}},schemas}},null,2)+'\n');
