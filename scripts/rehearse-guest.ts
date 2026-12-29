import {guestRehearsal,type Frame} from '../packages/control-plane/guest-rehearsal.js';
const sample=(elapsed:number)=>({elapsed,uptime:elapsed+1000,available:3200,commitPercent:55,healthy:true,pagingPressure:false});
const pre=Array.from({length:11},(_,i)=>sample(i*30));
const overlay={diskReadOnly:true,lowerReadOnly:true,rootType:'overlay',upperType:'tmpfs',workType:'tmpfs',
 sameFilesystem:true,distinctDirectories:true,limitMiB:64,usedMiB:10,writeProbeVolatile:true};
function scenario(name:string,patch:Partial<Frame>,delay:number|null=20,unchanged=true){
 const frames:Frame[]=Array.from({length:60},(_,i)=>({...sample(305+i*5),available:2048,ac:true,
  attended:true,consoleReady:i>=4,overlay,...(i===8?patch:{})}));
 const r=guestRehearsal(pre,frames,delay,true,unchanged);
 return {name,decision:r.state,stopSeconds:r.at===undefined?null:r.at-300,shutdown:r.shutdown,outcome:r.outcome};
}
console.log(JSON.stringify({mode:'synthetic only',bootAllowed:false,scenarios:[
 scenario('normal',{}),scenario('missing overlay',{overlay:null}),scenario('writable root',{overlay:{...overlay,lowerReadOnly:false}}),
 scenario('full tmpfs',{overlay:{...overlay,usedMiB:64}}),scenario('power loss',{ac:false}),scenario('operator absent',{attended:false}),
 scenario('memory pressure',{available:1400}),scenario('confirmation overdue',{},61),scenario('disk hash changed',{},20,false)
]},null,2));
