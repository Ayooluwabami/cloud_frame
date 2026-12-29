'use strict';
const $=id=>document.getElementById(id);
let token='',project='',operationId='',timer,busy=false,sessionEpoch=0;
const pendingKeys=new Map();
let toastTimer;
function message(text,error=false){clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$("message").textContent="";},error?9000:3500);$('message').textContent=text;$('message').classList.toggle('error',error);}
async function api(path,method='GET',body){
 const headers={Authorization:`Bearer ${token}`};let signature;
 if(method!=='GET'){
  headers['Content-Type']='application/json';signature=path.endsWith('/secrets')?null:JSON.stringify([method,path,body]);
  if(!signature)headers['Idempotency-Key']=crypto.randomUUID();
  else {
  if(!pendingKeys.has(signature))pendingKeys.set(signature,crypto.randomUUID());
  headers['Idempotency-Key']=pendingKeys.get(signature);}
 }
 const res=await fetch(path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});const data=await res.json();
 if(signature&&res.status<500)pendingKeys.delete(signature);
 if(res.status===401&&headers.Authorization==='Bearer '+token)disconnect();
 if(!res.ok)throw new Error(`${data.code}: ${data.message}`);return data;
}
async function perform(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn();}catch(e){message(e.message,true);}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
let monitorTimer;
function lifecycleControls(host,epoch){
 const bar=node('div',null,'inline');
 const choices=host.mode==='active'?['drain']:host.mode==='draining'?['maintenance','resume']:['resume'];
 bar.append(node('strong',host.schedulable===false&&host.mode==='active'?'Observation only':'Mode · '+host.mode));
 for(const action of choices){
  const label={drain:'Start drain',resume:'Resume',maintenance:'Enter maintenance'}[action];
  bar.append(control(label,async()=>{
   if(epoch!==sessionEpoch)return;
   await api('/v1/hosts/'+host.id+'/lifecycle','POST',{action});
   if(epoch===sessionEpoch)await showHosts(epoch);
  }));
 }
 return bar;
}
function historyChart(host){
 const box=node('div',null,'telemetry');
 for(const [field,title,max,unit] of [['availableMiB','Free RAM',host.assessment.installedMiB,' MiB'],['cpuPercent','CPU',100,'%'],['freeBytes','Free disk',Math.max(...host.history.map(p=>p.sample.freeBytes),1),' GiB']]){
  const values=host.history.map(p=>p.sample[field]);
  const value=values.at(-1);
  const tile=node('div');
  tile.append(node('small',title),node('strong',(field==='freeBytes'?(value/2**30).toFixed(1):value)+unit));
  const svg=vector('svg',{viewBox:'0 0 200 46',role:'img','aria-label':title+' · '+values.length+' samples, oldest first'});
  const step=200/values.length;
  values.forEach((v,i)=>{
   const height=Math.max(1,42*v/Math.max(max,1));
   const bar=vector('rect',{x:(i+.5)*step-Math.min(6,step*.4),y:44-height,width:Math.min(12,step*.8),height,rx:1,fill:host.history[i].source==='offline'?'#987025':'#087864'});
   const tip=vector('title',{});
   tip.textContent=host.history[i].sample.observedUtc+' · '+(field==='freeBytes'?(v/2**30).toFixed(1):v)+unit;
   bar.append(tip);svg.append(bar);
  });
  tile.append(svg);box.append(tile);
 }
 return box;
}
async function showHosts(epoch){
 const list=$('host-list');
 try{
  const res=await fetch('/v1/hosts',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});
  if(!res.ok)throw Error();
  const {items,simulation:pool}=await res.json();
  if(epoch!==sessionEpoch)return;
  const plans=node('details');
  plans.open=!!$('simulation-pool').querySelector('details[open]');
  plans.append(node('summary','Review proposed workload isolation'));
  for(const entry of pool.previews??[]){
   plans.append(node('h3',entry.provider+' · '+entry.workload),
    node('p',[entry.isolation,entry.network,entry.ttlMinutes?entry.ttlMinutes+' min limit':null].filter(Boolean).join(' · ')),
    node('p',entry.requirements.join(' · '),'muted'));
  }
  $('simulation-pool').replaceChildren(
   node('p','Simulation · '+pool.workloads+' compute workloads · '+pool.labs+' labs · '+pool.tinySlots+' additional tiny VMs before project quotas'),
   lifecycleControls(pool,epoch),
   node('p',pool.accepting?'Drain pauses new placements. Stop compute workloads and finish labs before maintenance.':'New placements paused. Existing labs can finish and workloads can stop.','muted'),
   node('p',pool.providers.map(p=>p.id+' ('+(p.execution?'enabled':'planning only')+')').join(' · '),'muted'),plans);
  list.replaceChildren(...items.map(host=>{
   const card=node('article'),a=host.assessment,s=host.sample;
   const when=stamp=>new Date(stamp).toLocaleString();
   const resources=r=>r.availableMiB+' MiB RAM free · '+(r.freeBytes/2**30).toFixed(1)+' GiB disk free';
   card.append(node('h3',host.label+' · '+a.model),node('strong','Blocked · Agent '+host.connection),
    node('p',a.cores+' cores / '+a.threads+' threads · '+a.installedMiB+' MiB installed'),
    node('p','Assessment '+when(a.observedUtc)+' · '+resources(a),'muted'));
   if(s)card.append(node('p','Last heartbeat '+when(host.lastSeen)+' · '+resources(s)+' · CPU '+s.cpuPercent+'% · Uptime '+Math.floor(s.uptimeSeconds/60)+' min'));
   const controls=lifecycleControls(host,epoch);
   controls.append(control('Review readiness',()=>openReview(host,epoch)));
   controls.append(control('Import preview',()=>openPreview(host,epoch)));
   card.append(controls);
   const time=host.windowsTime;
   if(time&&time.state!=='unknown'){
    const labels={invalid:'Invalid report',expired:'Report expired',unhealthy:'Sync issue',recovering:'One successful exchange','repeated-sync':'Multiple successful exchanges'};
    card.append(node('h3','Windows Time · '+labels[time.state]),
     node('p','Polling · '+(time.polling??'unknown')+' · Offline report · '+(time.observedUtc?when(time.observedUtc):'Unavailable')+' · Last error '+(time.error??'unknown')),
     node('small','Last sync '+(time.lastSyncUtc?when(time.lastSyncUtc):'unknown')+' · '+time.successfulSyncs+(time.successfulSyncs===1?' distinct success':' distinct successes')+' under this policy'));
   }
   if(host.alerts.length)card.append(node('p',host.alerts.join(' · '),'warning'));
   const previews=host.history.filter(point=>point.source==='offline').map(point=>point.sample)
    .sort((a,b)=>b.observedUtc.localeCompare(a.observedUtc));
   if(previews.length){
    const [sample,previous]=previews;
    const gap=Math.max(0,3072-sample.availableMiB);
    const preview=node('section',null,'preview-reading');
    preview.append(node('h3','Offline snapshot · '+when(sample.observedUtc)),
     node('p',resources(sample)+' · CPU '+sample.cpuPercent+'%'),
     node('strong',gap?gap+' MiB below the 3 GiB trial threshold':'At or above the trial threshold in this snapshot'));
    if(previous){
     const delta=sample.availableMiB-previous.availableMiB;
     preview.append(node('p',(delta>0?'+':'')+delta+' MiB free RAM since '+when(previous.observedUtc)));
    }
    preview.append(node('small','Historical measurement only · Does not count toward live readiness'));
    card.append(preview);
   }
   if(host.history.length){
    const last=host.history.at(-1);
    card.append(node('p','Last recorded '+last.source+' sample · '+when(last.sample.observedUtc)),
     historyChart(host),node('small','Gold · offline import   /   Green · authenticated heartbeat'),
     node('p',host.forecastMiB===null?'RAM forecast needs 11 consecutive live measurements.':'Estimated free RAM in 5 minutes · '+host.forecastMiB+' MiB','muted'));
   }
   const reasons=node('ul');
   for(const reason of a.blockers)reasons.append(node('li',reason));
   card.append(reasons,node('small','Host ID · '+host.id));
   return card;
  }));
  if(!items.length)list.textContent='No physical hosts registered.';
 }catch{if(epoch===sessionEpoch){$('simulation-pool').replaceChildren();list.textContent='Host registry unavailable.';}}
}
function clearMonitor(){
 if($('preview-import').open)$('preview-import').close();
 if(typeof clearReview==='function')clearReview();
 $('host-list').replaceChildren();$('simulation-pool').replaceChildren();
 clearTimeout(monitorTimer);
 $('monitor').hidden=true;
 $('metrics').replaceChildren();$('queue-review').replaceChildren();
 $('alerts').textContent='';
 $('updated').textContent='';
}
function renderQueue(items){
 const list=$('queue-review');
 const advice={
  exhausted:['Retries exhausted','Keep reservations in place. Match the operation ID to the audit trail before reconciling.'],
  retry_due:['Lease expired','Check the worker poll if the next attempt does not start.'],
  retry_wait:['Awaiting retry','The worker can retry after the current lease expires.'],
  delayed:['Queue delay','Check worker availability before submitting more operations.']
 };
 const cards=items.map(item=>{
  const [label,tip]=advice[item.reason];
  const row=node('article','');
  const held=item.cpu===null?'Reservation unavailable':item.cpu+' vCPU · '+item.memoryMiB+' MiB held';
  row.append(node('strong',label+' · '+item.action),
   node('p',item.ageSeconds+' s old · '+item.attempts+' attempts · '+held,'muted'),
   node('p','Observed '+item.observed+' → requested '+item.desired+'. '+tip),
   node('small','Operation '+item.operationId+' · Project '+item.projectId+' · Resource '+item.resourceId));
  return row;
 });
 list.replaceChildren();
 if(cards.length)list.append(node('hr',''),node('h2','Operations needing attention'),
  node('p','All projects · Up to 20 operations, exhausted retries first','muted'),...cards);
}
async function monitor(epoch){
 try{
  const response=await fetch('/v1/status',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});
  if(epoch!==sessionEpoch)return;
  if([401,403].includes(response.status)){clearMonitor();return;}
  if(!response.ok)throw Error();
  const report=await response.json();
  if(epoch!==sessionEpoch)return;
  await showHosts(epoch);
  if(epoch!==sessionEpoch)return;
  renderQueue(report.attention);
  const free=report.available;
  const metrics=[
   ['Worker poll',report.poll_seconds===null?'Never':report.poll_seconds+' s ago'],
   ['Queued',report.queued],['Oldest queued',report.oldest_queue_seconds+' s'],
   ['Running',report.running],['Reconciling',report.reconciling],['Retries exhausted',report.exhausted],
   ['Scheduled stores',report.backups.scheduled+' / '+report.backups.stores],
   ['Without a copy',report.backups.withoutCopy],['Overdue schedules',report.backups.overdue],
   ['Free vCPUs',free?.cpu??'—'],['Free RAM',free?free.memoryMiB+' MiB':'—'],
   ['Free disk',free?free.diskMiB/1024+' GiB':'—']
  ];
  $('metrics').replaceChildren(...metrics.map(([label,value])=>{
   const cell=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
   dt.textContent=label;dd.textContent=value;cell.append(dt,dd);return cell;
  }));
  $('updated').textContent='Updated '+new Date().toLocaleTimeString();
  const notice=report.alerts.join(' · ')||'No active alerts';
  if($('alerts').textContent!==notice)$('alerts').textContent=notice;
  $('alerts').classList.toggle('warning',report.alerts.length>0);
 }catch{
  if(epoch!==sessionEpoch)return;
  $('host-list').replaceChildren();$('simulation-pool').replaceChildren();
  $('metrics').replaceChildren();$('queue-review').replaceChildren();
  $('updated').textContent='';
  $('alerts').classList.add('warning');
  $('alerts').textContent='Monitoring unavailable. Retrying automatically.';
 }
 $('monitor').hidden=false;
 monitorTimer=setTimeout(()=>monitor(epoch),5000);
}
function disconnect(){window.departmentPage?.(false);clearAcademy();isOperator=false;$('profile-label').textContent='';$('avatar').textContent='';toggleRail(false);clearIdentity();resetHistory();clearMonitor();sessionEpoch++;clearInterval(timer);token='';project='';operationId='';pendingKeys.clear();$('workspace').hidden=true;$('connect-panel').hidden=false;$('instances').replaceChildren();$('volumes').replaceChildren();$('operation').textContent='No operation submitted in this session.';message('Signed out.');}
async function loadProjects(){
 clearProject();
 resetHistory();operationId='';$('operation').textContent='No operation selected.';const {items}=await api('/v1/projects');const select=$('project-select');select.replaceChildren();for(const p of items){const o=document.createElement('option');o.value=p.id;o.textContent=p.name+" · "+p.role;select.append(o);}if(items.some(p=>p.id===project))select.value=project;project=select.value;const p=items.find(p=>p.id===project);$('quota').textContent=p?`Fixture quota: ${p.cpuLimit} vCPU · ${p.memoryLimitMiB} MiB RAM · ${p.diskLimitMiB} MiB retained disk`:'Create a project to begin.';await refresh();if(p?.role==="owner")await loadMembers();}
async function refresh(){
 if(!project)return;const requested=project,epoch=sessionEpoch;
 const revision=++usageRevision;
 const [usage,instances,volumes,networks,library,apps,stores]=await Promise.all([api(`/v1/projects/${project}/usage`),api(`/v1/projects/${project}/instances`),api(`/v1/projects/${project}/volumes`),api(`/v1/projects/${project}/networks`),api(`/v1/projects/${project}/library`),api(`/v1/projects/${project}/applications`),api(`/v1/projects/${project}/data`)]);
 if(project!==requested||epoch!==sessionEpoch)return;
 if(revision!==usageRevision)return;
 showUsage(usage);
 syncInstances(instances.items);
 dashboard(usage,instances.items,volumes.items,networks.items,apps.items,stores.stores,library.items);
 renderApps(apps.items,usage.role);
 renderStores(stores,usage.role);
 renderLibrary(library.items,instances.items,usage.role);
 $('instances').replaceChildren();$('empty').hidden=instances.items.length>0;
 for(const vm of instances.items){const row=document.createElement('article');row.className='instance';const title=document.createElement('strong');title.textContent=vm.name;const detail=document.createElement('small');detail.textContent=`${vm.imageId} · ${vm.launchSource?vm.launchSource+' · ':''}Observed: ${vm.observedState} · Desired: ${vm.desiredState} · ${vm.id}`;row.append(title,detail);
  if(vm.observedState!=='deleted'&&usage.role!=='viewer'){const actions=document.createElement('div');actions.className='actions';for(const action of ['start','stop','restart','delete']){const b=document.createElement('button');b.className='secondary';b.textContent=action[0].toUpperCase()+action.slice(1);b.addEventListener('click',()=>perform(async()=>{if(action==='delete'&&!confirm(`Delete simulated instance "${vm.name}"? Its persistent volume will be retained and continue to count against disk quota.`))return;const path=`/v1/projects/${requested}/instances/${vm.id}`;const result=action==='delete'?await api(path,'DELETE',{volumePolicy:'retain'}):await api(path+'/actions','POST',{action});track(result);}));actions.append(b);}row.append(actions);}else if(vm.observedState==='deleted')row.classList.add('deleted');$('instances').append(row);
 }
 renderInfrastructure(networks.items,volumes.items,instances.items,usage.role);
}
let lastAttempts=0;
function track(result){lastAttempts=0;loadHistory();operationId=result.operationId;message('Request accepted. Waiting for the worker.');$('operation').textContent=`${result.operationId} · ${result.state}`;}
$('connect-form').addEventListener('submit',e=>{e.preventDefault();perform(async()=>{token=$('token').value.trim();try{
 const me=await api('/v1/me');
 dashboardUser(me);
 const catalogue=await api('/v1/catalogue');
 $('app-image').replaceChildren(...catalogue.containerImages.map(image=>new Option(image,image)));
 for(const id of ['base-image','template-image'])$(id).replaceChildren(...catalogue.images.map(image=>new Option(image.name,image.id)));
 $('identity').textContent=me.name+(me.operator?' · Operator':'');
 $('accounts').hidden=!me.operator;
 if(me.operator)await loadAccounts();
 await loadProjects();
 }catch(e){disconnect();throw e;}$('token').value='';$('workspace').hidden=false;monitor(sessionEpoch);$('connect-panel').hidden=true;route();message('');clearInterval(timer);timer=setInterval(async()=>{if(busy)return;const epoch=sessionEpoch;try{if(!project){await api('/v1/me');return;}if(operationId){const op=await api(`/v1/operations/${operationId}`);if(epoch!==sessionEpoch||op.operationId!==operationId)return;if(op.state==='reconciling'&&op.attempts!==lastAttempts){lastAttempts=op.attempts;loadHistory();}$('operation').textContent=`${op.operationId} · ${op.action} · ${op.state}${op.errorCode?' · '+op.errorCode:''}`;if(op.state==='succeeded'){loadHistory();message('Operation completed in the simulator.');operationId='';}}await refresh();}catch(e){if(epoch===sessionEpoch&&e.message.startsWith('NOT_FOUND')){clearProject();resetHistory();project='';operationId='';$('project-select').replaceChildren();message('Project access changed. Refresh projects.',true);}else if(epoch===sessionEpoch)message(e.message,true);}},1200);});});
$('signout').addEventListener('click',disconnect);
$('project-form').addEventListener('submit',e=>{e.preventDefault();perform(async()=>{const result=await api('/v1/projects','POST',{name:$('project-name').value.trim()});project=result.id;$('project-name').value='';await loadProjects();location.hash='/overview';message('Project created.');});});
$('project-select').addEventListener('change',()=>perform(async()=>{project=$('project-select').value;await loadProjects();}));
$('instance-form').addEventListener('submit',e=>{e.preventDefault();perform(async()=>{if(!project)throw new Error('Create a project first.');track(await api(`/v1/projects/${project}/instances`,'POST',{name:$('instance-name').value.trim(),imageId:$('base-image').value,flavourId:'sim-tiny'}));$('instance-name').value='';await refresh();});});
$('refresh').addEventListener('click',()=>perform(refresh));

let historyProject='',historyVersion=0,historyKind='audit',historyRows=[],visibleCount=10;
let instanceNames=new Map();
function resetHistory(){
 resetUsage();
 historyVersion++;
 historyProject='';
 historyRows=[];
 visibleCount=10;
 instanceNames.clear();
 $('activity').hidden=true;
 $('activity-instance').replaceChildren();
 $('entries').replaceChildren();
 $('activity-info').textContent='';
 $('more-history').hidden=true;
}
function syncInstances(items){
 const changed=historyProject!==project;
 const select=$('activity-instance');
 if(changed||items.length!==instanceNames.size||items.some(vm=>!instanceNames.has(vm.id))){
  const previous=select.value;
  instanceNames=new Map(items.map(vm=>[vm.id,vm.name]));
  select.replaceChildren(new Option('All instances and project events',''));
  for(const [id,name] of instanceNames)select.add(new Option(name+' · '+id.slice(0,8),id));
  if(instanceNames.has(previous))select.value=previous;
 }
 if(changed){
  historyProject=project;
  $('activity').hidden=false;
  loadHistory();
 }
}
async function loadHistory(){
 feedAt=0;
 if(!project)return;
 const version=++historyVersion;
 $('activity-info').textContent='Loading activity…';
 try{
  const data=await api('/v1/projects/'+project+'/'+historyKind);
  if(version!==historyVersion)return;
  historyRows=data.items;
  renderHistory();
 }catch{
  if(version!==historyVersion)return;
  historyRows=[];
  renderHistory();
  $('activity-info').textContent='Could not load activity. Use Refresh activity to try again.';
 }
}
function renderHistory(){
 const selected=$('activity-instance').value;
 const rows=historyRows.filter(row=>!selected||selected===(row.targetId??row.resourceId));
 const audit=historyKind==='audit';
 $('activity-info').textContent=rows.length?Math.min(visibleCount,rows.length)+' of '+rows.length+' · Newest first':'No matching activity yet.';
 $('entries').replaceChildren();
 for(const row of rows.slice(0,visibleCount)){
  const target=row.targetId??row.resourceId;
  const name=target===project?'Project':resourceNames.get(target)??target;
  const item=document.createElement('details');
  const heading=document.createElement('summary');
  const stamp=document.createElement('small');
  const title=audit?eventLabel(row.action):row.action+' · '+row.state;
  heading.textContent=name+' — '+title;
  stamp.textContent=new Date(row.createdAt).toLocaleString();
  heading.append(stamp);
  item.append(heading);
  const fields=audit?
   [['Event',row.eventId],['Action',row.action],['Initiating actor',row.actorId??'System'],['Target',target],
    [row.action.startsWith('operation.')?'Operation ID':'Request ID',row.correlationId]]:
   [['Operation ID',row.operationId],['Instance',target],['Attempts',row.attempts],['Error',row.errorCode],
    ['Completed',row.completedAt&&new Date(row.completedAt).toLocaleString()]];
  for(const [label,value] of fields){
   if(value==null)continue;
   const line=document.createElement('div');
   line.textContent=label+' · '+value;
   item.append(line);
  }
  $('entries').append(item);
 }
 $('more-history').hidden=rows.length<=visibleCount;
}
for(const kind of ['operations','audit']){
 $(kind+'-view').onclick=()=>{
  historyKind=kind;
  visibleCount=10;
  historyRows=[];
  renderHistory();
  for(const view of ['operations','audit'])$(view+'-view').setAttribute('aria-pressed',String(view===kind));
  loadHistory();
 };
}
$('activity-instance').onchange=()=>{visibleCount=10;renderHistory();};
$('reload-history').onclick=loadHistory;
$('more-history').onclick=()=>{visibleCount+=10;renderHistory();};

let usageRevision=0,usageSnapshot='';
const dimensions=[
 ['vCPUs','cpu','cpuLimit',1],
 ['Memory (MiB)','memoryMiB','memoryLimitMiB',512],
 ['Disk (MiB)','diskMiB','diskLimitMiB',2048]
];
function resetUsage(){
 usageRevision++;
 usageSnapshot='';
 $('usage').hidden=true;
 $('limits').open=false;
 $('limit-form').reset();
 $('limit-result').textContent='';
 $('meters').replaceChildren();
 $('samples').replaceChildren();
 $('room').textContent='';
 $('quota').textContent='';
}
function showUsage(report){
 const signature=JSON.stringify(report);
 if(signature===usageSnapshot)return;
 usageSnapshot=signature;
 const {current,history,canEdit}=report;
 $('request-panel').hidden=report.role==='viewer';
 $('sharing').hidden=report.role!=='owner';
 $('usage').hidden=false;
 $('quota').textContent='';
 $('limits').hidden=!canEdit;
 $('cleanup-tools').hidden=report.role!=='owner';
 $('cleanup-body').replaceChildren();
 $('preview-cleanup').textContent='Preview cleanup';

 $('meters').replaceChildren();
 for(const [name,field,limit] of dimensions){
  const used=current[field],max=current[limit],left=max-used;

  const cell=document.createElement('div');
  const meter=document.createElement('progress');
  meter.max=max;meter.value=used;meter.setAttribute('aria-label',name+' reserved');
  const caption=document.createElement('strong');
  caption.textContent=name;
  const text=document.createElement('span');
  text.textContent=used+' / '+max+' · '+left+' left';
  cell.append(caption,meter,text);
  $('meters').append(cell);
  if(!$('limits').open)$(limit).value=max;
 }
 const capacity=report.capacity;
 if(capacity){
  const {availableSlots,quotaSlots,flavourId,constraint}=capacity;
  const advice={paused:'New placements are paused.',quota:'Project quota is exhausted for this size.',
   shared:'Shared capacity limits new placements.',none:'Capacity is checked again at launch.'};
  $('room').textContent=availableSlots+' additional '+flavourId+' '+(availableSlots===1?'instance fits':'instances fit')+
   ' now · Project quota allows '+quotaSlots+'. '+advice[constraint];
 }else $('room').textContent='Capacity estimate unavailable.';
 $('samples').replaceChildren(...history.map(s=>{
  const li=document.createElement('li');
  li.textContent=new Date(s.recordedAt).toLocaleString()+' · '+s.reason+' · '+s.cpu+'/'+s.cpuLimit+' vCPU · '+s.memoryMiB+'/'+s.memoryLimitMiB+' MiB RAM · '+s.diskMiB+'/'+s.diskLimitMiB+' MiB disk';
  return li;
 }));
 if(!history.length)$('samples').textContent='No reservations or changes yet.';
}
$('limits').ontoggle=()=>{
 if(!$('limits').open){
  $('limit-result').textContent='';
  if(usageSnapshot)for(const [,,limit] of dimensions)$(limit).value=JSON.parse(usageSnapshot).current[limit];
 }
};
$('cancel-limits').onclick=()=>{$('limits').open=false;};
$('limit-form').onsubmit=event=>{
 event.preventDefault();
 perform(async()=>{
  const selected=project;
  const limits=Object.fromEntries(dimensions.map(([,,key])=>[key,$(key).valueAsNumber]));
  try{
   await api('/v1/projects/'+selected+'/quota','POST',limits);
  }catch(error){$('limit-result').textContent=error.message;return;}
  $('limits').open=false;
  message('Project quotas saved.');
  loadHistory();
  await refresh();
 });
};

function hideKey(){
 $('new-key').textContent='';
 $('issued').hidden=true;
}
function clearProject(){
 $('cleanup-tools').hidden=true;
 $('cleanup-body').replaceChildren();
 resetDashboard();
 clearStores();
 clearApps();
 librarySignature='';
 $('library').hidden=true;
 $('library-result').textContent='';
 for(const id of ['source-vm','saved-source','saved-items'])$(id).replaceChildren();
 for(const id of ['launch-form','template-form','capture-form'])$(id).reset();
 $('copy-submit').textContent='Save snapshot';
 infraSignature='';
 $('infra').hidden=true;
 $('networks').replaceChildren();
 $('infra-note').textContent='';
 $('network-form').reset();
 $('volume-form').reset();
 $('sharing').hidden=true;
 $('request-panel').hidden=true;
 $('share-form').reset();
 $('instance-form').reset();
 $('operation').textContent='No operation selected.';
 for(const id of ['member-list','instances','volumes'])$(id).replaceChildren();
}
function clearIdentity(){
 hideKey();
 clearProject();
 $('accounts').open=false;
 $('accounts').hidden=true;
 $('identity').textContent='';
 $('token').value='';
 $('account-list').replaceChildren();
 $('project-select').replaceChildren();
 $('account-form').reset();
 $('project-form').reset();
}
function control(label,fn){
 const button=document.createElement('button');
 button.className='secondary';
 button.textContent=label;
 button.onclick=()=>perform(fn);
 return button;
}
async function loadAccounts(){
 const {items}=await api('/v1/accounts');
 $('account-list').replaceChildren(...items.map(({username,active})=>{
  const li=document.createElement('li');
  li.append(username+(active?' · Active':' · Disabled'));
  li.append(control(active?'Replace key':'Reactivate with new key',async()=>{
   if(confirm('Issue a new key for '+username+'? Previous keys will stop working. Existing memberships will apply.'))await accountAction(username,'rotate');
  }));
  if(active)li.append(control('Disable',async()=>{
   if(confirm('Disable access for '+username+'?'))await accountAction(username,'disable');
  }));
  return li;
 }));
}
async function accountAction(username,action){
 hideKey();
 const result=await api('/v1/accounts','POST',{username,action});
 if(result.accessKey){
  $('new-key').textContent=result.accessKey;
  $('issued').hidden=false;
 }
 $('account-form').reset();
 message(result.active&&!result.accessKey?'Key already issued. Replace the key if you lost it.':'Account updated for '+username+'.');
 await loadAccounts();
}
async function loadMembers(){
 const {items}=await api('/v1/projects/'+project+'/members');
 $('member-list').replaceChildren(...items.map(({username,role})=>{
  const li=document.createElement('li');
  li.append(username+' · '+role);
  const next=role==='viewer'?'editor':'viewer';
  li.append(control('Make '+next,()=>setMember(username,next)),control('Remove',async()=>{
   if(confirm('Remove '+username+' from this project?'))await setMember(username,'remove');
  }));
  return li;
 }));
}
async function setMember(username,role){
 await api('/v1/projects/'+project+'/members','POST',{username,role});
 $('share-form').reset();
 message('Project membership updated.');
 loadHistory();
 await loadMembers();
}
$('account-form').onsubmit=e=>{e.preventDefault();perform(()=>accountAction($('username').value.trim(),'create'));};
$('share-form').onsubmit=e=>{e.preventDefault();perform(()=>setMember($('member-name').value.trim(),$('role').value));};
$('dismiss').onclick=hideKey;
$('reload-projects').onclick=()=>perform(loadProjects);

let infraSignature='';
async function changeInfrastructure(input){
 const selected=project;
 try{
  const result=await api('/v1/projects/'+selected+'/infrastructure','POST',input);
  if(project!==selected)return;
  $('infra-note').textContent=result.address?'Assigned '+result.address+'.':'Project resources updated.';
  if(input.action==='createNetwork')$('network-form').reset();
  if(input.action==='createVolume')$('volume-form').reset();
  loadHistory();
  await refresh();
 }catch(e){
  if(project===selected)$('infra-note').textContent=e.message;
  throw e;
 }
}
$('network-form').onsubmit=e=>{
 e.preventDefault();
 perform(()=>changeInfrastructure({action:'createNetwork',name:$('network-name').value.trim()}));
};
$('volume-form').onsubmit=e=>{
 e.preventDefault();
 perform(()=>changeInfrastructure({action:'createVolume',name:$('volume-name').value.trim(),sizeMiB:$('volume-size').valueAsNumber}));
};
function renderInfrastructure(networks,volumes,instances,role){
 const signature=JSON.stringify([project,networks,volumes,instances,role]);
 if(signature===infraSignature)return;
 infraSignature=signature;
 const edit=role!=='viewer';
 $('infra').hidden=false;
 $('network-form').hidden=$('volume-form').hidden=!edit;
 const stopped=instances.filter(vm=>vm.observedState==='stopped'&&vm.desiredState==='stopped');
 const connected=new Set(networks.flatMap(n=>n.leases.map(l=>l.instanceId)));
 const label=id=>(instanceNames.get(id)||'Instance')+' · '+id.slice(0,8);
 function item(title,subtitle){
  const row=document.createElement('article');
  row.className='instance';
  const name=document.createElement('strong'),detail=document.createElement('small');
  name.textContent=title;detail.textContent=subtitle;
  row.append(name,detail);
  return row;
 }
 function choose(row,resource,action,options){
  if(!edit)return;
  const controls=document.createElement('div');
  controls.className='actions';
  if(options.length){
   const select=document.createElement('select');
   select.setAttribute('aria-label',action+' '+resource.name+' to instance');
   for(const vm of options)select.add(new Option(label(vm.id),vm.id));
   controls.append(select,control(action==='attach'?'Attach':'Connect',()=>changeInfrastructure({action,id:resource.id,instanceId:select.value})));
  }else controls.append('No eligible stopped instances.');
  row.append(controls);
 }
 function remove(row,resource,action){
  if(!edit)return;
  row.append(control('Delete',async()=>{
   if(confirm('Permanently delete simulated resource '+resource.name+' ('+resource.id+')?'))
    await changeInfrastructure({action,id:resource.id});
  }));
 }
 $('networks').replaceChildren(...networks.map(n=>{
  const row=item(n.name,n.subnet+' · '+n.leases.length+' / 13 addresses assigned');
  for(const lease of n.leases){
   const line=document.createElement('p');
   line.append(lease.address+' → '+label(lease.instanceId)+' ');
   if(edit&&stopped.some(vm=>vm.id===lease.instanceId))
    line.append(control('Disconnect',()=>changeInfrastructure({action:'disconnect',id:n.id,instanceId:lease.instanceId})));
   row.append(line);
  }
  if(n.leases.length<13)choose(row,n,'connect',stopped.filter(vm=>!connected.has(vm.id)));
  if(!n.leases.length)remove(row,n,'deleteNetwork');
  return row;
 }));
 if(!networks.length)$('networks').textContent='No virtual networks yet.';
 $('volumes').replaceChildren(...volumes.map(v=>{
  const row=item(v.name+' · '+v.sizeMiB+' MiB',v.id+' · '+(v.instanceId?'Attached to '+label(v.instanceId):'Retained'));
  if(!v.instanceId){
   choose(row,v,'attach',stopped);
   remove(row,v,'deleteVolume');
  }else if(edit&&!v.boot&&stopped.some(vm=>vm.id===v.instanceId)){
   row.append(control('Detach',()=>changeInfrastructure({action:'detach',id:v.id,instanceId:v.instanceId})));
  }
  return row;
 }));
 if(!volumes.length)$('volumes').textContent='No persistent volumes yet.';
}

let librarySignature='';
function renderLibrary(items,instances,role){
 const stopped=instances.filter(vm=>vm.desiredState==='stopped'&&vm.observedState==='stopped');
 const signature=JSON.stringify([project,items,stopped,role]);
 if(signature===librarySignature)return;
 librarySignature=signature;
 const edit=role!=='viewer';
 $('library').hidden=false;
 $('library-tools').hidden=!edit;
 $('no-source').hidden=stopped.length>0;
 $('capture-form').hidden=!stopped.length;
 $('launch-form').hidden=!edit||!items.length;
 function choices(id,rows,label){
  const select=$(id),previous=select.value;
  select.replaceChildren(...rows.map(row=>new Option(label(row),row.id)));
  if(previous)select.value=previous;
 }
 choices('source-vm',stopped,vm=>vm.name+' · '+vm.id.slice(0,8));
 choices('saved-source',items,item=>item.kind+' · '+item.name);
 $('saved-items').replaceChildren(...items.map(item=>{
  const row=document.createElement('article');
  row.className='instance';
  const title=document.createElement('strong'),description=document.createElement('small');
  title.textContent=item.name+' · '+item.kind;
  const disks=item.disks.map(d=>d.name+' ('+d.sizeMiB+' MiB)');
  description.textContent=[item.imageId,'2 GiB system disk',...disks,
   item.sourceId?'Source '+(instanceNames.get(item.sourceId)||item.sourceId):'',
   new Date(item.createdAt).toLocaleString()].filter(Boolean).join(' · ');
  row.append(title,description);
  if(edit)row.append(control('Remove',async()=>{
   if(confirm('Remove '+item.kind+' “'+item.name+'”? Existing instances will remain.'))
    await libraryRequest('library',{action:'remove',id:item.id});
  }));
  return row;
 }));
 if(!items.length)$('saved-items').textContent='No saved configurations yet.';
}
async function libraryRequest(route,body){
 const selected=project;
 try{
  const result=await api('/v1/projects/'+selected+'/'+route,'POST',body);
  if(project!==selected)return;
  if(route==='launch')track(result);else loadHistory();
  $('library-result').textContent=route==='launch'?'Instance requested. Check Latest operation.':
   body.action==='remove'?'Configuration removed.':'Saved '+body.name+'.';
  await refresh();
 }catch(error){
  if(project===selected)$('library-result').textContent=error.message;
  throw error;
 }
}
$('copy-kind').onchange=()=>{$('copy-submit').textContent=$('copy-kind').selectedOptions[0].textContent;};
$('template-form').onsubmit=e=>{
 e.preventDefault();
 perform(()=>libraryRequest('library',{action:'template',name:$('template-name').value.trim(),
  imageId:$('template-image').value,dataMiB:$('template-data').valueAsNumber}));
};
$('capture-form').onsubmit=e=>{
 e.preventDefault();
 const action=$('copy-kind').value,name=$('copy-name').value.trim(),id=$('source-vm').value;
 perform(()=>action==='clone'?libraryRequest('launch',{action,name,id}):libraryRequest('library',{action,name,instanceId:id}));
};
$('launch-form').onsubmit=e=>{
 e.preventDefault();
 perform(()=>libraryRequest('launch',{action:'launch',id:$('saved-source').value,name:$('launch-name').value.trim()}));
};

let appSignature='',editingApp='',selectedApp='',appGeneration=0,appCache=[],canDeploy=false;
function resetDeploy(app){
 $('deploy-form').reset();
 editingApp=app?.id||'';
 $('app-name').readOnly=!!app;
 $('deploy-heading').textContent=app?'Deploy new revision of '+app.name:'Deploy an application';
 if(app){
  $('app-name').value=app.name;
  $('app-image').value=app.image;
 }
 $('deploy-panel').open=!!app;
}
function clearApps(){
 appGeneration++;
 appSignature=selectedApp='';
 appCache=[];
 canDeploy=false;
 resetDeploy();
 $('applications').hidden=$('app-history').hidden=true;
 for(const id of ['app-list','app-message','revisions','log-lines','app-title'])$(id).replaceChildren();
}
async function viewApp(id){
 const generation=++appGeneration;
 const app=appCache.find(a=>a.id===id);
 if(!app)return;
 selectedApp=id;
 $('app-history').hidden=true;
 const data=await api('/v1/projects/'+project+'/applications/'+id+'/history');
 if(generation!==appGeneration)return;
 $('app-title').textContent=app.name+' · revision '+app.revision;
 $('revisions').replaceChildren(...data.deployments.map(d=>{
  const line=document.createElement('div');
  line.append('v'+d.revision+' · '+d.image+' · '+new Date(d.createdAt).toLocaleString()+' · '+(d.variables.join(', ')||'No variables'));
  if(canDeploy&&d.revision<app.revision)line.append(control('Roll back',async()=>{
   if(confirm('Deploy revision '+d.revision+' with its saved variables and start the container?'))
    await appCommand({action:'rollback',id,revision:d.revision});
  }));
  return line;
 }));
 $('log-lines').textContent=data.logs.map(log=>new Date(log.createdAt).toLocaleString()+'  v'+log.revision+'  '+log.containerId.slice(0,8)+'  '+log.message).join('\n');
 $('log-lines').scrollTop=0;
 $('app-history').hidden=false;
}
function renderApps(items,role){
 const signature=JSON.stringify([project,role,items]);
 if(appSignature===signature)return;
 appSignature=signature;
 appCache=items;
 canDeploy=role!=='viewer';
 $('applications').hidden=false;
 $('deploy-panel').hidden=!canDeploy;
 if(!canDeploy||(editingApp&&!items.some(app=>app.id===editingApp)))resetDeploy();
 $('app-list').replaceChildren(...items.map(app=>{
  const row=document.createElement('article'),title=document.createElement('strong'),details=document.createElement('small'),actions=document.createElement('div');
  row.className='instance';actions.className='actions';
  title.textContent=app.name+' · '+app.state;
  details.textContent=app.image+' · v'+app.revision+' · Container '+app.containerId+' · '+(app.variables.join(', ')||'No variables');
  actions.append(control('Deployments & logs',()=>viewApp(app.id)));
  if(canDeploy){
   actions.append(control('Redeploy',()=>{resetDeploy(app);$('app-image').focus();}));
   for(const action of app.state==='running'?['stop','restart']:['start','delete']){
    actions.append(control(action[0].toUpperCase()+action.slice(1),async()=>{
     if(action==='delete'&&!confirm('Delete '+app.name+', including all revisions, variables and logs?'))return;
     await appCommand({action,id:app.id});
    }));
   }
  }
  row.append(title,details,actions);
  return row;
 }));
 if(!items.length)$('app-list').textContent='No applications deployed.';
 if(!items.some(app=>app.id===selectedApp)){
  selectedApp='';appGeneration++;$('app-history').hidden=true;
 }else viewApp(selectedApp).catch(()=>{});
}
async function appCommand(body){
 const result=await api('/v1/projects/'+project+'/applications','POST',body);
 if(body.action==='create'||body.action==='deploy')resetDeploy();
 $('app-message').classList.remove('error');
 $('app-message').textContent=result.state==='deleted'?'Application deleted.':'Revision '+result.revision+' · '+result.state;
 selectedApp=result.state==='deleted'?'':result.id;
 loadHistory();
 await refresh();
 await viewApp(selectedApp);
}
$('refresh-logs').onclick=()=>perform(()=>viewApp(selectedApp));
$('cancel-deploy').onclick=()=>resetDeploy();
$('deploy-form').onsubmit=e=>{
 e.preventDefault();
 perform(async()=>{
  try{
   const environment=Object.create(null);
   for(const line of $('app-env').value.split('\n')){
    if(!line.trim())continue;
    const split=line.indexOf('='),name=line.slice(0,split);
    if(split<1||!/^[A-Z_][A-Z0-9_]{0,63}$/.test(name)||Object.hasOwn(environment,name))
     throw Error('Use one unique uppercase NAME=value per line.');
    environment[name]=line.slice(split+1);
   }
   const current=appCache.find(a=>a.id===editingApp);
   if(current?.variables.length&&!confirm('Replace all saved variables for '+current.name+' with this form? Omitted variables will be removed.'))return;
   const target=editingApp?{action:'deploy',id:editingApp}:{action:'create',name:$('app-name').value.trim()};
   await appCommand({...target,image:$('app-image').value,environment});
  }catch(error){
   $('app-message').classList.add('error');
   $('app-message').textContent=error.message;
  }
 });
};

let storeSignature='',storeRows=[],storeEdit=false,detailGeneration=0,rotateId='',maskTimer;
function maskSecret(){
 clearTimeout(maskTimer);
 $('revealed').textContent='';
 $('reveal-panel').hidden=true;
}
function clearSecret(){
 rotateId='';
 maskSecret();
 $('secret-form').reset();
 $('secret-name').readOnly=false;
 $('save-secret').textContent='Create secret';
}
function clearStores(){
 clearSecret();
 storeSignature='';
 storeRows=[];
 renderBackupCenter([]);
 detailGeneration++;
 $('vault').hidden=$('data-panel').hidden=true;
 for(const id of ['store-create','entry-form','backup-form'])$(id).reset();
 for(const id of ['entries-data','copies','store-actions','secret-list','vault-note','data-note','store-select','next-backup'])$(id).replaceChildren();
}
function dataRow(text,...buttons){
 const row=document.createElement('article'),actions=document.createElement('div');
 actions.className='actions';
 actions.append(...buttons);
 row.append(text,actions);
 return row;
}
function renderStores(report,role){
 const signature=JSON.stringify([report,role]);
 if(signature===storeSignature)return;
 storeSignature=signature;
 storeEdit=role!=='viewer';
 storeRows=report.stores;
 renderBackupCenter(storeRows);
 $('data-panel').hidden=false;
 $('store-create').hidden=$('backup-form').hidden=!storeEdit;
 $('vault').hidden=role!=='owner';
 if(role!=='owner')clearSecret();
 $('secret-list').replaceChildren(...report.secrets.map(secret=>dataRow(secret.name+' · v'+secret.version,
  control('Reveal for 15s',async()=>{
   maskSecret();
   const result=await api('/v1/projects/'+project+'/secrets/'+secret.id);
   $('revealed').textContent=result.value;
   $('reveal-panel').hidden=false;
   maskTimer=setTimeout(maskSecret,15000);
   loadHistory();
  }),control('Rotate',()=>{
   clearSecret();rotateId=secret.id;
   $('secret-name').value=secret.name;
   $('secret-name').readOnly=true;
   $('save-secret').textContent='Replace value';
   $('secret-value').focus();
  }),control('Delete',async()=>{
   if(confirm('Delete secret '+secret.name+'?'))await saveSecret({action:'delete',id:secret.id});
  }))));
 const select=$('store-select'),old=select.value;
 select.replaceChildren(...storeRows.map(s=>new Option(s.name+' · '+s.kind+' · '+(s.active?s.entries+' entries':'stopped'),s.id)));
 if(storeRows.some(s=>s.id===old))select.value=old;
 if(old!==select.value||!storeEdit)$('entry-form').reset();
 showStore().catch(e=>message(e.message,true));
}
async function saveSecret(body){
 maskSecret();
 $('secret-value').value='';
 await api('/v1/projects/'+project+'/secrets','POST',body);
 clearSecret();
 $('vault-note').textContent='Secret '+(body.action==='delete'?'deleted.':'saved.');
 loadHistory();
 await refresh();
}
$('secret-form').onsubmit=e=>{
 e.preventDefault();
 const value=$('secret-value').value;
 perform(()=>saveSecret(rotateId?{action:'rotate',id:rotateId,value}:{action:'create',name:$('secret-name').value,value}));
};
$('cancel-secret').onclick=clearSecret;
$('mask').onclick=maskSecret;
document.addEventListener('visibilitychange',()=>{if(document.hidden)maskSecret();});
async function changeStore(body){
 const result=await api('/v1/projects/'+project+'/data','POST',body);
 $('data-note').textContent=body.action==='restore'?'Restored into a separate store.':'Store updated.';
 $('entry-form').reset();
 $('store-name').value='';
 loadHistory();
 await refresh();
 if(body.action!=='delete')$('store-select').value=result.id;
 await showStore();
}
async function showStore(){
 const version=++detailGeneration;
 const s=storeRows.find(row=>row.id===$('store-select').value);
 $('store-work').hidden=!s;
 $('no-stores').hidden=!!s;
 $('entries-data').replaceChildren();
 $('copies').replaceChildren();
 $('store-actions').replaceChildren();
 if(!s)return;
 const id=s.id,bucket=s.kind==='bucket';
 $('frequency').value=s.schedule;
 $('next-backup').textContent=s.nextRun?'Next scheduled copy · '+new Date(s.nextRun).toLocaleString():'Automatic backups off';
 $('entry-form').hidden=!s.active||!storeEdit;
 $('record-label').hidden=bucket;
 $('file-label').hidden=!bucket;
 $('entry-file').required=bucket;
 $('store-actions').append(control('Refresh entries',showStore));
 if(storeEdit){
  if(!bucket)$('store-actions').append(control(s.active?'Stop database':'Start database',()=>changeStore({id,action:s.active?'stop':'start'})));
  if(bucket||!s.active)$('store-actions').append(control('Delete store',async()=>{
   if(confirm('Delete '+s.name+' with every entry and all its backups?'))await changeStore({action:'delete',id});
  }));
 }
 const detail=await api('/v1/projects/'+project+'/data/'+id);
 if(version!==detailGeneration)return;
 for(const entry of detail.entries){
  const actions=[];
  if(bucket)actions.push(control('Download',()=>{
   const a=document.createElement('a');
   a.href='data:application/octet-stream;base64,'+entry.value;
   a.download=entry.key.split('/').pop()||'object';
   a.click();
  }));
  if(storeEdit)actions.push(control('Remove',async()=>{
   if(confirm('Remove '+entry.key+'?'))await changeStore({action:'removeEntry',id,key:entry.key});
  }));
  $('entries-data').append(dataRow(entry.key+' · '+(bucket?atob(entry.value).length+' bytes':entry.value),...actions));
 }
 if(!detail.entries.length)$('entries-data').textContent=s.active?'No entries yet.':'Start the database to view records.';
 for(const copy of detail.backups){
  const actions=storeEdit?[control('Restore copy',async()=>{
   const name=prompt('New store name',s.name.slice(0,54)+' copy');
   if(name?.trim())await changeStore({action:'restore',id,backupId:copy.id,name:name.trim()});
  })]:[];
  $('copies').append(dataRow(new Date(copy.createdAt).toLocaleString()+(copy.scheduled?' · Scheduled':' · Manual'),...actions));
 }
 if(!detail.backups.length)$('copies').textContent='No backups yet.';
}
$('store-select').onchange=()=>{$('entry-form').reset();perform(showStore);};
$('store-create').onsubmit=e=>{e.preventDefault();perform(()=>changeStore({action:$('store-kind').value,name:$('store-name').value.trim()}));};
$('backup-form').onsubmit=e=>{e.preventDefault();perform(()=>changeStore({action:'schedule',id:$('store-select').value,interval:$('frequency').value}));};
$('backup-now').onclick=()=>perform(()=>changeStore({action:'backup',id:$('store-select').value}));
$('entry-form').onsubmit=e=>{
 e.preventDefault();
 perform(async()=>{
  const key=$('entry-key').value,id=$('store-select').value;
  const store=storeRows.find(row=>row.id===id);
  let value=$('entry-value').value;
  if(store.kind==='bucket'){
   const file=$('entry-file').files[0];
   if(!file||file.size>4096)throw Error('Select a file up to 4 KiB.');
   value=btoa(String.fromCharCode(...new Uint8Array(await file.arrayBuffer())));
  }
  const current=await api('/v1/projects/'+project+'/data/'+id);
  if(current.entries.some(entry=>entry.key===key)&&!confirm('Replace '+key+'?'))return;
  await changeStore({action:'put',id,key,value});
 });
};
