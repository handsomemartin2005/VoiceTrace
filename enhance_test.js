'use strict';
// node enhance_test.js [--demo path-to-MP4]
const {enhance}=require('./enhance.js'),{extract}=require('./dsp.js');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const sr=16000;
function run(data,fr) {
  const snapshot=data.slice(); let last=0;
  const out=enhance(data,sr,fr,p=>{assert(p>=last&&p<=1);last=p;});
  assert.equal(last,1);assert.equal(out.length,data.length);assert(out instanceof Float32Array);
  assert(out.every(v=>Number.isFinite(v)&&Math.abs(v)<=.980001));
  assert.deepEqual(snapshot,data);
  return out;
}
const sin=(i,f)=>Math.sin(i*2*Math.PI*f/sr);
const db=v=>Number((20*Math.log10(v)).toFixed(2));
function amp(data,hz) {
  let s=0,c=0;
  for(let i=0;i<data.length;i++){
    s+=data[i]*sin(i,hz);c+=data[i]*Math.cos(2*Math.PI*i*hz/sr);
  }
  return 2*Math.hypot(s,c)/data.length;
}
for(const n of [0,1,200,1599,1600,1601,9600]){
  const x=Float32Array.from({length:n},(_,i)=>.2*sin(i,320)+.33*sin(i,550));
  const filtered=run(x,[]);
  assert(filtered.every((v,i)=>Math.abs(v-.105*x[i])<2e-7),'WOLA gain/edge normalization');
}
const clean=Float32Array.from({length:3*sr},(_,i)=>.24*sin(i,330)+.1*sin(i,660)+.15*sin(i,990));
const mixed=Float32Array.from(clean,(v,i)=>v+.16*sin(i,107)+.065*sin(i,441)+.05*sin(i,550));
const track=extract(mixed,sr,'mix');
const result=run(mixed,track);
const ratio=f=>amp(result,f)/amp(mixed,f);
for(const f of [330,660,990,107,441,550])console.log(f+' Hz gain dB',db(ratio(f)));
for(const f of [330,660,990])assert(ratio(f)>.80);
for(const f of [107,441,550])assert(ratio(f)<.30);
const dropout=track.filter(v=>v.t<1||v.t>=1.05);
const recovered=run(mixed,dropout);
assert(amp(recovered.slice(sr,sr+800),330)>.14);
run(Float32Array.from(clean,v=>v*12),track);
if(process.argv[2]==='--demo') {
  const file=process.argv[3];
  const buf=execFileSync('ffmpeg',['-loglevel','error','-i',file,'-vn','-ac','1','-ar','16000','-f','f32le','-'],{maxBuffer:64000000});
  const pcm=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
  const fr=extract(pcm,sr,'mix');
  const start=performance.now(),out=run(pcm,fr);
  console.log('Enhancement elapsed ms including checks',Math.round(performance.now()-start));
  for(const [a,b] of [[0,23],[23,69],[69,120],[120,127]]) {
    const rms=x=>Math.sqrt(x.subarray(a*sr,b*sr).reduce((s,v)=>s+v*v,0)/sr/(b-a));
    console.log(a+'–'+b+' s whole-mixture RMS change in dB',db(rms(out)/rms(pcm)));
  }
}
