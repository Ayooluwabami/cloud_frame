import {mkdtemp,rm} from 'node:fs/promises';
import {checkName} from '../apps/services/registry.js';
import {pack,select} from './releases.js';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const name=checkName(process.argv[2]??'');
const dir=await mkdtemp('/tmp/cf-build-');
try{
 const version=await pack(name,dir);
 const file=await select(name,dir,'deploy',version);
 assert.equal(await select(name,dir,'current'),file);
 assert.equal(spawnSync(process.execPath,['--check',file]).status,0);
 assert.notEqual(spawnSync(process.execPath,[file,'invalid']).status,0);
 console.log(name+' passed isolated build, integrity and entry-point checks');
}finally{await rm(dir,{recursive:true});}
