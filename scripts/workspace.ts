import {fileURLToPath} from 'node:url';
import {fork} from 'node:child_process';
import {checkName} from '../apps/services/registry.js';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const [, ,name='',action='',digest]=process.argv;
checkName(name);
const commands:Record<string,string[]>={
 dev:['apps/services/main.ts',name],start:['apps/services/main.ts',name],
 health:['apps/services/main.ts',name,'ready'],metrics:['apps/services/main.ts',name,'metrics'],
 report:['apps/services/main.ts',name,'report'],test:['scripts/test-service.ts',name],
 build:['scripts/service-release.ts','build',name],deploy:['scripts/service-release.ts','deploy',name,digest??''],
 rollback:['scripts/service-release.ts','rollback',name],'start:release':['scripts/service-release.ts','start',name]
};
if(!Object.hasOwn(commands,action))throw Error('Invalid action');
const [path,...args]=commands[action]!;
const child=fork(path!,args,{stdio:'inherit',env:{...process.env,CF_ISOLATED:action==='dev'?'0':'1'}});
for(const sig of ['SIGTERM','SIGINT'] as const)process.once(sig,()=>child.kill(sig));
child.once('exit',code=>{process.exitCode=code??1;});
