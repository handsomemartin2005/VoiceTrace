// Synthetic tests verify logic, not classification accuracy.
// Optional: node coach_test.js path/to/audio.mp4 [path/to/words.json]
'use strict';
const assert=require('node:assert/strict'),{buildCoach}=require('./coach');
const {highNotes}=require('./high');
const voice=(n=300,fn=()=>({}))=>Array.from({length:n},(_,i)=>({
  t:i*.01,f:220,db:-24,conf:.92,hnr:13,bright:-11,h12:5,...fn(i)
}));
const ev=(id,start=1,end=2,evidence='两窗亮度相差 10 dB。')=>({id,start,end,evidence});
const check=r=>{
  assert.equal(typeof r.summary,'string');
  assert.equal(r.drills.length,Math.min(3,new Set(r.issues.map(z=>z.kind)).size));
  for(const d of r.drills){
    assert.match(d.title,/\d{2}:\d{2}\.\d\d – \d{2}:\d{2}\.\d\d/);
    assert(r.issues.some(z=>d.text.includes(z.advice)&&d.text.includes(z.check)));
  }
  assert(r.issues.length<=8);
  for(let z of r.issues){
    assert(Number.isFinite(z.start)&&Number.isFinite(z.end)&&z.end>z.start&&z.start>=0);
    for(const k of ['title','evidence','cause','advice','check'])assert.equal(typeof z[k],'string');
    assert.match(z.advice,/听/);
    assert.match(z.advice,/[一两]遍/);
  }
  assert(!/undefined|\bNaN\b|\bInfinity\b/.test(JSON.stringify(r)));
  assert.deepEqual(r,JSON.parse(JSON.stringify(r)));
  return r;
};
const test=(frames,events=[],other={})=>check(buildCoach({frames,events,...other}));
const words=['甲','乙','丙'].map((text,i)=>({start:i,end:i+1,text}));
const shout=ev('review.shout_like'),belt=ev('style.belt'),held=ev('dynamics.sustain');
for(const frames of [[],voice(20),voice(300,()=>({f:0})),voice(300,()=>({conf:.32})),voice(300,()=>({db:-80}))]){
  assert.equal(test(frames,[shout]).issues.length,0);
}
const steady=voice(300,i=>({db:i>=100&&i<200?-18:-24}));
let r=test(steady,[belt]);
assert.equal(r.issues.length,0);assert.match(r.summary,/保持段较稳/);
assert.doesNotMatch(r.summary,/跑调|抢拍/);
// High notes, strong mix and a bright timbre are not by themselves errors.
const high=voice(180,i=>({f:522+4*Math.sin(.32*i),h12:-8,upperCount:4,upperDb:-5,h3Peak:-4,centroid:1740}));
for(const unknown of [false,true]){
  const f=high.map(z=>({...z,octaveUncertain:unknown}));
  const rows=highNotes(f,[]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].mix.dyn,unknown?null:'dynamics.strong_mix');
  assert.match(rows[0].tip,/听/);
  assert.doesNotMatch(rows[0].tip,/轻声|轻唱|稍轻|原速|重唱|纠正/);
  assert.deepEqual(test(f,[belt,ev('dynamics.strong_mix'),ev('tone.twang')],{highs:rows}).drills,[]);
}
r=test(steady,[shout,belt,ev('reg.chest_mix'),ev('reg.head',.75,1.03)],{words});
assert.equal(r.issues.length,1);assert.match(r.issues[0].title,/乙/);
assert.match(r.issues[0].evidence,/Belting/);
assert.match(r.issues[0].evidence,/偏胸混声/);
assert.doesNotMatch(r.issues[0].evidence,/头声/);
assert.match(r.issues[0].evidence,/前字“甲”高 6.0 dB/);
assert.match(r.issues[0].evidence,/后字“丙”高 6.0 dB/);
assert.match(r.issues[0].cause,/不能证实/);
r=test(steady,[shout]);
assert.match(r.issues[0].evidence,/比前 0.2 秒/);
const drift=voice(300,i=>i>=100&&i<200?{db:-16,f:330*2**(-(i-100)*1.1/1200)}:{});
r=test(drift,[shout,belt,held],{words});
assert.equal(r.issues.length,1);assert.match(r.issues[0].title,/音高也在移动/);
assert.match(r.issues[0].cause,/音量补偿/);
r=test(drift,[held]);
assert.match(r.issues[0].title,/下坠/);
r=test(drift,[held,ev('pitch.portamento')]);assert.equal(r.issues.length,0);
const vib=voice(300,i=>({f:330*2**(.035*Math.sin(.31*i))}));
r=test(vib,[held,ev('pitch.vibrato')]);assert.equal(r.issues.length,0);
const tail=voice(300,i=>i>=95&&i<140?{f:i<120?330:330*2**(-(i-120)*.009)}:{});
const drop=ev('pitch.drop',1.20,1.40);
r=test(tail,[drop],{origin:59});
assert.match(r.issues[0].title,/高音尾部/);
assert.match(r.issues[0].advice,/尾音.*平收.*两遍/);
assert.match(r.issues[0].check,/两遍.*下滑.*减小/);
assert.match(r.drills[0].title,/尾音.*00:59\.98 – 01:00\.40/);
assert.deepEqual(test(tail.map((z,i)=>i>=120&&i<140?{...z,f:330}:z),[drop]).drills,[]);
assert.deepEqual(test(tail.map((z,i)=>i>=120&&i<140?{...z,conf:.1}:z),[drop]).drills,[]);
for(const id of ['reg.flip','review.tone_change','review.accent_change']){
  r=test(steady,[ev(id)]);assert.equal(r.issues.length,1);
}
const airy=voice(300,()=>({hnr:5}));
r=test(airy,[ev('tone.breathy')]);assert.match(r.issues[0].title,/气声/);
r=test(airy,[ev('tone.breathy')],{mode:'mix'});assert.equal(r.issues.length,0);
const score=(cents,ms)=>Array.from({length:6},(_,i)=>({start:i*.5,end:(i+1)*.5,cents,ms,text:'字'}));
r=test(steady,[],{against:score(0,null)});assert.equal(r.issues.length,0);
r=test(steady,[],{against:score(100,-90)});assert.equal(r.issues.length,2);
assert.match(r.issues[0].title,/校准参考谱时间/);assert.match(r.issues[1].title,/调性/);
assert.deepEqual(r.issues.map(z=>z.kind),['sync','tune']);
// Only a measurable local offset calls for a change in the singer's onset.
for(const ms of [-120,120]){
  const notes=score(0,0);notes[3].ms=ms;
  r=test(steady,[],{against:notes});
  assert.equal(r.issues.length,1);assert.equal(r.issues[0].kind,'timing');
  const start=ms<0?1.38:1.5;
  assert.equal(r.issues[0].start,start);
  assert.deepEqual(r.issues[0].focus,{start,end:2});
  assert.equal(notes[3].start,1.5);
  assert.match(r.drills[0].title,ms<0?/00:01\.38 – 00:02\.00/:/00:01\.50 – 00:02\.00/);
  assert.match(r.issues[0].advice,ms>0?/提前/:/推迟/);
  assert.match(r.issues[0].advice,/原速.*两遍/);
  assert.doesNotMatch(r.issues[0].advice,/慢速|拍手|音量/);
  assert.match(r.issues[0].check,/两遍.*绝对.*120 ms/);
}
for(const notes of [score(0,0),score(0,null),[]])assert.deepEqual(test(steady,[],{against:notes}).drills,[]);
// Playback overlaps must not merge two separate early notes.
const adjacent=score(0,0);adjacent[2].ms=adjacent[3].ms=-120;
assert.deepEqual(test(steady,[],{against:adjacent}).issues.map(z=>z.start),[.88,1.38]);
const against=score(0,null);against[3].ms=120;against[5].cents=-65;
r=test(steady,[],{against});assert.equal(r.issues.length,2);
assert.match(r.issues[0].title,/偏低/);assert.match(r.issues[1].title,/偏晚/);
r=test(steady,[],{against:[{start:0,end:.2,cents:null,ms:null}]});
assert.equal(r.issues.length,0);
const dupe=Array.from({length:10},(_,i)=>ev('review.shout_like',1+i*.01,1.9+i*.01));
r=test(steady,dupe);assert.equal(r.issues.length,1);
assert.deepEqual(r,test(steady,dupe));
console.log('PASS coach: abstention, listening ranges, single-action drills, loud high notes, timing, pitch, global alignment, drift, articulation, deduplication, no diagnoses');
if(process.argv[2]){
  const {extract}=require('./dsp'),{detectTech}=require('./tech'),{detectPhrases}=require('./phrases');
  const raw=require('node:child_process').execFileSync('ffmpeg',['-loglevel','error','-i',process.argv[2],'-ac','1','-ar','16000','-f','f32le','-'],{maxBuffer:32<<20});
  const x=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4),f=extract(x,16000,'mix');
  const w=process.argv[3]?JSON.parse(require('fs').readFileSync(process.argv[3],'utf8')):null;
  for(const words of w?[w,[]]:[[]]){
    const opts={mode:'mix',words,segments:words};
    const events=[...detectTech(f,opts),...detectPhrases(f,opts)];
    const highs=highNotes(f,events,words,'mix');
    const result=test(f,events,{mode:'mix',highs,words,duration:x.length/16000});
    assert(result.issues.every(z=>z.end<=x.length/16000));
    console.log('audio',x.length/16000,'seconds',words.length,'timed words',result.summary);
    for(const z of result.issues)console.log(z.start,z.end,z.title,z.evidence);
  }
}
