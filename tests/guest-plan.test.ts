import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installer,installerHash,guestPlan} from '../packages/control-plane/guest-plan.js';
const receipt={image:installer,sha512:installerHash,integrityVerified:true,primaryKey:'DF9B9C49EAA9298432589D76DA87E80D6294BE9B'};
test('guest worksheet rejects substituted media and non-Boolean evidence',()=>{
 for(const patch of [{image:'disk.raw'},{integrityVerified:'true'},{sha512:'bad'},{primaryKey:''}])
  assert.throws(()=>guestPlan({...receipt,...patch},{}));
});
test('operator input cannot enable boot or change the planned disk',()=>{
 const p=guestPlan(receipt,{bundleVerified:true,versionConfirmed:true,bootAllowed:true,readOnly:false});
 assert.ok(!p.missing.includes('versionConfirmed')&&p.missing.includes('separateApproval'));
 assert.ok(p.supervision.pending.includes('baselineFresh'));
 assert.equal(p.profile.disk.bytes,12*1024**3);
 assert.equal(p.profile.disk.readOnly,true);
 assert.equal(p.supervision.bootAllowed||p.guestDiskCreated||p.provisioningAllowed||p.pairingAllowed,false);
});

import {attendedReview} from '../packages/control-plane/guest-plan.js';
test('two copies plus host reserve and a single observation never clear supervision',()=>{
 const p=guestPlan(receipt,{versionConfirmed:true,acConnected:false});
 const r=attendedReview(p,{freeGiB:84.92,availableMiB:3125,acSleepMinutes:30,seaBiosPresent:true});
 assert.equal(r.diskMarginGiB,40.92);
 assert.equal(r.bootAllowed,false);
 assert.ok(r.hold.includes('acConnected')&&r.hold.includes('standardMemoryRepeat'));
 const low=attendedReview(p,{freeGiB:43.99,availableMiB:3071,acSleepMinutes:10});
 for(const key of ['firmware','diskSpace','snapshotMemory','sleepWindow'])assert.ok(low.hold.includes(key));
 assert.throws(()=>attendedReview(p,{freeGiB:'85'}));
});
