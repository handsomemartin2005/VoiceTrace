'use strict';
const assert=require('node:assert/strict'),{VoiceHigh}=require('./high'),{extract}=require('./dsp');
const make=(len,props={})=>Array.from({length:len},(_,i)=>({
  t:i/100,f:466+3*Math.sin(.28*i),db:-19+.4*Math.cos(i/5),
  h12:6,upperCount:4,upperDb:-3,h3Peak:-4,clusterDb:-12,
  conf:.93,hnr:12,centroid:1650,bright:7,flat:.001,...props
}));
const light={db:-25,upperDb:-12,upperCount:2,h3Peak:-14,clusterDb:-29};
function tone(f,w){
 let phase=0;
 return Float32Array.from({length:24000},(_,i)=>{
   phase+=2*Math.PI*f*(1+.009*Math.sin(i/509))/16000;
   return .3*w.reduce((u,y,j)=>u+y*Math.sin(phase*(j+1)),0);
 });
}
for(const mode of ['dry','mix']){
 const result=(frames,e=[])=>VoiceHigh.integrate(frames,e,[],mode).rows.at(-1).mix;
 const a=make(200),b=make(550).map((z,i)=>i<350?{...z,f:230}:{...z,...light});
 assert.equal(result(a).strength,'强混倾向');
 assert.equal(result(a).color,'偏头色彩');
 assert.equal(result(b).strength,'弱混倾向');
 assert.equal(result(b).color,'偏头色彩');
 assert.equal(result(make(200,{upperDb:-7,clusterDb:-21})).strength,'强弱待定');
 assert.equal(result(make(200,{octaveUncertain:true})).strength,'证据不足');
 const prior={start:0,end:2,source:'template',id:'reg.head_mix'};
 const rich=make(200,{h12:-8});
 assert.equal(result(rich,[prior]).strength,'强混倾向');assert.equal(result(rich,[prior]).color,'偏头色彩');
 const tail=rich.map((v,i)=>i<125?{...v,...light,h12:6}:v);
 const T=VoiceHigh.integrate(tail,[{id:'reg.head_mix',source:'rule',start:.2,end:1.87}],[],mode);
 const focus=(a,b)=>VoiceHigh.focus(tail,T.events,mode,T.rows[0],a,b,-19).mix;
 assert.equal(focus(1.3,1.95).strength,'强混倾向');
 assert.equal(focus(.05,1.2).strength,'弱混倾向');
 assert.equal(focus(1.64,1.76).strength,'证据不足');
 for(const [f,w] of [[831,[1]],[932,[1,.18,.14,.11]],[415,[.035,1,.12,.09,.045,.018,.025]],[466,[.035,1,.12,.09,.045,.018,.025]]]){
  const frames=extract(tone(f,w),16000,mode).slice(10,-10);
  const ok=frames.filter(z=>Math.abs(z.f/f-1)<.025).length;
  assert.ok(ok>=.94*frames.length,[mode,f,ok,frames.length].join(' '));
 }
}
console.log('PASS independent strength/timbre, uncertain octave, templates, selection boundaries and true vs dominant-second high notes.');
