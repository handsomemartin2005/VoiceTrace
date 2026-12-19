'use strict';
// node word_notes_test.js · synthetic frame grids only. No DOM, microphone or network.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(__dirname+'/app.js','utf8');
const {parseWords,compareScore}=require('./align.js');
const {detectPhrases}=require('./phrases.js');

const render=new vm.Script([
 source.match(/^const \$=.*$/m)[0],source.match(/^const clamp=.*$/m)[0],
 source.match(/^function renderWordNotes\(target\)\{[\s\S]*?^}/m)[0],'renderWordNotes(rows)'
].join('\n'));
const word=(start,end,text='甲',source='逐字时间')=>({start,end,text,source});
function signal(n,pc){
 return Array.from({length:n},(_,i)=>{
  const cents=pc(i),on=Number.isFinite(cents);
  return {t:i/100,f:on?220*2**(cents/1200):0,db:on?-20:-100,conf:on ? .98 : 0,centroid:850,flat:.01,hnr:16};
 });
}
function view(F,words,score=[],offset=0,samples=new Float32Array(F.length*160).fill(.1)){
 const list={},rows={},played=[],against=compareScore(F,score,{offset});
 const state={rows,F,words,samples,against,evs:detectPhrases(F,{mode:'dry',words}),dur:F.length/100,
  document:{getElementById:id=>id==='wordNotes'?list:null},icon:()=>'',tab:'words',editDirty:false,
  selectedEvent:words[1],playWindow:(a,b)=>played.push([a,b])};
 render.runInNewContext(state);
 const html=rows.innerHTML;
 assert.doesNotMatch(html,/NaN|undefined|Infinity/);
 assert.equal((html.match(/data-row="/g)||[]).length,words.length);
 return {html,lines:html.split('class="wordLine"').slice(1),against,played,state,
  listen(i){list.onclick({target:{closest:selector=>selector==='[data-wordclip]'?{dataset:{wordclip:i}}:null}})}};
}
const refs=[[0,.3,57],[.3,.6,58],[.6,.9,61]].map(([start,end,midi])=>({start,end,midi}));
const F=signal(100,i=>i<40?0:i<70?200:400);
{
 // One written syllable, two different notes. A repeated glyph has its own, single note.
 const result=view(F,[word(.1,.7),word(.7,1)],refs,.1);
 const [multi,single]=result.lines;
 assert.match(multi,/听整字.*谱 A3.*实测 A3 · 偏差 0 音分.*谱 A♯3.*实测 B3 · 偏差 \+100 音分/);
 assert.match(single,/data-row="1" class="chosen".*谱 C♯4.*实测 C♯4/);
 assert.equal(single.match(/data-wordclip=/g).length,1);
 [0,1,2].forEach(result.listen);
 assert.deepEqual(result.played,[[.1,.4],[.4,.7],[.7,1]]);
 result.state.tab='score';
 result.listen(0);
 assert.equal(result.played.length,3);
}
{
 // Never borrow a deviation from the whole score note across a word boundary.
 const result=view(F,[word(0,.4),word(.4,1,'乙')],[{start:.2,end:.6,midi:54}]);
 assert.ok(Number.isFinite(result.against[0].cents));
 assert.match(result.lines[0],/实测 A3 · 跨字或截断/);
 assert.match(result.lines[1],/实测 B3 · 跨字或截断/);
 assert.doesNotMatch(result.html,/偏差 [+-]?\d/);
 [0,1].forEach(result.listen);
 assert.deepEqual(result.played,[[.2,.4],[.4,.6]]);
}
{
 const result=view(F,[word(0,1)],[{start:0,end:.3,midi:57},{start:.8,end:1.2,midi:61}],-.1);
 [0,1].forEach(result.listen);
 assert.deepEqual(result.played,[[0,.2],[.7,1]]);
 assert.doesNotMatch(result.html,/偏差 [+-]?\d/);
}
{
 // Estimated boundaries are not reference notes. Preserve the detector's original evidence.
 const run=signal(80,i=>Math.floor(i/16)*100);
 const result=view(run,parseWords('甲',run,.8));
 const candidate=result.state.evs.find(z=>z.id==='pitch.melisma');
 assert.ok(candidate&&result.html.includes(candidate.evidence));
 assert.match(result.html,/无参考谱.*普通歌词.*时间为估算.*一字多音候选.*各音边界未确认/);
 assert.doesNotMatch(result.html,/data-wordclip|偏差/);
}
{
 const silence=signal(100,()=>null);
 const result=view(silence,[word(0,.3,'<甲>','<来源>'),word(.3,1)],[refs[0]]);
 assert.match(result.lines[0],/&lt;甲&gt;.*&lt;来源&gt;.*谱 A3.*实测 — · 偏差 —/);
 assert.match(result.lines[1],/本字没有重叠的谱音/);
 assert.doesNotMatch(result.html,/<甲>|<来源>|0 音分|多音候选/);
}
{
 // The first two pitch windows in a digitally silent clip can still include the preceding note.
 const pcm=new Float32Array(16000).fill(.1,0,6400);
 const result=view(signal(100,i=>i<42?0:null),[word(.4,1)],[{start:.4,end:1,midi:57}],0,pcm);
 assert.match(result.lines[0],/实测中位音 —.*实测 — · 偏差 —/);
}
console.log('Word notes: shifted score, repeats, clipped playback, estimates, candidates and silence passed.');
