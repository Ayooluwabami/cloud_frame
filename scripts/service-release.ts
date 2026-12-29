import {fork} from 'node:child_process';
import {pack,select,verify} from './releases.js';
import {checkName} from '../apps/services/registry.js';
process.umask(0o077);
const [action,name='',version]=process.argv.slice(2),root='.local/releases';
checkName(name);
if(action==='build')console.log(await pack(name,root));
else if(action==='verify')console.log(await verify(name,root,version??''));
else if(action==='deploy'||action==='rollback')console.log(await select(name,root,action,version));
else if(action==='start'){
 const entry=await select(name,root,'current');
 const child=fork(entry,[name],{execArgv:[],stdio:'inherit',env:{...process.env,CF_ISOLATED:'1'}});
 for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>child.kill(sig));
 child.on('exit',code=>{process.exitCode=code??1;});
}else throw Error('Choose build, verify, deploy, rollback or start');
