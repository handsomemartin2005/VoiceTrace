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

// Known instantaneous F0 from an integrated oscillator. Exclude 60 ms
// around note boundaries and at the ends, but count every remaining
// reference frame, including abstentions. No register labels are implied.
function octaveReport(extractor) {
  const stats={};
  let withoutReference=0;
  function run(kind,mode,pitches,weights,backing=0){
    const steps=pitches.length,n=steps*4800;
    let phase=0;
    const x=Float32Array.from({length:n},(_,i)=>{
      phase+=2*Math.PI*pitches[Math.floor(i/4800)]/sr;
      return .22*weights.reduce((v,w,j)=>v+w*Math.sin((j+1)*phase),0)
        +backing*(Math.sin(2*Math.PI*146.83*i/sr)+.6*Math.sin(2*Math.PI*220*i/sr));
    });
    const frames=extractor(x,sr,mode);
    if(!pitches.some(f=>f>0)){
      assert(frames.every(v=>!v.f));withoutReference++;return;
    }
    const c=stats[kind]??={clips:0,frames:0,correct:0,octave:0,abstain:0,jumps:0,kept:0};
    c.clips++;
    let prev=false;
    for(let j=0;j<steps;j++){
      const f=pitches[j];
      let hits=0;
      for(const z of frames.slice(30*j+6,30*j+24)){
        c.frames++;
        if(!z.f||z.conf<(mode==='dry'?.53:.62)||z.octaveUncertain){c.abstain++;continue}
        const error=cents(z.f,f);
        if(error<=50){hits++;c.correct++}
        if(Math.abs(error-1200)<=50)c.octave++;
      }
      const retained=hits>=15;
      if(j&&Math.abs(cents(f,pitches[j-1])-1200)<1e-6){
        c.jumps++;if(prev&&retained)c.kept++;
      }
      prev=retained;
    }
  }
  const h2=[.09,1,.12,.21,.075,.025],plain=[1,.25,.16,.08,.035];
  for(const mode of ['dry','mix']){
    for(const f of [98,123.47,164.81,207.65,246.94,311.13,392,493.88]){
      run(mode+'H2',mode,[f,f,f],h2);
      run(mode+'Leap',mode,[f,2*f,f],plain);
      run(mode+'Turn',mode,[f,f*2**(2/12),f,f*2**(-1/12)],plain);
    }
  }
  for(const f of [130.81,185,277.18,369.99,523.25])
    run('backing','mix',[f,f,f],plain,.23);
  run('silence','dry',[0,0,0],[]);
  return {toleranceCents:50,withoutReference,groups:stats};
}
if(process.argv.includes('--octave-report')){
  console.log(JSON.stringify(octaveReport(extract)));
}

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
