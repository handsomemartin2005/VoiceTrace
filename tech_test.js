'use strict';
// Run with "node tech_test.js". These artificial feature fixtures test logic, not detection accuracy.
const assert=require('node:assert/strict');
const {makeTechTemplate,detectTech}=require('./tech.js');
const dry={mode:'dry',source:'A'};
const mix={mode:'mix',source:'B'};
function sample(...segments){
  const rows=[];
  for(const [n,fn] of segments)for(let i=0;i<n;i++){
    rows.push(Object.assign({t:rows.length*.01,f:210,conf:.91,db:-24,h12:3,bright:-16,hnr:15,flat:.001,centroid:980},
      typeof fn==='function'?fn(i):fn));
  }
  return rows;
}
const f=(n=100,patch={})=>sample([n,patch]);
const has=(data,id,ctx=dry)=>detectTech(data,ctx).some(item=>item.id===id);
assert.deepEqual(detectTech([]),[]);
assert.deepEqual(detectTech(f(120,{f:0,db:-110})),[]);
assert.deepEqual(detectTech(f(120,{conf:.16})),[]);
assert.deepEqual(detectTech(f(120,{f:NaN})),[]);
assert.deepEqual(detectTech(f(120,{h12:29,centroid:209,bright:-44})),[]);
assert.equal(makeTechTemplate(f(60),'tone.pharyngeal',0,.1,dry),null);
assert.equal(makeTechTemplate(f(60),'nonexistent',0,.5,dry),null);
const base=[[110,{f:146,db:-25,h12:2}],[175,{}]], A={f:345,h12:-8,db:-15,bright:-3,centroid:1670};
const song=sample(...base,[110,A],[80,{f:221,db:-30}]);
const matches=detectTech(song,dry),classes=matches.map(x=>x.id);
for(const id of ['reg.chest','reg.chest_mix','style.belt','dynamics.strong_mix','tone.twang','review.shout_like'])
  assert(classes.includes(id),id);
assert(!classes.includes('tone.pharyngeal'));
for(const [name,patch] of Object.entries({
 'reg.falsetto':{h12:15,db:-31,bright:-22,centroid:760},
 'reg.head':{h12:11,db:-25,bright:-19,centroid:700},
 'reg.head_mix':{h12:8,db:-24,bright:-13,centroid:1000},
 'reg.mix':{db:-22,h12:2,bright:-10,centroid:1220},
 'dynamics.light_mix':{db:-28,h12:1,bright:-15,centroid:1200}
})){
  const z=sample([80,{f:146,db:-18}],[160,{}],[100,{f:345,...patch}]);
  assert(has(z,name),name);
}
const light=f(80,{h12:14,hnr:5,flat:.05,centroid:1600});
const low=f(80,i=>({f:79+2*Math.sin(i),hnr:6,flat:.004,centroid:880}));
const rough=f(80,{f:260,h12:2,hnr:2,flat:.04,bright:-5,centroid:2000});
for(const [s,id] of [[light,'tone.breathy'],[low,'tone.fry'],[rough,'effect.distortion']]){
  assert(has(s,id),id);
  assert(!has(s,id,mix),'no unsupported mix claim '+id);
}
assert(has(sample([80,{}],[80,{bright:-3,centroid:1800}]),'review.tone_change'));
assert(has(sample([80,{}],[80,{db:-12}]),'review.accent_change'));
assert(has(f(130,i=>({f:210*2**(i*.013/12)})),'review.drift'));
assert(!has(f(130,i=>({f:210*2**(.35*Math.sin(i*.33)/12)})),'review.drift'));
for(const id of ['style.cry','tone.pharyngeal','effect.growl','effect.rattle','effect.scream']){
  const templ=JSON.parse(JSON.stringify(makeTechTemplate(f(55),id,0,.55,dry)));
  assert(templ&&templ.id===id);
  assert(!has(f(55),id,{...dry,templates:[templ],excludeSelf:true}));
  assert(has(f(55),id,{...dry,templates:[templ],excludeSelf:false}));
  assert(has(f(55),id,{...dry,source:'else',templates:[templ]}));
  assert(!has(f(55),id,{...mix,templates:[templ]}));
  assert(!has(f(55,{f:440}),id,{...dry,source:'else',templates:[templ]}));
  assert(!has(f(55),id,{...dry,source:'else',templates:[templ,{...templ,id:id.split('.')[0]+'.'+({tone:'clear',style:'sob',effect:'distortion'})[id.split('.')[0]]}]}));
}
const masked=detectTech(song,{...mix,segments:[{start:.1,end:.8},{start:1,end:2.6}]});
assert(!masked.some(x=>x.id==='style.belt'));
for(const r of matches){
 assert(r.start>=0&&r.end>r.start&&r.end<=song.length/100);
 assert(r.score>=0&&r.score<=1&&Number.isFinite(r.score));
 assert(r.evidence&&r.advice&&!/undefined|NaN|Infinity/.test(r.evidence));
}
assert.deepEqual(matches,detectTech(song,dry));
console.log('tech_test.js PASS • synthetic feature fixtures, template exclusion, abstention, dry/mix gating, guidance and timing');
const {extract}=require('./dsp.js');
let seed=411;
for(const [kind,osc] of Object.entries({
  silence:()=>0, sinus:i=>.2*Math.sin(.15*i),
  white:()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return .1*(seed/4294967296-.5);},
  stable:i=>.2*Math.sin(.15*i)+.1*Math.sin(.30*i)+.04*Math.sin(.45*i)
})){
  const x=Float32Array.from({length:32000},(_,i)=>osc(i));
  for(const mode of ['mix','dry'])assert.deepEqual(detectTech(extract(x,16000,mode),{mode}),[],kind+' '+mode);
}
console.log('tech_test.js PASS • DSP integration, silence, sinusoid, white noise and stationary harmonic fixtures in both modes');
