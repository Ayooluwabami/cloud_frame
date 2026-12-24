'use strict';
const $=id=>document.getElementById(id);
let token='',project='',operationId='',timer,busy=false,sessionEpoch=0;
const pendingKeys=new Map();
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
async function api(path,method='GET',body){
 const headers={Authorization:`Bearer ${token}`};let signature;
 if(method!=='GET'){
  headers['Content-Type']='application/json';signature=JSON.stringify([method,path,body]);
  if(!pendingKeys.has(signature))pendingKeys.set(signature,crypto.randomUUID());
  headers['Idempotency-Key']=pendingKeys.get(signature);
 }
 const res=await fetch(path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});const data=await res.json();
 if(signature&&res.status<500)pendingKeys.delete(signature);
 if(!res.ok)throw new Error(`${data.code}: ${data.message}`);return data;
}
async function perform(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn();}catch(e){message(e.message,true);}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}}
function disconnect(){sessionEpoch++;clearInterval(timer);token='';project='';operationId='';pendingKeys.clear();$('workspace').hidden=true;$('connect-panel').hidden=false;$('instances').replaceChildren();$('volumes').replaceChildren();$('operation').textContent='No operation submitted in this session.';message('Disconnected.');}
async function loadProjects(){const {items}=await api('/v1/projects');const select=$('project-select');select.replaceChildren();for(const p of items){const o=document.createElement('option');o.value=p.id;o.textContent=p.name;select.append(o);}if(items.some(p=>p.id===project))select.value=project;project=select.value;const p=items.find(p=>p.id===project);$('quota').textContent=p?`Fixture quota: ${p.cpuLimit} vCPU · ${p.memoryLimitMiB} MiB RAM · ${p.diskLimitMiB} MiB retained disk`:'Create a project to begin.';await refresh();}
async function refresh(){
 if(!project)return;const requested=project,epoch=sessionEpoch;
 const [instances,volumes]=await Promise.all([api(`/v1/projects/${project}/instances`),api(`/v1/projects/${project}/volumes`)]);
 if(project!==requested||epoch!==sessionEpoch)return;
 $('instances').replaceChildren();$('empty').hidden=instances.items.length>0;
 for(const vm of instances.items){const row=document.createElement('article');row.className='instance';const title=document.createElement('strong');title.textContent=vm.name;const detail=document.createElement('small');detail.textContent=`Observed: ${vm.observedState} · Desired: ${vm.desiredState} · ${vm.id}`;row.append(title,detail);
  if(vm.observedState!=='deleted'){const actions=document.createElement('div');actions.className='actions';for(const action of ['start','stop','restart','delete']){const b=document.createElement('button');b.className='secondary';b.textContent=action[0].toUpperCase()+action.slice(1);b.addEventListener('click',()=>perform(async()=>{if(action==='delete'&&!confirm(`Delete simulated instance "${vm.name}"? Its persistent volume will be retained and continue to count against disk quota.`))return;const path=`/v1/projects/${requested}/instances/${vm.id}`;const result=action==='delete'?await api(path,'DELETE',{volumePolicy:'retain'}):await api(path+'/actions','POST',{action});track(result);}));actions.append(b);}row.append(actions);}else row.classList.add('deleted');$('instances').append(row);
 }
 $('volumes').replaceChildren();for(const v of volumes.items){const li=document.createElement('li');li.textContent=`${v.id} · ${v.sizeMiB} MiB · ${v.state}`;$('volumes').append(li);}
}
function track(result){operationId=result.operationId;message('Request accepted. Waiting for the worker.');$('operation').textContent=`${result.operationId} · ${result.state}`;}
$('connect-form').addEventListener('submit',e=>{e.preventDefault();perform(async()=>{token=$('token').value.trim();try{await loadProjects();}catch(e){token='';throw e;}$('token').value='';$('workspace').hidden=false;$('connect-panel').hidden=true;message('Connected to the local simulation.');clearInterval(timer);timer=setInterval(async()=>{if(busy)return;const epoch=sessionEpoch;try{if(operationId){const op=await api(`/v1/operations/${operationId}`);if(epoch!==sessionEpoch)return;$('operation').textContent=`${op.operationId} · ${op.action} · ${op.state}${op.errorCode?' · '+op.errorCode:''}`;if(op.state==='succeeded'){message('Operation completed in the simulator.');operationId='';}}await refresh();}catch(e){if(epoch===sessionEpoch)message(e.message,true);}},1200);});});
$('disconnect').addEventListener('click',disconnect);
$('project-form').addEventListener('submit',e=>{e.preventDefault();perform(async()=>{const result=await api('/v1/projects','POST',{name:$('project-name').value.trim()});project=result.id;$('project-name').value='';await loadProjects();message('Project created.');});});
$('project-select').addEventListener('change',()=>perform(async()=>{project=$('project-select').value;await loadProjects();}));
$('instance-form').addEventListener('submit',e=>{e.preventDefault();perform(async()=>{if(!project)throw new Error('Create a project first.');track(await api(`/v1/projects/${project}/instances`,'POST',{name:$('instance-name').value.trim(),imageId:'sim-linux',flavourId:'sim-tiny'}));$('instance-name').value='';await refresh();});});
$('refresh').addEventListener('click',()=>perform(refresh));
