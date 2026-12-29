'use strict';
const reviewDialog=$('host-review');
let reviewRequest=0,reviewRefresh;
function clearReview(){
 ++reviewRequest;clearTimeout(reviewRefresh);
 $('host-review-body').replaceChildren();
 $('export-review').onclick=null;
 if(reviewDialog.open)reviewDialog.close();
}
reviewDialog.addEventListener('close',clearReview);
$('close-review').onclick=()=>reviewDialog.close();

function reviewTime(value){
 return value?new Date(value).toISOString().replace('T',' ').slice(0,19):'—';
}
function drawReview(report){
 const content=$('host-review-body');
 const states={passed:'Passed',failed:'Failed',renew:'Renew soon',expired:'Expired',pending:'Pending',invalid:'Invalid',
  unhealthy:'Sync error',recovering:'One exchange','repeated-sync':'Multiple exchanges',unknown:'No evidence',review:'Manual review'};
 const polls={unverified:'Unverified',automatic:'Automatic sync observed',interrupted:'Interrupted',no_sync:'No new sync'};
 const checks=node('div',null,'review-checks');
 for(const [key,title] of Object.entries({registered:'Registered',clockVerified:'Automatic sync observed in history',
  comparisonFresh:'Fresh clock comparison passed',sshReady:'SSH ready',certificateReady:'Certificates ready',
  paired:'Paired',online:'Online',schedulable:'Schedulable'})){
  const line=node('div');
  line.append(node('span',title),node('strong',report.states[key]?'Yes':'No'));
  checks.append(line);
 }
 for(const [title,state] of [
  ['Windows Time',report.windowsTime.state],['Last poll interval',report.windowsTime.intervalResult],['Manual clock comparison',report.checks.clock],
  ['SSH host key pin',report.checks.ssh],['Client certificate',report.checks.client],['Server certificate',report.checks.server],
  ['Windows trust and SSH restrictions','review']
 ]){
  const line=node('div');
  line.append(node('span',title),node('strong',states[state]??polls[state],state));
  checks.append(line);
 }
 const wrap=node('div',null,'review-table');
 wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Clock observations in UTC');
 const table=node('table'),head=table.createTHead().insertRow(),body=table.createTBody();
 for(const title of ['Observed UTC','Last sync UTC','Polling','Stratum','Leap','Result','Interval start UTC','Poll evidence']){
  const th=node('th',title);th.scope='col';head.append(th);
 }
 for(const sample of report.samples){
  const tr=body.insertRow();
  for(const value of [reviewTime(sample.observedUtc),reviewTime(sample.lastSyncUtc),sample.polling,sample.stratum,sample.leap,
    sample.valid?'Healthy':sample.error?'Error '+sample.error:'Check source',reviewTime(sample.intervalStartUtc),polls[sample.intervalResult]]){
   tr.insertCell().textContent=String(value);
  }
 }
 wrap.append(table);
 const events=node('ol',null,'review-events');
 const names={registered:'Registered',reassessed:'Assessment updated',offline:'Offline sample imported',paired:'Certificate paired',revoked:'Certificate revoked',
  'host.active':'Resumed','host.draining':'Drain started','host.maintenance':'Maintenance started'};
 for(const event of report.events){
  const line=node('li');
  line.append(node('span',names[event.kind]??event.kind),node('small',reviewTime(event.at)+' UTC'));
  events.append(line);
 }
 const trial=report.memoryTrial;
 const memory=node('section',null,'trial-meter');
 const survey=report.offlineMemory;
 if(survey){
  memory.append(node('h3','Offline memory check · '+reviewTime(survey.observedUtc)+' UTC'),
   node('p',survey.availableMiB+' MiB available · '+(survey.gapMiB?survey.gapMiB+' MiB below target':'Target reached in last reading')),
   node('p',survey.seconds+' consecutive seconds at or above '+survey.minimumMiB+' MiB · '+survey.observations+' readings'),
   node('small','Lowest in survey · '+survey.lowestMiB+' MiB. Historical observations only.'));
  if(survey.priorBootMiB!=null)memory.append(node('p','Before restart · '+survey.priorBootMiB+
   ' MiB available. Change · '+(survey.changeMiB>0?'+':'')+survey.changeMiB+' MiB.'));
 }
 if(trial){
  const status={pending:'Awaiting authenticated samples',expired:'Sample stream expired',below:'Below threshold',collecting:'Collecting samples',met:'Observed threshold met'};
  const meter=node('progress');
  meter.max=trial.requiredSeconds;meter.value=Math.min(trial.seconds,meter.max);
  meter.setAttribute('aria-label','Seconds of qualifying memory samples');
  memory.append(node('h3','Free memory · '+status[trial.state]),
   node('p',trial.minimumMiB+' MiB minimum · '+trial.seconds+' of '+trial.requiredSeconds+' seconds observed'),meter,
   node('small',trial.lowestMiB===null?'Offline samples do not count toward the five-minute trial.':
    'Lowest reading '+trial.lowestMiB+' MiB · '+trial.observations+' samples · Gaps over 45 seconds reset the trial.'));
 }
 const ec=report.p256,win=ec.windows;
 const support=node('section');
 support.append(node('h3','ECDSA P-256 · Offline checks'),
  node('p','Validator · '+ec.activeProfile+' · Replacement CSR · '+ec.request+' · Certificate signing disabled.','review-lock'));
 const results=node('div',null,'review-checks');
 for(const [label,verified] of [['Mac TLS configuration',ec.tlsContext],['Mac signature verification',ec.signatureVerified],
  ['Windows TPM parameters',win.tpmParameters],['Windows provider advertises P-256',win.providerAdvertised],
  ['Windows agent selection reviewed',win.agentReviewed],['Client authentication tested',ec.handshakeTested]]){
  const line=node('div');
  line.append(node('span',label),node('strong',verified?'Confirmed':'Unverified'));
  results.append(line);
 }
 if(win.agentBuild==='different')support.append(node('p','Windows agent differs from Mac source. Review acknowledgement handling before testing.','review-lock'));
 support.append(node('p','Agent checksum · '+win.agentBuild));
 const agent=win.agentCheck;
 if(agent){
  support.append(node('h3',agent.verified?'Offline agent verified':'Agent checks incomplete'),
   node('p','Acknowledgements '+agent.passed+'/6 · Syntax '+(agent.syntax?'passed':'failed')+
    ' · Preview '+(agent.preview?'passed':'failed')+' · Rollback copy '+(agent.backup?'verified':'unverified')),
   node('small','Last checked '+reviewTime(agent.verifiedUtc)+' UTC · No live heartbeat'));
 }else if(win.agentBuild==='matched')support.append(node('p','Offline agent tests pending.'));
 support.append(results,node('small',win.observedUtc?'Windows evidence · '+reviewTime(win.observedUtc)+' UTC':'Windows evidence pending'));
 const scroll=content.scrollTop,x=content.querySelector('.review-table')?.scrollLeft??0;
 content.replaceChildren(node('p','Observation only · Live pairing disabled · No workload admission','review-lock'),
  probePanel(report),node('h3','Pairing checklist'),checks,
  node('small','Last preflight report · '+(report.checks.checkedUtc?reviewTime(report.checks.checkedUtc)+' UTC':'Not recorded')),
  support,memory,node('h3','Windows Time history'),
  node('p','Reports expire after five minutes. Repeated observations of one sync count once. Photo estimates do not clear sync errors.','muted'),
  report.samples.length?wrap:node('p','No clock observations available.'),
  node('h3','Recent host events'),report.events.length?events:node('p','No events recorded.'));
 content.scrollTop=scroll;wrap.scrollLeft=x;
 $('export-review').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.download=report.label+'-readiness.json';link.href=url;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
}
async function openReview(host,epoch){
 if(epoch!==sessionEpoch)return;
 const request=++reviewRequest;
 $('host-review-title').textContent=host.label+' · Host readiness';
 $('host-review-body').replaceChildren(node('p','Loading host records…'));
 $('export-review').hidden=true;
 reviewDialog.showModal();
 async function update(){
  if(request!==reviewRequest||epoch!==sessionEpoch||!reviewDialog.open)return;
  try{
   const report=await api('/v1/hosts/'+host.id+'/readiness');
   if(request!==reviewRequest||epoch!==sessionEpoch||!reviewDialog.open)return;
   drawReview(report);$('export-review').hidden=false;
   reviewRefresh=setTimeout(update,15000);
  }catch(error){
   if(request!==reviewRequest||epoch!==sessionEpoch)return;
   $('host-review-body').replaceChildren(node('p','Readiness data unavailable. Close and reopen to retry.'));
   $('export-review').hidden=true;
  }
 }
 await update();
}

$('preview-cleanup').onclick=()=>perform(async()=>{
 const selected=project,epoch=sessionEpoch;
 const target=$('cleanup-body');
 target.replaceChildren();
 const data=await api('/v1/projects/'+selected+'/cleanup-preview');
 if(epoch!==sessionEpoch||selected!==project||$('cleanup-tools').hidden)return;
 const meters=node('div',null,'cleanup-summary');
 for(const [title,values] of [['Reserved now',data.current],['Could release',data.released],['Would remain',data.remaining]]){
  const tile=node('div');
  tile.append(node('small',title),node('strong',values.cpu+' vCPU · '+values.memoryMiB+' MiB RAM'),
   node('span',values.diskMiB+' MiB disk'));
  meters.append(tile);
 }
 const sections=[node('p','Simulation preview · '+reviewTime(data.asOf)+' UTC','muted'),meters];
 const review=data.workloads.filter(w=>w.recommendation==='review');
 if(review.length)sections.push(node('p','Pending or uncertain operations keep their reservations. Check Activity before planning any changes.','review-lock'));
 const list=node('ul',null,'review-events');
 const labels={review:'Review operation',stop:'Could stop',keep:'Already stopped'};
 for(const w of data.workloads){
  const li=node('li');li.append(node('span',w.name+' · '+w.kind+' · '+w.state),node('strong',labels[w.recommendation]));list.append(li);
 }
 sections.push(node('h3','Compute'),list.children.length?list:node('p','No compute workloads.'));
 const disks=node('ul',null,'review-events');
 for(const d of data.volumes){
  const li=node('li');li.append(node('span',(d.name||'Disk '+d.id.slice(0,8))+' · '+d.state),node('strong',d.sizeMiB+' MiB'));disks.append(li);
 }
 sections.push(node('h3','Data and configuration kept'),disks);
 const retained=data.retained;
 const counts=[['stores','store'],['backups','backup'],['schedules','schedule'],['networks','network'],
  ['leases','IP lease'],['recipes','library item'],['secrets','secret']];
 sections.push(node('p',counts.map(([field,name])=>retained[field]+' '+name+(retained[field]===1?'':'s')).join(' · '),'muted'));
 target.replaceChildren(...sections);
 $('preview-cleanup').textContent='Refresh preview';
});

// Separate from the polling host cards so a refresh cannot change the selected host.
function openPreview(host,epoch){
 const modal=$('preview-import'),file=$('preview-file'),summary=$('preview-summary'),save=$('preview-save');
 $('preview-host').textContent=host.label+' · '+host.id;
 file.value='';summary.textContent='';save.hidden=true;
 $('preview-close').onclick=()=>modal.close();
 modal.onclose=()=>{file.value='';file.onchange=null;save.onclick=null;summary.textContent='';$('preview-host').textContent='';};
 file.onchange=async()=>{
  const selected=file.files[0];
  save.hidden=true;save.onclick=null;summary.textContent='';
  if(!selected)return;
  if(selected.size>8192){summary.textContent='Choose a file no larger than 8 KiB.';return;}
  try{
   const packet=JSON.parse(await selected.text());
   if(file.files[0]!==selected||!modal.open||epoch!==sessionEpoch)return;
   if(packet?.hostId!==host.id){summary.textContent='This file does not identify the selected host.';return;}
   const s=packet.sample;
   if(packet.kind!=='cloud-frame.preview.v1'||!s||Object.keys(packet).length!==3||
    Object.keys(s).length!==7||s.version!==1||typeof s.sampleId!=='string'||typeof s.observedUtc!=='string'||
    ![s.cpuPercent,s.availableMiB,s.freeBytes,s.uptimeSeconds].every(n=>Number.isSafeInteger(n)&&n>=0)||
    s.cpuPercent>100||new Date(s.observedUtc).toISOString()!==s.observedUtc)throw Error();
   summary.textContent=s.observedUtc+' · '+s.cpuPercent+'% CPU · '+s.availableMiB+' MiB RAM free · '+(s.freeBytes/2**30).toFixed(1)+' GiB disk free';
   save.hidden=false;
   save.onclick=()=>perform(async()=>{
    if(epoch!==sessionEpoch||!modal.open||file.files[0]!==selected)return;
    try{
     const receipt=await api('/v1/hosts/'+host.id+'/previews','POST',packet);
     if(epoch!==sessionEpoch||!modal.open||file.files[0]!==selected)return;
     save.hidden=true;
     summary.textContent=(receipt.stored?'Imported offline preview':'Already recorded')+' · '+receipt.sampleId;
     await showHosts(epoch);
    }catch(e){if(modal.open&&epoch===sessionEpoch&&file.files[0]===selected)summary.textContent=e.message;}
   });
  }catch{if(file.files[0]===selected)summary.textContent='Invalid preview. Use the offline export helper.';}
 };
 modal.showModal();
}

// Keep the local file selection across refreshes of this host's open dialog only.
function probePanel(report){
 const existing=$('host-review-body').querySelector('.probe-panel');
 if(existing?.dataset.host===report.id)return existing;
 const box=node('section',null,'probe-panel');
 box.dataset.host=report.id;
 const selector=node('select'),providerLabel=node('label','Simulation provider');
 selector.append(new Option('Hyper-V','hyper-v'),new Option('QEMU · TCG software emulation','qemu-tcg'));
 providerLabel.append(selector);
 const profile=node('p');
 const input=node('input'),label=node('label','Open local rehearsal JSON');
 input.type='file';input.accept='.json';label.append(input);
 const summary=node('div');summary.setAttribute('aria-live','polite');
 box.append(node('h3','Experimental Debian boot · Simulation only'),
  node('p','512 MiB static · 1 vCPU · 12 GiB disk · Network disconnected'),
  node('strong','Physical launch locked','review-lock'),providerLabel,profile,
  node('p','Choose a host:probe report to review offline. The file stays in this browser.'),label,summary);
 selector.onchange=()=>{
  input.value='';summary.replaceChildren();
  profile.textContent=selector.value==='qemu-tcg'
   ?'TCG · Single translation thread · Read-only raw disk · No host shares'
   :'Hyper-V · Local management required';
 };
 selector.onchange();
 const s=report.offlineMemory;
 if(s)box.append(node('small','Historical RAM minimum · '+s.lowestMiB+' MiB · Experimental floor 2,560 MiB'));
 input.onchange=async()=>{
  const file=input.files[0];summary.replaceChildren();
  if(!file)return;
  try{
   if(file.size>32768)throw Error();
   const {report:r,syntheticOnly:cases}=JSON.parse(await file.text());
   if(file!==input.files[0])return;
   const qemu=selector.value==='qemu-tcg';
   if((r.config.provider??'hyper-v')!==selector.value||r.hostId!==report.id||r.mode!=='offline review only'||r.provisioningAllowed!==false||
    r.schedulable!==false||r.pairingAllowed!==false||r.config.dispatchAllowed!==false||r.config.guestMiB!==512||
    !Array.isArray(r.checksOutstanding)||!Array.isArray(cases)||cases.length!==(qemu?5:3))throw Error();
   const labels={qemuPresent:'QEMU detected',standardUser:'Standard user',windowsX64:'Windows x64',
    executionPermitted:'Application control',privateDirectory:'Private work directory',bundleVerified:'Runtime bundle integrity',
    readOnlyGuestVerified:'Read-only boot support',tcgOverheadMeasured:'Emulation overhead',acConnected:'Connect AC power',awakeWindow:'Check sleep window',managementAvailable:'Management tools',
    managementAccess:'Account access',restoreVerified:'Restore test',imageVerified:'Debian image',shutdownVerified:'Guest shutdown',
    watchdogVerified:'Local watchdog',hypervisorPresent:'Hypervisor'};
   const grid=node('div',null,'review-checks');
   for(const gap of r.checksOutstanding){
    const line=node('div');line.append(node('span',Object.hasOwn(labels,gap)?labels[gap]:String(gap)),node('strong','Review','failed'));grid.append(line);
   }
   const results=node('ol',null,'review-events');
   for(const c of cases){
    if((c.config.provider??'hyper-v')!==selector.value||c.retryAllowed!==false||c.deleteAllowed!==false||c.config.dispatchAllowed!==false)throw Error();
    const row=node('li');row.append(node('span',c.state+' · '+c.shutdown),node('strong',c.outcome));results.append(row);
   }
   summary.append(node('h4','Inventory · '+reviewTime(r.observedUtc)+' UTC · Historical only'),grid,
    node('h4','Simulated stop and recovery'),results,node('small','Fresh monitored baseline and separate approval required. No automatic retries.'));
  }catch{if(file===input.files[0])summary.replaceChildren(node('p','Select a current report matching this host and provider.','review-lock'));}
 };
 return box;
}
