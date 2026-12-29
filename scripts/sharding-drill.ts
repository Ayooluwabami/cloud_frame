import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
type Placement={cell:string,epoch:number};
export function bucket(project:string){
 return createHash('sha256').update(project).digest().readUInt8(0);
}
export class Directory {
 private map=new Map<number,Placement>();
 constructor(){
  for(let i=0;i<256;i++)this.map.set(i,{cell:i%2?'A':'B',epoch:1});
 }
 locate(project:string){return {...this.map.get(bucket(project))!};}
 move(id:number,expected:number,to:'A'|'B'|'C'){
  const old=this.map.get(id);
  if(!old||old.epoch!==expected||old.cell===to)throw Error('Invalid transition');
  this.map.set(id,{cell:to,epoch:expected+1});
 }
 check(project:string,route:Placement,nodeOwner:string){
  const current=this.locate(project);
  return current.cell===nodeOwner&&route.cell===current.cell&&route.epoch===current.epoch;
 }
}
export function drill(){
 const d=new Directory();
 const ids=Array.from({length:10000},(_,i)=>'fixture-'+i);
 const initial=ids.map(id=>d.locate(id));
 const demand=()=>{
  const counts:Record<string,number>={A:0,B:0,C:0},requests={...counts};
  ids.forEach((p,i)=>{
   const {cell}=d.locate(p);
   counts[cell]=counts[cell]!+1;
   requests[cell]=requests[cell]!+(i===0?10000:1);
  });
  return {counts,requests};
 };
 const before=demand();
 for(let i=0;i<85;i++)d.move(i,1,'C');
 const after=demand();
 const moved=ids.filter((p,i)=>d.locate(p).cell!==initial[i]!.cell);
 return {simulation:true,projects:ids.length,buckets:256,bucketsMoved:85,hotProjectWeight:10000,before,after,
  moved:moved.length,staleAccepted:ids.filter((p,i)=>bucket(p)<85&&d.check(p,initial[i]!,'C')).length,
  wrongPoolAccepted:ids.filter(p=>d.check(p,d.locate(p),'unrelated')).length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(drill(),null,2));
