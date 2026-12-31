'use strict';
// Test the worker boundary with synthetic pitch frames only. No browser or recordings.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const messages=[];
const worker=vm.createContext({self:{},postMessage:m=>messages.push(m)});
for(const name of ['align.js','worker.js']){
  vm.runInContext(fs.readFileSync(__dirname+'/'+name,'utf8'),worker,{filename:name});
}
function compare(previous,current){
  messages.length=0;
  worker.self.onmessage({data:{retryCompare:true,previous,current}});
  assert.equal(messages.length,1);
  assert.equal(messages[0].error,undefined);
  return messages[0].out;
}
// First eight test anchors from align_test.js, at 100 frames per second.
const anchors=[60,64,62,67,63,69,66,62];
function frames({origin=0,lead=50,step=50,shift=0,notes=anchors}={}){
  return Array.from({length:lead+notes.length*step+80},(_,i)=>{
    const n=notes[Math.floor((i-lead)/step)];
    return {t:(origin+i)/100,f:n==null?0:440*2**((n+shift-69)/12),conf:n==null?0:.95};
  });
}
const previous=frames({origin:1110});
const current=frames({lead:210,step:40,shift:2.12});
const result=compare(previous,current);
assert.equal(result.status,'ok');
assert.equal(result.matchedNotes,8);
assert.equal(result.previousStart,11.6);
assert.equal(result.previousEnd,15.6);
assert.equal(result.start,2.1);
assert.equal(result.end,5.3);
assert.equal(result.rate,1.25);
assert.equal(result.transpose,2);
assert.equal(result.medianAbsCents,12);
assert.equal(result.comparedSeconds,3.2);
assert.equal(result.coverage,1);
assert.ok(!('score' in result));

const zero=frames();
const slower=compare(zero,frames({step:60,shift:-3}));
assert.equal(slower.status,'ok');
assert.equal(slower.transpose,-3);
assert.equal(slower.medianAbsCents,0);
assert.equal(slower.rate,1/1.2);
assert.equal(slower.comparedSeconds,4.8);

// A zero median can hide local changes. The whole-semitone estimate is coarse.
const changed = frames({notes:anchors.map((n,i)=>n+[0,0,-.7,0,-.7,0,.7,0][i])});
const mixed = compare(zero,changed);
assert.equal(mixed.matchedNotes,8);
assert.equal(mixed.transpose,0);
assert.equal(mixed.medianAbsCents,0);
const candidate = worker.alignMelody(zero,changed)[0];
const details = worker.compareMelody(zero,changed,candidate,{mode:'relative'});
assert.equal(details.rows.filter(r=>Math.abs(r.cents)===70).length,3);
for(const [shift,whole,residual] of [[.46,0,46],[.52,1,48]]){
  const near = compare(zero,frames({shift}));
  assert.equal(near.transpose,whole);
  assert.equal(near.medianAbsCents,residual);
}

// No locations or measurements may leak from an earlier successful match.
function unavailable(a,b,status='insufficient'){
  const out=compare(a,b);
  assert.equal(out.status,status);
  assert.deepEqual(Object.keys(out),['status']);
}
// Exactly 1.6 s of usable frames must not depend on the absolute song clock.
// Check both arguments, and remove just one usable frame as a negative control.
for(const fps of [25,50,100]){
  const lead=fps/5, source=frames({lead,step:lead});
  const at=origin=>source.map((v,i)=>({...v,t:(i+origin*fps)/fps}));
  const reference=at(0);
  for(const origin of [0,1,2,5,10,21,60,150,336,599,1199]){
    const moved=at(origin);
    for(const [a,b,startA,startB] of [[moved,reference,origin,0],[reference,moved,0,origin]]){
      const out=compare(a,b);
      assert.equal(out.status,'ok',fps+' fps, origins '+startA+' and '+startB);
      assert.equal(out.matchedNotes,8);
      assert.equal(out.rate,1);
      assert.equal(out.transpose,0);
      assert.equal(out.comparedSeconds,1.6);
      assert.ok(Math.abs(out.previousStart-startA-.2)<1e-6);
      assert.ok(Math.abs(out.start-startB-.2)<1e-6);
    }
    assert.deepEqual(moved,at(origin));
    assert.deepEqual(reference,at(0));
    moved[lead].conf=0;
    unavailable(moved,reference);
    unavailable(reference,moved);
  }
}
for(const delta of [0,4]){
  unavailable(zero,frames({notes:anchors.concat(anchors.map(v=>v+delta))}),'ambiguous');
}
for(const unusable of [
  [],zero.slice(0,99),frames({notes:[]}),frames({notes:anchors.map(()=>69)}),
  frames({notes:anchors.slice().reverse()}),frames({shift:.5}),
  zero.map(v=>({...v,conf:.2})),zero.map(v=>({...v,octaveUncertain:true})),
  zero.map((v,i)=>i===10?{...v,t:0}:v),
]){
  unavailable(zero,unusable);
  unavailable(unusable,zero);
}
// Two separately aligned groups must not be presented as one continuous retry.
const tail=[65,70,65,61,66,68,63,71];
unavailable(frames({notes:anchors.concat(tail)}),
  frames({notes:anchors.concat([null,null,null,null],tail)}));
console.log('PASS retry comparison: selection clocks, pitch and speed direction, repeats, gaps and weak evidence');
