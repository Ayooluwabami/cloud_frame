import {mkdir,writeFile} from 'node:fs/promises';
import {config} from '../packages/control-plane/config.js';
import {database} from '../packages/control-plane/database.js';
import {namespace,prepare} from '../apps/services/isolation.js';
process.umask(0o077);
const dir='.local/split-profile';
await mkdir(dir,{mode:0o700});
const url=config().url,db=database(url);
try{
 const prefix=namespace();
 const profiles=await prepare(db,url,prefix);
 for(const [name,connection] of Object.entries(profiles))
  await writeFile(dir+'/'+name,connection,{flag:'wx',mode:0o600});
 await writeFile(dir+'/ready',prefix,{flag:'wx',mode:0o600});
 console.log('Fresh isolated simulation ready. Existing compact data unchanged.');
}finally{await db.end();}
