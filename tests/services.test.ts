import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rmdir} from 'node:fs/promises';
import {once} from 'node:events';
import {gateway} from '../apps/services/gateway/index.js';
import {domains} from '../apps/services/routes.js';
import {reports} from '../apps/services/reports.js';
import {server} from '../apps/api/server.js';
import type {ControlPlane} from '../packages/control-plane/service.js';

test('each documented operation maps to a domain and both contracts agree',async()=>{
 const result=await reports.qa();
 assert.equal(result.matches,true);
 assert.equal(result.operations.length,43);
 assert.deepEqual(new Set([...result.operations.map(row=>row.owner),'frontend']),new Set(domains));
 assert.equal(domains.length+Object.keys(reports).length,28);
});
test('private service isolation, authentication and unavailable routes',async t=>{
 const dir=await mkdtemp('/tmp/cf-services-');
 const socket=(n:string)=>dir+'/'+n+'.sock';
 const service={assertActor:async()=>{}} as unknown as ControlPlane;
 const product=server(service,{operator:'fixture',other:'other'},'product');
 const app=gateway(socket);
 t.after(async()=>{
  for(const s of [app,product])if(s.listening)await new Promise<void>(done=>s.close(()=>done()));
  await rmdir(dir);
 });
 product.listen(socket('product'));await once(product,'listening');
 app.listen(0,'127.0.0.1');await once(app,'listening');
 const addr=app.address();assert(addr&&typeof addr==='object');
 const get=(path:string,headers:Record<string,string>={})=>fetch('http://127.0.0.1:'+addr.port+path,{headers});
 assert.equal((await get('/v1/catalogue')).status,401);
 assert.equal((await get('/v1/catalogue',{origin:'https://invalid.example'})).status,403);
 assert.equal((await get('/v1/catalogue',{authorization:'Bearer fixture'})).status,200);
 assert.equal((await get('/internal/report')).status,404);
 assert.equal((await get('/v1/status')).status,503);
 const wrong=gateway(()=>socket('product'));
 wrong.listen(0,'127.0.0.1');await once(wrong,'listening');
 try{
  const a=wrong.address();assert(a&&typeof a==='object');
  assert.equal((await fetch('http://127.0.0.1:'+a.port+'/v1/status')).status,404);
 }finally{wrong.close();}
});
