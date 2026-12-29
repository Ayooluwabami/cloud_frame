import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm,appendFile,readFile} from 'node:fs/promises';
import {instrument,inspect,token} from '../apps/services/runtime.js';
import {gateway} from '../apps/services/gateway/index.js';
import {pack,select,verify} from '../scripts/releases.js';
import {names} from '../apps/services/registry.js';
test('all workspaces have their own manifests and controls',async()=>{
 for(const name of names){
  const dir=name==='worker'?'apps/worker':'apps/services/'+name;
  const p=JSON.parse(await readFile(dir+'/package.json','utf8'));
  assert.equal(p.name,'@cloud-frame/'+name);
  for(const cmd of ['start','test','health','metrics','deploy','build','rollback'])assert.ok(p.scripts[cmd]);
 }
});
test('caller credentials are scoped, spoofed headers are stripped and probes are private',async()=>{
 const dir=await mkdtemp('/tmp/cf-auth-'),socket=(n:string)=>dir+'/'+n+'.sock';
 const app=createServer((req,res)=>res.end(req.headers['x-cf-service']?'leak':'ok'));
 let down=false;
 instrument(app,'product',token(dir,'product','operator'),token(dir,'product','gateway'),async()=>{if(down)throw Error();});
 const edge=gateway(socket,n=>token(dir,n,'gateway'));
 try{
  app.listen(socket('product'));await once(app,'listening');
  edge.listen(0,'127.0.0.1');await once(edge,'listening');
  const a=edge.address();assert(a&&typeof a==='object');
  const url='http://127.0.0.1:'+a.port;
  assert.equal(await (await fetch(url+'/v1/catalogue',{headers:{'x-cf-service':'spoof'}})).text(),'ok');
  assert.equal((await fetch(url+'/internal/metrics')).status,404);
  const direct=(key:string,path:string)=>new Promise(resolve=>{
   request({socketPath:socket('product'),path,headers:{'x-cf-service':key}},r=>{r.resume();resolve(r.statusCode);}).end();
  });
  assert.equal(await direct(token(dir,'backend','gateway'),'/v1/catalogue'),401);
  assert.equal(await direct(token(dir,'product','gateway'),'/internal/ready'),401);
  assert.equal(JSON.parse(await inspect(dir,'product','metrics')).denied,2);
  const counters=JSON.parse(await inspect(dir,'product','metrics'));
  assert.equal(counters.requests,2);
  assert.equal(counters.samples,2);
  assert(counters.p99Ms>=counters.p95Ms);
  down=true;
  await assert.rejects(inspect(dir,'product','ready'),/503/);
  assert.equal(JSON.parse(await inspect(dir,'product','live')).ok,true);
 }finally{edge.close();app.close();await rm(dir,{recursive:true});}
});
test('release selection refuses altered files and missing rollback',async()=>{
 const dir=await mkdtemp('/tmp/cf-release-');
 try{
  const id=await pack('frontend',dir),entry=await select('frontend',dir,'deploy',id);
  await assert.rejects(select('frontend',dir,'rollback'));
  const second=await pack('frontend',dir,'next');
  assert.notEqual(await select('frontend',dir,'deploy',second),entry);
  assert.equal(await select('frontend',dir,'rollback'),entry);
  await appendFile(entry,'\n');
  await assert.rejects(verify('frontend',dir,id),/integrity/);
 }finally{await rm(dir,{recursive:true});}
});
