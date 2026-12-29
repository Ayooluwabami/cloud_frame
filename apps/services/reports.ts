import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {top,project,route} from './routes.js';
const read=(file:string)=>readFile(file,'utf8');
const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
async function inventory(dir:string,suffix:string){
 const names=(await readdir(dir)).filter(n=>n.endsWith(suffix)).sort();
 return Promise.all(names.map(async name=>({name,sha256:digest(await readFile(dir+'/'+name))})));
}
async function operations(file:string){
 const {parse}=await import('yaml');
 const paths=parse(await read(file)).paths;
 return Object.keys(paths).flatMap(path=>Object.keys(paths[path])
  .filter(m=>/^(get|put|post|patch|delete)$/.test(m)).map(m=>m+' '+path)).sort();
}
export const reports={
 architecture:async()=>({top,project,adrs:await inventory('docs/adr','.md')}),
 delivery:async()=>({items:(await read('docs/backlog/IMPLEMENTATION.md')).split('\n')
  .filter(s=>s.startsWith('| CF-')).map(s=>s.split('|').slice(1,4).map(v=>v.trim()))}),
 integrations:async()=>({openapi:await read('OpenAPI.yaml'),postman:await read('Postman.yaml')}),
 devops:async()=>({migrations:await inventory('db/migrations','.sql'),ci:await inventory('.github/workflows','.yml')}),
 supplychain:async()=>{
  const dir='.local/debian-build-kit-v2/';
  const manifest=await readFile(dir+'manifest.json');
  if(digest(manifest)!=='6035853cb4f1f5fa2d6b5cde0b2ac6f4f8ff08555efe3afef31c2555e717278e')throw Error();
  const entries=Object.entries(JSON.parse(manifest.toString()));
  for(const [file,pin] of entries)if(digest(await readFile(dir+file))!==pin)throw Error();
  return {verified:entries.length,sha256:digest(manifest)};
 },
 qa:async()=>{
  const api=await operations('OpenAPI.yaml'),client=await operations('Postman.yaml');
  return {matches:JSON.stringify(api)===JSON.stringify(client),operations:api.map(op=>({op,owner:route(op.split(' ')[1]!)}))};
 },
 documentation:async()=>({guides:await inventory('docs','.md'),designs:await inventory('docs/design','.md')}),
 design:async()=>({assets:await inventory('apps/console','.css'),
  palette:[...new Set((await read('apps/console/styles.css')).match(/#[a-fA-F0-9]{3,8}\b/g)??[])]})
};
export function reportServer(name:keyof typeof reports){
 return createServer(async(req,res)=>{
  if(req.method!=='GET'||req.url!=='/internal/report'){res.writeHead(404).end();return;}
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  try{res.end(JSON.stringify(await reports[name]()));}
  catch{res.writeHead(503).end('{"error":"Report unavailable or verification failed"}');}
 });
}
