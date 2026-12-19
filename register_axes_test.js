'use strict';
const assert=require('node:assert/strict'),{VoiceHigh}=require('./high'),{extract}=require('./dsp');
const make=(len,props={})=>Array.from({length:len},(_,i)=>({
  t:i/100,f:466+3*Math.sin(.28*i),db:-19+.4*Math.cos(i/5),
  h12:6,upperCount:4,upperDb:-3,h3Peak:-4,clusterDb:-12,
  conf:.93,hnr:12,centroid:1650,bright:7,flat:.001,...props
}));
const light={db:-25,upperDb:-12,upperCount:2,h3Peak:-14,clusterDb:-29};
function tone(f,w){
 let phase=0;
 return Float32Array.from({length:24000},(_,i)=>{
   phase+=2*Math.PI*f*(1+.009*Math.sin(i/509))/16000;
   return .3*w.reduce((u,y,j)=>u+y*Math.sin(phase*(j+1)),0);
 });
}
for(const mode of ['dry','mix']){
 const result=(frames,e=[])=>VoiceHigh.integrate(frames,e,[],mode).rows.at(-1).mix;
 const a=make(200),b=make(550).map((z,i)=>i<350?{...z,f:230}:{...z,...light});
 assert.equal(result(a).strength,'强混倾向');
 assert.equal(result(a).color,'偏头色彩');
 assert.equal(result(b).strength,'弱混倾向');
 assert.equal(result(b).color,'偏头色彩');
 assert.equal(result(make(200,{upperDb:-7,clusterDb:-21})).strength,'强弱待定');
 assert.equal(result(make(200,{octaveUncertain:true})).strength,'证据不足');
 const prior={start:0,end:2,source:'template',id:'reg.head_mix'};
 const rich=make(200,{h12:-8});
 assert.equal(result(rich,[prior]).strength,'强混倾向');assert.equal(result(rich,[prior]).color,'偏头色彩');
 const tail=rich.map((v,i)=>i<125?{...v,...light,h12:6}:v);
 const T=VoiceHigh.integrate(tail,[{id:'reg.head_mix',source:'rule',start:.2,end:1.87}],[],mode);
 const focus=(a,b)=>VoiceHigh.focus(tail,T.events,mode,T.rows[0],a,b,-19).mix;
 assert.equal(focus(1.3,1.95).strength,'强混倾向');
 assert.equal(focus(.05,1.2).strength,'弱混倾向');
 assert.equal(focus(1.64,1.76).strength,'证据不足');
 for(const [f,w] of [[831,[1]],[932,[1,.18,.14,.11]],[415,[.035,1,.12,.09,.045,.018,.025]],[466,[.035,1,.12,.09,.045,.018,.025]]]){
  const frames=extract(tone(f,w),16000,mode).slice(10,-10);
  const ok=frames.filter(z=>Math.abs(z.f/f-1)<.025).length;
  assert.ok(ok>=.94*frames.length,[mode,f,ok,frames.length].join(' '));
 }
}
console.log('PASS independent strength/timbre, uncertain octave, templates, selection boundaries and true vs dominant-second high notes.');
// Frozen feature-level controls, not recordings or human voice labels.
// Expected register, strength and colour are declared separately; include
// every target (including missing rows) in the relevant denominators.
function controls(engine){
 const table=[
 // class, register, strength, colour, H1-H2, H3-8 ratio, peaks, H3, cluster, level
 ['headStrong','mix','strong','head',6.8,-4.2,5,-6.4,-13,-17],
 ['chestStrong','mix','strong','chest',-7.1,-5.3,4,-7,-18,-16],
 ['headLight','mix','light','head',6.3,-13.2,2,-15,-28,-26],
 ['chestLight','mix','light','chest',-6.4,-13.6,2,-15,-27,-26],
 ['balanced','mix',null,null,1,-8.4,3,-11,-20,-20],
 ['head','head',null,null,14,-20,1,-21,-33,-20],
 ['falsetto','falsetto',null,null,17,-23,1,-25,-35,-27],
 ['bright',null,null,null,-7,-25,0,-31,-36,-9],
 ['lowQuality',null,null,null,7,-4,4,-7,-12,-17]
 ];
 const results=[];
 for(const mode of ['dry','mix'])for(const [i,f] of [433,518,653].entries()){
   const shift=i-1;
   for(const [name,reg,dyn,color,h,power,upperCount,h3,cluster,db] of table){
     const frames=make(145).map((v,j)=>({...v,f:f*2**(.012*Math.sin(.22*j)),db:db+shift*.65+.35*Math.sin(.12*j),
       h12:h+shift,upperDb:power+shift*.62,upperCount,h3Peak:h3+shift*.4,clusterDb:cluster+shift,
       bright:name==='bright'?9:-3,hnr:name==='lowQuality'?2:14}));
     const events=name==='lowQuality'?[{id:'dynamics.strong_mix',source:'template',start:0,end:1.45}]:[];
     const m=engine.integrate(frames,events,[],mode,{reference:{hz:375,baseDb:-20},sampleCount:23200}).rows[0]?.mix;
     const actual=m?.reg?.slice(4)||null;
     results.push({name,reg,dyn,color,got:actual?.endsWith('mix')?'mix':actual,
       force:m?.dyn?.split('.')[1].split('_')[0]||null,tint:actual?.endsWith('_mix')?actual.split('_')[0]:null});
   }
 }
 const stats=(rows,key,want)=>({n:rows.length,answered:rows.filter(x=>x[key]).length,
   hit:rows.filter(x=>x[key]===x[want]&&x[key]).length,rejected:rows.filter(x=>!x[key]).length});
 const mix=results.filter(x=>x.dyn),strong=mix.filter(x=>x.dyn==='strong'),head=strong.filter(x=>x.color==='head');
 return {register:stats(results,'got','reg'),strength:stats(mix,'force','dyn'),color:stats(mix,'tint','color'),
   supported:stats(results.filter(x=>x.reg==='mix'),'got','reg'),
   falseMix:results.filter(x=>x.reg!=='mix'&&x.got==='mix').length,
   strong:stats(strong,'force','dyn'),headStrong:stats(head,'force','dyn'),
   bothHeadStrong:head.filter(x=>x.force==='strong'&&x.tint==='head').length,
   other:results.filter(x=>(x.reg==='head'||x.reg==='falsetto')&&x.got===x.reg).length,
   lightChest:mix.filter(x=>x.color==='chest'&&x.dyn==='light'&&x.tint==='chest'&&x.force==='light').length,
   strongAsLight:strong.filter(x=>x.force==='light').length,
   lightAsStrong:mix.filter(x=>x.dyn==='light'&&x.force==='strong').length,
   spurious:results.filter(x=>!x.dyn&&x.force).length};
}
const baseline={
 register:{n:54,answered:48,hit:42,rejected:6},
 supported:{n:30,answered:30,hit:30,rejected:0},falseMix:6,
 strength:{n:24,answered:18,hit:18,rejected:6},
 color:{n:24,answered:18,hit:18,rejected:6},
 strong:{n:12,answered:12,hit:12,rejected:0},
 headStrong:{n:6,answered:6,hit:6,rejected:0},
 bothHeadStrong:6,other:12,lightChest:0,strongAsLight:0,lightAsStrong:0,spurious:6
};
if(process.argv.includes('--compare-25')){
 // Pin the exact pre-change source, independent of the local branch history.
 const src=require('node:child_process').execFileSync('git',['cat-file','blob','dca477b977c60dc7b902dc9c62d87fb2b018de11'],{cwd:__dirname,encoding:'utf8'});
 const old={exports:{}};new Function('module',src)(old);
 assert.deepEqual(controls(old.exports.VoiceHigh),baseline,'baseline drift');
}
const now=controls(VoiceHigh);
console.log('Synthetic register/strength/colour (hit excludes abstentions; n includes all eligible controls)');
console.log('high.js dca477b9',process.argv.includes('--compare-25')?'replayed':'frozen',JSON.stringify(baseline),'candidate',JSON.stringify(now));
assert.equal(now.register.hit,42);assert.equal(now.register.rejected,12);
assert.equal(now.supported.hit,30);assert.equal(now.falseMix,0);
assert.equal(now.other,12);assert.equal(now.spurious,0);
for(const key of ['strength','color','strong','headStrong'])assert.equal(now[key].hit,now[key].n,key);
assert.equal(now.bothHeadStrong,6);assert.equal(now.lightChest,6);
assert.equal(now.strongAsLight+now.lightAsStrong,0);

// Independent oscillator checks through the real feature extractor.
for(const mode of ['dry','mix']){
 for(const [weights,reg,dyn] of [
   [[.10,.21,.034,.024],'reg.chest_mix','dynamics.light_mix'],
   [[.40,.22,.16,.12,.18,.1],'reg.head_mix','dynamics.strong_mix']
 ]){
   const x=tone(466,weights),frames=extract(x,16000,mode);
   const m=VoiceHigh.integrate(frames,[],[],mode,{reference:{hz:375,baseDb:-20},sampleCount:x.length}).rows[0].mix;
   assert.equal(m.reg,reg);assert.equal(m.dyn,dyn);
 }
}
const soft=make(160,{h12:-6.3,upperDb:-14,upperCount:2,clusterDb:-29,h3Peak:-16,db:-26});
function pair(gap,patch={}){
 const loud=make(110,patch).map(z=>({...z,f:z.f*2**(gap/12)}));
 return [...soft,...make(30,{f:0,conf:0}),...loud].map((z,i)=>({...z,t:i/100}));
}
const duet=pair(.32);
const assessSong=f=>VoiceHigh.integrate(f,[],[],'dry',{sampleCount:f.length*160}).rows;
const [first,second]=assessSong(duet);
assert.equal(first.mix.dyn,'dynamics.light_mix');
assert.equal(second.mix.dyn,'dynamics.strong_mix');
const borderline={upperDb:-7,clusterDb:-17,h3Peak:-9};
assert.equal(assessSong(pair(.32,borderline))[1].mix.dyn,'dynamics.strong_mix');
assert.equal(assessSong(pair(1.6,borderline))[1].mix.dyn,null);
assert.equal(assessSong(pair(1.6))[0].mix.dyn,null);
assert.equal(assessSong(pair(.32,{upperDb:-14}))[0].mix.dyn,null);
// Only the two allowed global scalars travel with a new selection.
const ref=VoiceHigh.reference(duet,'dry');
assert.deepEqual(Object.keys(ref).sort(),['baseDb','hz']);
const crop=VoiceHigh.integrate(soft,[],[],'dry',{reference:ref,sampleCount:25600}).rows[0];
assert.equal(crop.mix.reg,'reg.chest_mix');assert.equal(crop.mix.dyn,null);
const lower=make(400).map((v,i)=>({...v,f:i<258?184:v.f*.69}));
const lowRef=VoiceHigh.reference(lower,'dry');
const high=lower.slice(258).map((v,i)=>({...v,t:i/100}));
assert.equal(assessSong(high).length,0);
assert.equal(VoiceHigh.integrate(high,[],[],'dry',{reference:lowRef}).rows[0].mix.reg,assessSong(lower)[0].mix.reg);
const uncertain=make(450,{f:640,db:-5,octaveUncertain:true}).map((v,i)=>({...v,t:4+i/100}));
const combined=lower.concat(uncertain);
assert.deepEqual(VoiceHigh.reference(combined,'dry'),lowRef);
const candidates=assessSong(combined);
assert.equal(candidates[0].mix.reg,assessSong(lower)[0].mix.reg);
assert.equal(candidates.at(-1).hz,640);assert.equal(candidates.at(-1).mix.dyn,null);
