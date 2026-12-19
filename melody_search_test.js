'use strict';
const {identifyMelody}=require('./align');
const assert=require('node:assert/strict');

// Different keys, phase, tempo and note boundaries. These are independent
// renderings of invented contours, not recordings by different singers.
function melody(seed){
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const out=[];let midi=60;
  for(let i=0;i<24;i++){
    const jump=[-5,-3,-2,2,3,4,5][Math.floor(random()*7)];
    midi+=midi+jump<52||midi+jump>74?-jump:jump;
    out.push([midi,30+Math.floor(random()*4)*9]);
  }
  return out;
}
function render(notes,shift=0,speed=1,variation=false){
 const track=[];
 for(const [midi,ticks] of notes)for(let i=0;i<Math.round(ticks/speed);i++){
   const t=track.length/100;
   const m=midi+shift+(variation?.13*Math.sin(32*t)+.08*Math.cos(2*t):0);
   track.push({t,f:i<2?0:440*2**((m-69)/12),conf:variation?.85:1});
 }
 return track;
}
const tune=i=>melody(70091+i*4681);
const row=(id,notes)=>({workId:id,recordingId:id,source:'manual',permission:'self_recorded',step:.01,
  f0:render(notes).map(v=>v.f)});
const library=Array.from({length:12},(_,i)=>row(i+1,tune(i+1)));
library.push({...library[0],recordingId:90});
const before=JSON.stringify(library);
const request=i=>render(tune(i).slice(4,21),i%2?5:-2,[.8,1,1.2][i%3],true);
const start=performance.now();
let first=0,top3=0,falseAccept=0;
for(let id=1;id<=12;id++){
 const query=request(id);
 const copy=structuredClone(query);
 const answer=identifyMelody(query,library);
 assert.deepEqual(query,copy);
 assert.equal(answer.state,'candidates');
 const ids=answer.candidates.map(w=>w.workId);
 assert(ids.length<=3);assert.equal(new Set(ids).size,ids.length);
 first+=ids[0]===id;top3+=ids.includes(id);
 if(id===1){
   assert(answer.candidates[0].versionAmbiguous);
   assert.equal(answer.candidates[0].versions.length,2);
   assert.equal(answer.candidates[0].versions[0].matches[0].transpose,5);
 }
}
for(let i=30;i<60;i++)falseAccept+=identifyMelody(request(i),library).state==='candidates';
console.log('Synthetic retrieval',{inLibrary:12,first,top3,outside:30,falseAccept,elapsedMs:Math.round(performance.now()-start)});
assert.equal(first,12);assert.equal(top3,12);assert.equal(falseAccept,0);
assert.equal(JSON.stringify(library),before);
for(const row of [{...library[0],source:'instrumental'},{...library[0],permission:null},
                  {...library[0],f0:[]},{...library[0],step:0}]){
 assert.equal(identifyMelody(request(1),[row]).state,'not_found');
}
for(const bad of [[],request(1).slice(0,120),request(1).map(x=>({...x,conf:.1})),
                  request(1).map(x=>({...x,f:0})),request(1).map(x=>({...x,f:440}))]){
 assert.deepEqual(identifyMelody(bad,library),{state:'insufficient',candidates:[]});
}
const repeated=tune(1);
const result=identifyMelody(request(1),[row(1,repeated.concat(repeated))]);
assert(result.candidates[0].versions[0].matches.some(m=>m.ambiguous));
console.log('PASS library search, versions, local no-match, silence and ambiguity.');
