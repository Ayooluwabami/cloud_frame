import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {qemuReview,qemuPlan,qemuRehearsals,validatePlan} from '../packages/control-plane/qemu-preview.js';
import {verifyQemu} from '../packages/control-plane/qemu-integrity.js';

test('TCG does not trust inventory overrides or Hyper-V permissions',()=>{
 const now=Date.now(),observedUtc=new Date(now).toISOString();
 const r=qemuReview('demo',{hostId:'demo',rows:[[observedUtc,3159,400]]},
  {hostId:'demo',observedUtc,qemuPresent:'true',managementAccess:true,executableSha256:'a'.repeat(64),
   provisioningAllowed:true,windowsX64:true,standardUser:true},null,now);
 for(const gap of ['qemuPresent','executionPermitted','bundleVerified','executable integrity','restoreVerified','standard memory survey'])
  assert.ok(r.checksOutstanding.includes(gap));
 assert.ok(!r.checksOutstanding.includes('managementAvailable'));
 assert.equal(r.provisioningAllowed||r.schedulable||r.pairingAllowed||r.config.hostProcessAllowed,false);
});
test('resource and device overrides are rejected before simulation',()=>{
 const p=qemuPlan();
 for(const change of [{vcpu:2},{guestMiB:1024},{networkDevices:1},{shares:true},{disk:{...p.disk,readOnly:false}},
  {disk:{...p.disk,bytes:13*1024**3}},{extraArgs:[]},{accelerator:'whpx'},{hostProcessAllowed:true}]){
  assert.throws(()=>validatePlan({...p,...change}));
 }
});
test('TCG lifecycle covers boot rejection, recovery and retained artifacts',()=>{
 const runs=qemuRehearsals(qemuPlan());
 assert.deepEqual(runs.map(r=>r.outcome),['simulation complete','aborted','unresolved','recovery pending','held']);
 assert.ok(runs.every(r=>!r.retryAllowed&&!r.deleteAllowed&&!r.config.dispatchAllowed));
 assert.ok(runs[2]?.stages.includes('retain artifacts'));
});
test('offline file verification checks pin and AMD64 headers without executing bytes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'cf-test-')),path=join(dir,'qemu-system-x86_64.exe');
 const b=Buffer.alloc(128);
 b.writeUInt16LE(0x5a4d);b.writeUInt32LE(64,60);b.writeUInt32LE(0x4550,64);
 b.writeUInt16LE(0x8664,68);b.writeUInt16LE(2,86);b.writeUInt16LE(0x20b,88);
 const pin=()=>createHash('sha256').update(b).digest('hex');
 await writeFile(path,b,{mode:0o600});
 t.after(async()=>{await unlink(path);await rmdir(dir);});
 assert.equal(await verifyQemu(path,pin()),pin());
 await assert.rejects(verifyQemu(path,'0'.repeat(64)),/digest/);
 await assert.rejects(verifyQemu(path,'bad'));
 b.writeUInt16LE(0x14c,68);await writeFile(path,b);
 await assert.rejects(verifyQemu(path,pin()),/AMD64/);
});

import {supervision,supervisionDecision} from '../packages/control-plane/qemu-preview.js';
test('supervision requires explicit evidence and cannot authorize a boot',()=>{
 const check=supervision({operatorPresent:'yes',bootAllowed:true,acConnected:false});
 assert.ok(check.pending.includes('operatorPresent')&&check.pending.includes('acConnected'));
 assert.equal(check.bootAllowed||check.repeatAllowed,false);
 assert.equal(supervisionDecision(179,false,true,true,true),'await serial console');
 assert.equal(supervisionDecision(180,false,true,true,true),'stop console timeout');
 assert.equal(supervisionDecision(180,true,true,true,true),'inspect offline guest');
 assert.equal(supervisionDecision(300,true,true,true,true),'stop time limit');
 assert.equal(supervisionDecision(20,true,false,true,true),'stop supervision lost');
 assert.equal(supervisionDecision(20,true,true,false,true),'stop supervision lost');
 assert.equal(supervisionDecision(20,true,true,true,false),'stop monitoring fault');
});
