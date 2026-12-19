/* Physical sound proxies for analyst QA only. These are not clinical or vocal
   technique ground truth. Generates no speech and uses no recorded material. */
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const ROOT=process.env.VOICE24_SRC||(fs.existsSync(path.join(__dirname,'dsp.js'))?__dirname:path.join(__dirname,'VoiceTrace24'));
const load=n=>require(path.join(ROOT,n+'.js'));
const {extract}=load('dsp'),{detectPhrases}=load('phrases'),{detectTech}=load('tech'),{VoiceHigh}=load('high');
const SR=16000,DURATION=3.6;
const tests=['steady','decay','swell','vibrato','tremolo','slide','waver','dips','bright','belt','hard','catch','onset','bump','abrupt','change','noisy','silent'];
const pi=Math.PI,clamp=v=>Math.max(0,Math.min(1,v)),eased=x=>.5-.5*Math.cos(pi*clamp(x));
const rise=(t,c,w)=>eased(.5+(t-c)/w),box=(t,a,b,r)=>rise(t,a,r)-rise(t,b,r);
const shifts=[[.73,.085,9],[1.32,.095,11],[2.12,.125,8],[2.93,.082,10]];
function note(kind='steady',hz=392,level=0){
 assert(tests.includes(kind),kind);
 const out=new Float32Array(SR*DURATION);
 const norm=a=>{const energy=Math.hypot(...a);return a.map(x=>x/energy)};
 const a=norm([1,.7,.32,.22,.16,.08,.05,.07,.03,.025,.02,.01]),
       b=norm([.45,1,.93,.7,.53,.6,.4,.33,.26,.2,.15,.09]);
 let phase=0,seed=130281;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296-.5)*Math.sqrt(12);
 for(let i=0;i<out.length;i++){
  const t=i/SR,u=t/DURATION,env=eased(t/.095)*eased((DURATION-t)/.14);
  let c=3*Math.sin(2*pi*t*2.15)+2*Math.sin(2*pi*t*1.3),db=-24+level+.3*Math.sin(2*pi*t*1.1),mix=0,noise=.018;
  if(kind==='silent')continue;
  if(kind==='decay')db-=13*u;
  if(kind==='swell')db+=10*Math.sin(pi*u);
  if(kind==='slide')c+=400*eased(u);
  if(kind==='vibrato'||kind==='tremolo'){
   db+=4*Math.sin(2*pi*5.5*t+.6);
   if(kind==='vibrato')c+=48*Math.sin(2*pi*5.5*t)
  }
  if(kind==='waver'||kind==='dips'){
   for(const [at,width,depth] of shifts){
    const p=Math.exp(-.5*((t-at)/width)**2);
    db-=depth*p;
    if(kind==='waver'){
     c-=40*p;
     noise+=.08*p
    }
   }
  }
  if(kind==='bright'){mix=1;db+=6}
  if(kind==='change'){mix=box(t,1,2.6,.09)}
  if(['belt','hard','catch','onset','bump','abrupt'].includes(kind)){
   const p=['onset','bump'].includes(kind)?box(t,1,1.18,.045)+box(t,2.36,2.57,.055):box(t,1,1.70,.06)+box(t,2.36,2.93,.07);
   db+=7*p;
   if(kind!=='abrupt')mix=p;
   if(kind==='catch'||kind==='hard'||kind==='onset'){
    noise+=p*.17;
    c+=p*(31*Math.sin(2*pi*14*t)+17*Math.sin(2*pi*23.7*t));
    if(kind==='catch'){
     db-=12*(box(t,1.48,1.59,.065)+box(t,2.68,2.79,.055));
     c-=82*(box(t,1.51,1.59,.06)+box(t,2.7,2.78,.06))
    }
   }
  }
  phase+=2*pi*hz*2**(c/1200)/SR;
  let y=0;
  for(let k=0;k<a.length;k++)y+=Math.SQRT2*(a[k]*(1-mix)+b[k]*mix)*Math.sin((k+1)*phase+Math.cos(3.1*k));
  out[i]=10**(db/20)*env*((kind==='noisy'?0:y)+(kind==='noisy'?1:noise)*random());
  assert(Math.abs(out[i])<1,'PCM would clip')
 }
 return out;
}
const quant=(a,p=.5)=>a.toSorted? a.toSorted((x,y)=>x-y)[Math.floor(p*(a.length-1))] : a.slice().sort((x,y)=>x-y)[Math.floor(p*(a.length-1))];
function evaluate(x,mode='dry',baseDb){
 const frames=extract(x,SR,mode),ctx={mode,words:[],deferHigh:true};
 const good=frames.filter(r=>r.f&&r.conf>=(mode==='dry'?.53:.62));
 const usable=good.filter(r=>r.t>.15&&r.t<x.length/SR-.15);
 baseDb??=quant(good.map(v=>v.db))??-24;
 const e=[...detectPhrases(frames,ctx),...detectTech(frames,ctx)];
 const {events,rows}=VoiceHigh.integrate(frames,e,[],mode);
 const result=fs.existsSync(path.join(ROOT,'vocal_review.js'))?load('vocal_review').scan(frames,{events,words:[],baseDb,mode}):null;
 const band=(name)=>!usable.length?'—':[.1,.9].map(p=>Math.round(quant(usable.map(v=>v[name]),p))).join('~');
 return {ratio:Math.round(good.length/frames.length*100),f:band('f'),db:band('db'),hnr:band('hnr'),bright:band('bright'),result,events,rows,frames};
}
// Fixed synthetic inputs for both the 2.4 and candidate selection Workers.
function regressionCases(){
 const sustained=note('steady',609).slice(4800,20801);
 const hard=note('hard'),steady=note('steady');
 const backing=x=>x.map((v,i)=>v+.012*Math.sin(2*pi*164.81*i/SR)+.008*Math.sin(2*pi*246.94*i/SR));
 const h2=Float32Array.from({length:2*SR},(_,i)=>{
   const t=2*pi*392*i/SR;
   return .035*Math.sin(t)+.16*Math.sin(2*t)+.05*Math.sin(3*t);
 });
 const padded=new Float32Array(2*SR);
 padded.set(sustained.slice(0,1760),8000);
 const cases=[];
 for(const mode of ['dry','mix']){
   for(const n of [1760,15999,16000,16001]){
     const x=sustained.slice(0,n),at=4.94,end=(79040+n)/SR;
     const words=[{start:4,end:at,text:'前'},{start:at,end,text:'中'},{start:end,end:7,text:'后'}];
     cases.push({id:mode+'-'+n,x:mode==='dry'?x:backing(x),mode,at,
       opts:{words,score:words.map(z=>({...z,midi:75}))}});
   }
 }
 cases.push({id:'short-transition',x:hard.slice(Math.round(1.57*SR),Math.round(1.87*SR)),at:5.77},
   {id:'padded',x:padded},{id:'steady',x:steady},{id:'backing',x:backing(steady),mode:'mix'},
   {id:'h2',x:h2},{id:'vibrato',x:note('vibrato')},{id:'decay',x:note('decay')},
   {id:'clipped',x:steady.map(v=>Math.max(-1,Math.min(1,v*20)))},{id:'silent',x:note('silent')},
   {id:'waver',x:note('waver')},{id:'hard',x:hard,opts:{words:[{start:4.2,end:7.8,text:'乙'}]}});
 return cases;
}
// Fixed signal controls. Times refer to the synthetic envelope, never to
// singer annotations. Compare each pair of dips as one listening prompt.
function reviewCalibration(){
 const groups={breath:[],pressed:[]},controls=[],missed=[],suppressed=[];
 for(const hz of [220,392,523.25]){
  const names=['waver','dips','hard','catch','onset','bright','vibrato','tremolo','slide','decay',
    'abrupt','belt','plosive','clip','residual','processed'];
  for(const name of names){
   const x=note(tests.includes(name)?name:'steady',hz);
   if(!tests.includes(name))for(let i=0;i<x.length;i++){
     const t=i/SR,env=[1.1,2.12].reduce((v,s)=>v+Math.exp(-(((t-s)/.065)**2)),0);
     if(name==='clip')x[i]=Math.max(-1,Math.min(1,x[i]*20));
     else if(name==='plosive')x[i]+=.35*env*Math.sin(2*pi*80*t);
     else x[i]=x[i]*(1-.92*env)+(name==='residual'?.018*env*Math.sin(2*pi*223*t):0);
   }
   const {issues,checks}=evaluate(x).result;
   const kind=['waver','dips'].includes(name)?'breath':['hard','catch','onset'].includes(name)?'pressed':null;
   const key=name+'@'+hz;
   if(!kind){controls.push({key,issues,checks});continue}
   const targets=kind==='breath'?[[.73,1.32]]:[[1],[2.36]];
   const candidates=issues.filter(r=>r.kind===kind);
   if(checks.find(c=>c.kind===kind).state==='unknown')suppressed.push(key);
   const offsets=[];
   for(const times of targets){
     const j=candidates.findIndex(r=>r.points.length===times.length&&times.every((t,i)=>Math.abs(r.points[i]-t)<=.16));
     if(j<0){missed.push(key);continue}
     const [match]=candidates.splice(j,1);
     assert(match.points.every(t=>t>=match.start&&t<match.end));
     assert(match.referenceRanges.every(r=>r.start>=match.start&&r.end<=match.end&&r.start<r.end));
     times.forEach((t,i)=>offsets.push(Math.round(1000*Math.abs(match.points[i]-t))));
   }
   groups[kind].push({offsets,complete:offsets.length===targets.flat().length,extra:candidates.length});
  }
 }
 const result={};
 for(const [kind,rows] of Object.entries(groups)){
  const errors=rows.flatMap(r=>r.offsets).sort((a,b)=>a-b),count=errors.length;
  const fp=controls.reduce((n,c)=>n+c.issues.filter(r=>r.kind===kind).length,0);
  const seconds=controls.length*DURATION;
  result[kind]={controls:controls.length,seconds,fp,fpPerMinute:fp*60/seconds,
    refusedControls:controls.filter(c=>c.checks.find(v=>v.kind===kind).state==='unknown').length,
    clips:rows.length,detected:rows.filter(r=>r.complete).length,
    extras:rows.reduce((n,r)=>n+r.extra,0),matchedPoints:count,
    medianMs:count?(errors[(count-1)>>1]+errors[count>>1])/2:null,maxMs:count?errors.at(-1):null};
 }
 return {result,missed,suppressed};
}
module.exports={note,evaluate,tests,SR,DURATION,regressionCases};
if(require.main===module&&process.argv.includes('--review-report')){
 const report=reviewCalibration();
 console.log(JSON.stringify(report,null,2));
 assert.deepEqual(report.missed,[]);assert.deepEqual(report.suppressed,[]);
 for(const [kind,r] of Object.entries(report.result)){
   assert.equal(r.fp,0,kind);assert.equal(r.extras,0,kind);
   assert.equal(r.detected,r.clips);assert(r.refusedControls<=r.controls/2);
 }
}else if(require.main===module){
 const hz=Number(process.argv.find(a=>a.startsWith('--hz='))?.split('=')[1])||392;
 const mode=process.argv.includes('--mix')?'mix':'dry';
 const dumps=process.argv.includes('--dump');
 const check=process.argv.includes('--check');
 // Evaluation of signal-level invariants. These are hand-designed waveforms,
 // not human labels. Do not interpret counts as recognition accuracy.
 if(check&&mode!=='dry') throw Error('Use --check in dry mode. --mix is for observation.');
 if(dumps)fs.mkdirSync(path.join(__dirname,'probes'),{recursive:true});
 console.log(mode,hz,'Hz. Coverage%, F0, dBFS, HNR, brightness (10–90 percentile), breath/pressed');
 for(const k of tests){
  const x=note(k,hz),r=evaluate(x,mode);
  if(dumps)fs.writeFileSync(path.join(__dirname,'probes',k+'.f32'),Buffer.from(x.buffer));
  const status=r.result?r.result.checks.map(v=>v.kind+':'+v.state).join(' '):'pending';
  console.log(k.padEnd(8),r.ratio,r.f,r.db,r.hnr,r.bright,status);
  if(check){
   const kind=['waver','dips'].includes(k)?'breath':['hard','catch','onset'].includes(k)?'pressed':null;
   assert(r.result,'vocal_review.js is required');
   assert.deepEqual([...new Set(r.result.issues.map(z=>z.kind))],kind?[kind]:[],k);
   if(kind){
    const {start,end}=r.result.issues[0];
    // Re-run F0 and spectrum on the fragment, not on pre-cut frame arrays.
    // Retain the source track's baseline for level comparisons.
    const clip=x.slice(Math.round((start-.20)*SR),Math.round((end+.20)*SR));
    const local=evaluate(clip,mode,quant(r.frames.filter(v=>v.f&&v.conf>=.53).map(v=>v.db)));
    assert(local.result.issues.some(z=>z.kind===kind&&z.start>=0&&z.end<=clip.length/SR+.001),k+' local playback region');
   }
   if(k==='silent'||k==='noisy')assert(r.result.checks.every(z=>z.state==='unknown'));
  }
  if(r.result&&process.argv.includes('--verbose'))for(const issue of r.result.issues)console.log(issue.start,issue.end,issue.title,issue.evidence)
 }
 if(check)console.log('PASS synthetic PCM, single-note controls and bounded re-extraction.');
}
