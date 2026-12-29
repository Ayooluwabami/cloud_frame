import {build} from 'esbuild';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,readdir,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {checkName} from '../apps/services/registry.js';

const hash=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
async function inventory(dir:string){
 const files:Record<string,string>={};
 for(const file of (await readdir(dir,{recursive:true})).sort()){
  const path=join(dir,file),stat=await lstat(path);
  if(stat.isDirectory())continue;
  if(!stat.isFile())throw Error('Unexpected artifact entry');
  files[file]=hash(await readFile(path));
 }
 return hash(JSON.stringify(files));
}
export async function pack(name:string,root:string,revision=process.env.CF_REVISION??"local"){
 const base=join(root,checkName(name)),stage=join(base,'.stage-'+randomUUID());
 await mkdir(stage,{recursive:true,mode:0o700});
 const entry=join(stage,'apps/services/runtime/main.mjs');
 await build({entryPoints:['apps/services/main.ts'],platform:'node',target:'node22',format:'esm',bundle:true,
  external:['pg-native'],outfile:entry,
  define:{'process.env.CF_ISOLATED':'"1"' },
  banner:{js:"import {createRequire as cfRequire} from 'node:module';const require=cfRequire(import.meta.url);if(process.argv[2]!=="+JSON.stringify(name)+")throw Error('Wrong service artifact');"},
  plugins:[{name:'route-selection',setup(builder){
   builder.onLoad({filter:/apps[/]api[/]server\.ts$/},async args=>{
    const source=await readFile(args.path,'utf8');
    return {loader:'ts',contents:source.split('\n').filter(line=>!line.includes(':()=>import(')||line.trimStart().startsWith(name+':')).join('\n')};
   });
  }}]});
 const workspace=name==='worker'?'apps/worker':'apps/services/'+name;
 const manifest=JSON.parse(await readFile(workspace+'/package.json','utf8'));
 const run='node apps/services/runtime/main.mjs '+name;
 await writeFile(join(stage,'package.json'),JSON.stringify({...manifest,scripts:{start:run,health:run+' ready',metrics:run+' metrics',report:run+' report'}},null,2));
 await writeFile(join(stage,'README.md'),'# '+name+'\n\nLocal simulation only. Run npm start and npm run health from this directory. Configure the local runtime as described in SERVICES.md.\n');
 await writeFile(join(stage,'SERVICES.md'),await readFile('docs/design/SERVICES.md'));
 const include:Record<string,string[]>={
  integrations:['OpenAPI.yaml','Postman.yaml'],qa:['OpenAPI.yaml','Postman.yaml'],
  delivery:['docs/backlog/IMPLEMENTATION.md']
 };
 const directories:Record<string,string[]>={
  documentation:['docs','docs/design'],architecture:['docs/adr'],design:['apps/console'],devops:['db/migrations','.github/workflows']
 };
 for(const dir of directories[name]??[]){
  for(const f of await readdir(dir))if(/^[a-zA-Z0-9_.-]+\.(md|css|sql|yml)$/.test(f))(include[name]??=[]).push(join(dir,f));
 }
 for(const f of include[name]??[]){
  await mkdir(join(stage,f,'..'),{recursive:true});
  await writeFile(join(stage,f),await readFile(f));
 }
 if(name==='frontend'){
  await mkdir(join(stage,'apps/console'));
  for(const file of await readdir('apps/console')){
   if(/^[a-z-]+\.(html|js|css)$/.test(file))await writeFile(join(stage,'apps/console',file),await readFile('apps/console/'+file));
  }
 }
 await writeFile(join(stage,'release.json'),JSON.stringify({name,revision,lock:hash(await readFile('package-lock.json')),simulation:true}));
 const version=await inventory(stage);
 try{await rename(stage,join(base,version));}
 catch(e){
  if(!['ENOTEMPTY','EEXIST'].includes((e as NodeJS.ErrnoException).code??''))throw e;
  await verify(name,root,version);
  const {rm}=await import('node:fs/promises');
  await rm(stage,{recursive:true});
 }
 return version;
}
export async function verify(name:string,root:string,version:string){
 if(!/^[a-f0-9]{64}$/.test(version))throw Error('Invalid release digest');
 const dir=join(root,checkName(name),version);
 if(await inventory(dir)!==version)throw Error('Release integrity failed');
 const manifest=JSON.parse(await readFile(join(dir,'release.json'),'utf8'));
 if(manifest.name!==name||manifest.lock!==hash(await readFile('package-lock.json'))||manifest.simulation!==true)
  throw Error('Release incompatible with checkout');
 return join(dir,'apps/services/runtime/main.mjs');
}
export async function select(name:string,root:string,action:'deploy'|'rollback'|'current',version?:string){
 const file=join(root,checkName(name),'selection.json');
 let state:{current?:string,previous?:string}={};
 try{state=JSON.parse(await readFile(file,'utf8'));}
 catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const next=action==='current'?state.current:action==='rollback'?state.previous:version;
 if(!next)throw Error('No eligible release selected');
 const entry=await verify(name,root,next);
 if(action!=='current'&&next!==state.current){
  const tmp=file+'.'+randomUUID();
  await writeFile(tmp,JSON.stringify({current:next,previous:state.current}),{flag:'wx',mode:0o600});
  await rename(tmp,file);
 }
 return entry;
}
