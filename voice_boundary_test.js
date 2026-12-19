'use strict';
// Regression for the 1 kHz fixed-band crossover. Fixtures test logic only.
const assert=require('node:assert/strict');
const {detectTech}=require('./tech.js');
const {extract}=require('./dsp.js');
const change=(frames,mode='dry')=>detectTech(frames,{mode}).find(e=>e.id==='review.tone_change');
function pair(left,right){
  return Array.from({length:160},(_,i)=>({
    conf:.96,db:-18,hnr:17,h12:-6,flat:.0005,...(i<80?left:right),t:i/100
  }));
}
// Simulate a simultaneous centroid shift (e.g. backing or a vowel) large
// enough that the old detector would have trusted the fixed-band change.
const a={f:480,bright:-11,centroid:1050,upperDb:-12};
const b={f:520,bright:6,centroid:1620,upperDb:-11};
for(const mode of ['dry','mix']){
  for(const [left,right] of [[a,b],[b,a]]){
    const seq=pair(left,right);
    assert(!change(seq,mode),'crossing with stable upper harmonics');
    assert(!change(seq.map(z=>({...z,upperDb:undefined})),mode),'legacy frames');
    assert(!change(seq.map((z,i)=>i<80?z:{...z,upperDb:NaN}),mode),'missing on one side');
    assert(!change(seq.map((z,i)=>({...z,upperDb:i%3?null:z.upperDb})),mode),'sparse measurements');
    const real=change(pair(left,{...right,upperDb:3}),mode);
    assert(real&&real.evidence.includes('谐波'),'independent harmonic change should survive');
    const masked=change(pair(left,{...right,bright:left.bright,upperDb:3}),mode);
    assert(masked&&masked.evidence.includes('谐波'),'prefer harmonics even when fixed bands mask the shift');
  }
  const plain=pair({...a,f:240,upperDb:undefined},{...b,f:245,upperDb:undefined});
  assert(change(plain,mode)?.evidence.includes('1 kHz'),'legacy signal away from crossing');
  assert(!change(pair({...a,f:494,upperDb:null},{...b,f:499,upperDb:null}),mode),'Hann main lobe near crossover');
}
// Constant harmonic fingerprint, identical gain, two nearby pitches.
function measured(hz){
  const pcm=Float32Array.from({length:16000},(_,i)=>{
    const p=2*Math.PI*hz*i/16000;
    return .11*(Math.sin(p)+2*Math.sin(2*p)+.5*Math.sin(3*p)+.35*Math.sin(4*p));
  });
  return extract(pcm,16000,'dry')[50];
}
const low=measured(480),high=measured(520);
assert(high.bright-low.bright>12,'second harmonic crosses the fixed 1 kHz split');
assert(Math.abs(high.h12-low.h12)<1,'low harmonic ratio is stable');
assert(Math.abs(high.upperDb-low.upperDb)<1,'upper harmonic ratio is stable');
const clip=pair(low,{...high,centroid:low.centroid+470});
assert(!change(clip),'DSP crossover with simulated centroid change');
console.log('PASS H2 crossover, harmonic contrast, sparse and legacy features, dry/mix and measured PCM.');
