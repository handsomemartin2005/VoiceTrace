'use strict';
const assert=require('node:assert/strict'),{highNotes,VoiceHigh}=require('./high'),{detectTech}=require('./tech'),{extract}=require('./dsp');
function make(n=360,change={}){
 return Array.from({length:n},(_,i)=>({t:i/100,f:522+4*Math.sin(.32*i),db:-20+.07*Math.cos(i/5),
   h12:-8,upperCount:4,upperDb:-5,h3Peak:-4,conf:.91,hnr:12,centroid:1740,bright:7,flat:.001,...change}));
}
const strong='dynamics.strong_mix';
for(const mode of ['dry','mix']){
 const r=(a,w=[],opts={})=>highNotes(a,[],w,mode,opts);
 const hi=make(),a=r(hi);
 assert.equal(a.length,1);assert.equal(a[0].mix.dyn,strong);assert.equal(a[0].end,3.6);
 assert.equal(a[0].delta,0);assert.equal(r(make(320,{db:-38}))[0].mix.dyn,strong);
 assert.equal(r(make(320,{db:-7}))[0].mix.dyn,strong);
 const uniform=make(320,{f:523,db:-12});
 assert(!r(uniform)[0].mix.dyn);
 assert(!r(make(13))[0].mix.dyn);
 assert.equal(r(make(9)).length,0);
 assert.equal(r(make(300,{f:305})).length,0);
 assert.equal(r(make(300,{f:305}),[],{entryNote:60}).length,1);
 assert.equal(r(make(300,{conf:.23})).length,0);
 for(const patch of [{h12:16,upperDb:-19,upperCount:0},{hnr:1},{upperCount:0},{h12:9},{upperDb:-35},{upperDb:undefined},{f:1300},{centroid:undefined}]){
   const m=r(make(260,patch))[0].mix;
   assert(m.result);assert.notEqual(m.dyn,strong,JSON.stringify(patch));
 }
 assert.equal(r(make(300,{h12:14,upperDb:-21}))[0].mix.reg,'reg.head');
 const partial=hi.map((v,i)=>i%3?{...v,h12:9}:v);
 assert.notEqual(r(partial)[0].mix.dyn,strong);
 const gap=hi.map((v,i)=>i<120?{...v,f:223}:v);
 assert.equal(r(gap,[{start:0,end:1.12,text:'别'}])[0].text,'');
 for(const lyric of ['啊','测试','x','']){
   let rows=r(hi,[{start:.1,end:3.59,text:lyric}]);
   assert.equal(rows.at(-1).mix.dyn,strong);
 }
 assert(detectTech(hi,{mode}).some(e=>e.id===strong));
 const personal={start:0,end:3.55,source:'template',id:'reg.falsetto'};
 const res=VoiceHigh.integrate(hi,[personal],[],mode);
 assert(res.rows[0].mix.personal);assert(!res.events.some(e=>e.id===strong));
 for(const frequency of [392,466,523,660]){
   const sine=Float32Array.from({length:24000},(_,i)=>.28*Math.sin(2*Math.PI*frequency*i/16000));
   const z=extract(sine,16000,mode);
   assert(r(z).length>0);assert(!r(z).some(s=>s.mix.dyn===strong));
 }
}
console.log('PASS isolated C5, 31 dB gain shift, thresholds, partial lyrics, personal priority, weak H2, sparse overtones, unreliable pitch, stationary tones, short notes and pure sines.');

const {makeTechTemplate}=require('./tech');
const example=make(180);
const tmpl=makeTechTemplate(example,strong,.1,1.4,{mode:'dry',source:'demo'});
const tags=(frames,source='other')=>detectTech(frames,{mode:'dry',source,templates:[tmpl],deferHigh:true});
assert(tags(example).some(e=>e.id===strong&&e.source==='template'));
assert(!tags(example,'demo').some(e=>e.source==='template'&&e.start<1.4&&e.end>.1));
assert(!tags(example.map(z=>({...z,f:z.f*2**(2/12)}))).some(e=>e.source==='template'));
for(const source of ['template','trained']){
 const prior={id:strong,source,start:0,end:1.8};
 for(const patch of [{hnr:1},{octaveUncertain:true},{upperDb:undefined},{upperDb:-8,h12:2}]){
   const rejected=VoiceHigh.integrate(make(180,patch),[prior],[],'dry');
   assert.equal(rejected.rows[0].mix.dyn,null);
   assert(!rejected.events.some(e=>e.id===strong));
   assert(!rejected.rows[0].tagIds.includes(strong));
 }
 const contradiction=VoiceHigh.integrate(example,[{...prior,id:'dynamics.light_mix'}],[],'dry');
 assert.equal(contradiction.rows[0].mix.dyn,null);
 assert(!contradiction.events.some(e=>e.id.endsWith('_mix')&&e.id.startsWith('dynamics.')));
}
// A bright, sustained louder note need not carry a shout warning.
const bright=make(370).map((z,i)=>i<215?{...z,f:193,db:-23,bright:-16,centroid:940}:{...z,db:-11,bright:4});
const marks=detectTech(bright,{mode:'dry'});
assert(marks.some(e=>e.id===strong));assert(!marks.some(e=>e.id==='review.shout_like'));
const surge=bright.map((z,i)=>({...z,hnr:i<215?18:10}));
assert(detectTech(surge,{mode:'dry'}).some(e=>e.id==='review.shout_like'));
