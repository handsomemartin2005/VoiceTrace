'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs');
const {compareScore}=require('./align'), {buildCoach}=require('./coach'), {detectPhrases}=require('./phrases');
function synth(cents) {
 const frames=Array.from({length:200},(_,i)=>{
  const t=i/100, p=cents(t);
  return {t, f:p==null?0:440*2**(p/1200), conf:.97, db:-20};
 });
 const against=compareScore(frames,[{start:0,end:2,midi:69}]);
 const events=detectPhrases(frames,{mode:'dry',words:[]});
 const {issues}=buildCoach({frames,events,against,duration:2});
 return {against,events,issues};
}
const vib=t=>32*Math.sin(t*2*Math.PI*5);
const cases=[t=>0,t=>65,vib,t=>65+vib(t),t=>null,t=>t<.4?-260:t<.7?-260+260*(t-.4)/.3:0,t=>[0,200,400,700,500,300,100,0][Math.floor(t*5)%8]];

const app=fs.readFileSync(__dirname+'/app.js','utf8');
const start=app.indexOf('function pitchContexts(');
assert(start>=0,'reference notes need separate context for ornaments and center pitch');
const context={};
vm.runInNewContext(app.slice(start,app.indexOf('\n}',start)+2),context);
const classify=context.pitchContexts;
const expect=[/未列为偏差/, /中心音偏高/, /颤音候选/, /颤音候选.*中心音偏高/, /证据不足/, /滑音候选/, /转音候选/];
for(const [i,fn] of cases.entries()){
 const {against,events,issues}=synth(fn);
 const snapshot=JSON.stringify([against,events,issues]);
 const [text]=classify(against,events,issues);
 assert.match(text,expect[i]);
 if(i===2)assert.doesNotMatch(text,/中心音偏/);
 if(i===3)assert.equal(against[0].cents,65);
 if(i===4)assert.equal(against[0].cents,null);
 assert.equal(snapshot,JSON.stringify([against,events,issues]));
}
const notes=[0,1,2].map(start=>({start,end:start+1,cents:-64}));
const adjacent=[{start:1,end:2,id:'pitch.melisma'},{start:1.1,end:1.6,id:'pitch.run'}];
const labels=classify(notes,adjacent,[{kind:'pitch',start:1,end:2}]);
assert.doesNotMatch(labels[0]+labels[2],/转音|中心音偏低/);
assert.match(labels[1],/转音候选.*中心音偏低/);
assert.equal(labels[1].split('转音候选').length,2);
assert.equal(classify([],adjacent,[]).length,0);
console.log('Reference note context OK, including vibrato over a shifted center');
