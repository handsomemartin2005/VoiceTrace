'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync(__dirname+'/app.js','utf8');
const start=app.indexOf('function transferStatus('),end=app.indexOf('function openTransfer(',start);
assert(start>=0&&end>start);
const ctx={};vm.runInNewContext(app.slice(start,end),ctx);
const status=ctx.transferStatus;
const time=(day,hour)=>new Date(2026,11,day,hour).toISOString();
const a={date:time(30,12),name:'A',mode:'dry',ref:1};
const b={...a,date:time(31,5),name:'B',ref:2};
const now=time(31,12),tomorrow=time(32,15);
const task={from:a.date,to:b.date,started:now,skill:'颤音'};
const second={...b,date:time(32,1)};
const list=[a,b,{...b,date:time(31,23)},second,{...second,date:time(32,2),ref:3},
 {...second,date:time(32,3),mode:'mix'},{...second,date:time(32,4),name:'C'}];
const before=JSON.stringify(list);
assert.equal(status([a,b],task,now).due,'2027-01-01');
assert.equal(status(list,task,time(31,23)).state,'wait');
assert.equal(status([a,b],task,tomorrow).state,'record');
assert.equal(status(list,task,tomorrow).state,'ready');
assert.deepEqual([...status(list,task,tomorrow).options],[second]);
assert.equal(status(list,{...task,result:'仍需练习',retest:second.date},tomorrow).state,'done');
assert.equal(status(list,{...task,result:'仍需练习',retest:b.date},tomorrow).state,'invalid');
for(const invalid of [[a],[b],[a,a,b],[a,{...b,name:'A'}]]){
 assert.equal(status(invalid,task,tomorrow).state,'invalid');
}
assert.equal(status(list,{...task,from:task.to},tomorrow).state,'invalid');
assert.equal(status(list,{...task,skill:'<bad>'},tomorrow).state,'invalid');
assert.equal(JSON.stringify(list),before);
console.log('Transfer retest calendar, distinct practice, exact target, deletion and self-report OK');
