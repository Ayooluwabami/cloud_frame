import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Ajv2020} from 'ajv/dist/2020.js';
import addFormatsImport from 'ajv-formats';
const addFormats=addFormatsImport as unknown as (ajv:Ajv2020)=>void;
const spec=JSON.parse(readFileSync('packages/contracts/openapi.json','utf8'));
assert.equal(spec.openapi,'3.1.0');const ajv=new Ajv2020({strict:false});addFormats(ajv);
ajv.addSchema({...spec,$id:'cloudframe'});
for(const name of Object.keys(spec.components.schemas))ajv.compile({$ref:`cloudframe#/components/schemas/${name}`});
const ids=new Set();let count=0;
for(const [path,item] of Object.entries<any>(spec.paths))for(const [method,op] of Object.entries<any>(item)){
 if(method==='parameters')continue;assert(!ids.has(op.operationId));ids.add(op.operationId);assert(op.responses.default);count++;
 const params=[...(item.parameters??[]),...(op.parameters??[])];for(const token of path.matchAll(/\{([^}]+)\}/g))assert(params.some((p:any)=>p.in==='path'&&p.name===token[1]&&p.required));
 if(['post','delete'].includes(method))assert(params.some((p:any)=>p.name==='Idempotency-Key'&&p.required));
}
console.log(`OpenAPI structural checks passed: ${count} operations, ${Object.keys(spec.components.schemas).length} compiled schemas.`);
