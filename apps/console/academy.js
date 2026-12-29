'use strict';
let academyVersion=0,labClock,academyVisible=false;
function clearAcademy(){
 academyVisible=false;
 clearLearning();
 academyVersion++;
 clearInterval(labClock);
 for(const id of ['practice','courses','learning-notice','learning-count'])$(id).replaceChildren();
 $('practice').hidden=true;
 $('learning-progress').value=0;
}
function academyRoute(page){
 const visible=page==='academy'&&!$('workspace').hidden;
 if(visible&&!academyVisible)loadAcademy();
 academyVisible=visible;
}
function learningNotice(text,error=false){
 $('learning-notice').classList.toggle('error',error);
 $('learning-notice').textContent=text;
}
async function loadAcademy(notice='',error=false){
 const version=++academyVersion;
 try{
  const report=await api('/v1/academy');
  if(version!==academyVersion)return;
  learningNotice(notice,error);
  renderAcademy(report);
 }catch(e){
  if(version===academyVersion)learningNotice(e.message,true);
 }
}
$('sync-academy').onclick=()=>perform(()=>loadAcademy());
async function labAction(body){
 const epoch=sessionEpoch;
 try{
  const result=await api('/v1/academy','POST',body);
  if(epoch!==sessionEpoch)return;
  await loadAcademy(result.notice);
  if(pageName()==='academy'&&body.action!=='run')$('learning-summary').scrollIntoView({block:'start'});
 }catch(e){
  if(epoch===sessionEpoch)await loadAcademy(e.message.replace(/^[A-Z_]+: /,''),true);
 }
}
function renderAcademy({labs,progress,session,learning}){
 clearLearning();
 clearInterval(labClock);
 const completed=new Map(progress.map(p=>[p.lab,p.completedAt]));
 const courses=[...new Set(labs.map(lab=>lab.course))];
 const finished=learning.certificates.length;
 renderLearning(learning,completed,session);
 $('learning-count').textContent=completed.size+' of '+labs.length+' labs completed · '+finished+' of '+courses.length+' courses certified';
 $('learning-progress').max=labs.length;
 $('learning-progress').value=completed.size;
 const practice=$('practice');
 practice.hidden=!session;
 practice.replaceChildren();
 if(session){
  const lab=labs.find(l=>l.id===session.lab);
  const heading=node('div',null,'heading'),clock=node('strong',null,'lab-clock');
  heading.append(node('h2',lab.title),clock);
  const state=node('dl',null,'lab-state');
  for(const [field,value] of Object.entries(session.state)){
   const item=node('div');
   item.append(node('dt',field),node('dd',value));
   state.append(item);
  }
  const actions=node('div',null,'actions');
  for(const [step,label] of Object.entries(lab.actions)){
   const action=control(label,()=>labAction({action:'run',id:session.id,step}));
   action.dataset.step=step;
   actions.append(action);
  }
  const controls=node('div',null,'lab-controls');
  const check=control('Check my work',()=>labAction({action:'check',id:session.id}));
  check.className='primary';
  controls.append(check,control('Reset',async()=>{
   if(confirm('Reset the exercise? The original expiry time stays in effect.'))await labAction({action:'reset',id:session.id});
  }),control('End sandbox',async()=>{
   if(confirm('Discard this attempt? Completed labs will remain saved.'))await labAction({action:'end',id:session.id});
  }));
  practice.append(heading,node('small','Runtime · '+session.runtime+' · Isolated training state'),node('p',lab.lesson),node('h3','Your task'),node('p',lab.goal),state,actions,controls);
  const deadline=Date.now()+Date.parse(session.expiresAt)-Date.parse(session.serverTime);
  const tick=()=>{
   const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));
   clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' remaining';
   if(!seconds){clearInterval(labClock);practice.hidden=true;loadAcademy('Sandbox expired. Start another attempt when ready.');}
  };
  labClock=setInterval(tick,1000);
  tick();
 }
 $('courses').replaceChildren(...courses.map((course,i)=>{
  const group=labs.filter(l=>l.course===course);
  const card=node('article',null,'panel tone'+i),header=node('div',null,'heading');
  header.append(icon(['instances','applications','backups','members','storage','monitoring'][i]),node('span',group.filter(l=>completed.has(l.id)).length+' / '+group.length+' labs','muted'));
  card.append(header,node('h3',course));
  for(const lab of group){
   const row=node('div',null,'lesson');
   row.append(node('strong',lab.title));
   if(completed.has(lab.id))row.append(node('small','Completed '+new Date(completed.get(lab.id)).toLocaleDateString(),'passed'));
   if(!session)row.append(control(completed.has(lab.id)?'Practice again':'Start lab',()=>labAction({action:'begin',lab:lab.id})));
   else if(lab.id===session.lab)row.append(node('small','In progress','current-lab'));
   card.append(row);
  }
  courseChecks(card,learning.courses.find(c=>c.title===course),learning,completed,session);
  return card;
 }));
}
