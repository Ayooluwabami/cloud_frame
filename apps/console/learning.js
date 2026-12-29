'use strict';
function clearLearning(){
 $('verify-form').reset();
 $('verification').textContent='';
 for(const id of ['assessment-panel','path-panel','badges','credentials'])$(id).replaceChildren();
 $('assessment-panel').hidden=true;
}
const scoreFor=(learning,course,kind)=>learning.scores.find(s=>s.course===course.id&&s.kind===kind);
function renderLearning(learning,completed,session){
 const path=learning.paths.find(p=>p.id===learning.path);
 const panel=$('path-panel'),heading=node('div',null,'heading');
 const select=node('select');
 select.setAttribute('aria-label','Learning path');
 for(const p of learning.paths)select.add(new Option(p.title,p.id));
 select.value=path.id;
 select.onchange=()=>perform(()=>submitLearningForm({action:'path',path:select.value}));
 heading.append(node('h2','Learning path'),select);
 const steps=node('ol',null,'path-steps');
 let recommended=false;
 for(const id of path.courses){
  const course=learning.courses.find(c=>c.id===id);
  const earned=learning.certificates.some(c=>c.course===id);
  const step=node('li');
  const left=course.labs.filter(l=>!completed.has(l)).length;
  const next=left?left+' lab'+(left===1?'':'s')+' remaining':!scoreFor(learning,course,'quiz')?.passed?'Pass the quiz':'Take the assessment';
  step.append(node('strong',course.title),node('span',earned?'Certified':next,earned?'passed':'muted'));
  if(!earned&&!recommended){
   recommended=true;
   step.append(control('Continue',()=>{
    const target=$('course-'+id);
    target.scrollIntoView({block:'center'});target.focus({preventScroll:true});
   }));
  }
  steps.append(step);
 }
 panel.append(heading,steps,node('p',recommended?'Follow the suggested order or explore any course. Switch paths without losing progress.':'Path complete. All path certificates are available below.','muted'));
 const badges=[
  ['First lab',completed.size>0,'Complete a lab'],
  ['Quiz ace',learning.scores.some(s=>s.kind==='quiz'&&s.best===3),'Score 3/3 on a quiz'],
  ...learning.courses.map(c=>[c.badge,learning.certificates.some(x=>x.course===c.id),'Complete '+c.title]),
  ...learning.paths.map(p=>[p.title+' graduate',p.courses.every(id=>learning.certificates.some(c=>c.course===id)),'Earn every certificate in this path'])
 ];
 for(const [title,earned,goal] of badges){
  const badge=node('div',null,earned?'earned':'locked');
  badge.append(icon(earned?'academy':'secrets'),node('strong',title),node('small',earned?'Earned':goal));
  $('badges').append(badge);
 }
 for(const cert of learning.certificates){
  const course=learning.courses.find(c=>c.id===cert.course);
  const row=node('article',null,'credential');
  row.append(node('strong',course.title),node('small','Issued to '+cert.recipient+' · '+new Date(cert.issuedAt).toLocaleDateString()),
   control('Verify',()=>{certificateInput.value=cert.id;$('verify-panel').scrollIntoView();return verifyRecord();}),
   control('Download certificate',()=>downloadCertificate(cert,course)));
  $('credentials').append(row);
 }
 if(!learning.certificates.length)$('credentials').append(node('p','Pass both labs, the quiz and the final assessment to earn a course certificate.','muted'));
}
function courseChecks(card,course,learning,completed,session){
 card.id='course-'+course.id;
 card.tabIndex=-1;
 const unlocked=course.labs.every(id=>completed.has(id))&&scoreFor(learning,course,'quiz')?.passed;
 for(const kind of ['quiz','assessment']){
  const score=scoreFor(learning,course,kind),total=course[kind].length;
  const row=node('div',null,'lesson');
  row.append(node('strong',kind==='quiz'?'Knowledge quiz':'Final assessment'));
  row.append(node('small',score?'Best '+score.best+'/'+total+' · '+score.attempts+' attempt'+(score.attempts===1?'':'s')+(score.passed?' · Passed':''):'Pass with '+(total-1)+' of '+total,score?.passed?'passed':'muted'));
  if(kind==='assessment'&&!unlocked)row.append(node('small','Finish both labs and pass the quiz to unlock.'));
  else if(session)row.append(node('small','Finish or end your sandbox first.'));
  else row.append(control((score?'Retry ':'Start ')+kind,()=>openQuestions(course,kind)));
  card.append(row);
 }
}
function openQuestions(course,kind){
 const panel=$('assessment-panel');
 panel.replaceChildren();
 panel.hidden=false;
 const form=node('form');
 form.append(node('h2',course.title+' · '+(kind==='quiz'?'Knowledge quiz':'Final assessment')));
 course[kind].forEach((question,i)=>{
  const group=node('fieldset');
  group.append(node('legend',(i+1)+'. '+question.prompt));
  question.choices.forEach((choice,index)=>{
   const label=node('label'),radio=node('input');
   radio.type='radio';radio.name='question'+i;radio.value=index;radio.required=true;
   label.append(radio,choice);group.append(label);
  });
  form.append(group);
 });
 const submit=node('button','Submit answers');
 submit.type='submit';
 const cancel=control('Cancel',()=>{panel.hidden=true;panel.replaceChildren();});
 cancel.type='button';
 form.append(submit,cancel);
 form.onsubmit=e=>{
  e.preventDefault();
  const values=new FormData(form);
  const answers=course[kind].map((_,i)=>Number(values.get('question'+i)));
  perform(()=>submitLearningForm({action:kind,course:course.id,answers},course[kind]));
 };
 panel.append(form);panel.scrollIntoView({block:'start'});
}
async function submitLearningForm(body,questions){
 const epoch=sessionEpoch;
 const result=await api('/v1/academy/learning','POST',body);
 if(epoch!==sessionEpoch)return;
 await loadAcademy(result.notice);
 if(epoch!==sessionEpoch||!questions)return;
 const panel=$('assessment-panel');
 panel.hidden=false;
 panel.append(node('h2','Answer review'));
 result.feedback.forEach((feedback,i)=>{
  const row=node('div',null,'review-row');
  row.append(node('strong',questions[i].prompt),node('p','Your answer · '+questions[i].choices[body.answers[i]]),node('p',feedback));
  panel.append(row);
 });
 panel.append(control('Back to courses',()=>{panel.hidden=true;$('course-'+body.course).focus();}));
 $('learning-summary').scrollIntoView({block:'start'});
}
function downloadCertificate(cert,course){
 const svg=vector('svg',{xmlns:svgNS,viewBox:'0 0 1120 790',width:1120,height:790});
 svg.append(vector('rect',{width:1120,height:790,fill:'#f8faff'}),vector('rect',{x:30,y:30,width:1060,height:730,fill:'white',stroke:'#3651cf','stroke-width':2}));
 function line(y,value,size,color='#192239',weight=400){
  const el=vector('text',{x:560,y,'text-anchor':'middle','font-family':'Arial, sans-serif','font-size':size,'font-weight':weight,fill:color});
  el.textContent=value;svg.append(el);
 }
 line(113,'CLOUD FRAME   /   ACADEMY',21,'#374fcf',700);
 line(219,'Certificate of completion',59,'#192239',700);
 line(296,'Awarded to',22);
 line(370,cert.recipient,cert.recipient.length>24?35:48,'#374fcf',700);
 line(439,'For completing both simulation labs, the quiz and the final assessment in',21);
 line(510,course.title,42,'#192239',700);
 line(603,'Issued '+new Date(cert.issuedAt).toISOString().slice(0,10)+' UTC',21);
 line(663,'Certificate ID   '+cert.id,17,'#596780');
 line(710,'Verify this ID in Cloud Frame Academy   ·   Local simulation',16,'#596780');
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
 const a=node('a');a.href=url;a.download='Cloud-Frame-'+course.id+'-'+cert.id.slice(0,8)+'.svg';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}

const certificateInput=$('certificate-id');
let lookupSequence=0;
certificateInput.oninput=()=>{lookupSequence++;$('verification').textContent='';};
$('verify-form').onsubmit=e=>{e.preventDefault();verifyRecord();};
async function verifyRecord(){
 const id=certificateInput.value.trim().toLowerCase(),epoch=sessionEpoch,sequence=++lookupSequence;
 const output=$('verification');
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)){
  output.textContent='Enter a complete certificate ID with hyphens.';return;
 }
 output.textContent='Checking the local Academy…';
 let message;
 try{
  const record=await api('/v1/academy/certificates/'+id);
  message='Record found · '+record.recipient+' · '+record.course+' · '+new Date(record.issuedAt).toUTCString()+' · '+record.id;
 }catch(error){message=error.message.replace(/^[A-Z_]+: /,'');}
 if(epoch===sessionEpoch&&sequence===lookupSequence)output.textContent=message;
}
