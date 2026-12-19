'use strict';
// node vocal_review_test.js [path-to-external-mix-frames.json]
// Synthetic fixtures test software behavior, not accuracy on singers.
const assert=require('node:assert/strict');
const {scan}=require('./vocal_review');
const {extract}=require('./dsp');
const {buildCoach}=require('./coach');
function make(change=()=>({}),n=180){
 return Array.from({length:n},(_,i)=>({t:i/100,f:440+Math.sin(i/7),db:-21+.18*Math.sin(i/9),conf:.92,
  hnr:17,h12:1,upperDb:-10,upperCount:4,clusterDb:-19,flat:.002,...change(i)}));
}
const dips=i=>(i>=32&&i<44)||(i>=96&&i<108);
const attack=i=>i>=64&&i<76;
const bright={h12:-9,upperDb:-4,upperCount:5,clusterDb:-10,db:-13};
const breath=make(i=>dips(i)?{db:-29,hnr:11}:{});
const pressed=make(i=>attack(i)?{...bright,hnr:8,f:451}:{});
for(const mode of ['dry','mix']){
 const test=(f,opts={})=>{
  const r=scan(f,{mode,baseDb:-21,...opts});
  assert.equal(r.checks.length,2);
  for(const z of r.issues){
   for(const k of ['evidence','cause','title','practice','check'])assert(z[k].length>5);
   assert(z.start>=0&&z.end-z.start>.3&&z.end<=f.length*.01+.0001&&z.priority>=0&&z.priority<=100);
   assert.equal(z.points.length,z.kind==='breath'?2:1);
   assert(z.points.every(t=>t>=z.start&&t<z.end));
   assert.equal(r.checks.find(k=>k.kind===z.kind).state,'flag');
  }
  return r;
 };
 const flags=(f,opts)=>test(f,opts).issues.map(z=>z.kind);
 assert.deepEqual(flags(breath),['breath']);
 assert.deepEqual(flags(pressed),['pressed']);
 for(const [kind,hit,normal,unknown] of [
   ['breath',breath,make(i=>i>=32&&i<44?{db:-29,hnr:11}:{}),breath.map(z=>({...z,conf:.1}))],
   ['pressed',pressed,make(i=>attack(i)?bright:{}),pressed.map(z=>({...z,h12:null}))]
 ]){
   for(const [state,frames] of [['flag',hit],['clear',normal],['unknown',unknown]]){
     const diagnostics=test(frames),result=buildCoach({frames,mode,diagnostics});
     assert.equal(diagnostics.checks.find(z=>z.kind===kind).state,state);
     if(state!=='flag'){
       assert.deepEqual(result.issues,[]);assert.deepEqual(result.drills,[]);continue;
     }
     const z=diagnostics.issues[0];
     assert.equal(result.issues[0].advice,z.practice);
     assert.match(z.practice,/听.*固定麦距.*两遍/);
     assert.doesNotMatch(z.practice,/轻哼|换回|慢速|加大气流/);
     assert.match(z.check,kind==='breath'?/两遍.*两处.*变小/:/两遍.*变硬.*减轻/);
     assert.match(result.drills[0].title,kind==='breath'?/长音/:/同音/);
     assert(result.drills[0].text.includes(z.practice)&&result.drills[0].text.includes(z.check));
   }
 }
 assert.deepEqual(flags(make(i=>dips(i)?{db:-30}:{})),mode==='mix'?[]:['breath']);
 assert.deepEqual(flags(make(i=>dips(i)?{f:0,db:-48,conf:0,hnr:0}:{},175)),[]);
 assert.deepEqual(flags(make(i=>dips(i)&&i%32<8?{f:0,db:-48,conf:0,hnr:0}:{})),mode==='mix'?[]:['breath']);
 assert.deepEqual(flags(make(i=>dips(i)?{db:-26.5,hnr:10,f:432}:{})),['breath']);
 if(mode==='mix')assert.equal(test(make(i=>dips(i)?{db:-31}:{})).checks[0].state,'unknown');
 const rough=make(i=>i>=64&&i<115?{...bright,hnr:9,f:440+(i%2?2:-2)}:{});
 assert.deepEqual(flags(rough),['pressed']);
 const features=[
   make(),make(()=>bright),make(i=>attack(i)?bright:{}),
   make(i=>attack(i)?{...bright,hnr:8,f:451,db:-21}:{}),
   make(i=>attack(i)?{db:-12,hnr:8,f:451}:{}),
   make(i=>attack(i)?{...bright,hnr:23,f:451}:{hnr:35}),
   make(i=>i>=32&&i<44?{db:-29,hnr:11}:{}),
   make(i=>({db:-12-i*.09})),
   make(i=>({db:-21+6*Math.sin(2*Math.PI*i*.052),f:440+13*Math.sin(2*Math.PI*i*.052)})),
   make(i=>({f:300+i,db:dips(i)?-31:-21,hnr:dips(i)?10:18})),
   make(i=>({conf:.28,db:dips(i)?-35:-20})),
   make(i=>({db:dips(i)?-29:-21,flat:.62}))
 ];
 for(const f of features)assert.deepEqual(flags(f),[]);
 for(const f of [[],make(undefined,30),make(()=>({f:0,conf:0,db:-100})),make(()=>({hnr:1}))]){
  assert(test(f).checks.every(z=>z.state==='unknown'));
 }
 for(const id of ['pitch.vibrato','pitch.slide_up','effect.distortion','boundary.airy_onset','dynamics.messa']){
  const events=[{start:.5,end:.88,id}];
  assert.deepEqual(flags(breath,{events}),[]);assert.deepEqual(flags(pressed,{events}),[]);
 }
 assert.deepEqual(flags(breath,{words:[{start:0,end:.74},{start:.74,end:1.7}]}),[]);
 assert.deepEqual(flags(pressed,{words:[{start:0,end:.74},{start:.74,end:1.7}]}),[]);
 assert.deepEqual(flags(make(i=>attack(i)?bright:{}),{events:[{id:'dynamics.strong_mix',start:0,end:1.8},{id:'style.belt',start:0,end:1.8}]}),[]);
 const vibrato=Float32Array.from({length:16000*2},(_,i)=>{
   const t=i/16000,phase=2*Math.PI*440*t+1.65*Math.sin(t*2*Math.PI*6);
   return (.24+.10*Math.sin(t*2*Math.PI*6))*(Math.sin(phase)+1.4*Math.sin(2*phase)+.32*Math.sin(3*phase));
 });
 assert.deepEqual(flags(extract(vibrato,16000,mode)),[]);
}
const fixture=process.argv[2];
if(fixture){
 const f=JSON.parse(require('node:fs').readFileSync(fixture,'utf8'));
 for(const [a,b] of [[0,79.7],[15.46,23.24],[40.75,43.67],[61.50,62.58],[68.38,70.52]]){
  const frames=f.slice(Math.round(a*100),Math.round(b*100)).map((v,i)=>({...v,t:i/100}));
  const r=scan(frames,{mode:'mix'});
  console.log('External mix',a,b,r.checks.map(x=>x.state));
  assert.equal(r.issues.length,0);
 }
}
console.log('PASS breath and pressed cues, mixed and dry, word boundaries, gaps, glides, vibrato PCM, steady belt, fades and missing voice.');
