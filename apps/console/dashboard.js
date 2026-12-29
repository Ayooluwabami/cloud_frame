'use strict';
const paths={
 academy:'M2 8l10-5 10 5-10 5z M6 10v6q6 5 12 0v-6 M22 8v8',
 overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 projects:'M3 6h7l2 2h9v12H3z M3 10h18',
 activity:'M2 12h5l3-8 4 16 3-8h5',
 instances:'M3 4h18v6H3z M3 14h18v6H3z M6 7h2 M6 17h2',
 applications:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10',
 library:'M4 4v16 M8 4v16 M12 4v16 M16 4l5 16',
 networks:'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4H6v4 M12 12h6v4',
 storage:'M3 14h18v6H3z M3 14l3-10h12l3 10 M16 17h2',
 backups:'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l4 2',
 data:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 6v12a8 3 0 0 0 16 0V6 M4 12a8 3 0 0 0 16 0',
 secrets:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
 usage:'M3 3v18h18 M8 16v-5 M13 16V6 M18 16V9',
 members:'M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M1 21c0-8 14-8 14 0 M16 5a4 4 0 0 1 0 7 M17 15q5 1 5 6',
 monitoring:'M3 4h18v14H3z M9 21h6 M12 18v3 M6 11h3l2-4 3 8 2-4h2',
 cpu:'M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3',
 ram:'M2 6h20v12H2z M6 10v4 M10 10v4 M14 10v4 M18 10v4 M6 18v2 M12 18v2 M18 18v2',
 account:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21c0-9 16-9 16 0'
};
const titles={academy:'Cloud Frame Academy',overview:'Overview',projects:'Projects',activity:'Activity',instances:'Instances',applications:'Applications',library:'Launch library',networks:'Networks',storage:'Volumes',data:'Data stores',backups:'Backups',secrets:'Secrets',usage:'Usage & quotas',members:'Members',monitoring:'Monitoring',account:'Account'};
const svgNS='http://www.w3.org/2000/svg';
function node(tag,text,cls){
 const el=document.createElement(tag);
 if(text!=null)el.textContent=text;
 if(cls)el.className=cls;
 return el;
}
function vector(tag,attrs){
 const el=document.createElementNS(svgNS,tag);
 for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
 return el;
}
function icon(name){
 const svg=vector('svg',{viewBox:'0 0 24 24','aria-hidden':'true',class:'glyph'});
 svg.append(vector('path',{d:paths[name]||paths.activity}));
 return svg;
}
const navigation=$('navigation');
for(const [group,links] of Object.entries({Workspace:['overview','academy','activity','projects'],Compute:['instances','applications','library'],Infrastructure:['networks','storage','data','backups','secrets'],Management:['usage','members','monitoring']})){
 navigation.append(node('h3',group));
 for(const name of links){
  const link=node('a');link.href='#/'+name;
  link.append(icon(name),titles[name]);navigation.append(link);
 }
}
$('project-icon').append(icon('projects'));
const sections={
 academy:['academy'],
 account:['identity'],projects:['project-form'],monitoring:['departments','monitor'],members:['sharing'],usage:['usage'],
 backups:['backup-center'],data:['data-panel'],secrets:['vault'],applications:['applications'],instances:['request-panel','instances','operation'],
 library:['library'],activity:['activity'],networks:['infra'],storage:['infra']
};
for(const [page,ids] of Object.entries(sections)){
 for(const id of ids){
  const panel=$(id).closest('section');
  panel.dataset.page=page==='storage'?'networks':page;
 }
}
const resourceNames=new Map();
let currentRole='',isOperator=false,dashboardProject='',latestUsage=null,summaryKey='',feedSeq=0,feedAt=0;
const pageName=()=>Object.hasOwn(titles,location.hash.slice(2))?location.hash.slice(2):'overview';
function toggleRail(open){
 $('workspace').classList.toggle('open',open);
 $('menu').setAttribute('aria-expanded',String(open));
}
$('menu').onclick=()=>toggleRail(!$('workspace').classList.contains('open'));
$('rail').onclick=e=>{if(e.target.closest('a'))toggleRail(false);};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){toggleRail(false);maskSecret();}});
function route(){
 const page=pageName(),owner=currentRole==='owner';
 const allow=name=>name==='monitoring'?isOperator:!['members','secrets'].includes(name)||owner;
 for(const link of navigation.querySelectorAll('a')){
  const name=link.hash.slice(2);
  link.hidden=!allow(name);
  if(name===page)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 }
 const available=allow(page)&&(!!dashboardProject||['account','monitoring','projects','academy'].includes(page));
 $('empty-project').hidden=available;
 $('empty-project').querySelector('h2').textContent=allow(page)?'Select a project to begin':'Restricted page';
 $('empty-project').querySelector('p').textContent=allow(page)?'Create a project or refresh your memberships to see resources.':'Your current role does not include this page.';
 $('overview').hidden=!available||page!=='overview';
 $('quick-create').hidden=!available||page!=='overview'||currentRole==='viewer';
 $('page-title').textContent=titles[page];
 document.title=titles[page]+' · Cloud Frame';
 for(const el of $('service-pages').children)el.classList.toggle('away',!available||el.dataset.page!==(page==='storage'?'networks':page));
 $('network-section').hidden=page==='storage';
 $('disk-section').hidden=page!=='storage';
 window.departmentPage?.(available&&page==='monitoring');
 academyRoute(page);
 if(page!=='secrets')clearSecret();
 if(page!=='account')hideKey();
 if(page==='overview'&&available)updateFeed(true);
}
window.addEventListener('hashchange',()=>{
 route();window.scrollTo(0,0);$('page-title').focus({preventScroll:true});
 if(pageName()==='activity'&&project)loadHistory();
});
$('exit').onclick=disconnect;
$('view-activity').onclick=()=>{$('audit-view').click();$('activity-instance').value='';};
function dashboardUser(me){
 isOperator=me.operator;
 $('avatar').textContent=me.name.slice(0,1).toUpperCase();
 $('profile-label').textContent=me.name;
}
function resetDashboard(){
 currentRole=dashboardProject=summaryKey='';
 resourceNames.clear();latestUsage=null;feedSeq++;feedAt=0;
 for(const id of ['summary-meters','plot','inventory','feed','chart-caption'])$(id).replaceChildren();
 route();
}
function dashboard(usage,vms,volumes,networks,apps,stores,library){
 resourceNames.clear();
 for(const r of [...vms,...volumes,...networks,...apps,...stores,...library])resourceNames.set(r.id,r.name);
 if(dashboardProject!==project||currentRole!==usage.role){
  dashboardProject=project;currentRole=usage.role;route();
 }
 const counts=[['instances',vms.filter(v=>v.observedState!=='deleted').length],['applications',apps.length],['networks',networks.length],['storage',volumes.length],['data',stores.length]];
 const next=JSON.stringify([usage,counts]);
 if(next!==summaryKey){
  summaryKey=next;latestUsage=usage;
  $('inventory').replaceChildren(...counts.map(([key,count])=>{
   const link=node('a');link.href='#/'+key;
   link.append(icon(key),key==='data'?'Data stores':titles[key],node('strong',count));return link;
  }));
  drawMeters();drawHistory();
 }
 if(pageName()==='overview')updateFeed();
}
function drawMeters(){
 const current=latestUsage.current;
 $('summary-meters').replaceChildren(...dimensions.map(([,field,limit],i)=>{
  const used=current[field],max=current[limit],fraction=used/max;
  const card=node('a',null,'meter tone'+i);
  card.href='#/usage';
  const title=node('div',null,'metric-label');
  title.append(icon(['cpu','ram','storage'][i]),['CPU','Memory','Storage'][i]);
  const values=node('div',null,'metric-value');
  const scale=i&&max%1024===0&&used%256===0?1024:1;
  values.append(node('strong',used/scale),node('span',' / '+max/scale+' '+(i?scale===1024?'GiB':'MiB':'vCPU')));
  const ring=vector('svg',{viewBox:'0 0 72 72','aria-hidden':'true'});
  for(const value of [100,100*fraction])ring.append(vector('circle',{cx:36,cy:36,r:30,pathLength:100,'stroke-dasharray':value+' 100',transform:'rotate(-90 36 36)'}));
  const pct=vector('text',{x:36,y:40,'text-anchor':'middle'});
  pct.textContent=Math.round(fraction*100)+'%';ring.append(pct);
  card.append(title,values,ring);return card;
 }));
}
function drawHistory(){
 if(!latestUsage)return;
 const i=Number($('chart-field').value);
 const [,field,limit]=dimensions[i];
 const samples=latestUsage.history.slice().reverse();
 const plot=$('plot');plot.className='tone'+i;plot.replaceChildren();
 $('chart-caption').textContent=samples.length?'Reserved share of quota · '+samples.length+' recorded '+(samples.length===1?'change':'changes'):'Reserved share of project quota';
 if(!samples.length){plot.append(node('p','Your first reservation will appear here.'));return;}
 const width=Math.max(220,Math.floor(plot.clientWidth||500)),height=184;
 const chart=vector('svg',{viewBox:'0 0 '+width+' '+height,role:'img','aria-label':'Reservation share in order, oldest first. '+samples.map(s=>Math.round(s[field]/s[limit]*100)+'%').join(', ')});
 function label(x,y,text,anchor='start'){
  const el=vector('text',{x,y,'text-anchor':anchor});el.textContent=text;chart.append(el);
 }
 for(let j=0;j<=4;j++){
  const y=12+34*j;
  chart.append(vector('path',{d:'M39 '+y+' H'+(width-8),class:'gridline'}));
  label(0,y+4,(100-j*25)+'%');
 }
 const points=samples.map((s,j)=>[42+(width-52)*(samples.length===1?.5:j/(samples.length-1)),148-136*s[field]/s[limit]]);
 const d=points.map(([x,y],j)=>j?'H'+x+' V'+y:'M'+x+' '+y).join(' ');
 if(points.length>1){
  chart.append(vector('path',{d:d+' V148 H42 Z',class:'fill'}),vector('path',{d,class:'series'}));
 }
 points.forEach(([x,y],j)=>{
  const s=samples[j],dot=vector('circle',{cx:x,cy:y,r:4,tabindex:0});
  const text=new Date(s.recordedAt).toLocaleString()+' · '+s.reason+' · '+s[field]+' / '+s[limit]+' '+(i?'MiB':'vCPU');
  dot.setAttribute('aria-label',text);
  const show=()=>{$('point-note').textContent=text;};
  dot.onfocus=dot.onmouseenter=dot.onclick=show;
  chart.append(dot);
 });
 const when=s=>new Date(s.recordedAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
 if(samples.length>1)label(40,172,when(samples[0]));
 label(width-6,172,when(samples.at(-1)),'end');
 const note=node('div',null,'muted');note.id='point-note';
 plot.append(chart,note);
 chart.querySelectorAll('circle')[points.length-1].onfocus();
}
$('chart-field').onchange=drawHistory;
new ResizeObserver(()=>{if($('plot').clientWidth)drawHistory();}).observe($('plot'));
function eventLabel(action){
 const [type,verb,outcome]=action.split('.');
 const words=value=>value.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ').toLowerCase();
 const verbs={create:'created',stop:'stopped',start:'started',delete:'deleted',restart:'restarted',deploy:'deployed',rollback:'rolled back'};
 if(type==='operation'&&outcome==='succeeded')return 'Instance '+verbs[verb];
 if(type==='instance')return 'Instance '+verb+' requested';
 if(type==='application')return 'Application '+verbs[verb];
 if(type==='infrastructure'&&/^(create|delete)/.test(verb)){
  const [what,resource]=words(verb).split(' ');
  return resource+' '+verbs[what];
 }
 return ({'project.create':'Project created','project.quota':'Quota updated','backup.scheduled':'Scheduled backup completed','data.put':'Entry saved','data.backup':'Backup created','data.restore':'Backup restored'})[action]||words(action.replaceAll('.',' '));
}
async function updateFeed(force=false){
 if(!project||!dashboardProject||(!force&&Date.now()-feedAt<6000))return;
 feedAt=Date.now();
 const seq=++feedSeq;
 try{
  const {items}=await api('/v1/projects/'+project+'/audit');
  if(seq!==feedSeq)return;
  $('feed').replaceChildren(...items.slice(0,6).map(event=>{
   const row=node('div',null,'event');
   const [type]=event.action.split('.');
   const kind=({application:'applications',instance:'instances',operation:'instances',data:'data',secret:'secrets',project:'projects',membership:'members',backup:'data',library:'library',launch:'library'})[type]||'activity';
   const label=eventLabel(event.action);
   const target=event.targetId===project?'Project':resourceNames.get(event.targetId)||event.targetId.slice(0,8);
   const when=new Date(event.createdAt);
   const time=node('time',when.toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}));
   time.dateTime=event.createdAt;
   row.append(icon(kind),node('strong',label[0].toUpperCase()+label.slice(1)),node('span',target),time);return row;
  }));
  if(!items.length)$('feed').textContent='No project events yet.';
 }catch{if(seq===feedSeq)$('feed').textContent='Activity unavailable. Retrying shortly.';}
}

// Decorative isometric stack on the sign-in screen.
$('art').innerHTML=`<svg viewBox="0 0 640 690" aria-hidden="true">
<defs>
 <pattern id="mesh" width="88" height="48" patternUnits="userSpaceOnUse"><path d="M0 0 88 48 M88 0 0 48" fill="none" stroke="#a2b9ff" stroke-opacity=".16"/></pattern>
 <linearGradient id="plate" x2="1" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#a4bfff"/></linearGradient>
 <linearGradient id="wall"><stop stop-color="#375ae5"/><stop offset=".5" stop-color="#7193ff"/><stop offset=".501" stop-color="#2d48cc"/><stop offset="1" stop-color="#152996"/></linearGradient>
 <g id="unit"><path d="M125 327v29q0 9 13 16l166 90q16 9 32 0l166-90q13-7 13-16v-29" fill="url(#wall)" stroke="#a2b6ff"/>
 <path d="M138 316 304 226q16-9 32 0l166 90q26 13 0 26l-166 90q-16 9-32 0l-166-90q-26-13 0-26" fill="url(#plate)" stroke="#fff" stroke-width="2"/>
 <path d="m155 360 46 25" stroke="#dbebff" stroke-width="4" stroke-linecap="round"/>
 <g fill="#8fffea"><circle cx="474" cy="376" r="3"/><circle cx="485" cy="370" r="3"/><circle cx="496" cy="364" r="3"/></g></g>
</defs>
<path fill="url(#mesh)" d="M-200-200h1100v1100H-200z"/>
<g stroke="#a0c2ff" fill="none" stroke-width="1.6"><path d="m320 599 246-134v-88l120-66M320 599 74 465v-88l-110-60M-24 173l171 93 166-91 146 80 225-123M-50 573l181-99M700 604 513 502"/><path d="M320 599v-99 M74 465V222l246-134 246 134v243" stroke-dasharray="5 7"/></g>
<g fill="#b5ffef" stroke="#769bff" stroke-width="5"><circle cx="74" cy="377" r="7"/><circle cx="566" cy="377" r="7"/><circle cx="320" cy="599" r="7"/><circle cx="320" cy="88" r="7"/></g>
<use href="#unit" y="88" opacity=".72"/><use href="#unit" opacity=".9"/><use href="#unit" y="-88"/>
<g transform="matrix(1 .54 -1 .54 320 173)" fill="#3859dc"><path d="M0 0h123v25H25v98H0z"/><path d="M38 38h85v85H38v-25h60V63H38z"/></g>
</svg>`;

function renderBackupCenter(stores){
 const late=stores.filter(s=>s.overdue).length;
 const missing=stores.filter(s=>!s.lastBackup).length;
 const scheduled=stores.filter(s=>s.schedule!=='off').length;
 const warning=$('backup-warning');
 warning.hidden=!late&&!missing;
 warning.textContent=[late&&('Overdue backup schedules: '+late),missing&&('Stores without a copy: '+missing),'Review backups →'].filter(Boolean).join(' · ');
 $('coverage').textContent=stores.length?
  [stores.length+' stores',scheduled+' scheduled',missing+' without a copy',late+' overdue'].join(' · '):
  'No data stores in this project. Create a database or bucket to get started.';
 const priority=s=>s.overdue?0:!s.lastBackup?1:s.schedule==='off'?2:3;
 const date=value=>value?new Date(value).toLocaleString():'None';
 $('backup-rows').replaceChildren(...[...stores].sort((a,b)=>priority(a)-priority(b)).map(store=>{
  const row=node('article'),title=node('div'),details=node('dl');
  const state=store.overdue?'Overdue':!store.lastBackup?'No copy yet':store.schedule==='off'?'Schedule off':'Scheduled';
  title.append(node('strong',store.name),node('span',state,store.overdue?'late':!store.lastBackup?'missing':'normal'));
  for(const [field,value] of [['Latest copy',date(store.lastBackup)],['Last automatic copy',date(store.lastAutomatic)],['Next run',store.nextRun?date(store.nextRun)+' · '+store.schedule:'Off']]){
   const group=node('div');group.append(node('dt',field),node('dd',value));details.append(group);
  }
  const open=node('a','Open store →');
  open.href='#/data';
  open.onclick=e=>{
   if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
   if(busy){e.preventDefault();return;}
   $('store-select').value=store.id;
   $('entry-form').reset();
   $('data-note').textContent='';
   perform(showStore);
  };
  row.append(title,details,open);
  return row;
 }));
}
