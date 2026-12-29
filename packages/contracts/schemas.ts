export const projectInput = {
 type: 'object', additionalProperties: false, required: ['name'],
 properties: { name: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9 ._-]*$' } },
} as const;
export const images=[{id:'sim-linux',name:'Linux'},{id:'sim-debian',name:'Debian minimal'},{id:'sim-ubuntu',name:'Ubuntu Server'}];
const imageChoice={type:'string',enum:images.map(image=>image.id)};
export const instanceInput = {
 type: 'object', additionalProperties: false, required: ['name','imageId','flavourId'],
 properties: {
  name: projectInput.properties.name,
  imageId: imageChoice,
  flavourId: { type: 'string', enum: ['sim-tiny'] },
  volumePolicy: { type: 'string', enum: ['retain-on-stop'] },
 },
} as const;
export const actionInput = {type:'object',additionalProperties:false,required:['action'],properties:{action:{type:'string',enum:['start','stop','restart']}}} as const;
export const deleteInput = {type:'object',additionalProperties:false,properties:{volumePolicy:{type:'string',enum:['retain']}}} as const;
export const emptyInput = {type:'object',additionalProperties:false,properties:{}} as const;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Synthetic fixture sizes, NOT Dell capacity or approved service quotas.
export const flavour = {id:'sim-tiny',cpu:1,memoryMiB:512,diskMiB:2048};
export const OPERATOR = '00000000-0000-4000-8000-000000000001';
export const OTHER = '00000000-0000-4000-8000-000000000002';
export const NODE = '00000000-0000-4000-8000-000000000010';
const limit={type:'integer',minimum:1,maximum:2147483647};
export const quotaInput={type:'object',additionalProperties:false,required:['cpuLimit','memoryLimitMiB','diskLimitMiB'],
 properties:{cpuLimit:limit,memoryLimitMiB:limit,diskLimitMiB:limit}};
const username={type:'string',pattern:'^[a-z][a-z0-9_-]{2,31}$'};
export const accountInput={type:'object',additionalProperties:false,required:['username','action'],
 properties:{username,action:{type:'string',enum:['create','rotate','disable']}}};
export const memberInput={type:'object',additionalProperties:false,required:['username','role'],
 properties:{username,role:{type:'string',enum:['viewer','editor','remove']}}};
const resourceId={type:'string',pattern:uuidPattern.source};
function command(actions:string[],fields:Record<string,unknown>){
 return {type:'object',additionalProperties:false,required:['action',...Object.keys(fields)],
  properties:{action:{type:'string',enum:actions},...fields}};
}
export const infrastructureInput={oneOf:[
 command(['createNetwork'],projectInput.properties),
 command(['createVolume'],{...projectInput.properties,sizeMiB:{type:'integer',minimum:1,maximum:32768}}),
 command(['deleteNetwork','deleteVolume'],{id:resourceId}),
 command(['connect','disconnect','attach','detach'],{id:resourceId,instanceId:resourceId})
]};

export const libraryInput={oneOf:[
 command(['template'],{...projectInput.properties,imageId:imageChoice,dataMiB:{type:'integer',minimum:0,maximum:32768}}),
 command(['image','snapshot'],{...projectInput.properties,instanceId:resourceId}),
 command(['remove'],{id:resourceId})
]};
export const launchInput=command(['clone','launch'],{...projectInput.properties,id:resourceId});

export const containerImages=['sim-web:1','sim-web:2','sim-worker:1'];
const environment={type:'object',maxProperties:32,propertyNames:{pattern:'^[A-Z_][A-Z0-9_]{0,63}$'},
 additionalProperties:{type:'string',maxLength:256,pattern:'^[^\\x00\\r\\n]*$'}};
const deployment={image:{type:'string',enum:containerImages},environment};
export const applicationInput={oneOf:[
 command(['create'],{...projectInput.properties,...deployment}),
 command(['deploy'],{id:resourceId,...deployment}),
 command(['rollback'],{id:resourceId,revision:{type:'integer',minimum:1,maximum:2147483647}}),
 command(['start','stop','restart','delete'],{id:resourceId})
]};

const storeKey={type:'string',pattern:'^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,95}$'};
const textValue={type:'string',maxLength:6000,pattern:'^[^\\x00]*$'};
export const dataInput={oneOf:[
 command(['database','bucket'],projectInput.properties),
 command(['put'],{id:resourceId,key:storeKey,value:textValue}),
 command(['removeEntry'],{id:resourceId,key:storeKey}),
 command(['start','stop','delete','backup'],{id:resourceId}),
 command(['schedule'],{id:resourceId,interval:{type:'string',enum:['off','hourly','daily']}}),
 command(['restore'],{id:resourceId,backupId:resourceId,...projectInput.properties})
]};
export const secretInput={oneOf:[
 command(['create'],{name:{type:'string',pattern:'^[A-Z_][A-Z0-9_]{0,63}$'},value:{...textValue,minLength:1}}),
 command(['rotate'],{id:resourceId,value:{...textValue,minLength:1}}),
 command(['delete'],{id:resourceId})
]};

export const academyInput={oneOf:[
 command(['begin'],{lab:{type:'string',enum:['compute','network','deploy','rollback','backup','restore','roles','rotation','volumes','objects','queue','capacity']}}),
 command(['end','check','reset'],{id:resourceId}),
 command(['run'],{id:resourceId,step:{type:'string',pattern:'^[a-z-]{1,32}$'}})
]};

export const learningInput={oneOf:[
 command(['path'],{path:{type:'string',enum:['delivery','operations','access','storage','reliability']}}),
 ...['quiz','assessment'].map((kind,i)=>command([kind],{
  course:{type:'string',enum:['foundations','delivery','recovery','access','storage','reliability']},
  answers:{type:'array',minItems:3+i,maxItems:3+i,items:{type:'integer',minimum:0,maximum:2}}
 }))
]};
