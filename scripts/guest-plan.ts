import {readFileSync,createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {attendedReview,guestPlan,installer,installerHash} from '../packages/control-plane/guest-plan.js';
const root='.local/media-1229/';
const receipt=JSON.parse(readFileSync(root+'media-receipt.json','utf8'));
const hash=createHash('sha512');
for await(const block of createReadStream(root+installer))hash.update(block);
if(hash.digest('hex')!==installerHash)throw Error('Installer changed');
const evidence=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')):{};
const plan=guestPlan(receipt.installer,evidence);
if(process.argv[3]){
 const snapshot=JSON.parse(readFileSync(process.argv[3],'utf8'));
 if(!evidence.hostId||snapshot.hostId!==evidence.hostId)throw Error('Host mismatch');
 console.log(JSON.stringify({...plan,snapshot,review:attendedReview(plan,snapshot)},null,2));
}else console.log(JSON.stringify(plan,null,2));
