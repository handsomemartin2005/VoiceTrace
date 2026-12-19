'use strict';
// node phrases_test.js. Test distinguishable patterns, not human performance.
const assert=require('node:assert/strict');
const {detectPhrases}=require('./phrases.js');
const {extract}=require('./dsp.js');
const all=new Set();
function cases(fr,ctx={}) {
  const ev=detectPhrases(fr,{mode:'dry',...ctx});
  for(const e of ev){
    assert.ok(e.start>=0&&e.end>e.start&&e.score<=1&&e.score>=0);
    assert.ok(e.evidence&&e.advice&&!/NaN|undefined|Infinity/.test(e.evidence));
    all.add(e.id);
  }
  return {ev,find:id=>ev.find(e=>e.id===id),check(...ids){
    for(const id of ids)assert.ok(ev.some(e=>e.id===id),id+' missing: '+ev.map(e=>e.id).join(','));
    return this;
  },exclude(...ids){
    for(const id of ids)assert.ok(!ev.some(e=>e.id===id),id+' unexpected');
    return this;
  }};
}
function signal(dur,pc,db=()=>-20,dt=.01){
  return Array.from({length:Math.round(dur/dt)},(_,i)=>{
    let t=i*dt,c=pc(t),on=Number.isFinite(c);
    return {t,f:on?220*2**(c/1200):0,db:on?db(t):-100,conf:on ? .98 : 0,centroid:850,flat:.01,hnr:16};
  });
}
const sim=(...args)=>cases(signal(...args));
assert.deepEqual(detectPhrases([]),[]);
assert.deepEqual(detectPhrases(signal(1,()=>null)),[]);
sim(2,()=>0).check('pitch.straight','dynamics.sustain').exclude('pitch.vibrato','pitch.trill');
sim(2,t=>56*Math.sin(2*Math.PI*3.2*t)).exclude('pitch.vibrato','pitch.slide_up','pitch.slide_down');
sim(1.8,t=>Math.floor(t*10)%2?200:0).check('pitch.trill').exclude('pitch.vibrato','dynamics.sustain');
sim(1.1,t=>t<.25?300*(t/.25-1):0).check('pitch.scoop','pitch.slide_up');
sim(1.2,t=>t<=.8?0:-400*(t-.8)/.4).check('pitch.drop','pitch.slide_down');
sim(1.2,t=>t<=.5?0:t>.78?380:380*(t-.5)/.28).check('pitch.portamento');
sim(1.2,t=>t<.27||t>.77?0:180*(1-Math.abs(t-.52)/.25)).check('pitch.bend').exclude('pitch.vibrato');
sim(1.2,t=>t<.115?0:200).check('pitch.grace').exclude('pitch.slide_up');
sim(1.3,t=>Math.floor(t/.37)*200).check('phrasing.legato');
sim(1.6,t=>(t%.4)<.14?200:null).check('phrasing.staccato');
const run=signal(.8,t=>Math.floor(t/.16)*100);
cases(run,{words:[{start:0,end:.8,text:'好'}]}).check('pitch.run','pitch.melisma');
cases(run).exclude('pitch.melisma');
const words=[0,1,2].map(i=>({start:i,end:i+1,text:'音'}));
cases(signal(3,()=>0,t=>t>1&&t<2?-14:-25),{words}).check('dynamics.accent');
sim(2,()=>0,t=>-40+18*(1-Math.abs(t-1))).check('dynamics.messa','dynamics.crescendo','dynamics.decrescendo');
sim(2,()=>0,t=>t>.5&&t<1.5?-15:-35).exclude('dynamics.messa');
sim(2,t=>t>=.3&&t<1.6?0:null).check('boundary.hard_onset','boundary.cutoff');
sim(2,t=>t>=.3&&t<1.6?0:null,t=>-37+15*Math.min(1,(t-.3)/.1)).check('boundary.smooth_onset');
const air=signal(2,t=>t>=.35&&t<.84||t>1.5&&t<1.81?0:null);
for(const f of air)if(f.t>=.24&&f.t<.35||f.t>=.84&&f.t<.92||f.t>1.05&&f.t<1.32)
  Object.assign(f,{centroid:2300,flat:.22,db:-37});
cases(air).check('boundary.airy_onset','boundary.airy_release','phrasing.breath');
cases(air,{mode:'mix'}).exclude('boundary.airy_onset','boundary.airy_release','phrasing.breath');
const fry=signal(.9,t=>t<.14?-1530+47*Math.sin(55*t):Math.min(-350,-1530+9200*(t-.14)));
for(const f of fry)if(f.t<.14)f.hnr=6;
cases(fry).check('boundary.fry_onset');
for(const dt of [.01,.015,.02]){
  const v=sim(2,t=>t<.6?0:50*Math.sin(2*Math.PI*5.7*(t-.6)),()=>-20,dt)
    .check('pitch.vibrato','pitch.delayed_vibrato').exclude('pitch.trill','pitch.slide_up','pitch.slide_down')
    .find('pitch.vibrato');
  assert.ok(Math.abs(v.metrics.rateHz-5.7)<.13&&Math.abs(v.metrics.extentCents-50)<5);
  assert.ok(Math.abs(v.start-.6)<.04);
}
// End-to-end YIN -> modulation test with three rates and harmonic audio.
for(const rate of [4.5,6,8]){
  let phase=0;
  const audio=Float32Array.from({length:32000},(_,i)=>{
    const cents=i<9600?0:56*Math.sin(2*Math.PI*rate*(i/16000-.6));
    phase+=2*Math.PI*220*2**(cents/1200)/16000;
    return .4*Math.sin(phase)+.2*Math.sin(2*phase);
  });
  const z=cases(extract(audio,16000,'dry')).check('pitch.vibrato','pitch.delayed_vibrato').find('pitch.vibrato');
  assert.ok(Math.abs(z.metrics.rateHz-rate)<.12&&Math.abs(z.metrics.extentCents-56)<10);
  console.log('modulation in Hz',rate,'estimated',z.metrics.rateHz,'half width cents',z.metrics.extentCents,'onset sec',z.start);
}
assert.equal(all.size,27);
console.log('OK',all.size,'distinct event types on synthetic tests, not singing accuracy');
