import {placement} from './orchestration.js';
import {learning} from './learning.js';
import {randomUUID} from 'node:crypto';
import type {DB} from './database.js';
import {transaction} from './database.js';
import {ApiError,authorize,remember,replay,type Actor} from './service.js';

type State=Record<string,string>;
type Lab={id:string;course:string;title:string;lesson:string;goal:string;initial:State;
 actions:Record<string,string>;checks:Record<string,string>};
const labs:Lab[]=[
 {id:'compute',course:'Cloud foundations',title:'Release compute, keep the disk',
  lesson:'Stopping a VM releases CPU and RAM. Its persistent disk stays allocated so you can start it again.',
  goal:'Provision a VM, start it once, then stop it with its disk intact.',
  initial:{VM:'Absent',CPU:'0 vCPU',Disk:'None',Boots:'0'},
  actions:{create:'Provision VM',start:'Start VM',stop:'Stop VM'},
  checks:{VM:'Stopped',CPU:'0 vCPU',Disk:'Attached',Boots:'1'}},
 {id:'network',course:'Cloud foundations',title:'Connect a private subnet',
  lesson:'A /28 contains 16 IPv4 addresses. This simulator reserves the network, gateway and broadcast addresses. The first available host is .2. Stop the VM before changing its connection.',
  goal:'Connect the VM to 10.42.0.0/28 and bring it back online with the first available address.',
  initial:{VM:'Running',Network:'None',Address:'None'},
  actions:{stop:'Stop VM',start:'Start VM',network:'Create subnet',connect:'Connect VM',disconnect:'Disconnect VM'},
  checks:{VM:'Running',Network:'10.42.0.0/28',Address:'10.42.0.2'}},
 {id:'deploy',course:'Application delivery',title:'Deploy a web service',
  lesson:'A deployment captures an image and its environment. Changing a setting in the draft has no effect until you deploy it.',
  goal:'Run sim-web:2 with REGION set to local. Verify the active revision, not just the draft.',
  initial:{Image:'None',REGION:'Unset',Revision:'0',Active:'None'},
  actions:{web:'Select sim-web:2',worker:'Select sim-worker:1',local:'Set REGION=local',test:'Set REGION=test',deploy:'Deploy draft'},
  checks:{Active:'sim-web:2 · local'}},
 {id:'rollback',course:'Application delivery',title:'Recover a failed release',
  lesson:'A rollback creates a new revision from a known good configuration. Restarting the same misconfigured image repeats its failure.',
  goal:'Release the candidate, inspect the failed health check and restore the stable web service.',
  initial:{Revision:'1',Service:'Stable',Health:'Passing',Incident:'None'},
  actions:{release:'Deploy candidate',inspect:'Check health',restart:'Restart service',rollback:'Roll back to stable'},
  checks:{Service:'Stable',Health:'Passing',Incident:'Resolved'}},
 {id:'backup',course:'Data recovery',title:'Protect a changing record',
  lesson:'A manual backup captures the value at one moment. A schedule specifies future runs. Turning it on does not immediately copy the record.',
  goal:'Schedule hourly copies, save the original record and change the live value without replacing the original copy.',
  initial:{Record:'blue',Backup:'None',Schedule:'Off'},
  actions:{hourly:'Schedule hourly',daily:'Schedule daily',backup:'Back up now',change:'Write green',original:'Write blue'},
  checks:{Record:'green',Backup:'blue',Schedule:'Hourly'}},
 {id:'restore',course:'Data recovery',title:'Verify a restored database',
  lesson:'Restore into a separate database so the live record stays intact. A restored database starts stopped. Read the record to verify recovery.',
  goal:'Recover the blue record into a new database, start it and verify the value. Preserve the live green record.',
  initial:{Live:'green',Backup:'blue',Copy:'Absent',Verified:'No'},
  actions:{restore:'Restore to copy',start:'Start copy',read:'Read restored record',stop:'Stop copy'},
  checks:{Live:'green',Copy:'Running',Verified:'blue'}},
 {id:'roles',course:'Access management',title:'Give a reviewer read-only access',
  lesson:'A project viewer can inspect resources but cannot deploy. An editor can do both. Test each permission after changing a role.',
  goal:'Let a reviewer read the project while blocking deployments. Run both access checks.',
  initial:{Role:'None',Read:'Untested',Deploy:'Untested'},
  actions:{viewer:'Assign viewer',editor:'Assign editor',readtest:'Test read',writetest:'Test deploy'},
  checks:{Role:'Viewer',Read:'Allowed',Deploy:'Denied'}},
 {id:'rotation',course:'Access management',title:'Replace an account key',
  lesson:'Replacing a Cloud Frame account key invalidates the old one. Confirm both outcomes and update the client to use the replacement.',
  goal:'Rotate the key, verify the old key is rejected and reconnect the client with the new key.',
  initial:{Key:'Original',Client:'Original',OldKey:'Untested',Connection:'Connected'},
  actions:{rotate:'Rotate key',probe:'Test original key',update:'Update client',reconnect:'Reconnect'},
  checks:{Key:'Replacement',Client:'Replacement',OldKey:'Rejected',Connection:'Connected'}},
 {id:'volumes',course:'Cloud storage',title:'Move a persistent disk',
  lesson:'A Cloud Frame data disk attaches to one instance at a time. Stop the source before detaching. The destination must also be stopped for attachment.',
  goal:'Move the data disk from A to B, then start B and verify the file.',
  initial:{A:'Running',B:'Stopped',Disk:'A',File:'Unchecked'},
  actions:{pause:'Stop A',detach:'Detach from A',attach:'Attach to B',boot:'Start B',verify:'Read file'},
  checks:{A:'Stopped',B:'Running',Disk:'B',File:'Verified'}},
 {id:'objects',course:'Cloud storage',title:'Publish a second object version',
  lesson:'Writing to an existing object key replaces its contents. A new key lets both versions coexist. Read the new object before switching the active reference.',
  goal:'Keep v1 blue. Upload green under v2, verify it and switch the active key to v2.',
  initial:{v1:'blue',v2:'Empty',Checked:'No',Active:'v1'},
  actions:{overwrite:'Write green to v1',repair:'Restore blue to v1',upload:'Write green to v2',preview:'Read v2',publish:'Switch to v2'},
  checks:{v1:'blue',v2:'green',Checked:'green',Active:'v2'}},
 {id:'queue',course:'Service reliability',title:'Clear a stalled queue',
  lesson:'Check the worker heartbeat before resubmitting delayed jobs. An offline worker cannot drain its queue. Retrying with a new request ID adds work.',
  goal:'Diagnose the missing heartbeat, restart the worker and process the two original jobs without duplicates.',
  initial:{Worker:'Offline',Poll:'Unknown',Queued:'2',Completed:'0'},
  actions:{poll:'Check heartbeat',retry:'Submit another job',resume:'Restart worker',drain:'Process queue'},
  checks:{Worker:'Online',Poll:'Recent',Queued:'0',Completed:'2'}},
 {id:'capacity',course:'Service reliability',title:'Resolve a capacity alert',
  lesson:'A project quota and shared node capacity are independent limits. More project quota cannot create free CPU on a full node.',
  goal:'Fit a 1 vCPU service on a full node without increasing its 2 vCPU project quota. Keep the primary service online.',
  initial:{Quota:'2',Free:'0',Primary:'Running',Idle:'Running',New:'Pending'},
  actions:{raise:'Raise quota',lower:'Restore quota',idle:'Stop idle service',primary:'Stop primary',admit:'Start new service'},
  checks:{Quota:'2',Free:'0',Primary:'Running',Idle:'Stopped',New:'Running'}}
];
type Input={action:'begin';lab:string}|{action:'run';id:string;step:string}|{action:'reset'|'check'|'end';id:string};
function requireState(ok:boolean,hint:string){
 if(!ok)throw new ApiError(409,'LAB_STEP',hint);
}
function run(lab:Lab,s:State,step:string){
 if(!Object.hasOwn(lab.actions,step))throw new ApiError(422,'INVALID_STEP','Choose an action from this lab.');
 switch(step){
  case 'viewer':case 'editor':s.Role=step==='viewer'?'Viewer':'Editor';s.Read=s.Deploy='Untested';break;
  case 'readtest':s.Read=s.Role==='None'?'Denied':'Allowed';break;
  case 'writetest':s.Deploy=s.Role==='Editor'?'Allowed':'Denied';break;
  case 'rotate':s.Key='Replacement';s.OldKey='Untested';s.Connection='Disconnected';s.Client='Original';break;
  case 'probe':s.OldKey=s.Key==='Original'?'Accepted':'Rejected';break;
  case 'update':requireState(s.Key==='Replacement','Issue a replacement first.');s.Client='Replacement';break;
  case 'reconnect':s.Connection=s.Client===s.Key?'Connected':'Rejected';break;
  case 'pause':s.A='Stopped';break;
  case 'detach':requireState(s.A==='Stopped'&&s.Disk==='A','Stop A with the disk attached first.');s.Disk='Detached';break;
  case 'attach':requireState(s.Disk==='Detached'&&s.B==='Stopped','Detach the disk first.');s.Disk='B';break;
  case 'boot':requireState(s.Disk==='B','Attach the disk to B first.');s.B='Running';break;
  case 'verify':requireState(s.B==='Running','Start B to read the file.');s.File='Verified';break;
  case 'overwrite':s.v1='green';break;
  case 'repair':s.v1='blue';break;
  case 'upload':s.v2='green';s.Checked='No';break;
  case 'preview':s.Checked=s.v2!;break;
  case 'publish':requireState(s.Checked==='green','Read the new object before publishing.');s.Active='v2';break;
  case 'poll':s.Poll=s.Worker==='Online'?'Recent':'Missing';break;
  case 'retry':s.Queued=String(Number(s.Queued)+1);break;
  case 'resume':requireState(s.Poll==='Missing','Inspect the heartbeat first.');s.Worker='Online';s.Poll='Unknown';break;
  case 'drain':requireState(s.Worker==='Online','Bring the worker online first.');s.Completed=String(Number(s.Completed)+Number(s.Queued));s.Queued='0';break;
  case 'raise':s.Quota='3';break;
  case 'lower':s.Quota='2';break;
  case 'idle':case 'primary':{
   const field=step==='idle'?'Idle':'Primary';
   requireState(s[field]==='Running','Service already stopped.');s[field]='Stopped';s.Free=String(Number(s.Free)+1);break;
  }
  case 'admit':requireState(Number(s.Free)>0&&s.New==='Pending','A pending service needs free node capacity.');s.Free=String(Number(s.Free)-1);s.New='Running';break;
  case 'create':requireState(s.VM==='Absent','The VM already exists.');s.VM='Stopped';s.Disk='Attached';break;
  case 'start':
   if(lab.id==='restore'){requireState(s.Copy==='Stopped','Restore a copy first.');s.Copy='Running';break;}
   requireState(s.VM==='Stopped','A stopped VM is required.');
   if(lab.id==='compute'){s.CPU='1 vCPU';s.Boots=String(Number(s.Boots)+1);}
   s.VM='Running';break;
  case 'stop':
   if(lab.id==='restore'){requireState(s.Copy==='Running','Start the copy first.');s.Copy='Stopped';break;}
   requireState(s.VM==='Running','Start the VM first.');s.VM='Stopped';if(lab.id==='compute')s.CPU='0 vCPU';break;
  case 'network':s.Network='10.42.0.0/28';break;
  case 'connect':case 'disconnect':
   requireState(s.VM==='Stopped'&&s.Network!=='None','Create a subnet and stop the VM first.');
   s.Address=step==='connect'?'10.42.0.2':'None';break;
  case 'web':s.Image='sim-web:2';break;
  case 'worker':s.Image='sim-worker:1';break;
  case 'local':case 'test':s.REGION=step;break;
  case 'deploy':requireState(s.Image!=='None','Select an image first.');s.Revision=String(Number(s.Revision)+1);s.Active=s.Image+' · '+s.REGION;break;
  case 'release':s.Revision=String(Number(s.Revision)+1);s.Service='Candidate';s.Health='Unknown';s.Incident='Open';break;
  case 'inspect':s.Health=s.Service==='Candidate'?'Failing':'Passing';break;
  case 'restart':s.Health='Unknown';break;
  case 'rollback':requireState(s.Health==='Failing','Confirm a failing release first.');s.Service='Stable';s.Revision=String(Number(s.Revision)+1);s.Health='Passing';s.Incident='Resolved';break;
  case 'hourly':case 'daily':s.Schedule=step==='hourly'?'Hourly':'Daily';break;
  case 'backup':s.Backup=s.Record!;break;
  case 'change':case 'original':s.Record=step==='change'?'green':'blue';break;
  case 'restore':s.Copy='Stopped';s.Verified='No';break;
  case 'read':requireState(s.Copy==='Running','Start the restored copy first.');s.Verified=s.Backup!;break;
 }
}

export async function expireLabs(db:DB){
 await transaction(db,async c=>{await c.query('DELETE FROM academy_sessions WHERE expires_at<=clock_timestamp()');});
}
export class Academy{
 constructor(private db:DB){}
 async read(actor:Actor){
  return transaction(this.db,async c=>{
   await authorize(c,actor);
   const progress=(await c.query('SELECT lab,completed_at AS "completedAt" FROM academy_progress WHERE actor_id=$1 ORDER BY completed_at',[actor.id])).rows;
   const session=(await c.query(`SELECT id,lab,state,runtime,expires_at AS "expiresAt",clock_timestamp() AS "serverTime" FROM academy_sessions
    WHERE actor_id=$1 AND expires_at>clock_timestamp()`,[actor.id])).rows[0]??null;
   return {learning:await learning(c,actor.id),labs:labs.map(({id,course,title,lesson,goal,actions})=>({id,course,title,lesson,goal,actions})),progress,session};
  });
 }
 async change(actor:Actor,key:string,input:Input){
  return transaction(this.db,async c=>{
   await authorize(c,actor);
   const scope='POST /v1/academy';
   const r=await replay(c,actor,scope,key,input);
   if(r.existing)return r.existing;
   await c.query('DELETE FROM academy_sessions WHERE actor_id=$1 AND expires_at<=clock_timestamp()',[actor.id]);
   const session=(await c.query('SELECT id,lab,state FROM academy_sessions WHERE actor_id=$1',[actor.id])).rows[0];
   const lab=labs.find(item=>item.id===(input.action==='begin'?input.lab:session?.lab));
   if(!lab||('id' in input&&session?.id!==input.id))throw new ApiError(404,'LAB_UNAVAILABLE','Sandbox ended or expired. Start a new lab.');
   let notice='';
   if(input.action==='begin'){
    requireState(!session,'Finish or end the current sandbox first.');
    await placement(c,'lab');
    await c.query(`INSERT INTO academy_sessions(actor_id,id,lab,state,expires_at)
     VALUES($1,$2,$3,$4,clock_timestamp()+interval '30 minutes')`,[actor.id,randomUUID(),lab.id,lab.initial]);
    notice='Sandbox ready.';
   }else if(input.action==='run'||input.action==='reset'){
    const state=input.action==='reset'?lab.initial:session.state;
    if(input.action==='run')run(lab,state,input.step);
    await c.query('UPDATE academy_sessions SET state=$2 WHERE id=$1',[session.id,state]);
    notice=input.action==='run'?lab.actions[input.step]+' completed.':'Sandbox reset.';
   }else{
    if(input.action==='check'){
     const remaining=Object.entries(lab.checks).filter(([field,value])=>session.state[field]!==value);
     requireState(!remaining.length,'Check these targets: '+remaining.map(([field,value])=>field+' → '+value).join(', '));
     await c.query('INSERT INTO academy_progress(actor_id,lab) VALUES($1,$2) ON CONFLICT DO NOTHING',[actor.id,lab.id]);
     notice=lab.title+' completed. Progress saved.';
    }else notice='Sandbox ended.';
    await c.query('DELETE FROM academy_sessions WHERE id=$1',[session.id]);
   }
   const result={notice};
   await remember(c,actor,scope,key,r.hash,result);
   return result;
  });
 }
}
