import {Ajv} from 'ajv';
import {OPERATOR,uuidPattern} from '../contracts/schemas.js';
import {transaction,type DB} from './database.js';
import {ApiError,audit,authorize,remember,replay,type Actor} from './service.js';
import {recordOffline,telemetry} from './hosts.js';

export const packetSchema={type:'object',additionalProperties:false,required:['kind','hostId','sample'],
 properties:{kind:{const:'cloud-frame.preview.v1'},hostId:{type:'string',pattern:uuidPattern.source},sample:telemetry}};
const valid=new Ajv().compile<{hostId:string;sample:{sampleId:string;observedUtc:string}}>(packetSchema);

export interface PreviewTransport {
 read():Promise<unknown>;
}
export async function receivePreview(db:DB,actor:Actor,id:string,key:string,source:PreviewTransport,trace:string){
 if(actor.id!==OPERATOR)throw new ApiError(403,'FORBIDDEN','Local operator required.');
 const packet=await source.read();
 if(!valid(packet)||packet.hostId!==id)
  throw new ApiError(422,'INVALID_PREVIEW','Expected a preview packet for this host.');
 return transaction(db,async c=>{
  await authorize(c,actor);
  if(!(await c.query('SELECT id FROM infrastructure_hosts WHERE id=$1',[id])).rowCount)
   throw new ApiError(404,'NOT_FOUND','Unknown host.');
  const scope='POST /v1/hosts/'+id+'/previews';
  const prior=await replay(c,actor,scope,key,packet);
  if(prior.existing)return prior.existing;
  const stored=await recordOffline(c,id,packet.sample);
  if(stored)await audit(c,actor,null,'host.preview.imported',id,trace);
  const receipt={hostId:id,sampleId:packet.sample.sampleId,observedUtc:packet.sample.observedUtc,
   source:'offline',stored,authenticatedHost:false,countsTowardLiveReadiness:false,schedulable:false};
  await remember(c,actor,scope,key,prior.hash,receipt);
  return receipt;
 });
}
