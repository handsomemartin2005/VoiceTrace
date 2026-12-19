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

