import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction,type DB} from './database.js';
import {authorize,replay,remember,ApiError,type Actor} from './service.js';

type Question={prompt:string;choices:string[];correct:number;explanation:string};
function q(prompt:string,choices:string[],correct:number,explanation:string):Question{
 return {prompt,choices,correct,explanation};
}
const courses=[
 {id:'foundations',title:'Cloud foundations',badge:'Cloud builder',labs:['compute','network'],
 quiz:[
  q('What stays allocated when you stop a VM?',['CPU','Persistent disk','RAM'],1,'Persistent storage survives a stop and still counts against disk quota.'),
  q('When can you change a simulated network connection?',['While stopped','During a restart','While running'],0,'Wait for the stop operation to complete before changing a connection.'),
  q('How many addresses does a /28 contain before reservations?',['28','14','16'],2,'Four host bits give 16 addresses before any reservations.')],
 assessment:[
  q('A stopped VM has a 2 GiB disk. You have 1 GiB free. Can you add another 2 GiB disk?',['Yes, because the VM is stopped','No, the original disk still counts','Yes, after restarting'],1,'Stopping releases compute but retains disk allocation.'),
  q('A subnet starts at 10.42.0.16/28. The network and gateway use the first two addresses. Which host comes first?',['10.42.0.18','10.42.0.17','10.42.0.31'],0,'Add two to the network address to skip the network and gateway.'),
  q('You need to move a running VM to another network. What comes first?',['Delete the disk','Connect a second network','Stop the VM and wait for confirmation'],2,'A connection change requires an idle stopped VM.'),
  q('A VM was deleted but disk quota is still full. What should you inspect?',['Retained volumes','CPU history','Network leases'],0,'Deletion keeps the disks until they are explicitly removed.')]},
 {id:'delivery',title:'Application delivery',badge:'Release engineer',labs:['deploy','rollback'],
 quiz:[
  q('What activates changes to a draft configuration?',['Opening logs','Deploying the draft','Editing the name'],1,'Deployment records and activates a revision.'),
  q('What does rollback create?',['A new revision','A new project','A new account'],0,'Rollback copies a prior configuration into a new revision.'),
  q('What indicates a candidate is failing in the recovery lab?',['A higher version number','A new container ID','A failed health check'],2,'Check observed health before deciding to roll back.')],
 assessment:[
  q('A deployment needs REGION and MODE. You submit only MODE. What happens to REGION?',['It is inherited','It is omitted','It becomes local'],1,'The deployment replaces the entire environment.'),
  q('A candidate fails after a bad setting. Restart repeats the failure. What restores known good settings?',['Restart again','Add more disk','Roll back to a passing revision'],2,'A restart preserves the current configuration.'),
  q('Revision 3 is running. You roll back to revision 1. Which revision is now active?',['4','1','2'],0,'Revision 4 carries the configuration from revision 1.'),
  q('After recovery, what is the most useful evidence?',['The draft says stable','A passing check on the active service','A new revision exists'],1,'Verify the running service after deploying the fix.')]},
 {id:'recovery',title:'Data recovery',badge:'Recovery specialist',labs:['backup','restore'],
 quiz:[
  q('Which action creates a copy immediately?',['Back up now','Schedule daily','Stop the database'],0,'A schedule sets a future run. A manual backup captures current values.'),
  q('Where does a restored database start?',['Inside the source','In a running container','In a separate stopped store'],2,'Starting a separate copy lets you verify recovery without replacing live data.'),
  q('What confirms the intended record was recovered?',['A timestamp','Reading its expected value','A new name'],1,'Compare recovered content with the expected value.')],
 assessment:[
  q('Blue was backed up at noon. Green was written at 13:00. What does the noon copy contain?',['Green','Blue','Both values'],1,'A point-in-time copy preserves the value at capture.'),
  q('A restored database shows no records while stopped. What should you do?',['Start it and read the record','Overwrite the source','Delete the backup'],0,'A stopped database does not serve its records.'),
  q('Which risk remains when the source and backups share one physical disk?',['A changed record','An incorrect label','Loss of the disk'],2,'Independent recovery needs a copy outside the failure domain.'),
  q('An automatic run is overdue. A manual backup succeeds. What still needs attention?',['The schedule and worker','The subnet','The project name'],0,'A successful manual copy does not prove the scheduler is working.')]},
 {id:'access',title:'Access management',badge:'Access steward',labs:['roles','rotation'],
 quiz:[
  q('Which role can read resources without deploying?',['Editor','Viewer','Owner'],1,'A viewer has read access only.'),
  q('Who manages project membership?',['Owner','Viewer','Any editor'],0,'The project owner assigns and removes roles.'),
  q('What happens to the previous account key after replacement?',['It works until sign-out','It becomes read-only','It stops working'],2,'Replacing the stored key invalidates the former credential.')],
 assessment:[
  q('A reviewer can see resources but cannot deploy. Which assignment meets the brief?',['Viewer','Editor','Owner'],0,'Read access is enough for a reviewer.'),
  q('An editor is downgraded. Which checks establish viewer permissions?',['Read only','Read succeeds and deployment is denied','Sign out only'],1,'Verify both allowed and prohibited actions.'),
  q('A client fails immediately after key rotation. What should you check first?',['Storage quota','Network size','Whether the client has the replacement key'],2,'Clients using the old key must update their configuration.'),
  q('Which result confirms key replacement?',['Both keys work','Only the new key works','Neither key works'],1,'Verify continuity and revocation together.')]},
 {id:'storage',title:'Cloud storage',badge:'Storage operator',labs:['volumes','objects'],
 quiz:[
  q('How many VMs can attach the same data disk here at once?',['One','Two','Unlimited'],0,'A data disk has one attachment at most.'),
  q('What happens when a bucket key is reused?',['A second key appears','The bucket closes','Its value is replaced'],2,'Write a different key to keep both objects.'),
  q('What releases quota for a retained disk?',['Detach it','Delete it after confirming it is unneeded','Rename it'],1,'Retained disks still occupy storage.')],
 assessment:[
  q('VM A is running and B is stopped. How do you move the disk from A?',['Start B first','Stop A, detach, attach to B','Delete the disk'],1,'Both attachment changes require stopped instances.'),
  q('Two versions of a report must remain available. Which upload preserves them?',['Write a new versioned key','Overwrite the first key','Clear the bucket first'],0,'Distinct keys preserve distinct values.'),
  q('A disk was detached and reattached. How does its quota charge change?',['It doubles','It disappears','It stays the same'],2,'Quota counts the disk once regardless of attachment.'),
  q('Before pointing readers to a new object, what should you verify?',['The old filename','The contents of the new key','The CPU reservation'],1,'Read the new object before switching consumers.')]},
 {id:'reliability',title:'Service reliability',badge:'Reliability operator',labs:['queue','capacity'],
 quiz:[
  q('What indicates the worker recently checked for work?',['A recent poll','An old queue entry','A disk attachment'],0,'Poll age measures the most recent worker check.'),
  q('A full node has no free CPU. Does raising a project quota fix this?',['Always','Only at night','No'],2,'Quota is a ceiling on a project, not a source of capacity.'),
  q('What happens when a new job is submitted to an offline worker?',['The worker starts','The queue grows','All jobs complete'],1,'New work waits until a worker is available.')],
 assessment:[
  q('Queue age rises and the worker heartbeat is missing. What should you do first?',['Duplicate every job','Investigate worker availability','Delete the project'],1,'Restore processing before adding work.'),
  q('Two jobs are waiting. Which recovery result indicates no duplicates?',['Three completed','Two still waiting','Two completed and zero waiting'],2,'Account for the original workload.'),
  q('A primary and an idle service occupy all CPU. Which action makes space while protecting availability?',['Stop the idle service','Stop the primary','Raise disk quota'],0,'Release idle compute before interrupting the primary.'),
  q('The node has room but the project has exhausted its quota. What can unblock admission?',['Restart the worker','Release project reservations','Add a backup'],1,'Both project and node limits must be satisfied.')]}
];
const paths=[
 {id:'access',title:'Identity and access',courses:['foundations','access']},
 {id:'storage',title:'Storage and resilience',courses:['foundations','storage','recovery']},
 {id:'reliability',title:'Site reliability',courses:['foundations','delivery','reliability','recovery']},
 {id:'delivery',title:'Application delivery',courses:['foundations','delivery']},
 {id:'operations',title:'Cloud operations',courses:['foundations','recovery']}
];
type Input={action:'path';path:string}|{action:'quiz'|'assessment';course:string;answers:number[]};
const publicQuestion=({prompt,choices}:Question)=>({prompt,choices});
export async function learning(c:PoolClient,id:string){
 const path=(await c.query('SELECT path FROM learning_paths WHERE actor_id=$1',[id])).rows[0]?.path??'delivery';
 const scores=(await c.query(`SELECT course,kind,max(score) AS best,count(*)::int AS attempts,bool_or(passed) AS passed
  FROM learning_attempts WHERE actor_id=$1 GROUP BY course,kind`,[id])).rows;
 const certificates=(await c.query(`SELECT id,course,recipient,issued_at AS "issuedAt" FROM course_certificates
  WHERE actor_id=$1 ORDER BY issued_at`,[id])).rows;
 return {path,paths,scores,certificates,courses:courses.map(({quiz,assessment,...course})=>({...course,
  quiz:quiz.map(publicQuestion),assessment:assessment.map(publicQuestion)}))};
}
export async function submitLearning(db:DB,actor:Actor,key:string,input:Input){
 return transaction(db,async c=>{
  const recipient=await authorize(c,actor);
  const scope='POST /v1/academy/learning';
  const r=await replay(c,actor,scope,key,input);
  if(r.existing)return r.existing;
  let result:{notice:string;feedback:string[]}={notice:'Learning path saved.',feedback:[]};
  if(input.action==='path'){
   await c.query('INSERT INTO learning_paths(actor_id,path) VALUES($1,$2) ON CONFLICT(actor_id) DO UPDATE SET path=excluded.path',[actor.id,input.path]);
  }else{
   const course=courses.find(x=>x.id===input.course);
   if(!course)throw new ApiError(404,'NOT_FOUND','Unknown course.');
   const final=input.action==='assessment';
   if(final){
    const done=await c.query('SELECT lab FROM academy_progress WHERE actor_id=$1 AND lab=ANY($2::text[])',[actor.id,course.labs]);
    const quiz=await c.query("SELECT 1 FROM learning_attempts WHERE actor_id=$1 AND course=$2 AND kind='quiz' AND passed LIMIT 1",[actor.id,course.id]);
    if(done.rowCount!==course.labs.length||!quiz.rowCount)throw new ApiError(409,'PREREQUISITES','Finish both labs and pass the quiz first.');
   }
   const questions=course[input.action];
   const correct=questions.map((item,i)=>item.correct===input.answers[i]);
   const score=correct.filter(Boolean).length,passed=score>=questions.length-1;
   await c.query('INSERT INTO learning_attempts(actor_id,course,kind,score,passed) VALUES($1,$2,$3,$4,$5)',[actor.id,course.id,input.action,score,passed]);
   if(final&&passed)await c.query(`INSERT INTO course_certificates(id,actor_id,course,recipient)
    VALUES($1,$2,$3,$4) ON CONFLICT(actor_id,course) DO NOTHING`,[randomUUID(),actor.id,course.id,recipient]);
   result={notice:course.title+' · '+input.action+' · '+score+'/'+questions.length+(passed?' passed.':' — try again.'),
    feedback:questions.map((item,i)=>(correct[i]?'Correct. ':'Review. ')+item.explanation)};
  }
  await remember(c,actor,scope,key,r.hash,result);
  return result;
 });
}

export async function verifyCertificate(db:DB,actor:Actor,id:string){
 return transaction(db,async c=>{
  await authorize(c,actor);
  const record=(await c.query(`SELECT id,recipient,course,issued_at AS "issuedAt"
   FROM course_certificates WHERE id=$1`,[id])).rows[0];
  const course=courses.find(item=>item.id===record?.course);
  if(!record||!course)throw new ApiError(404,'CERTIFICATE_NOT_FOUND','No matching certificate in this local Academy.');
  return {id:record.id,recipient:record.recipient,course:course.title,issuedAt:record.issuedAt};
 });
}
