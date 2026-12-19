'use strict';
// node pitch_guard_test.js
// node pitch_guard_test.js --short /path/to/6.85s-video.mp4 [--long /path/to/13.83s-video.mp4]
// Recordings are optional external fixtures. These checks cover pitch tracking only.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {extract}=require('./dsp.js');
const sr=16000;
const wave=fn=>Float32Array.from({length:sr},(_,i)=>fn(i/sr));
const part=(f,t,amp=[.2,.23,.18])=>amp.reduce((s,a,i)=>s+a*Math.sin(2*Math.PI*f*t*(i+1)),0);
const nearby=(x,y)=>Math.abs(1200*Math.log2(x/y))<40;
const dry=x=>extract(x,sr,'dry');

// Oscillator stays at 525 Hz throughout, with a brief non-harmonic low
// interferer. Inspect that harmonic measurements follow the repaired F0.
let seed=4321;
const signal=wave(t=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return .11*(seed/4294967296-.5)+part(525,t)+
    (t>=.45&&t<=.70?.15*Math.sin(2*Math.PI*(525/4.87)*t):0);
});
const corrected=dry(signal).filter(r=>r.correctedFrom);
assert(corrected.length>=15);
for(const v of corrected){
  assert(nearby(v.f,525)&&v.correctedFrom<180&&v.conf<=.92);
  assert(Math.abs(v.h12-20*Math.log10(.2/.23))<1.3);
  assert(Math.abs(v.h3Peak-20*Math.log10(.18/.23))<1.3);
  assert(v.upperCount>=1&&v.upperDb> -7&&v.upperDb< -2&&v.hnr>3);
}
assert(!extract(signal,sr,'mix').some(r=>r.correctedFrom));

// True brief downward intervals, a strong second harmonic, silence,
// sustained bass and an unbounded final drop must remain as sung.
for(const ratio of [2,3,4,5,6]){
  for(const amp of [[.24,.12,.05],[.11,.32,.08,.09]]){
    const a=dry(wave(t=>t>=.35&&t<.55?part(480/ratio,t,amp):part(480,t)));
    assert(!a.some(r=>r.correctedFrom),'unexpected repair of a real 1/'+ratio+' note');
    assert(a.slice(40,50).every(r=>nearby(r.f,480/ratio)));
  }
}
const silence=dry(wave(t=>t>=.35&&t<.56?0:part(480,t)));
assert(!silence.some(r=>r.correctedFrom));
assert(silence.slice(40,50).every(r=>!r.f));
for(const [start,end] of [[.23,.75],[.76,1],[0,.25]]){
  const a=dry(wave(t=>part(t>=start&&t<end?240:480,t)));
  assert(!a.some(r=>r.correctedFrom));
  assert(nearby(a[Math.round(50*(start+end))].f,240));
}
// Verify that an F0 correction also updates the harmonic measurements.
function dominant(f,weights,step){
  let phase=0;
  return wave(t=>{
    const freq=step&&t>=.33&&t<.65?2*f:f;
    phase+=2*Math.PI*freq/sr;
    return .25*weights.reduce((sum,a,j)=>sum+a*Math.sin(phase*(j+1)),0);
  });
}
for(const f of [110,155.56,220,246.94]){
  const weights=[.09,1,.12,.21,.075,.025];
  const a=dry(dominant(f,weights,false)).slice(12,-12);
  assert(a.every(v=>nearby(v.f,f)&&v.pitchCorrection==='dominant_H2'&&nearby(v.correctedFrom,2*f)));
  assert(a.every(v=>Math.abs(v.h12-20*Math.log10(weights[0]))<1.6));
  // Even-only spectra and genuine upward jumps have no resolved odd series
  // at the proposed sub-octave. Retain the original pitch.
  const leap=dry(dominant(f,[1,.18,.09,.04],true));
  assert(leap.slice(40,57).every(v=>nearby(v.f,2*f)&&!v.correctedFrom));
  const ambiguous=dry(dominant(f,[.09,1,.12,.21],false)).slice(12,-12);
  assert(ambiguous.every(v=>!v.correctedFrom&&v.octaveUncertain));
}
console.log('PASS: pitch corrections, harmonic measurements, ambiguity, real leaps, silence and boundaries.');

for(const [flag,seconds,start,end] of [['--short',6.85,4.02,6.46],['--long',13.83,4.95,7.98]]){
  const i=process.argv.indexOf(flag);
  if(i<0)continue;
  assert(process.argv[i+1],'provide the video path after '+flag);
  const pcm=execFileSync('ffmpeg',['-loglevel','fatal','-i',process.argv[i+1],'-vn','-ar','16000','-ac','1','-f','f32le','-'],{maxBuffer:4000000});
  const samples=new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4);
  assert(Math.abs(samples.length/sr-seconds)<.1,'unexpected fixture duration');
  const plateau=dry(samples).filter(v=>v.t>=start&&v.t<end);
  const repaired=plateau.filter(v=>v.correctedFrom);
  assert(repaired.length>=10);
  assert(plateau.filter(v=>v.f>490&&v.f<553).length>=.98*plateau.length);
  const med=plateau.map(v=>v.f).sort((a,b)=>a-b)[plateau.length>>1];
  assert(Math.abs(med-523)<3);
  console.log(flag,plateau.length,'frames,',repaired.length,'repairs, median',med.toFixed(2),'Hz');
}
