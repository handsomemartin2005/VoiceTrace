'use strict';
// node salience_test.js [--short path/to/short.f32 --long path/to/long.f32]
// Optional regression files are raw mono, 16 kHz, little-endian float32.
// These tests check F0 tracking only. Synthetic tones have no register label.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {extract}=require('./dsp.js');
const sr=16000;
const cents=(a,b)=>Math.abs(1200*Math.log2(a/b));
const track=x=>extract(x,sr,'mix');

// Hold H1²+H2² and all other amplitudes fixed as the relative levels change.
function synth(h12, pitch, duration=1) {
  const ratio=10**(h12/20),norm=Math.hypot(ratio,1);
  const weights=[ratio/norm,1/norm,.45,.36,.25,.19,.13,.11];
  let phase=0;
  return Float32Array.from({length:Math.round(sr*duration)},(_,i)=>{
    const t=i/sr;
    const f=(typeof pitch==='function'?pitch(t):pitch)*2**(.06*Math.sin(10*Math.PI*t)/12);
    phase+=2*Math.PI*f/sr;
    return .25*weights.reduce((sum,a,k)=>sum+a*Math.sin(phase*(k+1)),0);
  });
}
const stable=(rows,f)=>rows.filter(v=>v.conf>=.62&&cents(v.f,f)<30).length/rows.length;
for(const f of [110,146.83,196,261.63,370,440,523,660,880]){
  for(const h of [-9,-6,-2,0,3.5,6,9]){
    const rows=track(synth(h,f)).slice(7,-7);
    assert(stable(rows,f)>.98,'pitch or octave failure at '+f+' Hz and H1−H2 '+h+' dB');
    if(f===523)assert(rows.every(v=>Math.abs(v.h12-h)<.7),'harmonics must follow selected F0');
  }
}
// Check a real octave transition instead of rewarding a stable wrong octave.
const leaps=track(synth(-6,t=>t<.7||t>=1.4?261.63:523.26,2.1));
for(const [start,f] of [[0,261.63],[70,523.26],[140,261.63]])
  assert(stable(leaps.slice(start+10,start+60),f)>.98,'true octave leap at '+start);
assert(track(new Float32Array(sr)).every(v=>!v.f));
console.log('PASS: mix F0 for 63 harmonic distributions, true octave leaps and silence.');

for(const [key,a,b] of [['--long',4.95,7.98],['--short',4.02,6.46]]){
  const i=process.argv.indexOf(key);
  if(i<0)continue;
  const bytes=fs.readFileSync(process.argv[i+1]);
  assert.equal(bytes.length%4,0);
  const x=new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
  const held=track(x).filter(v=>v.t>=a&&v.t<b);
  assert(held.length>=200);
  const count=held.filter(v=>v.conf>=.62&&v.f>=490&&v.f<553).length;
  const median=held.map(v=>v.f).sort((x,y)=>x-y)[held.length>>1];
  assert(count>=.96*held.length&&Math.abs(median-523)<3,'C5 fixture '+key);
  console.log('PASS',key,count+'/'+held.length,'frames, median',median.toFixed(2),'Hz');
}
