import {createServer} from 'node:http';
import {report as architecture} from './architecture/index.js';
import {report as delivery} from './delivery/index.js';
import {report as integrations} from './integrations/index.js';
import {report as devops} from './devops/index.js';
import {report as supplychain} from './supplychain/index.js';
import {report as qa} from './qa/index.js';
import {report as documentation} from './documentation/index.js';
import {report as design} from './design/index.js';
export const reports={architecture,delivery,integrations,devops,supplychain,qa,documentation,design};
export function reportServer(name:keyof typeof reports){
 return createServer(async(req,res)=>{
  if(req.method!=='GET'||req.url!=='/internal/report'){res.writeHead(404).end();return;}
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  try{res.end(JSON.stringify(await reports[name]()));}
  catch{res.writeHead(503).end('{"error":"Report unavailable or verification failed"}');}
 });
}
