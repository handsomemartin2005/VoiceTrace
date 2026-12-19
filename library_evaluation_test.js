'use strict';
// #39: engineering probes only. No audio files, human subjects or licences.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),vm=require('node:vm');

// Freeze reference/query pitches in cents and times in ms before retrieval.
// The three synthetic defects are not three singers or source recordings.
function random(seed){
  return n=>{
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return Math.floor((seed>>>0)*n/4294967296);
  };
}
function compose(id){
  const draw=random(Math.imul(0x9e3779b1,id));
  let pitch=57+draw(10),start=310+draw(400);
  return Array.from({length:36},()=>{
    const step=[-7,-5,-4,-3,-2,-1,1,2,3,4,5,7][draw(12)];
    pitch+=pitch+step<49||pitch+step>77?-step:step;
    const length=325+draw(331);
    const note={start,length,cents:100*pitch};
    start+=length+85+draw(121);
    return note;
  });
}
function plan(id,take){
  const outside=id>30,i=(id-1)%30;
  const draw=random(Math.imul(id*7+take,0x85ebca6b));
  const source=['dry','mix','separated'][(i+take)%3];
  const speed=[.8,1,1.2][(Math.floor(i/3)+take)%3];
  const shift=[-5,-2,0,2,5][(i+2*take)%5];
  const n=[12,18,24][(Math.floor(i/5)+take)%3];
  const from=1+draw(35-n),notes=compose(id).slice(from,from+n);
  // Three distinct out-of-library works share the first 80% of the query
  // phrase with an indexed reference. The endings are different.
  if(outside&&[0,7,14].includes(i)){
    const shared=compose(i+1).slice(from,from+Math.floor(n*.8));
    const delta=shared.at(-1).start+shared.at(-1).length+140-notes[shared.length].start;
    notes.forEach(note=>note.start+=delta);
    notes.splice(0,shared.length,...shared);
  }
  const lead=120+draw(601);
  const anchors=notes.map(({start,length,cents},k)=>{
    const jitter=draw(81)-40;
    const t=lead+Math.round((start-notes[0].start)/speed)+jitter;
    const slip=source==='mix'&&k%8===4?190:0;
    return {start:t,length:Math.round(length/speed)+draw(41)-40,
      cents:cents+100*shift+draw(51)-25+slip,reference:start};
  });
  const ms=anchors.at(-1).start+anchors.at(-1).length+240;
  return {key:id+'-'+take,id,outside,source,speed,shift,anchors,ms};
}
function render(notes,ms,source){
  let i=0;
  return Array.from({length:Math.ceil(ms/10)},(_,frame)=>{
    const time=frame*10;
    while(i<notes.length&&time>=notes[i].start+notes[i].length)i++;
    const missing=!notes[i]||time<notes[i].start||source==='separated'&&frame%137<7;
    const wobble=source?3*(Math.abs(frame%20-10)-5):0;
    const cents=missing?0:notes[i].cents+wobble;
    return {t:frame/100,f:missing?0:Math.round(1e4*440*2**((cents-6900)/1200))/1e4};
  });
}
const guides=Array.from({length:30},(_,i)=>compose(i+1));
const probes=guides.flatMap((_,i)=>[0,1,2].map(take=>plan(i+1,take)))
  .concat(guides.map((_,i)=>plan(i+31,0)));
const library=guides.map((notes,i)=>({
  workId:i+1,recordingId:i+1,source:'manual',permission:'self_recorded',step:.01,
  f0:render(notes,notes.at(-1).start+notes.at(-1).length+250).map(q=>q.f)
}));
const tracks=probes.map(q=>render(q.anchors,q.ms,q.source));
const fingerprint=()=>createHash('sha256').update(JSON.stringify({library,probes,tracks})).digest('hex');
const frozen='cece9e801d618cb22f44a2f6bdffe6c2071c82a9381a66fe92b5de493c4fe3f4';
assert.equal(fingerprint(),frozen,'New inputs require a new pilot version');

// Exercise the browser exports without network or module loading APIs.
const scope=vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
const text=fs.readFileSync(require.resolve('./align'),'utf8');
vm.runInContext(text,scope);
const {identifyMelody,alignMelody,compareMelody}=scope;
const ref=id=>library[id-1].f0.map((f,i)=>({t:i*library[id-1].step,f}));
const ms=x=>Math.round(x*1000);
function evaluate(q,i){
  const track=tracks[i],answer=identifyMelody(track,library);
  const ids=answer.candidates.map(c=>c.workId);
  assert(ids.length<=3&&new Set(ids).size===ids.length);
  assert.equal(answer.state==='candidates',ids.length>0);
  const row={...q,state:answer.state,ids,errors:[],clock:[],seconds:track.length/100,
    compared:0,intervals:0,first:ids[0]===q.id,hit:ids.includes(q.id)};
  // Synthetic oracle stands in for a user selecting the correct work.
  // Never force the first result through comparison. Count misses in totals.
  const work=answer.candidates.find(c=>c.workId===q.id);
  if(!work||work.versionAmbiguous)return row;
  const match=work.versions[0].matches[0];
  if(match.ambiguous)return row;
  const report=compareMelody(track,ref(q.id),match);
  if(report.status!=='ok')return row;
  const equivalent=ref(q.id).map(({f},i)=>({f,t:i/100}));
  row.roundTrip=compareMelody(track,equivalent,match).status;
  row.compared=report.comparedSeconds;
  row.intervals=match.intervals.reduce((s,z)=>s+z.recordingEnd-z.recordingStart,0);
  assert(row.compared<=row.intervals+1e-5&&row.intervals<=row.seconds+1e-5);
  const used=new Set();
  for(const p of match.path){
    const t=ms(p.recording);
    const a=q.anchors.find(n=>t>=n.start&&t<n.start+n.length);
    assert(a,'Path anchor outside generated notes');
    if(used.has(a))continue;
    used.add(a);
    // Truth comes from the generator, never from the alignment residual.
    row.errors.push(Math.abs(ms(p.reference)-a.reference));
    row.clock.push(Math.abs(1000*p.expectedReference-a.reference));
  }
  return row;
}
const results=probes.map(evaluate);
assert.equal(fingerprint(),frozen,'Inputs mutated during evaluation');
function percentiles(values){
  const v=values.sort((a,b)=>a-b),n=v.length;
  if(!n)return [];
  const median=(v[Math.floor(n/2)]+v[Math.floor((n-1)/2)])/2;
  return [median,v[Math.ceil(.9*n)-1]];
}
function display(values){
  return percentiles(values).map(x=>x.toFixed(1)).join('/')||'-';
}
function report(label,rows){
  const inside=rows.filter(r=>!r.outside),outside=rows.filter(r=>r.outside);
  const sum=f=>inside.reduce((s,r)=>s+f(r),0);
  const local=inside.flatMap(r=>r.errors),clock=inside.flatMap(r=>r.clock);
  const matched=sum(r=>r.hit),falseAccept=outside.filter(r=>r.ids.length).length;
  const items=[label,sum(r=>r.first)+'/'+inside.length,matched+'/'+inside.length,
    falseAccept+'/'+outside.length,local.length+'/'+sum(r=>r.anchors.length),
    display(local),display(clock),
    [sum(r=>r.compared),sum(r=>r.intervals),sum(r=>r.seconds)].map(x=>x.toFixed(2)).join('/')];
  console.log(items.join(' | '));
  return {top3:matched/inside.length,falseAccept:falseAccept/outside.length,local};
}
console.log('VT-pilot-synth-1',frozen);
console.log('Group | Top1 | Top3 | outside FA | anchors | P50/P90 ms | clock ms | compared/intervals/all s');
const all=report('all',results);
for(const axis of ['shift','speed','length','source']){
  const key=r=>axis==='length'?(r.seconds<9?'short':r.seconds<14?'medium':'long'):r[axis];
  for(const value of new Set(results.map(key)))report(axis+'='+value,results.filter(r=>key(r)===value));
}
for(const r of results){
  if(r.outside?r.ids.length:!r.first||!r.compared||r.errors.some(e=>e>150))
    console.log('Review',r.key,r.state,JSON.stringify(r.ids),'compared s',r.compared);
}
console.log('Compared queries',results.filter(r=>r.compared).length,'| i/100 round-trip failures',
  results.filter(r=>r.compared&&r.roundTrip!=='ok').length);
const meets=all.top3>=.90&&all.falseAccept<=.05&&all.local.length&&
  percentiles(all.local)[0]<=150;
console.log('Synthetic thresholds only:',meets?'met':'missed','| human pilot pending; retain manual choice');

// Separate controls. Neither a stale song nor a weak or unconfirmed
// ambiguous candidate should yield a per-note report in either mode.
const track=tracks[0],guide=ref(1);
const selected=alignMelody(track,guide)[0];
const repeated=guide.concat(guide.map(({f},i)=>({f,t:(guide.length+i)*.01})));
const uncertain=alignMelody(track,repeated)[0];
assert(uncertain.ambiguous);
for(const mode of ['original','relative']){
  const chosen=compareMelody(track,guide,selected,{mode});
  assert.equal(chosen.status,'ok');
  assert(chosen.rows.length>0);
  assert.equal(compareMelody(track,repeated,uncertain,{mode,confirmed:true}).status,'ok');
  for(const [reference,candidate,expected] of [
    [guide,null,'insufficient'],[ref(2),selected,'insufficient'],
    [guide,{...selected,coverage:.549999},'insufficient'],[repeated,uncertain,'ambiguous']
  ]){
    const r=compareMelody(track,reference,candidate,{mode});
    assert.equal(r.status,expected);
    assert.equal(r.rows.length,0);
    assert.equal(r.comparedSeconds,0);
    assert(Object.values(r.summary).every(x=>x===null));
  }
}
assert.equal(identifyMelody(track,library.slice(1)).state,'not_found');
assert.equal(identifyMelody(track,[{...library[0],permission:null}]).state,'not_found');
assert.equal(identifyMelody(track.map(r=>({...r,f:0})),library).state,'insufficient');
assert(results.every(r=>!r.outside||!r.compared));
console.log('PASS offline synthetic probes, manual selection, withdrawal and both comparison modes.');
