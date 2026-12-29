import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {stringify,parse} from 'yaml';
import {Ajv2020} from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const spec=JSON.parse(readFileSync('packages/contracts/openapi.json','utf8'));
const ajv=new Ajv2020({strict:false});
addFormats(ajv);
ajv.addSchema({...spec,$id:'cloudframe'});
function save(file,data){
 const yaml=file.endsWith('.yaml');
 const content=yaml?stringify(data,{lineWidth:0}):JSON.stringify(data,null,2)+'\n';
 if(yaml)assert.deepEqual(parse(content),data);
 if(process.argv.includes('--check'))assert(readFileSync(file,'utf8')===content,file+' needs npm run contract:generate');
 else writeFileSync(file,content);
}
save('OpenAPI.yaml',spec);
const instructions='Supply a local bearer token. Replace example IDs with real response IDs. Use a fresh Idempotency-Key per change and reuse it only for an identical retry. Send individual requests, including deletes, with care.';
spec.info.title='Cloud Frame · API testing';
spec.info.description+=' '+instructions;
const groups=new Map(),variables=new Map([['baseUrl',spec.servers[0].url],['token','']]);
const placeholder='11111111-1111-4111-8111-111111111111';
const fields={name:'demo',username:'learner',sizeMiB:512,dataMiB:256,environment:{MODE:'demo'},revision:1,key:'example.txt',value:'sample',interval:'daily',step:'create',cpuLimit:4,memoryLimitMiB:4096,diskLimitMiB:16384};
function examples(media){
 if(!media)return [['',undefined]];
 const ref=media.schema.$ref;
 const schema=spec.components.schemas[ref.split('/').pop()];
 const validate=ajv.compile({$ref:'cloudframe'+ref});
 const entries=[];
 for(const variant of schema.oneOf??[schema]){
  const props=variant.properties;
  for(const action of props.action?.enum??['example']){
   const body={};
   for(const key of variant.required??[]){
    const prop=props[key];
    if(ref.endsWith('PreviewPacket')&&key==='sample')body[key]={version:1,sampleId:placeholder,observedUtc:'2026-01-01T00:00:00.000Z',availableMiB:512,freeBytes:1024,cpuPercent:10,uptimeSeconds:90};
    else if(key==='action')body[key]=action;
    else if(key==='answers')body[key]=Array(prop.minItems).fill(0);
    else if(key==='name'&&ref.endsWith('SecretInput'))body[key]='DEMO_KEY';
    else body[key]=fields[key]??prop.const??prop.enum?.[0]??placeholder;
   }
   assert(validate(body),ref+' '+ajv.errorsText(validate.errors));
   entries.push([action,body]);
  }
 }
 media.examples=Object.fromEntries(entries.map(([name,value])=>[name,{value}]));
 return entries;
}
let count=0;
for(const [path,item] of Object.entries(spec.paths)){
 for(const [method,op] of Object.entries(item)){
  if(!op.operationId)continue;
  const parts=path.split('/');
  const group=parts[4]??parts[2]??'health';
  op.tags=[group];
  if(!groups.has(group))groups.set(group,[]);
  const url='{{baseUrl}}'+path.replace(/\{(\w+)\}/g,(_,key)=>{
   variables.set(key,'');return '{{'+key+'}}';
  });
  const media=op.requestBody?.content['application/json'];
  for(const param of op.parameters)if(param.name==='Idempotency-Key')param.example='cf-'+op.operationId+'-001';
  for(const [action,body] of examples(media)){
   const request={method:method.toUpperCase(),url,header:[]};
   if(op.security?.length===0)request.auth={type:'noauth'};
   if(media){
    request.header.push({key:'Content-Type',value:'application/json'},{key:'Idempotency-Key',value:'{{$guid}}'});
    request.body={mode:'raw',raw:JSON.stringify(body,null,2),options:{raw:{language:'json'}}};
   }
   groups.get(group).push({name:op.summary+(action&&action!=='example'?' · '+action:''),request});
   count++;
  }
 }
}
save('Postman.yaml',spec);
save('Cloud_Frame.postman_collection.json',{
 info:{name:spec.info.title,description:instructions,schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},
 auth:{type:'bearer',bearer:[{key:'token',value:'{{token}}',type:'string'}]},
 variable:Array.from(variables,([key,value])=>({key,value,type:'string'})),
 item:Array.from(groups,([name,item])=>({name,item}))
});
console.log('Checked API exports with '+count+' collection requests.');
