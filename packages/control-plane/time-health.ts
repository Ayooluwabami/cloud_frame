import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {uuidPattern} from '../contracts/schemas.js';
import {freshnessMs} from './pairing.js';

export type TimeSample={hostId:string;observedUtc:string;lastSyncUtc:string|null;source:string;leap:number;stratum:number;error:number;polling?:"fixed"|"adaptive";
 intervalStartUtc?:string;intervalResult?:'automatic'|'interrupted'|'no_sync'};
function stamp(value:unknown):value is string{
 return typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
}
function validate(id:string,s:TimeSample){
 if(!uuidPattern.test(id)||s.hostId!==id||!stamp(s.observedUtc)||
    (s.lastSyncUtc!==null&&(!stamp(s.lastSyncUtc)||s.lastSyncUtc>s.observedUtc))||
    typeof s.source!=='string'||!/^[a-z0-9._-]{1,100}$/i.test(s.source)||
    ![s.error,s.stratum,s.leap].every(n=>Number.isSafeInteger(n)&&n>=0)||
    s.leap>3||s.stratum>16||(s.polling!==undefined&&!['fixed','adaptive'].includes(s.polling))||
    Object.keys(s).some(k=>!['hostId','observedUtc','lastSyncUtc','source','leap','error','stratum','polling','intervalStartUtc','intervalResult'].includes(k)))throw Error('Invalid Windows Time evidence');
 if(s.intervalStartUtc!==undefined||s.intervalResult!==undefined){
  if(!stamp(s.intervalStartUtc)||s.intervalStartUtc >= s.observedUtc||
     !['automatic','interrupted','no_sync'].includes(s.intervalResult??'')||
     (s.intervalResult==='automatic'&&(!validSync(s)||s.polling!=='adaptive'||s.lastSyncUtc===null||s.lastSyncUtc <= s.intervalStartUtc))||
     (s.intervalResult==='no_sync'&&s.lastSyncUtc&&s.lastSyncUtc > s.intervalStartUtc))
   throw Error('Inconsistent poll interval');
 }
}
function validSync(s:TimeSample){
 return s.error===0&&s.leap===0&&s.stratum>=1&&s.stratum<=15&&s.lastSyncUtc!==null&&s.source!=='unknown';
}
export function timeHealth(id:string,history:TimeSample[],now=Date.now()){
 const current=history.at(-1);
 if(!current)return {intervalResult:'unverified',intervalStartUtc:null,polling:'unknown',state:'unknown',observedUtc:null,lastSyncUtc:null,error:null,successfulSyncs:0};
 const successes=new Set<string>();
 let previous='',previousSync='',peer='',polling='';
 for(const s of history){
  validate(id,s);
  if(s.observedUtc<=previous)throw Error('Windows Time observations out of order');
  previous=s.observedUtc;
  if(peer!==s.source||polling!==(s.polling??'unknown')||!validSync(s)||previousSync>(s.lastSyncUtc??''))successes.clear();
  if(validSync(s))successes.add(s.lastSyncUtc!);
  previousSync=s.lastSyncUtc??'';
  peer=s.source;
  polling=s.polling??'unknown';
 }
 const age=now-Date.parse(current.observedUtc);
 const state=age<0||age>=freshnessMs?'expired':!validSync(current)?'unhealthy':successes.size<2?'recovering':'repeated-sync';
 return {intervalResult:current.intervalResult??'unverified',intervalStartUtc:current.intervalStartUtc??null,polling,state,observedUtc:current.observedUtc,lastSyncUtc:current.lastSyncUtc,error:current.error,successfulSyncs:successes.size};
}
function path(id:string){
 if(!uuidPattern.test(id))throw Error('Invalid host');
 return '.local/pairing/'+id+'/windows-time.json';
}
function history(id:string):TimeSample[]{
 try{
  const data=JSON.parse(readFileSync(path(id),'utf8'));
  if(!Array.isArray(data))throw Error('Expected Windows Time history');
  return data;
 }catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e;}
}
export function readTimeHealth(id:string){
 try{return timeHealth(id,history(id));}catch{return {...timeHealth(id,[]),state:'invalid'};}
}
export function recordTime(id:string,input:TimeSample){
 const entries=history(id);
 validate(id,input);
 if(entries.at(-1)?.observedUtc===input.observedUtc){
  if(Object.keys(entries.at(-1)!).length!==Object.keys(input).length||!Object.entries(input).every(([k,v])=>entries.at(-1)?.[k as keyof TimeSample]===v))throw Error('Conflicting observation');
 }else entries.push(input);
 const result=timeHealth(id,entries);
 if(Date.parse(input.observedUtc)>Date.now()+5000)throw Error('Future observation');
 const temp=path(id)+'.'+process.pid+'.tmp';
 writeFileSync(temp,JSON.stringify(entries.slice(-120),null,2)+'\n',{mode:0o600});
 renameSync(temp,path(id));
 return result;
}

export function readTimeHistory(id:string){
 try{
  const rows=history(id);
  const windowsTime=timeHealth(id,rows);
  const samples=rows.slice(-20).reverse().map(row=>({
   intervalResult:row.intervalResult??'unverified',intervalStartUtc:row.intervalStartUtc??null,
   observedUtc:row.observedUtc,lastSyncUtc:row.lastSyncUtc,error:row.error,leap:row.leap,
   stratum:row.stratum,polling:row.polling??'unknown',valid:validSync(row)
  }));
  return {windowsTime,samples};
 }catch{return {windowsTime:{...timeHealth(id,[]),state:'invalid'},samples:[]};}
}
