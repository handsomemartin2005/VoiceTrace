'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{note}=require('./probes.cjs');
const {VoiceHigh}=require('./high'),{extract}=require('./dsp');
const script=fs.readFileSync(__dirname+'/index.html','utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
function run(x,at,mode='dry',opts={}){
 let result=null,error=null;
 const worker=vm.createContext({self:{},postMessage(d){if(d.error)error=d.error;if(d.out)result=d.out}});
 vm.runInContext(script,worker);
 worker.self.onmessage({data:{recheck:true,x,first:Math.round(at*16000),mode,entryNote:67,ctx:{source:'source',mode},words:[],score:[],...opts}});
 if(error)throw Error(error);
 assert(result&&result.frames.length===Math.ceil(x.length/160));
 assert.equal(result.metrics.sampleCount,x.length);
 for(const v of [...result.events,...result.highs,...result.guidance.issues,...result.words,...result.comparisons]) {
  assert(v.start>=result.start&&v.end<=result.end&&v.start<v.end,'out of selection '+JSON.stringify(v));
  if(v.points)for(const t of v.points)assert(t>=v.start&&t<=v.end);
 }
 assert(result.frames.every(v=>v.t>=result.start&&v.t<result.end));
 assert.equal(result.checks.length,2);
 return result;
}
// The two 300 ms changes in the built-in second phrase are tone transitions.
// Keep their original comparison context, including after transport.
{
 const input=note('hard',392),start=4.2,end=7.8;
 const original=run(input,start,'dry',{words:[{start,end,text:'乙',focus:'legacy'}]});
 assert.equal(original.words[0].focus,'legacy');
 const changes=original.guidance.issues.filter(v=>v.kind==='transition').sort((a,b)=>a.start-b.start);
 assert.equal(changes.length,2);
 for(const [i,v] of changes.entries()){
   const a=[5.77,6.97][i],b=[6.07,7.27][i];
   assert.equal(v.start,a);assert.equal(v.end,b);
   assert.deepEqual({...v.focus},{start:a,end:b});assert.deepEqual({...v.analysisRange},{start,end});
   assert(v.referenceRanges.length&&v.evidence&&v.cause);
   assert.deepEqual({...v.referenceRanges[0]},{start:a,end:b,role:'event'});
   const clip=input.slice(Math.round((a-start)*16000),Math.round((b-start)*16000));
   const alone=run(clip,a);
   assert(alone.eligibility.listenOnly&&!alone.guidance.issues.length&&!alone.events.length);
 }
 for(const v of original.guidance.issues){
   assert(v.focus.start===v.start&&v.focus.end===v.end);
   for(const r of v.referenceRanges)assert(r.start>=start&&r.start<r.end&&r.end<=end);
 }
 const hard=original.guidance.issues.filter(v=>v.kind==='pressed');
 assert.equal(hard.length,2);
 for(const v of hard){
   assert.equal(v.referenceRanges.length,2);assert.equal(v.points.length,1);
   assert.equal(v.referenceRanges[0].start,v.start);assert.equal(v.referenceRanges[1].end,v.end);
   const e=original.events.find(e=>e.id==='review.pressed'&&e.start===v.start);
   assert.equal(JSON.stringify(e.referenceRanges),JSON.stringify(v.referenceRanges));
 }
 const split=run(input,start,'dry',{words:[{start,end:5.91,text:'甲'},{start:5.91,end,text:'乙'}]});
 assert(split.guidance.issues.some(v=>v.kind==='transition'&&v.focus.start<5.91&&v.focus.end>5.91));
 for(const [lo,hi] of [[0,1.88],[1.52,3.12]]){
   const a=Math.round(lo*16000),b=Math.round(hi*16000);
   const near=run(input.slice(a,b),start+lo);
   assert(near.guidance.issues.some(v=>v.kind==='transition'));
   for(const v of near.guidance.issues){
     assert.equal(v.analysisRange.start,near.start);assert.equal(v.analysisRange.end,near.end);
     for(const r of v.referenceRanges)assert(r.start>=near.start&&r.end<=near.end&&r.start<r.end);
   }
 }
 const breath=run(note('waver',392),.2).guidance.issues.find(v=>v.kind==='breath');
 assert.equal(breath.referenceRanges.length,4);
 for(const [i,point] of breath.points.entries()){
   const [before,after]=breath.referenceRanges.slice(i*2,i*2+2);
   assert(before.end<=point&&point<=after.start);
 }
}
for(const id of ['steady','waver','hard','catch','belt','decay','vibrato','silent']){
 const x=note(id,392),s=run(x,12.33);
 const flags=s.checks.filter(z=>z.state==='flag').map(v=>v.kind);
 console.log(id,flags,s.guidance.issues.map(z=>z.title));
 const expected={waver:'breath',hard:'pressed',catch:'pressed'}[id];
 if(expected)assert(flags.includes(expected));else assert.equal(flags.length,0);
 if(expected)assert(s.guidance.issues.some(z=>z.kind===expected&&z.points.length));
}
console.log('check short');const short=run(note('steady').slice(0,480),0);
assert(short.checks.every(z=>z.state==='unknown'));
for(const mode of ['dry','mix']){
 const voice=note('steady',609).slice(4800,4800+32000);
 for(const count of [1760,15999,16000,16001]){
  const x=voice.slice(0,count), at=4.94, end=(79040+count)/16000;
  const z=run(x,at,mode,{raw:x,words:[{start:at,end,text:'甲'}],score:[{start:at,end,midi:75}]});
  assert.equal(z.eligibility.listenOnly,count<16000);
  assert.equal(z.eligibility.target.start,at);assert.equal(z.eligibility.target.end,end);
  assert.equal(z.words[0].end,end);assert.equal(z.comparisons.length,1);
  assert(z.frames.some(v=>v.f>0));
  if(count<16000){
   assert(z.eligibility.reason);assert(!Object.values(z.eligibility.canReview).some(Boolean));
   assert(!z.highs.length&&!z.events.length&&!z.guidance.issues.length&&!z.guidance.drills.length);
   assert(z.checks.every(c=>c.state==='unknown'&&c.windows===0));
  }else{
   assert(z.eligibility.referenceRanges.some(r=>r.start>=at&&r.end<=end&&r.end-r.start>=.99999));
   assert(z.highs.length,'一秒稳定音可以进入高音复核');
  }
 }
 const padded=new Float32Array(32000);padded.set(voice.slice(0,1760),8000);
 const z=run(padded,6,mode,{raw:voice});
 assert.equal(z.eligibility.listenOnly,false);
 assert.equal(z.eligibility.referenceRanges.length,0);
 assert(z.checks.every(c=>c.state==='unknown'));assert(!z.highs.length&&!z.guidance.drills.length);
 const silent=run(new Float32Array(16000),0,mode);
 assert(!silent.eligibility.listenOnly&&!Object.values(silent.eligibility.canReview).some(Boolean));
 const f=extract(voice.slice(0,15999),16000,mode);
 assert.equal(f.length,100);
 assert.equal(VoiceHigh.integrate(f,[],[],mode,{sampleCount:15999}).rows.length,0);
 assert.equal(VoiceHigh.integrate(f,[],[],mode,{sampleCount:16000}).rows.length,1);
 // A short second note keeps its pitch comparison, not a standalone drill.
 const pair=new Float32Array(64000);
 pair.set(note('steady',392).slice(4800,36800));
 pair.set(note('steady',466).slice(4800,14400),48000);
 const two=run(pair,0,mode,{words:[{start:3,end:3.6,text:'短'}],score:[{start:3,end:3.6,midi:69}]});
 assert(two.comparisons[0].cents>80);
 assert(two.highs.length&&two.highs.every(h=>h.end<3));
 assert(!two.guidance.issues.some(i=>i.start>=3));
 assert(!two.events.some(e=>e.start>=3));
}
const inside=run(note('hard',392),3.15);
assert(inside.eligibility.canReview.pressed&&inside.guidance.issues.some(v=>v.kind==='pressed'&&v.end-v.start<1));
assert(inside.eligibility.referenceRanges.every(r=>r.start>=inside.start&&r.end<=inside.end));
console.log('check raw');const dry=note('steady');
const s=run(dry,4,'dry',{words:[{start:3.8,end:5,text:'片'}],score:[{start:3.2,end:4.2,midi:67},{start:5,end:6,midi:67}],raw:dry});
assert(s.comparisons.length===1&&s.comparisons[0].start===5);
assert(s.words[0].start===4);assert(s.highs.some(z=>z.original&&z.original.start>=4));
if(process.argv[2]){
 const buf=fs.readFileSync(process.argv[2]),take=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
 console.log('check real');const reference=VoiceHigh.reference(extract(take,16000,'mix'),'mix',67);
 for(const [a,b,f] of [[15.46,23.24,415],[40.75,43.67,466],[41.6,42.79,466],[61.5,62.58,621],[68.38,70.52,466],[41.6,41.75,null]]){
  const z=run(take.slice(Math.round(a*16000),Math.round(b*16000)),a,'mix',{reference});
  console.log(a,z.metrics.voicedPct,z.highs.map(v=>[v.hz,v.mix.strength]),z.checks.map(v=>v.state),z.guidance.issues.map(v=>v.title));
  if(f)assert(z.highs.some(v=>Math.abs(v.hz-f)<6&&v.mix.strength===(f===621?'证据不足':'强混倾向')));
  else assert(z.highs.every(v=>v.mix.strength==='证据不足'));
 }
}
console.log('PASS real worker, isolated PCM, two-track checks, shifted annotations and reference notes, clipped windows and absolute timestamps.');

