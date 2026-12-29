import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {instrument,token} from '../apps/services/runtime.js';
import {departments,advice,snapshot} from '../apps/services/sre/departments.js';
import {names} from '../apps/services/registry.js';

test('each workspace is listed once under its declared department',async()=>{
 assert.equal(departments.length,22);
 assert.deepEqual(departments.flatMap(d=>d.services).sort(),[...names].sort());
 for(const d of departments)for(const n of d.services){
  const dir=n==='worker'?'apps/worker':'apps/services/'+n;
  assert.equal(JSON.parse(await readFile(dir+'/package.json','utf8')).department,d.id);
 }
});
test('scaling guidance separates failures, missing evidence and latency',()=>{
 const m={requests:200,failures:0,samples:50,p95Ms:300,p99Ms:410,rssMiB:65,uptime:90};
 assert.equal(advice('ready',m),'Review capacity');
 assert.equal(advice('ready',{...m,samples:49}),'Need 50 samples');
 assert.equal(advice('ready',{...m,failures:2}),'Investigate errors first');
 assert.equal(advice('degraded',m),'Restore readiness first');
 assert.equal(advice('ready',{...m,p95Ms:299}),'Within latency guide');
});
test('missing peers do not obscure a live or degraded service',async()=>{
 const dir=await mkdtemp('/tmp/cf-monitor-'),app=createServer();
 let down=false;
 const key=token(dir,'library','operator');
 instrument(app,'library',key,undefined,async()=>{if(down)throw Error();});
 try{
  app.listen(dir+'/library.sock');await once(app,'listening');
  const first=await snapshot(dir);
  assert(!JSON.stringify(first).includes(key));
  const [compute,library]=first.items[6]!.services;
  assert.equal(compute!.state,'unreachable');assert.equal(compute!.metrics,null);
  assert.equal(library!.state,'ready');assert.equal(library!.metrics!.samples,0);
  down=true;
  assert.equal((await snapshot(dir)).items[6]!.services[1]!.state,'degraded');
 }finally{app.close();await rm(dir,{recursive:true});}
});
