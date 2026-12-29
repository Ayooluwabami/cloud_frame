'use strict';
(()=>{
 const filter=$('dept-filter'),state=$('dept-state'),search=$('dept-search'),list=$('dept-list'),summary=$('dept-summary');
 let data=null,active=false,generation=0,timerId;
 const attention=s=>s.state!=='ready'||['Investigate errors first','Review capacity'].includes(s.advice);
 function display(){
  list.replaceChildren();
  if(!data)return;
  const q=search.value.trim().toLowerCase();
  const scoped=data.items.filter(d=>!filter.value||d.id===filter.value);
  const all=scoped.flatMap(d=>d.services);
  summary.replaceChildren();
  for(const [label,count,color] of [['Services',all.length,'all'],['Ready',all.filter(s=>s.state==='ready').length,'ready'],
   ['Health issues',all.filter(s=>s.state!=='ready').length,'degraded'],['Capacity reviews',all.filter(s=>s.advice==='Review capacity').length,'review']]){
   const item=node('div',null,color);
   item.append(node('small',label),node('strong',String(count)));summary.append(item);
  }
  if(all.every(s=>!s.metrics))list.append(node('p','No independent processes detected for this selection. Compact mode does not expose service sockets. Check the split stack before diagnosing an outage.','dept-note'));
  const table=node('table'),head=table.createTHead().insertRow();
  for(const h of ['Service','Health','Requests','5xx','p95','p99','RAM','Scaling guidance'])head.append(node('th',h));
  let count=0;
  for(const d of scoped){
   const shown=d.services.filter(s=>(d.id+' '+d.title+' '+s.name).toLowerCase().includes(q)&&
    (!state.value||(state.value==='issues'?attention(s):state.value==='review'?s.advice==='Review capacity':s.state===state.value)));
   if(!shown.length)continue;
   const group=table.createTBody(),title=node('th',d.id+'  ·  '+d.title,'dept-title');
   title.colSpan=8;title.scope='rowgroup';
   const ready=d.services.filter(s=>s.state==='ready').length;
   title.append(node('span',ready+'/'+d.services.length+' ready'));
   group.insertRow().append(title);
   for(const s of shown){
    count++;
    const row=group.insertRow(),m=s.metrics;
    row.append(node('th',s.name));
    row.insertCell().append(node('span',s.state,'dept-status '+s.state));
    const ms=n=>n==null?'—':n.toLocaleString(undefined,{maximumFractionDigits:1})+' ms';
    for(const v of [m?.requests.toLocaleString(),m?.failures,ms(m?.p95Ms),ms(m?.p99Ms),m?m.rssMiB+' MiB':null])row.insertCell().textContent=v??'—';
    const hint=row.insertCell();
    hint.textContent=s.advice;
    if(m&&s.advice==='Need 50 samples')hint.textContent=m.samples+' / 50 samples';
    if(attention(s))hint.className='dept-attention';
   }
  }
  if(count){
   const wrap=node('div',null,'dept-table');wrap.tabIndex=0;wrap.setAttribute('aria-label','Service performance by department');
   wrap.append(table);list.append(wrap);
  }else list.append(node('p','No services match these filters.'));
 }
 async function refresh(){
  clearTimeout(timerId);
  const current=++generation;
  if(!active)return;
  $('dept-time').textContent='Checking service health…';
  try{
   const r=await fetch('/v1/status/departments',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)});
   if(current!==generation)return;
   if(r.status===401){disconnect();return;}
   if(!r.ok)throw Error();
   const next=await r.json();
   if(current!==generation)return;
   data=next;
   if(filter.options.length===1)for(const d of data.items)filter.add(new Option(d.id+' · '+d.title,d.id));
   $('dept-time').textContent='Local simulation · '+data.items.length+' departments · Checked '+new Date(data.observedAt).toLocaleTimeString()+' · Every 30 seconds';
   display();
  }catch{
   if(current!==generation)return;
   data=null;summary.replaceChildren();list.replaceChildren();
   $('dept-time').textContent='Monitoring unavailable. Retrying in 30 seconds.';
  }
  if(current===generation&&active)timerId=setTimeout(refresh,30000);
 }
 for(const el of [filter,state,search])el.addEventListener('input',display);
 $('dept-refresh').onclick=refresh;
 window.departmentPage=show=>{
  if(show===active)return;
  active=show;
  if(active){refresh();return;}
  clearTimeout(timerId);generation++;data=null;list.replaceChildren();summary.replaceChildren();
  filter.value=state.value=search.value='';
 };
})();
