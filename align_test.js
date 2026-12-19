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
