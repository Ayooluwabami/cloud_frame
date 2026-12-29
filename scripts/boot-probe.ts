import {readFileSync,statSync} from 'node:fs';
import {uuidPattern} from '../packages/contracts/schemas.js';
import {reviewProbe,rehearse,lifecycle} from '../packages/control-plane/boot-probe.js';
import {qemuReview,qemuRehearsals} from '../packages/control-plane/qemu-preview.js';
import {verifyQemu} from '../packages/control-plane/qemu-integrity.js';
const [id,file,provider='hyper-v',exe,pin,...extra]=process.argv.slice(2);
if(extra.length||!['hyper-v','qemu-tcg'].includes(provider)||((exe!==undefined||pin!==undefined)&&
 (provider!=='qemu-tcg'||!exe||!pin)))throw Error('Expected hyper-v or qemu-tcg [EXE SHA256]');
if(!id||!uuidPattern.test(id)||!file)throw Error('Supply HOST_UUID INVENTORY_JSON');
function read(path:string){
 const info=statSync(path);
 if(!info.isFile()||info.size>16384)throw Error('Expected a local JSON file up to 16 KiB');
 return JSON.parse(readFileSync(path,'utf8'));
}
const survey=read('.local/pairing/'+id+'/memory-survey.json'),inventory=read(file);
if(provider==='qemu-tcg'){
 const report=qemuReview(id,survey,inventory,exe&&pin?await verifyQemu(exe,pin):null);
 console.log(JSON.stringify({report,syntheticOnly:qemuRehearsals(report.config)},null,2));
}else{
const report=reviewProbe(id,survey,inventory);
const sample=(elapsed:number,available:number)=>({elapsed,uptime:600+elapsed,available,
 commitPercent:55,pagingPressure:false,healthy:true});
const pre=Array.from({length:11},(_,i)=>sample(i*30,2800));
const run=Array.from({length:60},(_,i)=>sample(305+i*5,2032));
const cases=[rehearse(pre,run,20),rehearse(pre,[sample(305,1500)],12),rehearse(pre,[sample(305,1900)],null)];
console.log(JSON.stringify({report,syntheticOnly:cases.map(c=>lifecycle(c,true))},null,2));
}
