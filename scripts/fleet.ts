import {names} from '../apps/services/registry.js';
import {pack,select} from './releases.js';
import {fork} from 'node:child_process';
const action=process.argv[2],root='.local/releases';
if(action==='deploy'){
 const versions=new Map<string,string>();
 for(const name of names)versions.set(name,await pack(name,root));
 for(const [name,version] of versions)console.log(await select(name,root,'deploy',version));
}else if(action==='rollback'){
 const {readFile}=await import('node:fs/promises');
 const {verify}=await import('./releases.js');
 const changes:string[]=[];
 for(const n of names){
  const {previous}=JSON.parse(await readFile(root+'/'+n+'/selection.json','utf8'));
  if(previous){await verify(n,root,previous);changes.push(n);}
 }
 if(!changes.length)throw Error('No previous selections');
 for(const n of changes)console.log(await select(n,root,'rollback'));
}else if(action==='start'){
 const entries=await Promise.all(names.map(n=>select(n,root,'current')));
 const children=entries.map((entry,i)=>fork(entry,[names[i]!],{execArgv:[],stdio:'inherit',env:{...process.env,CF_ISOLATED:'1'}}));
 for(const child of children)child.on('exit',code=>{if(code)process.exitCode=1;});
 for(const sig of ['SIGINT','SIGTERM'] as const)process.once(sig,()=>children.forEach(child=>child.kill(sig)));
}else throw Error('Invalid action');
