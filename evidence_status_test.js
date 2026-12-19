'use strict';
// Synthetic input only. This checks evidence and playback, not accuracy on singers.
const assert=require('node:assert/strict');
const {evidenceStatus,evidenceClipped}=require('./coach');
const {compareScore}=require('./align');
const {note,evaluate,SR}=require('./probes.cjs');

const frames=Array.from({length:200},(_,i)=>({
  t:i/100,f:i>=20&&i<180?440:0,db:-22,conf:.94,hnr:17,flat:.01
}));
const events=[{id:'dynamics.sustain',start:.2,end:1.8}];
const score=[{start:.2,end:1.8,midi:69}];
const target={frames,events,start:0,end:2,clipped:false,mode:'dry'};
const params=(midi=69,offset=0)=>({...target,against:compareScore(frames,[{...score[0],midi}],{offset})});
function run(input){
  const rows=evidenceStatus(input);
  assert.deepEqual(rows,JSON.parse(JSON.stringify(rows)));
  for(const r of rows){
    assert(r.start>=input.start&&r.end<=input.end&&r.end>r.start);
    assert(r.reason&&r.criterion&&r.label&&r.unit==='音分');
    assert.equal(r.applicable,r.state!=='unknown');
    if(r.applicable){
      assert(['pass','review'].includes(r.state));
      assert.equal(r.source,r.kind==='pitch'?'score':'self');
      assert(Number.isFinite(r.value));
    }else assert.equal(r.value,null);
  }
  return rows;
}
function pair(input,pitch,stability){
  const rows=run(input);
  assert.deepEqual(rows.map(z=>[z.kind,z.state]),[['pitch',pitch],['stability',stability]]);
  return rows;
}
const aligned=params();
const before=structuredClone(aligned);
const [pass,held]=pair(aligned,'pass','pass');
assert.equal(pass.value,0);assert.equal(held.value,0);
assert.deepEqual(aligned,before);
const [unknown]=pair(target,'unknown','pass');
assert.match(unknown.reason,/参考谱/);
assert.match(pair(params(69,.15),'unknown','pass')[0].reason,/对齐/);
const [review]=pair(params(68),'review','pass');
assert.equal(review.value,100);
assert.equal(review.start,.2);assert.equal(review.end,1.8);
assert.equal(pair(params(70),'review','pass')[0].value,-100);
for(const bad of [{ms:null},{cents:null},{midi:null},{cents:15},{ms:70},{start:.4}]){
  pair({...aligned,against:[{...aligned.against[0],...bad}]},'unknown','pass');
}
// Confirm the same positions in a selected passage. No extra origin shift.
const move=z=>({...z,start:z.start+19,end:z.end+19});
const absolute={...aligned,start:19,end:21,frames:frames.map(z=>({...z,t:z.t+19})),
  events:events.map(move),against:aligned.against.map(move),origin:19};
assert.deepEqual(pair(absolute,'pass','pass'),[pass,held].map(move));
pair({...absolute,against:aligned.against},'unknown','pass');
// A cropped vowel cannot prove that it started at the score boundary.
for(const count of [15999,16000,16001]){
  const end=count/SR,clip=frames.slice(20,20+Math.ceil(count/160)).map((v,i)=>({...v,t:i/100}));
  const events=[{id:'dynamics.sustain',start:0,end}];
  const against=compareScore(clip,[{start:0,end,midi:69}]);
  assert.equal(against[0].ms,0);
  pair({...target,frames:clip,events,end,against},'unknown',count<16000?'unknown':'pass');
}
for(const offset of [42,43,-43]){
  const tuned=frames.map(v=>({...v,f:v.f*2**(offset/1200)}));
  pair({...target,frames:tuned,against:compareScore(tuned,score)},Math.abs(offset)<43?'pass':'review','pass');
}
for(const invalid of [{clipped:true},{clipped:null},{clipped:undefined},{clipped:0},{mode:'mix'},{interference:true},
  {frames:[]},{frames:frames.map(z=>({...z,octaveUncertain:true}))},{frames:frames.map(z=>({...z,hnr:0}))},
  {frames:frames.map(z=>({...z,flat:.7}))},{frames:frames.filter(z=>z.t!==1)}]){
  pair({...aligned,...invalid},'unknown','unknown');
}
for(const id of ['pitch.slide_up','pitch.drop','pitch.vibrato']){
  pair({...aligned,events:events.concat({id,start:.7,end:1})},'unknown','unknown');
}
const unsteady=frames.map(z=>z.f?{...z,f:z.f*2**((z.t-1)*55/1200)}:z);
const wide=pair({...target,frames:unsteady},'unknown','review')[1];
assert(wide.value>=41&&wide.value<119);
assert.deepEqual(run({...aligned,events:events.concat({id:'dynamics.strong_mix',start:.2,end:1.8})}),[pass,held]);
pair({...target,frames:[],events:[{id:'dynamics.strong_mix',start:0,end:2}]},'unknown','unknown');
assert.equal(evidenceClipped(new Float32Array(0)),null);
assert.equal(evidenceClipped([NaN]),null);
const samples=new Float32Array(1000);
samples[0]=1;assert.equal(evidenceClipped(samples),false);
samples[1]=-1;assert.equal(evidenceClipped(samples),true);
// A quiet final release frame does not invalidate the centre of a long note.
{
  const x=new Float32Array(62000);x.set(note('steady'),3000);
  const {frames,events}=evaluate(x);
  const input={frames,events,mode:'dry',start:0,end:x.length/SR,clipped:evidenceClipped(x)};
  const score=[{start:.2,end:3.7,midi:67}];
  pair(input,'unknown','pass');
  pair({...input,against:compareScore(frames,score)},'pass','pass');
  pair({...input,against:compareScore(frames,score,{offset:.15})},'unknown','pass');
}
// Exercise the real extractor and phrase detector, including a slow glide
// currently split into two sustain candidates by the detector.
for(const kind of ['steady','slide','vibrato','noisy','silent','clipped']){
  const x=kind==='clipped'?note('steady').map(v=>Math.max(-1,Math.min(1,v*40))):note(kind);
  const {frames,events}=evaluate(x);
  const input={frames,events,mode:'dry',start:0,end:x.length/SR,clipped:evidenceClipped(x)};
  const rows=run(input);
  assert.equal(input.clipped,kind==='clipped');
  if(kind==='steady')assert(rows.some(z=>z.kind==='stability'&&z.state==='pass'));
  else assert(rows.length&&rows.every(z=>z.state==='unknown'),kind);
}
console.log('PASS evidence status: measured pitch and stability, absolute playback, missing alignment, clipping, glides and noise.');
if(process.argv.includes('--examples'))console.log(JSON.stringify([pass,review,unknown],null,2));
