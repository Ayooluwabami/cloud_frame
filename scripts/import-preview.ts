import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {config} from '../packages/control-plane/config.js';
import {uuidPattern} from '../packages/contracts/schemas.js';

const [id,file,expected]=process.argv.slice(2);
if(!id||!uuidPattern.test(id)||!file||!expected||!/^[a-f0-9]{64}$/i.test(expected))
 throw Error('Supply HOST_UUID FILE EXPECTED_SHA256');
const info=statSync(file);
if(!info.isFile()||info.size>8192)throw Error('Expected a preview file up to 8 KiB');
const data=readFileSync(file);
const digest=createHash('sha256').update(data).digest('hex');
if(digest!==expected.toLowerCase())throw Error('Transfer digest mismatch');
const packet=JSON.parse(data.toString('utf8'));
if(packet?.kind!=='cloud-frame.preview.v1'||packet.hostId!==id)throw Error('Host or file type mismatch');
const response=await fetch('http://127.0.0.1:4310/v1/hosts/'+id+'/previews',{
 method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
 headers:{Authorization:'Bearer '+config().operator,'Content-Type':'application/json','Idempotency-Key':digest},
 body:data
});
if(!response.ok)throw Error('Local preview rejected: HTTP '+response.status);
const receipt=await response.json();
if(receipt.hostId!==id||receipt.sampleId!==packet.sample?.sampleId||receipt.source!=='offline'||
 receipt.schedulable!==false||receipt.authenticatedHost!==false||receipt.countsTowardLiveReadiness!==false)
 throw Error('Unexpected preview receipt');
console.log(JSON.stringify(receipt,null,2));
