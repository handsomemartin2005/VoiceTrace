'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync(__dirname+'/app.js','utf8');
const start=app.indexOf('function dailyPractice(');
assert(start>=0);
const ctx={};
vm.runInNewContext(app.slice(start,app.indexOf('\n}',start)+2),ctx);
const plan=ctx.dailyPractice, now=new Date(2026,11,31,12);
const a={name:'A',mode:'dry',ref:16,stats:{cents:27,ms:null},a:0,b:5,date:new Date(2026,11,30).toISOString()};
const b={...a,stats:{cents:0},date:now.toISOString()};
assert.equal(plan([],now).steps.length,0);
assert.equal(plan([a],now).kind,'baseline');
for(const other of [{ref:17},{mode:'mix'},{name:'B'},{stats:{}},{ref:null},{date:'invalid'}]){
 assert.equal(plan([a,{...b,...other}],now).kind,'baseline');
}
const arr=[a,b], before=JSON.stringify(arr), daily=plan(arr,now);
assert.equal(daily.kind,'cents');
assert.equal(daily.steps.length,3);
assert.match(daily.reason,/27.*0.*音分/);
assert.equal(JSON.stringify(arr),before);
assert.notEqual(plan(arr,new Date(2027,0,1)).key,daily.key);
assert.equal(plan([b,a],now).key,daily.key);
const same=[a,b].map(z=>({...z,ref:null,ex:{range:16}}));
assert.equal(plan(same,now).kind,'range');
assert.equal(plan([same[0],{...same[1],a:.5}],now).kind,'baseline');
assert.equal(plan(same.map(z=>({...z,mode:'mix'})),now).kind,'baseline');
assert.equal(plan([a,b].map(z=>({...z,stats:{cents:null,ms:0}})),now).kind,'ms');
assert(!JSON.stringify(plan([{...b,notes:'private'}],now)).includes('private'));
console.log('Daily practice comparisons, missing values, dates and isolation OK');
