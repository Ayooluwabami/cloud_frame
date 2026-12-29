import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {compatibility} from '../packages/control-plane/p256-review.js';
import {readinessStates} from '../packages/control-plane/offline-policy.js';
import {recordTime,readTimeHealth,readTimeHistory} from '../packages/control-plane/time-health.js';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {database} from '../packages/control-plane/database.js';
import {config} from '../packages/control-plane/config.js';
import {requestTemplate,compareRelay,comparePhoto,compareClocks,checkCertificate,sshIdentity,type ClockEvidence} from '../packages/control-plane/pairing.js';
import {uuidPattern} from '../packages/contracts/schemas.js';

const [action,id,pin]=process.argv.slice(2);
if(!id||!uuidPattern.test(id)||!['verify-csr','check','clock','photo','pin','prepare','relay','time'].includes(action??''))throw Error('Use npm run pairing -- verify-csr|check|clock|photo|pin|prepare|relay|time HOST_UUID [verified-ssh-fingerprint]');
const db=database(config().url);
const host=await db.query(`SELECT label, fingerprint IS NOT NULL AS paired, coalesce(received_at>now()-interval '90 seconds',false) AS online FROM infrastructure_hosts WHERE id=$1`,[id]).then(r=>r.rows[0]).finally(()=>db.end());
if(!host)throw Error('Host is not registered');
const dir='.local/pairing/'+id;
mkdirSync(dir,{recursive:true,mode:0o700});
const clockFile=dir+'/clock.json',pinFile=dir+'/ssh-pin.txt',key='/etc/ssh/ssh_host_ed25519_key.pub';
function write(path:string,value:string){writeFileSync(path,value+'\n',{mode:0o600});}
if(action==='verify-csr'){
 const file=dir+'/replacement.der',receipt=dir+'/csr-review.json';
 if(!pin||!/^[0-9a-f]{64}$/i.test(pin))throw Error('Pass the independently reported DER SHA-256');
 const result=execFileSync('python3',['scripts/verify-csr.py',file,pin,id,host.label],{encoding:'utf8'});
 const checked=JSON.parse(result);
 if(checked.sha256!==createHash('sha256').update(readFileSync(file)).digest('hex'))throw Error('CSR changed during verification');
 write(receipt,result.trim());
 console.log(checked);
}else if(action==='time'){
 if(!pin)throw Error('Supply sanitized Windows Time JSON');
 console.log(recordTime(id,JSON.parse(pin)));
}else if(action==='prepare'){
 const profile=readFileSync('apps/host-agent/preflight/tunnel.conf.example','utf8')
  .replace('MAC_PRIVATE_HOSTNAME','MacBook-Pro.local').replace('~/.ssh/cloud-frame-tunnel','~/.ssh/cloudframe_dell01');
 if(host.label!=='dell-01')throw Error('This profile is for dell-01 only');
 write(dir+'/tunnel-review.conf',profile);
 write(dir+'/sshd-review.conf',readFileSync('apps/host-agent/preflight/sshd-match.example','utf8'));
 write(dir+'/ca-review.cnf',readFileSync('infra/telemetry-ca.cnf.example','utf8').replace('HOST_UUID',id));
 write(dir+'/client-request.inf.example',requestTemplate(id,host.label));
 console.log('Review copies only. No credentials or connections created.');
}else if(action==='relay'){
 const data={hostId:id,sentUtc:pin??'',windowsUtc:process.argv[5]??'',receivedUtc:process.argv[6]??''};
 const result=compareRelay(data,id);
 write(dir+'/relay.json',JSON.stringify(data));
 console.log(result);
}else if(action==='photo'){
 const windowsUtc=process.argv[5];
 if(!pin||!windowsUtc)throw Error('Supply Mac UTC and Windows UTC from one photo, both in ISO UTC including milliseconds');
 const evidence={method:'photo' as const,hostId:id,macUtc:pin,windowsUtc};
 const result=comparePhoto(evidence,id);
 write(dir+'/photo.json',JSON.stringify(evidence));
 console.log(result);
 if(!result.fresh||!result.withinTarget)process.exitCode=1;
}else if(action==='clock'){
 if(!process.stdin.isTTY)throw Error('Use an interactive Mac terminal');
 const tty=createInterface({input:process.stdin,output:process.stdout});
 try{
  await tty.question('Prepare Windows clock helper. Press Enter on Mac to start. ');
  const before=performance.now(),startUtc=new Date().toISOString();
  await tty.question('Capture on Windows NOW, then immediately press Enter here. ');
  const endUtc=new Date().toISOString(),elapsedMs=performance.now()-before;
  const windowsUtc=(await tty.question('Windows UTC including milliseconds and Z: ')).trim();
  const evidence={hostId:id,startUtc,endUtc,elapsedMs,windowsUtc};
  const check=compareClocks(evidence,id);
  write(clockFile,JSON.stringify(evidence));
  console.log(check);
  if(!check.withinTarget||!check.fresh)process.exitCode=1;
 }finally{tty.close();}
}else if(action==='pin'){
 const verified=sshIdentity(key,pin??'');
 if(existsSync(pinFile)&&readFileSync(pinFile,'utf8').trim()!==pin)throw Error('Pin changed. Review rotation separately.');
 write(pinFile,verified.fingerprint);
 write(dir+'/cloud-frame-known-hosts','cloud-frame-telemetry '+verified.publicKey);
 console.log('Public SSH pin staged locally only.');
}else{
 const checks:Record<string,unknown>={windowsTime:readTimeHealth(id)};
 function inspect(name:string,path:string,read:()=>unknown){
  if(!existsSync(path)){checks[name]='pending';return;}
  try{checks[name]=read();}catch(e){checks[name]={failed:e instanceof Error?e.message.split('\n')[0]:'Review required'};}
 }
 inspect('relay',dir+'/relay.json',()=>compareRelay(JSON.parse(readFileSync(dir+'/relay.json','utf8')),id));
 inspect('photo',dir+'/photo.json',()=>comparePhoto(JSON.parse(readFileSync(dir+'/photo.json','utf8')),id));
 inspect('clock',clockFile,()=>compareClocks(JSON.parse(readFileSync(clockFile,'utf8')) as ClockEvidence,id));
 inspect('ssh',pinFile,()=>sshIdentity(key,readFileSync(pinFile,'utf8').trim()).fingerprint);
 for(const role of ['client','server'] as const)inspect(role,'.local/host-tls/'+role+'.pem',()=>checkCertificate('.local/host-tls',id,role,host.label));
 const clock=checks.clock as Partial<ReturnType<typeof compareClocks>>|undefined;
 const states=readinessStates(host,readTimeHistory(id).samples.some(s=>s.intervalResult==='automatic'&&s.valid),
   clock?.fresh===true&&clock?.withinTarget===true);
 const evidence=dir+'/review.json';
 const report={states,p256:compatibility(id,host.label),review:existsSync(evidence)?JSON.parse(readFileSync(evidence,'utf8')):null,host:host.label,hostId:id,checkedUtc:new Date().toISOString(),paired:host.paired,checks,
  manualChecks:['Both time sources synchronized','SSH account and effective restrictions','Windows server trust','Client fingerprint independently verified','Separate approval'],
  livePairingAuthorized:false,schedulable:false};
 write(dir+'/preflight.json',JSON.stringify(report,null,2));
 console.log(report);
}
