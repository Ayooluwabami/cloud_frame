// Generates a review document only. There is no disk writer or VM adapter.
import {qemuPlan,supervision} from './qemu-preview.js';
export const installer='debian-13.8.0-amd64-netinst.iso';
export const installerHash='825d85a068532854f81c2d99a1890d8dfa969beeafd2ace976d86fb22ca5a3b0e4012f8b681682e668db3b883bd5f4e3dcdbdb2685f945a27aef0230558eaadb';
export function guestPlan(receipt:Record<string,unknown>,inventory:Record<string,unknown>){
 const profile=qemuPlan();
 if(receipt.image!==installer||receipt.sha512!==installerHash||receipt.integrityVerified!==true||
    receipt.primaryKey!=='DF9B9C49EAA9298432589D76DA87E80D6294BE9B')throw Error('Unexpected installer receipt');
 const gate=supervision(inventory);
 const missing=['isolatedBuilder','offlinePackageSet','guestDiskDigest','consoleTest','poweroffTest',
  'tcgOverheadMeasured','versionConfirmed','standardMemoryRepeat','separateApproval'].filter(k=>inventory[k]!==true);
 return {mode:'plan only',installer,installerHash,profile,
  futureBuild:{firmware:'SeaBIOS',partition:'MBR, one bootable Linux partition',loader:'GRUB i386-pc',
   root:'ext4 read-only after clean shutdown',volatile:'RAM-backed overlay for writes',
   serial:'ttyS0,115200n8',networkDevices:0,desktop:false,swap:false,hostMounts:false},
  steps:['Reverify installer and offline package sources','Review isolated build destination and available space',
   'Prepare minimal amd64 system only after separate authorization','Verify offline console and poweroff in an approved validation environment',
   'Record clean disk size, SHA-256 and provenance','Use a disposable read-only copy for the attended trial'],
  supervision:gate,missing,guestDiskCreated:false,provisioningAllowed:false,pairingAllowed:false};
}

// Historical snapshots inform planning only. Live readiness always requires new evidence.
export function attendedReview(plan:ReturnType<typeof guestPlan>,snapshot:Record<string,unknown>){
 const n=(key:string)=>{
  const value=snapshot[key];
  if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Error('Invalid observation '+key);
  return value;
 };
 const diskRequiredGiB=2*plan.profile.diskGiB+20;
 const diskMarginGiB=Number((n('freeGiB')-diskRequiredGiB).toFixed(2));
 const minimumAwakeMinutes=15;
 const hold=[...plan.missing,...plan.supervision.pending];
 if(diskMarginGiB<0)hold.push('diskSpace');
 if(n('availableMiB')<3072)hold.push('snapshotMemory');
 if(n('acSleepMinutes')!==0&&n('acSleepMinutes')<minimumAwakeMinutes)hold.push('sleepWindow');
 if(snapshot.seaBiosPresent!==true)hold.push('firmware');
 return {mode:'historical review',diskRequiredGiB,diskMarginGiB,minimumAwakeMinutes,
  hold,bootAllowed:false,launchCommand:null,
  stopRules:{...plan.supervision,criticalAvailableMiB:1536,criticalCommitPercent:90,
   pressureBelowMiB:1792,pressureCommitPercent:85,pressureDurationSeconds:15,maxGapSeconds:6}};
}
