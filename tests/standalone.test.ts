import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm,rename,mkdir,writeFile,symlink,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {config} from '../packages/control-plane/config.js';
import {database} from '../packages/control-plane/database.js';
import {namespace,prepare,discardFixture} from '../apps/services/isolation.js';
import {names} from '../apps/services/registry.js';
import {ControlPlane} from '../packages/control-plane/service.js';
import {OPERATOR} from '../packages/contracts/schemas.js';
import {randomUUID} from 'node:crypto';
import {get} from 'node:http';
import {inspect,token} from '../apps/services/runtime.js';
import {pack} from '../scripts/releases.js';

test('each release boots alone outside the checkout on simulated dependencies',async()=>{
 const root=await mkdtemp('/tmp/cf-solo-'),prefix=namespace();
 const url=config().url,admin=database(url);
 const socket=createServer();
 socket.listen(0,'127.0.0.1');await once(socket,'listening');
 const addr=socket.address();assert(addr&&typeof addr==='object');
 socket.close();
 try{
  const urls=await prepare(admin,url,prefix);
  const backend=database(urls.backend!);
  const project=await new ControlPlane(backend).createProject({id:OPERATOR},randomUUID(),{name:'Fixture'},'solo').finally(()=>backend.end());
  const base='/v1/projects/'+project.id+'/';
  const routes:Record<string,string>={
   frontend:'/',academy:'/v1/academy',identity:'/v1/me',platform:'/v1/hosts',backend:'/v1/projects',product:'/v1/catalogue',
   certificates:'/v1/academy/certificates/'+randomUUID(),sre:'/v1/status',memberships:base+'members',library:base+'library',
   storage:base+'volumes',data:base+'data',containers:base+'applications',recovery:base+'cleanup-preview',audit:base+'audit',
   observability:base+'operations',compute:base+'instances',networking:base+'networks',finops:base+'usage',secrets:base+'secrets/'+randomUUID()
  };
  for(const name of names){
   const version=await pack(name,root);
   const cwd=root+'/run-'+name;
   await rename(root+'/'+name+'/'+version,cwd);
   const profile=cwd+'/.local/split-profile';
   await mkdir(profile,{recursive:true,mode:0o700});
   if(urls[name]){
    await writeFile(profile+'/ready',prefix);
    await writeFile(profile+'/'+name,urls[name]!,{mode:0o600});
   }
   const kit=resolve('.local/debian-build-kit-v2');
   const hasKit=await stat(kit).then(()=>true,()=>false);
   if(name==='supplychain'&&hasKit)await symlink(kit,cwd+'/.local/debian-build-kit-v2');
   const child=spawn(process.execPath,['apps/services/runtime/main.mjs',name],{cwd,env:{
    PORT:String(addr.port),DEV_OPERATOR_TOKEN:'a'.repeat(40),DEV_OTHER_TOKEN:'b'.repeat(40)
   },stdio:['ignore','pipe','pipe']});
   const exited=once(child,'exit');
   let err='';
   child.stderr.on('data',chunk=>err+=chunk);
   try{
    const result=await Promise.race([once(child.stdout,'data').then(()=>true),exited.then(()=>false),
     wait(10000,false,{ref:false})]);
    assert(result,name+' failed startup '+err.split('\n').filter(s=>s.startsWith('Error')).map(s=>s.split(':')[0]).join(' '));
    const dir=cwd+'/.local/services';
    assert.equal(JSON.parse(await inspect(dir,name,'live')).name,name);
    if(routes[name]){
     const status=await new Promise<number|undefined>((done,reject)=>{
      get({socketPath:dir+'/'+name+'.sock',path:routes[name],headers:{
       'x-cf-service':token(dir,name,'gateway'),authorization:'Bearer '+'a'.repeat(40)
      }},res=>{res.resume();res.on('end',()=>done(res.statusCode));}).on('error',reject);
     });
     assert.equal(status,['secrets','certificates'].includes(name)?404:200,name+' route returned '+status);
    }
    if(name==='supplychain'&&!hasKit)await assert.rejects(inspect(dir,name,'ready'),/503/);
    else assert.equal(JSON.parse(await inspect(dir,name,'ready')).ok,true,name);
   }finally{child.kill('SIGTERM');await exited;}
  }
 }finally{
  try{await discardFixture(admin,prefix);}finally{await admin.end();await rm(root,{recursive:true});}
 }
});
