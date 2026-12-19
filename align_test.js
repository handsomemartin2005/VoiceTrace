/* Run with node align_test.js [optional audio file path for ffmpeg smoke test]. */
'use strict';
const assert=require('node:assert/strict');
const {parseWords,parseScore,parseMidi,compareScore,estimateBeat}=require('./align.js');
const near=(x,y,tol=.00001)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<tol,'Expected '+y+' ± '+tol+', received '+x);
function frames(seconds,active){
 return Array.from({length:Math.round(seconds*100)},(_,i)=>{
  const t=i*.01,f=active(t)||0;return{t,f,conf:f ? .95 : 0,db:f?-17:-100}
 });
}
const f=frames(4,t=>t>=.5&&t<1?440:t>=2&&t<2.6?391.995:0);
const plain=parseWords('你， 好！',f,4);
assert.deepEqual(plain.map(q=>q.text),['你','好']);near(plain[0].start,.5,.011);near(plain[1].end,2.6,.02);
assert.ok(plain[0].end<=plain[1].start&&plain[0].start<plain[0].end&&plain[1].end>plain[1].start);
const islands=parseWords('我们一起',frames(6,t=>[[.5,1],[1.25,1.92],[2.75,3.28],[4.2,5.3]].some(([a,b])=>t>=a&&t<b)?440:0),6);
[.5,1.25,2.75,4.2].forEach((t,i)=>near(islands[i].start,t,.012));
const lrc=parseWords('[ar:example]\n[00:00.50]爱[00:01.00]气[00:02.50]势[00:02.90]',f,4);
assert.deepEqual(lrc.map(q=>[q.start,q.end,q.text]),[[.5,1,'爱'],[1,2.5,'气'],[2.5,2.9,'势']]);
const enhanced=parseWords('[00:00.50]<00:00.50>爱<00:01.00>气<00:02.50>势<00:02.90>',f,4);
assert.deepEqual(enhanced,lrc);
const repeated=parseWords('[00:00.50][00:02.50]Hello',[],4);
assert.equal(repeated.length,2);near(repeated[1].start,2.5);
const srt=parseWords('1\r\n00:00:00,050 --> 00:00:02,300\r\n火星\r\n\r\n2\r\n00:00:02,500 --> 00:00:03,500\r\n海岸',[],4);
assert.deepEqual(srt.map(x=>x.text),['火','星','海','岸']);near(srt[0].start,.05);near(srt[3].end,3.5);
assert.deepEqual(parseWords('',[],0),[]);
assert.deepEqual(parseWords('测试',[],0),[]);
const score=parseScore('start,end,pitch,word\n0.2,0.85,C#4,我\n0.9 1.7 D♭4 的\n1.7 2.5 69 爱\n2.5 2.9 Bb3');
assert.deepEqual(score.map(q=>q.midi),[61,61,69,58]);
assert.throws(()=>parseScore('0.2 0.8 X#4'),/第 1 行/);
assert.throws(()=>parseScore('1 2 D4\n1.5 1.8 C4'),/重叠/);
const comp=compareScore(f,parseScore('0.25 0.8 A4\n1.85 2.5 G4\n3.1 3.3 D4'),{offset:.2});
assert.equal(comp[0].ms,50);assert.equal(comp[1].ms,-50);
assert.equal(comp[0].cents,0);assert.equal(Math.abs(comp[1].cents),0);
assert.equal(comp[2].cents,null);assert.equal(comp[2].ms,null);
const cents=compareScore(frames(1.2,t=>t<.5?440*2**(.27/12):440*2**(1.78/12)),parseScore('0 0.5 A4\n0.5 1 B4'));
assert.equal(cents[0].cents,27);assert.equal(cents[1].cents,-22);assert.equal(cents[1].ms,0);
const repeatedNote=compareScore(frames(1,()=>440),parseScore('0 0.5 A4\n0.5 1 A4'));
assert.equal(repeatedNote[1].ms,null);
const be=(n,k=4)=>Array.from({length:k},(_,i)=>(n>>>(8*(k-i-1)))&255);
const encoded=s=>[...Buffer.from(s)];
function smf(format,tracks,division=480){
 const h=[...encoded('MThd'),...be(6),...be(format,2),...be(tracks.length,2),...be(division,2)];
 for(const tr of tracks){const t=[...tr,0,255,47,0];h.push(...encoded('MTrk'),...be(t.length),...t)}
 return new Uint8Array(h);
}
const conductor=[0,255,81,3,...be(500000,3),131,96,255,81,3,...be(1000000,3)];
const vocal=[0,255,3,5,...encoded('Vocal'),0,255,5,3,...encoded('星'),0,144,69,120,131,96,69,0,0,71,127,131,96,71,0];
const bass=[0,255,3,4,...encoded('Bass'),0,145,55,100,131,96,55,0,0,57,127,131,96,57,0];
const drums=[0,153,40,100,131,96,40,0];
const midi=parseMidi(smf(1,[conductor,bass,drums,vocal]).buffer);
assert.deepEqual(midi,[{start:0,end:.5,midi:69,text:'星'},{start:.5,end:1.5,midi:71,text:''}]);
const mid0=parseMidi(smf(0,[[0,144,60,100,0,144,66,100,131,96,60,0,0,66,0]]));
assert.deepEqual(mid0,[{start:0,end:.5,midi:66,text:''}]);
const smpte=parseMidi(smf(0,[vocal],(231<<8)+40));
near(smpte[0].end,.48);
assert.throws(()=>parseMidi(smf(2,[vocal])),/序列/);
assert.throws(()=>parseMidi(smf(1,[drums])),/打击/);
assert.throws(()=>parseMidi(smf(1,[vocal]).slice(0,-1)),/完整/);
assert.throws(()=>parseMidi(smf(0,[[129,129,129,129,1,144,60,127]])),/完整/);
assert.equal(estimateBeat(new Float32Array(6*16000),16000).bpm,0);
let seed=42;
for(const seconds of [3,6,10,18]){
 const n=Float32Array.from({length:16000*seconds},()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)-.5);
 assert.equal(estimateBeat(n,16000).bpm,0);
}
for(const bpm of [60,74,80,90,98.3,105.7,120,139,156,163,176]){
 const sr=16000,x=new Float32Array(sr*25);
 for(let p=.13;p<24.9;p+=60/bpm)for(let j=0;j<300;j++)x[Math.round(sr*p)+j]=Math.cos(j*.31)*Math.exp(-j/50);
 const hit=estimateBeat(x,sr);
 near(hit.bpm,bpm,.12);near(hit.offset,.13,.012);
}
console.log('PASS: plain lyrics / LRC / enhanced LRC / SRT / CSV / MIDI tempo map, tracks, running status, SMPTE / onset & pitch deviations / silence & 11 beat rates.');
if(process.argv[2]){
 const c=require('node:child_process');
 const b=c.execFileSync('ffmpeg',['-v','error','-i',process.argv[2],'-vn','-ar','16000','-ac','1','-f','f32le','-'],{maxBuffer:1e8});
 console.log('Input beat grid',estimateBeat(new Float32Array(b.buffer,b.byteOffset,b.length/4),16000));
}

{
const {alignMelody}=require('./align.js');
// Synthetic melody controls only. Anchors below are authored note times,
// not independent human labels, and do not measure singer accuracy.
const line=[62,65,63,67,69,72,68,70,65,62,60,67,64,69,66,61,64,71,68,63,66,60];
function phrase(notes,start,rate=1,shift=0){
 let t=start;
 return notes.map((pitch,i)=>{
   const span=[.48,.60,.72,.54,.66][i%5]/rate;
   const point={start:t,end:t+span-.06/rate,midi:pitch+shift};t+=span;return point;
 });
}
function asFrames(notes,hz=100){
 const size=Math.ceil((notes.at(-1).end+.8)*hz);
 let k=0;
 return Array.from({length:size},(_,i)=>{
   const t=i/hz;
   while(notes[k]&&notes[k].end<t+1e-8)k++;
   const n=notes[k],active=n&&t>=n.start-1e-8;
   return {t,f:active?440*2**((n.midi-69+.11*Math.sin(31*t))/12):0,conf:active?.95:0};
 });
}
const lead=phrase([70,64,60,61,68,66,63,58,63,62],.25);
const target=phrase(line,8.303),guide=asFrames(lead.concat(target),91);
const cases=[];
for(const shift of [-5,-2,2,5])for(const rate of [.8,1.2]){
 const track=phrase(line,.73,rate,shift),input=asFrames(track,rate<1?100:80);
 const all=alignMelody(input,guide);
 cases.push({track,rate,shift,all});
}
const clip=phrase(line,.35),audio=asFrames(clip);
const repeated=asFrames(lead.concat(target,phrase(line,26.303)));
const skip=asFrames(clip.filter((_,i)=>i<9||i>=14).map((n,i)=>{
 const d=i>=9?clip[14].start-clip[9].start:0;
 return {...n,start:n.start-d,end:n.end-d};
}));
const late=asFrames(clip.map((n,i)=>i===8?{...n,start:n.start+.16}:n));
const muted=asFrames(clip.filter((_,i)=>i<9||i>=14));
const errors=[],clockErrors=[];
function monotone(m){
 assert(m.coverage>0&&m.coverage<=1&&m.confidence>0&&m.confidence<=1);
 for(let i=1;i<m.path.length;i++){
   assert(m.path[i].recording>m.path[i-1].recording);
   assert(m.path[i].reference>m.path[i-1].reference);
 }
 for(let i=0;i<m.intervals.length;i++){
   const z=m.intervals[i],p=m.intervals[i-1];
   assert(z.recordingStart<z.recordingEnd&&z.referenceStart<z.referenceEnd);
   if(p)assert(z.recordingStart>=p.recordingEnd&&z.referenceStart>=p.referenceEnd);
 }
}
for(const {shift,rate,track,all} of cases){
 assert.equal(all.length,1);
 const m=all[0];monotone(m);
 assert(!m.ambiguous);assert.equal(m.transpose,shift);
 near(m.rate,rate,.01);near(m.offset,target[0].start-rate*track[0].start,.015);
 assert(m.coverage>.95&&m.confidence>.8);assert.equal(m.path.length,track.length);
 for(const [i,p] of m.path.entries()){
   near(p.recording,track[i].start,.013);near(p.reference,target[i].start,.012);
   near(p.expectedReference,p.recording*m.rate+m.offset,.00002);
   assert(Math.abs(p.cents)<20);
   errors.push(Math.abs(1000*(p.reference-target[i].start)));
   clockErrors.push(Math.abs(1000*(p.expectedReference-target[i].start)));
 }
}
function summary(values){
 const sorted=values.slice().sort((a,b)=>a-b);
 return [.5,.9].map(p=>Number(sorted[Math.ceil(sorted.length*p)-1].toFixed(2)));
}
console.log('Synthetic anchors',errors.length,'median/P90 ms: path',summary(errors),'coarse clock',summary(clockErrors));
for(const n of [8,22]){
 const partial=n===22?audio:asFrames(phrase(line.slice(0,n),.35));
 const copies=n===22?repeated:asFrames(phrase(line.slice(0,n),1).concat(phrase(line.slice(0,n),7)));
 const ties=alignMelody(partial,copies);
 assert.equal(ties.length,2);
 assert(ties.every(m=>m.ambiguous&&m.confidence<=.65));
 assert(Math.abs(ties[0].offset-ties[1].offset)>5);
 ties.forEach(monotone);
}
const before=JSON.stringify([late,guide]);
const delayed=alignMelody(late,guide)[0];
monotone(delayed);near(delayed.path[8].timingMs,160,15);
assert.equal(JSON.stringify([late,guide]),before);
console.log('Synthetic 160 ms late entry retained',delayed.path[8].timingMs,'ms');
for(const s of [skip,muted]){
 const m=alignMelody(s,guide)[0];monotone(m);
 assert.equal(m.intervals.length,2);assert.equal(m.path.length,line.length-5);
 assert(m.unmatched.reference.some(z=>z.start<target[10].start&&z.end>target[13].end));
 if(s===muted)assert(m.unmatched.recording.some(z=>z.start<clip[10].start&&z.end>clip[13].end));
}
const interlude=asFrames(target.map((n,i)=>i<11?n:{...n,start:n.start+4,end:n.end+4}));
const [joined]=alignMelody(audio,interlude);monotone(joined);
assert.equal(joined.intervals.length,2);assert(joined.unmatched.reference.some(z=>z.start>8&&z.end-z.start>4));
for(const bad of [[],audio.slice(0,95),audio.slice().reverse(),audio.map(v=>({...v,t:0})),
 audio.map(v=>({...v,f:440})),audio.map(v=>({...v,f:0})),audio.map(v=>({...v,valid:false})),
 audio.map(v=>({...v,conf:.1})),audio.map(v=>({...v,octaveUncertain:true})),
 asFrames(phrase(line.slice().reverse(),.35)),asFrames(phrase(line,.35,1.8))]){
 assert.deepEqual(alignMelody(bad,guide),[]);
}
assert.deepEqual(alignMelody(audio,[]),[]);
// A local start near the end of a long track must not require a full frame grid.
const prefix=Array.from({length:900},(_,i)=>50+Math.floor((Math.sin(i*.819)+1)*12));
const fullGuide=asFrames(phrase(prefix,.25).concat(phrase(line,566)));
const [far]=alignMelody(audio,fullGuide);
near(far.path[0].reference,566,.011);assert(!far.ambiguous);
console.log('PASS bounded subsequence alignment: transposition, tempo, skips, late entry and ambiguous repeats.');
}

{
const {alignMelody,compareMelody}=require('./align.js');
const pitches=[60,64,62,67,63,69,66,62,65,70,65,61,66,68,63,71];
function melody(rate=1,lead=.8,shift=0,edits={},fps=100){
 const steps=pitches.map((pitch,i)=>{
   const {late=0,extra=0,bend=0,skip=false}=edits[i]||{};
   const start=lead+i*.84/rate+late;
   return {start,end:start+.49/rate+extra-late,hz:skip?0:440*2**((pitch+shift+bend-69)/12)};
 });
 return Array.from({length:Math.ceil((steps.at(-1).end+.8)*fps)},(_,i)=>{
   const t=i/fps,n=steps.find(n=>t>=n.start-1e-8&&t<n.end-1e-8);
   return {t,f:n?.hz||0,conf:n?.hz ? .95 : 0};
 });
}
const guide37=melody(1,2.3),take37=melody(1.2,.58,5);
const compare=(input,ref=guide37,settings={})=>compareMelody(input,ref,alignMelody(input,ref)[0],settings);
const base=compare(take37);
assert.equal(base.status,'ok');assert.equal(base.rows.length,pitches.length);
for(const rate of [.8,1.2])for(const lead of [.58,1.16])for(const shift of [-2,5]){
 const input=melody(rate,lead,shift);
 const candidate=alignMelody(input,guide37)[0],snapshot=JSON.stringify(candidate);
 const absolute=compareMelody(input,guide37,candidate,{mode:'original'});
 const relative=compareMelody(input,guide37,candidate);
 assert.equal(relative.status,'ok');assert.equal(relative.transpose,shift);
 near(relative.rate,rate,.001);near(relative.offset,2.3-rate*lead,.01);
 assert.equal(relative.mode,'relative');assert.equal(absolute.mode,'original');
 assert.equal(relative.coverage,absolute.coverage);
 near(relative.comparedSeconds+relative.uncomparedSeconds,relative.totalSeconds);
 near(relative.unmatched.reduce((s,r)=>s+r.end-r.start,0),relative.uncomparedSeconds,.00003);
 assert(absolute.rows.every(r=>r.cents===100*shift&&r.relativeCents===0));
 assert(relative.rows.every(r=>r.cents===0&&r.originalCents===100*shift&&r.onsetMs===0));
 assert.equal(relative.summary.medianAbsCents,0);
 assert(!('score' in relative));assert.equal(JSON.stringify(candidate),snapshot);
}
// Retrieval uses i * step while a caller may reconstruct the same frame
// as i / fps. Exercise both clocks and both conversions at the first onset.
const byStep=guide37.map((v,i)=>({...v,t:i*.01}));
assert(byStep[230].t>guide37[230].t);
for(const key of ['recordingStart','referenceStart']){
 const pair=g=>key==='recordingStart'?[g,take37]:[take37,g];
 for(const [before,after] of [[byStep,guide37],[guide37,byStep]]){
   const candidate=alignMelody(...pair(before))[0];
   assert.equal(candidate.intervals[0][key],before[230].t);
   const actual=compareMelody(...pair(after),candidate);
   assert.equal(actual.status,'ok',key+' '+before[230].t+' -> '+after[230].t);
   assert.deepEqual(actual,compare(...pair(after)));
   candidate.intervals[0][key]+=.000002;
   assert.equal(compareMelody(...pair(after),candidate).status,'insufficient');
 }
}
const trial=edit=>compare(melody(1.2,.58,5,{8:edit}));
const detuned=trial({bend:.65});
assert.equal(detuned.rows[8].cents,65);assert.equal(detuned.rows[8].originalCents,565);
assert.equal(detuned.rows[7].cents,0);
const dragged=trial({late:.2,extra:.2});
assert.equal(dragged.rows[8].onsetMs,200);assert.equal(dragged.rows[9].onsetMs,0);
assert.equal(dragged.rows[8].durationMs,base.rows[8].durationMs);
near(base.comparedSeconds-dragged.comparedSeconds,.2);
const grids=compare(melody(1.2,.58,5,{8:{late:.2,extra:.2}},80),melody(1,2.3,0,{},91));
near(grids.rows[8].onsetMs,200,12);assert.equal(grids.rows[8].cents,0);
const extended=trial({extra:.16});
assert.equal(extended.rows[8].durationMs-base.rows[8].durationMs,160);
assert.equal(extended.rows[8].onsetMs,0);
near(extended.comparedSeconds,base.comparedSeconds);
const breath=trial({skip:true});
assert.equal(breath.rows.length,15);assert(breath.coverage<base.coverage);
assert(breath.unmatched.some(z=>z.start<6.18&&z.end>6.58));
const clipped=take37.slice(58);assert.equal(compare(clipped).rows[0].onsetMs,null);
const broken=compare(take37.map((v,i)=>i===640||i===641?{...v,octaveUncertain:true}:v));
near(base.comparedSeconds-broken.comparedSeconds,.02);
const different=take37.map(v=>({...v,h12:-8,bright:12,hnr:22,db:-26,centroid:1650}));
assert.deepEqual(compare(different),base);
const empty=compare(take37.map(v=>({...v,f:0})));
assert.equal(empty.status,'insufficient');assert.equal(empty.comparedSeconds,0);
assert.equal(empty.uncomparedSeconds,base.totalSeconds);
assert.equal(empty.summary.medianAbsCents,null);assert.deepEqual(empty.rows,[]);
const loop=guide37.concat(guide37.map(v=>({...v,t:v.t+19})));
assert.equal(compare(take37,loop).status,'ambiguous');
assert.equal(compare(take37,loop,{confirmed:true}).status,'ok');
const cut=take37.filter((v,i)=>i<478||i>=758).map((v,i)=>({...v,t:i/100}));
const skipped=compare(cut);
assert.equal(skipped.rows.length,12);assert.equal(skipped.rows.at(-1).onsetMs,null);
assert.equal(skipped.rows.at(-1).relativeCents,0);
const stale=alignMelody(take37,guide37)[0];stale.offset+=.1;
assert.equal(compareMelody(take37,guide37,stale).status,'insufficient');
assert.equal(compareMelody(melody(1.2,.58,5,{8:{bend:-.45}}),guide37,alignMelody(take37,guide37)[0]).status,'insufficient');
console.log('PASS melody comparison: separate clocks, original/relative pitch, 200 ms delay, duration, breath, blanks, repeats, unavailable boundaries and timbre invariance.');
}
