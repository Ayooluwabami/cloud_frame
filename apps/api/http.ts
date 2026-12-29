import {lifecycleInput} from '../../packages/control-plane/orchestration.js';
import {type IncomingMessage,type ServerResponse} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
import {Ajv} from 'ajv';
import {ControlPlane,ApiError,type Actor} from '../../packages/control-plane/service.js';
import {learningInput,academyInput,dataInput,secretInput,applicationInput,libraryInput,launchInput,infrastructureInput,accountInput,memberInput,quotaInput,projectInput,instanceInput,actionInput,deleteInput,uuidPattern,OPERATOR,OTHER} from '../../packages/contracts/schemas.js';
import {status} from '../../packages/control-plane/status.js';
const ajv=new Ajv({allErrors:true});
const validators={lifecycle:ajv.compile(lifecycleInput),learning:ajv.compile(learningInput),academy:ajv.compile(academyInput),data:ajv.compile(dataInput),secret:ajv.compile(secretInput),application:ajv.compile(applicationInput),library:ajv.compile(libraryInput),launch:ajv.compile(launchInput),infrastructure:ajv.compile(infrastructureInput),account:ajv.compile(accountInput),member:ajv.compile(memberInput),quota:ajv.compile(quotaInput),project:ajv.compile(projectInput),instance:ajv.compile(instanceInput),action:ajv.compile(actionInput),delete:ajv.compile(deleteInput)};
export function validate(kind:keyof typeof validators,input:unknown):any {
 if(!validators[kind](input))throw new ApiError(422,'VALIDATION_FAILED',`Invalid ${kind} request. Check the API schema.`);return input;
}
export async function body(req:IncomingMessage){
 let size=0;const chunks:Buffer[]=[];
 for await(const chunk of req){size+=chunk.length;if(size>8192)throw new ApiError(413,'PAYLOAD_TOO_LARGE','Request limit is 8 KiB.');chunks.push(chunk);}
 if(!size)return {};
 if(!req.headers['content-type']?.startsWith('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Use application/json.');
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new ApiError(400,'INVALID_JSON','Request body is not valid JSON.');}
}
export function send(res:ServerResponse,status:number,value:unknown){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
export async function identify(service:ControlPlane,req:IncomingMessage,tokens:{operator:string;other:string}):Promise<Actor>{
 if(!req.headers.authorization?.startsWith('Bearer '))throw new ApiError(401,'UNAUTHENTICATED','Access key required.');
 const provided=req.headers.authorization?.replace(/^Bearer /,'')??'';
 for(const [token,id] of [[tokens.operator,OPERATOR],[tokens.other,OTHER]]){
  if(token && timingSafeEqual(createHash('sha256').update(provided).digest(),createHash('sha256').update(token).digest()))return {id:id!};
 }
 return service.identifyKey(provided);
}
export function id(value:string|undefined){if(!value||!uuidPattern.test(value))throw new ApiError(404,'NOT_FOUND','Resource not found.');return value;}

export interface Context {
 req: IncomingMessage
 res: ServerResponse
 path: string
 method: string | undefined
 actor: Actor
 key: string
 correlationId: string
 service: ControlPlane
}
