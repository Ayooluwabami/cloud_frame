import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Directory,bucket,drill} from '../scripts/sharding-drill.js';
test('moving a bucket fences stale owners even after rollback',()=>{
 const d=new Directory(),p='project-1',old=d.locate(p);
 assert(d.check(p,old,old.cell));
 assert(!d.check(p,old,'C'));
 d.move(bucket(p),1,'C');
 assert(!d.check(p,old,old.cell));
 assert.throws(()=>d.move(bucket(p),1,'A'));
 d.move(bucket(p),2,old.cell==='A'?'A':'B');
 assert(!d.check(p,old,old.cell));
 assert(d.check(p,d.locate(p),old.cell));
});
test('synthetic rebalance conserves projects and detects hot project skew',()=>{
 const r=drill();
 assert.equal(r.staleAccepted+r.wrongPoolAccepted,0);
 assert.equal(r.after.counts.C,r.moved);
 assert.equal(Object.values(r.after.counts).reduce((a,b)=>a+b),r.projects);
 assert.equal(Object.values(r.after.requests).reduce((a,b)=>a+b),19999);
 assert(Math.max(...Object.values(r.after.requests))>13000);
});
