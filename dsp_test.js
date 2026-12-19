'use strict';
/*
 * node dsp_test.js
 * node dsp_test.js --demo "/path/to/user-provided-recording.mp4"
 * The optional regression compares seven previously reviewed pitch landmarks.
 * It does not benchmark vocal-technique identification or general accuracy.
 */
const assert=require('node:assert/strict');
const {extract}=require('./dsp.js');
const {execFileSync}=require('node:child_process');
const sr=16000;
const q=(arr,p=.5)=>arr.slice().sort((a,b)=>a-b)[Math.floor(arr.length*p)];
const cents=(v,f)=>Math.abs(1200*Math.log2(v/f));
const fmt=n=>Number(n.toFixed(3));
let seed=2931;
function rnd(){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  return (seed/4294967296)*2-1;
}
function synth(seconds,f,ac=0,noise=.003,h=[.22,.15,.05,.02]) {
  let phase=0;
  return Float32Array.from({length:Math.round(sr*seconds)},(_,i)=>{
    const t=i/sr,hz=typeof f==='function'?f(t):f;
    phase+=2*Math.PI*hz/sr;
    return h.reduce((x,a,k)=>x+a*Math.sin((k+1)*phase),0)+noise*rnd()
      +ac*(Math.sin(2*Math.PI*102*t)+.30*Math.sin(2*Math.PI*428*t)+.24*Math.sin(2*Math.PI*284*t));
  });
}
function run(signal,mode) {
  let last=0;const rows=extract(signal,sr,mode,v=>{assert(v>=last&&v<=1);last=v;});
  assert.equal(last,1);
  assert.equal(rows.length,Math.ceil(signal.length/160));
  for(const [i,r] of rows.entries()) {
    assert.equal(r.t,i/100);
    assert(Object.values(r).every(Number.isFinite));
    assert(r.conf>=0&&r.conf<=1&&r.flat>=0&&r.flat<=1);
    if(!r.f)assert(r.conf===0&&r.h12===0&&r.hnr===0);
  }
  return rows;
}
assert.throws(()=>extract(new Float32Array(3000),44100));
for(const mode of ['dry','mix']) {
  for(const n of [0,1,160,240,1024,16000])
    assert(run(new Float32Array(n),mode).every(r=>r.f===0));
  const white=run(synth(1,0,0,.3,[]),mode);
  assert(white.filter(r=>r.f).length<=1,'white noise must not be a stable pitch');
  const cal=run(synth(1,250,0,0,[.25,.125]),mode).slice(10,-10);
  assert(Math.abs(q(cal.map(r=>r.h12))-20*Math.log10(2))<.12);
  assert(Math.abs(10*Math.log10(cal.reduce((sum,r)=>sum+10**(r.db/10),0)/cal.length)-10*Math.log10((.25**2+.125**2)/2))<.15);
  const cleanHnr=q(cal.map(r=>r.hnr));
  const noisyHnr=q(run(synth(1,250,0,.03,[.25,.125]),mode).slice(10,-10).map(r=>r.hnr));
  assert(noisyHnr<cleanHnr);
  const tones=[55,65.41,82.41,110,146.83,220,261.63,329.63,370,440,523.25,880,1046.5,1396.9,1568];
  const err=[];let n=0;
  const t0=performance.now();
  for(const f of tones) {
    const a=run(synth(.6,f,0),mode).slice(5,-5);
    n+=a.length;
    for(const v of a)if(v.f)err.push(cents(v.f,f));
  }
  assert(err.length>n*.98 && q(err,.95)<10);
  console.log(mode,'steady notes, interior frames',err.length,'/',n,
    'median |cents|',fmt(q(err)),'p95',fmt(q(err,.95)),'9s PCM elapsed ms',Math.round(performance.now()-t0));
  for(const f of [t=>150+120*t,t=>330*2**(.4*Math.sin(2*Math.PI*5*t)/12)]) {
    const a=run(synth(2,f,mode==='mix'?.13:0),mode).slice(5,-5);
    const errors=a.filter(r=>r.f).map(r=>cents(r.f,f(r.t)));
    console.log(mode,'glide or vibrato, interior frames',errors.length,'/',a.length,
      'median |cents|',fmt(q(errors)),'p95',fmt(q(errors,.95)));
    assert(errors.length>.90*a.length&&q(errors,.95)<35);
  }
}
if(process.argv[2]==='--demo') {
  const file=process.argv[3]; assert(file,'pass original 127 s clip');
  const buf=execFileSync('ffmpeg',['-loglevel','error','-i',file,'-vn','-f','f32le','-ar','16000','-ac','1','-'],{maxBuffer:64000000});
  const data=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
  const t0=performance.now(),a=run(data,'mix');
  console.log('Mix length s',data.length/sr,'elapsed ms',Math.round(performance.now()-t0));
  const anchors=[[71.85,335],[73.30,365],[77.60,355],[78.70,360],[95.90,325],[97.20,367],[114.30,250]];
  console.table(anchors.map(([t,target])=>{
    const r=a[Math.round(t*100)];
    assert(r&&r.conf>.53&&Math.abs(r.f-target)<6,'pitch regression at '+t);
    return {t,target,measured:fmt(r.f),quality:fmt(r.conf)};
  }));
  for(const [start,end] of [[0,23],[23,69],[69,120],[120,127]]) {
    const subset=a.slice(start*100,end*100);
    console.log(start+'–'+end+' s, tracked with quality >= .53',
      subset.filter(r=>r.conf>=.53).length,'/',subset.length);
  }
}
