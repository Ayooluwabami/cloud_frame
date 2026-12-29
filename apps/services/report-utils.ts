import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export const read=(file:string)=>readFile(file,'utf8');
export const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
export async function inventory(dir:string,suffix:string){
 const names=(await readdir(dir)).filter(n=>n.endsWith(suffix)).sort();
 return Promise.all(names.map(async name=>({name,sha256:digest(await readFile(dir+'/'+name))})));
}
export async function operations(file:string){
 const {parse}=await import('yaml');
 const paths=parse(await read(file)).paths;
 return Object.keys(paths).flatMap(path=>Object.keys(paths[path])
  .filter(m=>/^(get|put|post|patch|delete)$/.test(m)).map(m=>m+' '+path)).sort();
}
