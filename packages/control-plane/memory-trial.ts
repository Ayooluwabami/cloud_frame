export type Reading={observedUtc:string;availableMiB:number;uptimeSeconds:number;receivedMs:number};
const minimumMiB=3072,requiredSeconds=300,maxGapMs=45000;
export function memoryTrial(newestFirst:Reading[],now=Date.now()){
 const latest=newestFirst[0];
 const base={minimumMiB,requiredSeconds,seconds:0,observations:0,lowestMiB:null as number|null};
 if(!latest)return {...base,state:'pending'};
 if(now-latest.receivedMs>maxGapMs||latest.receivedMs>now)return {...base,state:'expired'};
 if(latest.availableMiB<minimumMiB)return {...base,state:'below',lowestMiB:latest.availableMiB,observations:1};
 let previous=latest,seconds=0,observations=1,lowestMiB=latest.availableMiB;
 for(const earlier of newestFirst.slice(1)){
  const receivedGap=previous.receivedMs-earlier.receivedMs;
  const observedGap=Date.parse(previous.observedUtc)-Date.parse(earlier.observedUtc);
  const uptimeGap=previous.uptimeSeconds-earlier.uptimeSeconds;
  if(earlier.availableMiB<minimumMiB||receivedGap<=0||receivedGap>maxGapMs||
     !(observedGap>0&&observedGap<=maxGapMs)||uptimeGap<=0||uptimeGap>45||
     Math.abs(observedGap-uptimeGap*1000)>2000)break;
  observations++;
  lowestMiB=Math.min(lowestMiB,earlier.availableMiB);
  seconds=Math.floor(Math.min((latest.receivedMs-earlier.receivedMs)/1000,
    (Date.parse(latest.observedUtc)-Date.parse(earlier.observedUtc))/1000,latest.uptimeSeconds-earlier.uptimeSeconds));
  if(seconds>=requiredSeconds)break;
  previous=earlier;
 }
 return {minimumMiB,requiredSeconds,seconds,observations,lowestMiB,state:seconds>=requiredSeconds?'met':'collecting'};
}

// Unauthenticated historical samples. No receipt clock or admission decision.
export function offlineMemory(id:string,record:any,now=Date.now()){
 if(record?.hostId!==id||!Array.isArray(record.rows)||!record.rows.length||record.rows.length>120)return null;
 let previous=0,previousUptime=0,first=0,firstUptime=0,lowest=Infinity;
 let available=0,qualifying=0;
 let priorBootMiB:number|null=null;
 for(const row of record.rows){
  if(!Array.isArray(row)||row.length!==3)return null;
  const [utc,mib,uptime]=row;
  if(typeof utc!=='string'||!Number.isSafeInteger(mib)||mib<0||!Number.isSafeInteger(uptime)||uptime<0)return null;
  const at=Date.parse(utc);
  if(!Number.isFinite(at)||new Date(at).toISOString()!==utc||at<=previous||at>now+5000)return null;
  const gap=at-previous,elapsed=uptime-previousUptime;
  // Only compare against the last reading before an observed uptime reset.
  if(previous&&elapsed<0&&at-uptime*1000>previous)priorBootMiB=available;
  if(mib<minimumMiB||gap>maxGapMs||elapsed<=0||elapsed>45||Math.abs(gap-elapsed*1000)>2000){
   qualifying=0;first=0;
  }
  if(mib>=minimumMiB){
   if(!qualifying){first=at;firstUptime=uptime;}
   qualifying++;
  }
  lowest=Math.min(lowest,mib);available=mib;previous=at;previousUptime=uptime;
 }
 const seconds=qualifying?Math.floor(Math.min((previous-first)/1000,previousUptime-firstUptime)):0;
 return {priorBootMiB,changeMiB:priorBootMiB===null?null:available-priorBootMiB,
  observedUtc:new Date(previous).toISOString(),minimumMiB,requiredSeconds,availableMiB:available,
  gapMiB:Math.max(0,minimumMiB-available),lowestMiB:lowest,seconds,observations:record.rows.length,
  sustained:seconds>=requiredSeconds,countsTowardLiveReadiness:false};
}

// Compare a named baseline with subsequent samples in the same boot only.
// A long sampling pause is allowed here but never counts toward stability.
export function memoryComparison(rows:[string,number,number][],baselineUtc:string){
 const index=rows.findIndex(([utc])=>utc===baselineUtc);
 if(index<0||index===rows.length-1)return null;
 const [,baselineMiB,uptime]=rows[index]!;
 const after=rows.slice(index+1);
 let last=uptime;
 for(const [utc,,seconds] of after){
  if(seconds<=last||Math.abs(Date.parse(utc)-Date.parse(baselineUtc)-(seconds-uptime)*1000)>2000)return null;
  last=seconds;
 }
 const values=after.map(row=>row[1]);
 const latestMiB=values[values.length-1]!;
 return {baselineUtc,baselineMiB,latestMiB,deltaMiB:latestMiB-baselineMiB,
  lowestAfterMiB:Math.min(...values),peakAfterMiB:Math.max(...values),
  samplesAfter:values.length,belowTarget:values.filter(value=>value<minimumMiB).length};
}
