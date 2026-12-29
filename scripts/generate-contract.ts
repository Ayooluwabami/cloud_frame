import {packetSchema} from '../packages/control-plane/host-exchange.js';
import {lifecycleInput} from '../packages/control-plane/orchestration.js';
import {baseline,telemetry} from '../packages/control-plane/hosts.js';
import {writeFileSync} from 'node:fs';
import {learningInput,academyInput,dataInput,secretInput,applicationInput,containerImages,libraryInput,launchInput,infrastructureInput,accountInput,memberInput,quotaInput,projectInput,instanceInput,actionInput,deleteInput} from '../packages/contracts/schemas.js';
const str={type:'string'}, uuid={type:'string',format:'uuid'};
const obj=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const ref=(name:string)=>({'$ref':`#/components/schemas/${name}`});
const integer={type:'integer'};
const usageFields={...quotaInput.properties,cpu:integer,memoryMiB:integer,diskMiB:integer};
const role={type:'string',enum:['owner','editor','viewer']};
const variables={type:'array',items:str},timestamp={type:'string',format:'date-time'};
const dictionary={type:'object',additionalProperties:str};
const arrayOf=(items:unknown)=>({type:'array',items});
const questions=arrayOf(obj({prompt:str,choices:arrayOf(str)}));
const learning=obj({path:str,paths:arrayOf(obj({id:str,title:str,courses:arrayOf(str)})),
 courses:arrayOf(obj({id:str,title:str,badge:str,labs:arrayOf(str),quiz:questions,assessment:questions})),
 scores:arrayOf(obj({course:str,kind:str,best:integer,attempts:integer,passed:{type:'boolean'}})),
 certificates:arrayOf(obj({id:uuid,course:str,recipient:str,issuedAt:timestamp}))});
const resourcesReserved=obj({cpu:integer,memoryMiB:integer,diskMiB:integer});
const outcome={type:'string',enum:['pending','passed','expired','invalid','failed','renew']};
const pollInterval={intervalResult:{enum:['unverified','automatic','interrupted','no_sync']},intervalStartUtc:{anyOf:[timestamp,{type:'null'}]}};
const schemas={
 PreviewPacket:packetSchema,PreviewReceipt:obj({hostId:uuid,sampleId:uuid,observedUtc:timestamp,
  source:{const:'offline'},stored:{type:'boolean'},authenticatedHost:{const:false},countsTowardLiveReadiness:{const:false},schedulable:{const:false}}),
 WindowsTime:obj({...pollInterval,polling:{enum:['unknown','fixed','adaptive']},state:{enum:['unknown','invalid','expired','unhealthy','recovering','repeated-sync']},observedUtc:{anyOf:[timestamp,{type:'null'}]},lastSyncUtc:{anyOf:[timestamp,{type:'null'}]},error:{type:['integer','null']},successfulSyncs:integer}),
 HostReadiness:obj({offlineMemory:{anyOf:[{type:'null'},obj({priorBootMiB:{type:['integer','null']},changeMiB:{type:['integer','null']},observedUtc:timestamp,minimumMiB:integer,requiredSeconds:integer,
  availableMiB:integer,gapMiB:integer,lowestMiB:integer,seconds:integer,observations:integer,sustained:{type:'boolean'},countsTowardLiveReadiness:{const:false}})]},p256:obj({request:{enum:['pending','invalid','verified']},certificateSigningAuthorized:{const:false},candidate:str,tlsContext:{type:'boolean'},signatureVerified:{type:'boolean'},
  macPrimitivesVerified:{type:'boolean'},windowsClientAuth:{const:'unverified'},handshakeTested:{const:false},
  activeProfile:{const:'ECDSA-P256-SHA256'},csrAuthorized:{const:false},windows:obj({observedUtc:{anyOf:[timestamp,{type:'null'}]},
  tpmParameters:{type:'boolean'},providerAdvertised:{type:'boolean'},agentReviewed:{type:'boolean'},agentCheck:{anyOf:[{type:'null'},obj({verifiedUtc:timestamp,syntax:{type:'boolean'},preview:{type:'boolean'},
  backup:{type:'boolean'},passed:integer,verified:{type:'boolean'}})]},agentBuild:{enum:['unknown','matched','different']}})}),states:obj({registered:{const:true},clockVerified:{type:'boolean'},comparisonFresh:{type:'boolean'},
   sshReady:{const:false},certificateReady:{const:false},paired:{type:'boolean'},online:{type:'boolean'},schedulable:{const:false}}),memoryTrial:obj({minimumMiB:integer,requiredSeconds:integer,seconds:integer,observations:integer,
   lowestMiB:{type:['integer','null']},state:{enum:['pending','expired','below','collecting','met']}}),id:uuid,label:str,asOf:timestamp,schedulable:{const:false},livePairingAuthorized:{const:false},
  windowsTime:ref('WindowsTime'),checks:obj({checkedUtc:{anyOf:[timestamp,{type:'null'}]},clock:outcome,ssh:outcome,client:outcome,server:outcome}),
  samples:arrayOf(obj({...pollInterval,observedUtc:timestamp,lastSyncUtc:{anyOf:[timestamp,{type:'null'}]},error:integer,leap:integer,stratum:integer,polling:str,valid:{type:'boolean'}})),
  events:arrayOf(obj({kind:str,at:timestamp}))}),
 LifecycleInput:lifecycleInput,Lifecycle:obj({id:uuid,mode:str}),
 Hosts:obj({items:arrayOf(ref('Host')),simulation:obj({id:uuid,mode:str,accepting:{type:'boolean'},labs:integer,workloads:integer,tinySlots:integer,
  previews:arrayOf(obj({provider:str,workload:str,isolation:str,network:str,ttlMinutes:{type:['integer','null']},requirements:arrayOf(str)})),providers:arrayOf(obj({id:str,execution:{type:'boolean'},workloads:arrayOf(str)}))})}),
 Host:obj({id:uuid,label:str,windowsTime:ref('WindowsTime'),mode:str,alerts:arrayOf(str),forecastMiB:{type:['integer','null']},history:arrayOf(obj({source:str,sample:telemetry})),assessment:baseline,sample:{anyOf:[telemetry,{type:'null'}]},lastSeen:{anyOf:[timestamp,{type:'null'}]},connection:{enum:['unpaired','waiting','online','stale']},schedulable:{const:false}}),
 CertificateRecord:obj({id:uuid,recipient:str,course:str,issuedAt:timestamp}),
 LearningInput:learningInput,LearningResult:obj({notice:str,feedback:arrayOf(str)}),
 AcademyInput:academyInput,AcademyResult:obj({notice:str}),
 Academy:obj({learning,labs:{type:'array',items:obj({id:str,course:str,title:str,lesson:str,goal:str,actions:dictionary})},
  progress:{type:'array',items:obj({lab:str,completedAt:timestamp})},
  session:{anyOf:[{type:'null'},obj({id:uuid,lab:str,runtime:str,state:dictionary,expiresAt:timestamp,serverTime:timestamp})]}}),
 DataInput:dataInput,SecretInput:secretInput,SecretValue:obj({value:str}),SecretResult:obj({id:uuid}),
 DataResult:obj({id:uuid,backupId:{type:['string','null'],format:'uuid'}}),
 Stores:obj({stores:{type:'array',items:obj({id:uuid,name:str,kind:str,active:{type:'boolean'},schedule:str,nextRun:{type:['string','null'],format:'date-time'},overdue:{type:'boolean'},lastBackup:{type:['string','null'],format:'date-time'},lastAutomatic:{type:['string','null'],format:'date-time'},entries:integer})},
  secrets:{type:'array',items:obj({id:uuid,name:str,version:integer,updatedAt:timestamp})}}),
 StoreDetail:obj({entries:{type:'array',items:obj({key:str,value:str})},backups:{type:'array',items:obj({id:uuid,scheduled:{type:'boolean'},createdAt:timestamp})}}),
 ApplicationInput:applicationInput,
 ApplicationResult:obj({id:uuid,state:{type:'string',enum:['running','stopped','deleted']},revision:integer}),
 Application:obj({id:uuid,name:str,state:{type:'string',enum:['running','stopped']},revision:integer,image:str,containerId:uuid,variables}),
 ApplicationHistory:obj({deployments:{type:'array',items:obj({revision:integer,image:str,createdAt:timestamp,variables})},
  logs:{type:'array',items:obj({revision:integer,containerId:uuid,message:str,createdAt:timestamp})}}),
 Profile:obj({id:uuid,name:str,operator:{type:'boolean'}}),
 AccountInput:accountInput,MemberInput:memberInput,
 Account:obj({username:str,active:{type:'boolean'}}),
 AccountResult:obj({username:str,active:{type:'boolean'},accessKey:{type:['string','null']}}),
 Member:obj({username:str,role:{type:'string',enum:['viewer','editor']}}),
 Quota:quotaInput,
 CleanupPreview:obj({projectId:uuid,asOf:timestamp,previewOnly:{const:true},current:resourcesReserved,released:resourcesReserved,remaining:resourcesReserved,
  workloads:arrayOf(obj({id:uuid,name:str,kind:str,state:str,recommendation:{enum:['review','stop','keep']}})),
  volumes:arrayOf(obj({id:uuid,name:{type:['string','null']},sizeMiB:integer,state:str,boot:{type:'boolean'}})),
  retained:obj({stores:integer,schedules:integer,backups:integer,networks:integer,leases:integer,recipes:integer,secrets:integer})}),
 Usage:obj({role,capacity:obj({flavourId:str,quotaSlots:integer,availableSlots:integer,constraint:{enum:['none','paused','shared','quota']}}),current:obj(usageFields),canEdit:{type:'boolean'},history:{type:'array',items:obj({...usageFields,reason:str,recordedAt:{type:'string',format:'date-time'}})}}),
 DepartmentStatus:obj({mode:{const:'simulation'},observedAt:timestamp,items:arrayOf(obj({id:str,title:str,services:arrayOf(obj({
  name:str,state:{enum:['ready','degraded','unreachable']},advice:str,metrics:{anyOf:[{type:'null'},obj({
   requests:integer,failures:integer,samples:integer,p95Ms:{type:['number','null']},p99Ms:{type:['number','null']},rssMiB:integer,uptime:integer
  })]}
 }))}))}),
 SimulationStatus:obj({attention:arrayOf(obj({operationId:uuid,projectId:uuid,resourceId:uuid,
  action:str,state:str,attempts:integer,ageSeconds:integer,reason:{enum:['exhausted','delayed','retry_due','retry_wait']},
  desired:str,observed:str,cpu:{type:['integer','null']},memoryMiB:{type:['integer','null']}})),backups:obj({stores:integer,scheduled:integer,overdue:integer,withoutCopy:integer}),mode:{const:'simulation'},poll_seconds:{type:['integer','null']},
  queued:integer,oldest_queue_seconds:integer,running:integer,reconciling:integer,exhausted:integer,
  available:{anyOf:[{type:'null'},obj({enabled:{type:'boolean'},cpu:integer,memoryMiB:integer,diskMiB:integer})]},
  alerts:{type:'array',items:str}}),
 ProjectInput:projectInput,InstanceInput:instanceInput,ActionInput:actionInput,DeleteInput:deleteInput,
 ProjectCreated:obj({id:uuid,name:str}),
 Project:obj({role,id:uuid,name:str,cpuLimit:{type:'integer'},memoryLimitMiB:{type:'integer'},diskLimitMiB:{type:'integer'}}),
 LibraryInput:libraryInput,LaunchInput:launchInput,LibraryResult:obj({id:uuid}),
 LibraryItem:obj({id:uuid,name:str,kind:{type:'string',enum:['image','template','snapshot']},imageId:str,
  sourceId:{type:['string','null'],format:'uuid'},createdAt:{type:'string',format:'date-time'},
  disks:{type:'array',items:obj({name:str,sizeMiB:integer})}}),
 Instance:obj({id:uuid,imageId:str,launchSource:{type:['string','null']},name:str,desiredState:{type:'string',enum:['running','stopped','deleted']},observedState:{type:'string',enum:['absent','running','stopped','unknown','deleted']},createdAt:{type:'string',format:'date-time'}}),
 InfrastructureInput:infrastructureInput,
 InfrastructureResult:obj({id:uuid,address:{type:['string','null']}}),
 Network:obj({id:uuid,name:str,subnet:str,leases:{type:'array',items:obj({instanceId:uuid,address:str})}}),
 Volume:obj({id:uuid,name:str,boot:{type:'boolean'},instanceId:{type:['string','null'],format:'uuid'},sizeMiB:{type:'integer'},state:{type:'string',enum:['attached','retained']}}),
 Accepted:obj({operationId:uuid,resourceId:uuid,state:{type:'string',enum:['queued','running','reconciling','succeeded','failed']},statusUrl:str}),
 AuditEvent:obj({eventId:str,actorId:{type:['string','null'],format:'uuid'},action:str,targetId:uuid,correlationId:str,createdAt:{type:'string',format:'date-time'}}),
 Operation:obj({operationId:uuid,resourceId:uuid,action:{type:'string',enum:['create','start','stop','restart','delete']},state:{type:'string',enum:['queued','running','reconciling','succeeded','failed']},attempts:{type:'integer'},errorCode:{type:['string','null']},createdAt:{type:'string',format:'date-time'},completedAt:{type:['string','null'],format:'date-time'}}),
 Error:obj({code:str,message:str,correlationId:uuid}),
 Health:obj({status:{type:'string',enum:['ok']},mode:{type:'string',enum:['simulation']}}),
 Catalogue:obj({containerImages:{type:'array',items:{type:'string',enum:containerImages}},mode:{type:'string',enum:['simulation']},images:{type:'array',items:obj({id:str,name:str})},flavours:{type:'array',items:obj({id:str,cpu:{type:'integer'},memoryMiB:{type:'integer'},diskMiB:{type:'integer'}})}}),
};
const json=(schema:unknown)=>({'application/json':{schema}});
function operation(id:string,summary:string,response:unknown,status=200,input?:string){
 return {operationId:id,summary,parameters:input?[{name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',pattern:'^[A-Za-z0-9._:-]{8,128}$'}}]:[],...(input?{requestBody:{required:input!=='DeleteInput',content:json(ref(input))}}:{}),responses:{[status]:{description:status===202?'Accepted; replay returns the original operation with current state':'Success',content:json(response)},default:{description:'Structured error; see docs/design/API.md for status semantics',content:json(ref('Error'))}}};
}
const list=(name:string)=>obj({items:{type:'array',items:ref(name)}});
const param=(name:string)=>({name,in:'path',required:true,schema:uuid});
const paths={
 '/v1/hosts':{get:operation('listHosts','Infrastructure hosts and latest measurements (operator)',ref('Hosts'))},
 '/v1/hosts/{hostId}/previews':{parameters:[param('hostId')],post:operation('importHostPreview','Import offline evidence only (operator)',ref('PreviewReceipt'),200,'PreviewPacket')},
 '/v1/hosts/{hostId}/readiness':{parameters:[param('hostId')],get:operation('hostReadiness','Review clock history and pairing checks (operator)',ref('HostReadiness'))},
 '/v1/hosts/{hostId}/lifecycle':{parameters:[param('hostId')],post:operation('hostLifecycle','Change admission mode (operator)',ref('Lifecycle'),200,'LifecycleInput')},
 '/v1/academy/certificates/{certificateId}':{parameters:[param('certificateId')],get:operation('verifyCertificate','Look up an issued course certificate by exact ID',ref('CertificateRecord'))},
 '/v1/academy/learning':{post:operation('submitLearning','Choose a path or submit a graded attempt',ref('LearningResult'),200,'LearningInput')},
 '/v1/academy':{get:operation('academy','Personal courses, progress and current practice session',ref('Academy')),post:operation('academyAction','Operate a private simulated sandbox',ref('AcademyResult'),200,'AcademyInput')},
 '/v1/projects/{projectId}/data':{parameters:[param('projectId')],get:operation('stores','Project stores and authorized secret metadata',ref('Stores')),post:operation('manageStore','Manage data, schedules and restoration',ref('DataResult'),200,'DataInput')},
 '/v1/projects/{projectId}/data/{storeId}':{parameters:[param('projectId'),param('storeId')],get:operation('storeDetail','Entries and recent recovery points',ref('StoreDetail'))},
 '/v1/projects/{projectId}/secrets':{parameters:[param('projectId')],post:operation('manageSecret','Owner creates, rotates or deletes a secret',ref('SecretResult'),200,'SecretInput')},
 '/v1/projects/{projectId}/secrets/{secretId}':{parameters:[param('projectId'),param('secretId')],get:operation('revealSecret','Audited owner-only reveal',ref('SecretValue'))},
 '/v1/projects/{projectId}/applications':{parameters:[param('projectId')],get:operation('applications','List simulated containers',list('Application')),post:operation('application','Deploy or manage a simulated application',ref('ApplicationResult'),200,'ApplicationInput')},
 '/v1/projects/{projectId}/applications/{appId}/history':{parameters:[param('projectId'),param('appId')],get:operation('applicationHistory','Recent revisions and simulated logs',ref('ApplicationHistory'))},
 '/v1/projects/{projectId}/library':{parameters:[param('projectId')],get:operation('library','List project templates, images and snapshots',list('LibraryItem')),post:operation('saveLibrary','Save or remove a simulated configuration',ref('LibraryResult'),200,'LibraryInput')},
 '/v1/projects/{projectId}/launch':{parameters:[param('projectId')],post:operation('launch','Launch a saved configuration or clone a stopped instance',ref('Accepted'),202,'LaunchInput')},
 '/v1/projects/{projectId}/networks':{parameters:[param('projectId')],get:operation('networks','Virtual networks and simulated IP leases',list('Network'))},
 '/v1/projects/{projectId}/infrastructure':{parameters:[param('projectId')],post:operation('infrastructure','Manage simulated networks and disks',ref('InfrastructureResult'),200,'InfrastructureInput')},
 '/v1/me':{get:operation('profile','Current account',ref('Profile'))},
 '/v1/accounts':{get:operation('accounts','Operator managed accounts',list('Account')),post:operation('manageAccount','Create, rotate or disable a local key',ref('AccountResult'),200,'AccountInput')},
 '/v1/projects/{projectId}/members':{parameters:[param('projectId')],get:operation('members','Owner lists collaborators',list('Member')),post:operation('membership','Owner assigns or removes a role',ref('MemberInput'),200,'MemberInput')},
 '/v1/projects/{projectId}/cleanup-preview':{parameters:[param('projectId')],get:operation('cleanupPreview','Preview stopping settled compute and retaining project data (owner)',ref('CleanupPreview'))},
 '/v1/projects/{projectId}/usage':{parameters:[param('projectId')],get:operation('usage','Reservations and 20 most recent samples',ref('Usage'))},
 '/v1/projects/{projectId}/quota':{parameters:[param('projectId')],post:operation('quota','Replace owned project limits as local operator',ref('Quota'),200,'Quota')},
 '/v1/projects/{projectId}/operations':{parameters:[param('projectId')],get:operation('operationHistory','Accessible project operations, newest first',list('Operation'))},
 '/v1/projects/{projectId}/audit':{parameters:[param('projectId')],get:operation('auditLog','Accessible project audit events, newest first',list('AuditEvent'))},
 '/v1/status/departments':{get:operation('departmentStatus','Local operator only · service readiness, performance and capacity review',ref('DepartmentStatus'))},
 '/v1/status':{get:operation('simulationStatus','Local operator only · all projects',ref('SimulationStatus'))},
 '/healthz':{get:{...operation('health','Database health',ref('Health')),security:[]}},
 '/v1/catalogue':{get:operation('catalogue','Simulation-only approved catalogue',ref('Catalogue'))},
 '/v1/projects':{get:operation('listProjects','List accessible projects',list('Project')),post:operation('createProject','Create an owned project',ref('ProjectCreated'),201,'ProjectInput')},
 '/v1/projects/{projectId}/instances':{parameters:[param('projectId')],get:operation('listInstances','List accessible instances including deletion tombstones',list('Instance')),post:operation('createInstance','Reserve capacity and queue a simulated instance',ref('Accepted'),202,'InstanceInput')},
 '/v1/projects/{projectId}/instances/{instanceId}':{parameters:[param('projectId'),param('instanceId')],get:operation('getInstance','Read observed and desired states',ref('Instance')),delete:operation('deleteInstance','Delete simulated instance; retain its volume',ref('Accepted'),202,'DeleteInput')},
 '/v1/projects/{projectId}/instances/{instanceId}/actions':{parameters:[param('projectId'),param('instanceId')],post:operation('instanceAction','Start, stop or restart',ref('Accepted'),202,'ActionInput')},
 '/v1/projects/{projectId}/volumes':{parameters:[param('projectId')],get:operation('listVolumes','List attached and retained simulated volumes',list('Volume'))},
 '/v1/operations/{operationId}':{parameters:[param('operationId')],get:operation('getOperation','Poll an owned durable operation',ref('Operation'))},
};
writeFileSync('packages/contracts/openapi.json',JSON.stringify({openapi:'3.1.0',info:{title:'Cloud Frame local foundation API',version:'0.1.0',description:'Local simulation only. No real VMs, invitations, or production IAM. Fixture limits are not hardware measurements.'},servers:[{url:'http://127.0.0.1:4310'}],security:[{localBearer:[]}],paths,components:{securitySchemes:{localBearer:{type:'http',scheme:'bearer',description:'Local account key or development token; never suitable for invited beta.'}},schemas}},null,2)+'\n');
