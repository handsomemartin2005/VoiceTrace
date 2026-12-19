// Results must match both endpoints and the current recording.
let segTask=null,segResult=null,segError='',segSeq=0,segKey='',editTimer=null,editDirty=false;
let songReference=null,rawReference=null,wholeCheck={checks:[],issues:[]};
const boundsSamples=()=>wind().map(t=>clamp(Math.round(t*16000),0,samples?.length||0));
const sliceKey=()=>selection&&samples?[version,mode,entryNote,...boundsSamples()].join('/'):null;
function checkedSegment(){return !editDirty&&segResult&&segKey===sliceKey()?segResult:null}
let previousScope=null;
function resetSegment(keepReturn=false){
 if(!keepReturn)previousScope=null;
 segSeq++;segTask?.terminate();segTask=null;segResult=null;segKey='';segError='';currentHigh=null;
}
// processTake replaces wholeCheck even for in-place word edits. Keep only
// the last two completed phrases, at most 15 seconds each, and never PCM.
const recentSegments=new Map();
let cacheAnalysis=null;
function syncSegmentCache(){
 if(cacheAnalysis!==wholeCheck){
   recentSegments.clear();
   cacheAnalysis=wholeCheck;
 }
}
function prepareSegment({restore,force}){
 syncSegmentCache();
 const key=sliceKey();
 if(!force&&!restore&&!segError&&segKey===key)return;
 resetSegment();
 if(force){recentSegments.delete(key);return}
 if(restore&&restore===lastScope&&restore.analysis===wholeCheck&&restore.key===key){
   segResult=restore.result;segKey=key;
 }else if(recentSegments.has(key)){
   segResult=recentSegments.get(key);segKey=key;
   recentSegments.delete(key);recentSegments.set(key,segResult);
 }
}
function cancelEdits(){clearTimeout(editTimer);editDirty=false}
// Retain just the last completed view of this analysis. processTake replaces
// wholeCheck when the recording, alignment, model or analysis settings change.
let lastScope=null;
function scopeActions(locked){
 for(const id of ['export','playSel','contextPlay'])$(id).disabled=locked;
 $('rescan').disabled=!samples||!!segTask;
}
function setEditor(){
 if(lastScope?.analysis!==wholeCheck)lastScope=null;
 if(editDirty)return;
 const [a,b]=wind();
 // 1/16000 s needs seven decimals to round-trip the last sample.
 $('sa').value=rnd(a,7);$('sb').value=rnd(b,7);
 show('contextPlay',!!selection);
 scopeActions(!!selection&&!checkedSegment());
}
function draftRange(){
 const a=+$('sa').value,b=+$('sb').value;
 if($('sa').value===''||$('sb').value===''||!Number.isFinite(a+b)||a<0||b>dur||
    Math.round(a*16000)>=Math.round(b*16000))return null;
 return {start:a,end:b};
}
function restoreScope(){
 const prior=lastScope;
 cancelEdits();
 if(prior?.analysis===wholeCheck&&prior.version===version&&prior.result){
   select(prior.result,false,prior.event,prior.back,{restore:prior});
 }else $('allsel').click();
 $('sa').focus?.({preventScroll:true});
}
function showDraft(){
 editDirty=true;
 if(segTask)resetSegment();
 audio.pause();stopRaw();scopeActions(true);
 const valid=!!draftRange();
 put('scopeStatus',valid?'时间尚未提交，按回车确认或按 Esc 撤销。':'时间无效。请在录音范围内输入起止时间，终点须晚于起点。');
 const prior=lastScope?.analysis===wholeCheck?lastScope.result:null;
 $('details').innerHTML='<div class="scopeNote">上次有效范围　'+(prior?issueTime(prior):'全曲')+
   '</div>'+button('restoreScope','恢复上次范围','plain small');
 on('restoreScope',restoreScope);
}
function commitScope(force=false,play=false){
 clearTimeout(editTimer);
 const draft=draftRange();
 if(!draft){showDraft();return false}
 const [a,b]=boundsSamples();
 const changed=a!==Math.round(draft.start*16000)||b!==Math.round(draft.end*16000);
 cancelEdits();
 if(!changed&&!force){setEditor();detail();if(play)playPart();return true}
 const word=words.includes(selectedEvent)?selectedEvent:null;
 select(draft,play,word,null,{force});
 return true;
}
function installSection(){
 on('voiceExamples',showProblemDemo);
 for(const el of [$('sa'),$('sb')]){
   el.oninput=()=>{
     clearTimeout(editTimer);showDraft();
     editTimer=setTimeout(()=>commitScope(),420)
   };
   el.onchange=()=>{if(editDirty){clearTimeout(editTimer);editTimer=setTimeout(()=>commitScope(),160)}};
   el.onkeydown=e=>{
     if(e.key==='Enter'){e.preventDefault();commitScope(true)}
     if(e.key==='Escape'&&editDirty){e.preventDefault();restoreScope()}
   };
 }
 on('rescan',()=>commitScope(true));on('playSel',()=>preview?finishPreview():commitScope(false,true));
 on('contextPlay',()=>{if(!commitScope())return;const [a,b]=wind();playWindow(a-1,b+1)});
}
function playWindow(a,b){
 const start=Math.max(0,a),end=Math.min(dur,b);
 if(!(end>start))return;
 if(!preview)preview={start:playStart,end:stopAt,t:audio.currentTime,playing:!audio.paused,loop:repeat};
 repeat=false;playStart=start;stopAt=end;
 audio.currentTime=start;transportLabel();resumePlay();armEnd();
}
// This is a view on existing song measurements, never a new diagnosis.
function playbackSegment(first,last){
 const start=first/16000,end=last/16000,count=last-first;
 const frames=F.slice(Math.ceil(first/160),Math.ceil(last/160));
 const voiced=frames.filter(f=>valid(f)&&(mode==='dry'||f.conf>=.62));
 const review=VoiceHigh.reviewScope([],mode,count);
 return {start,end,mode,entryNote,source,sampleRate:16000,
   eligibility:{...review,target:{start,end},canReview:{mix:false,breath:false,pressed:false}},
   metrics:{sampleCount:count,frameCount:frames.length,voicedFrames:voiced.length,
     voicedPct:frames.length?Math.round(100*voiced.length/frames.length):0,hz:q(voiced.map(f=>f.f))},
   frames,words:words.filter(z=>intersects(z,start,end)).map(z=>({...z,start:Math.max(start,z.start),end:Math.min(end,z.end)})),
   comparisons:against.filter(z=>z.start>=start&&z.end<=end),
   checks:[],events:[],highs:[],limitations:[],guidance:{issues:[],drills:[],summary:review.reason}};
}
function phraseFor(s){
 // A unique overlapping voiced run is a suggestion, not a lyric boundary.
 const ranges=wholeCheck.eligibility?.referenceRanges??VoiceHigh.reviewScope(F,mode,samples.length).referenceRanges;
 const hits=ranges.filter(z=>intersects(z,s.start,s.end));
 if(hits.length!==1)return null;
 const start=Math.max(0,Math.min(s.start,hits[0].start)),end=Math.min(dur,Math.max(s.end,hits[0].end));
 return start<s.start||end>s.end?{start,end}:null;
}
function offerPhrase(s){
 const range=phraseFor(s);
 if(!range)return;
 const current=()=>checkedSegment()===s&&!editDirty;
 on('expandPhrase',()=>{
   if(!current())return;
   $('phrasePreview').innerHTML='<p>按连续有声段建议　'+issueTime(range)+'</p><div class="wrapflex">'+
     button('confirmPhrase','确认扩选','primary small')+button('cancelPhrase','取消','plain small')+'</div>';
   on('cancelPhrase',()=>{if(current()){$('phrasePreview').innerHTML='';$('expandPhrase').focus?.()}});
   on('confirmPhrase',()=>{if(current())select(range,false)});
   $('confirmPhrase').focus?.();
 });
}
function beginSegment(){
 syncSegmentCache();
 const key=sliceKey();if(!key){if(segKey)resetSegment();return}
 if(key===segKey)return;
 resetSegment(true);
 const id=segSeq,[a,b]=boundsSamples();segKey=key;
 if(VoiceHigh.listenOnly(b-a)){
   segResult=playbackSegment(a,b);
   return;
 }
 const analysis=wholeCheck;
 let w=null;
 const live=()=>id===segSeq&&analysis===wholeCheck&&sliceKey()===key&&segKey===key&&segTask===w;
 const fail=msg=>{
   if(!live())return;
   segTask?.terminate();segTask=null;segError=String(msg||'未知错误');detail();if(!$('review').hidden)reviewPanel()
 };
 try{
   const u=URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'}));
   try{w=segTask=new Worker(u)}finally{URL.revokeObjectURL(u)}
   w.onmessage=({data:r})=>{
     if(!live())return;
     if(r.p!=null){if(!editDirty)put('scopeStatus','正在重算选区　'+Math.round(r.p*100)+'%');return}
     if(r.error||!r.out)return fail(r.error);
     w.terminate();segTask=null;segResult=r.out;
     if(b-a<=15*16000){
       recentSegments.set(key,segResult);
       if(recentSegments.size>2)recentSegments.delete(recentSegments.keys().next().value);
     }
     detail();draw();
     if(!$('review').hidden)reviewPanel();
   };
   w.onerror=e=>fail(e.message);w.onmessageerror=()=>fail('浏览器没有返回可读的结果');
   const x=samples.slice(a,b),raw=comparedAudio?.slice(a,b)||null;
   w.postMessage({recheck:true,x,first:a,raw,mode,entryNote,reference:songReference,rawReference,
    ctx:{source,bpm:beat.bpm,templates},model,words:words.filter(z=>intersects(z,a/16000,b/16000)),score,offset},raw?[x.buffer,raw.buffer]:[x.buffer]);
 }catch(e){fail(e.message)}
}

function sectionTrace(a,b){
 const data=checkedSegment();
 if(!data||data.eligibility?.listenOnly||data.start>=b||data.end<=a)return section(a,b);
 return [...(a<data.start?section(a,data.start).filter(z=>z.t<data.start):[]),
   ...data.frames.filter(z=>z.t>=a&&z.t<b),...(b>data.end?section(data.end,b).filter(z=>z.t>=data.end):[])];
}
function markers(g,xp,bottom,left,right){
 const data=checkedSegment();
 if(!data)return;
 g.save();
 for(const issue of data.guidance.issues){
   if(issue.start>=right||issue.end<=left)continue;
   g.fillStyle='#c35328';g.fillRect(xp(issue.start),bottom-5,Math.max(2,xp(issue.end)-xp(issue.start)),4);
   for(const t of issue.points||[])if(t>=left&&t<=right){
     g.fillStyle='#e17b39';g.fillRect(xp(t)-1,bottom-22,2,20);
     g.beginPath();g.arc(xp(t),bottom-22,3.5,0,Math.PI*2);g.fill();
   }
 }
 g.restore();
}
function checkLabel(c){
 return c.state==='flag'?'需要复听':c.state==='clear'?'未检出线索':'证据不足';
}
function checkMarkup(checks){
 return '<div class="voicechecks">'+checks.map(c=>'<details class="'+c.state+'"><summary><span>'+esc(c.label)+'</span><b>'+checkLabel(c)+'</b></summary><div>'+esc(c.reason)+'</div></details>').join('')+'</div>';
}
const issueTime=z=>time(z.start,2)+' – '+time(z.end,2);
// UI, reports and CSV use the same scope and decision. Keep raw measures
// separate: a skipped check is neither an error nor a successful performance.
function songHighs(){
 if(VoiceHigh.listenOnly(samples?.length))return [];
 return highs.filter(z=>!VoiceHigh.listenOnly(Math.round(z.end*16000)-Math.round(z.start*16000)));
}
function reviewData(s){
 const start=s?s.start:0,end=s?s.end:dur,kind=s?s.mode:mode;
 const result=s?s.guidance:guidance,eligibility=s?s.eligibility:wholeCheck.eligibility;
 const count=s?s.metrics?.sampleCount:samples?.length;
 const skipped=VoiceHigh.listenOnly(count)||eligibility?.listenOnly;
 const issues=skipped?[]:result.issues,checks=skipped?[]:s?s.checks:wholeCheck.checks;
 const unknown=!eligibility?.canReview?.mix&&!checks.some(c=>c.state!=='unknown');
 const status=skipped?'仅回听':issues.length?'需要复听':unknown?'证据不足':'未检出明确问题';
 const reason=skipped?(eligibility?.reason||'独立片段不足一秒，仅供回听。'):
   issues.length?'优先复听'+issues[0].title+'。':unknown?(eligibility?.reason||'没有足够的稳定发声证据。'):'当前范围没有需要纠正的具体问题。';
 const track=comparedAudio?'分离人声':kind==='mix'?'带伴奏':'清唱';
 const summary={scope:s?'选区':'全曲',start,end,track,status,reason,listenOnly:!!skipped,issueCount:issues.length,reference:score.length?'已导入参考谱':'无参考谱'};
 return {summary,issues,checks};
}
function reviewHeading(v){
 const stamp=t=>time(t,Math.abs(t*100-Math.round(t*100))<1e-7?2:7);
 return [v.scope,stamp(v.start)+' – '+stamp(v.end),v.track,v.reference,v.status].join(' · ');
}
function reviewCSV(data){
 const {summary:s,checks,issues}=data;
 return [['起始秒','结束秒','问题或检查项','重点位置（秒）','判断依据','可能原因','怎么改','如何验证'],
   [s.start,s.end,reviewHeading(s),'',s.reason,'','',''],
   ...checks.map(c=>[s.start,s.end,c.label+' · '+checkLabel(c),'',c.reason,'','','']),
   ...issues.map(v=>[v.start,v.end,v.title,(v.points||[]).join(' / '),v.evidence,v.cause,v.advice,v.check])];
}
function reviewActions(prefix){
 return button(prefix+'Record','录第二遍','small')+button(prefix+'Compare','对比','plain small');
}
function bindPractice(prefix,s){
 on(prefix+'Record',()=>openPractice(s,true));
 on(prefix+'Compare',()=>openPractice(s,false));
}
function listenIssue(z,context=false){
 const f=z.focus||z;
 if(editDirty)return;
 if($('isolate').classList.contains?.('active')){$('isolate').classList.remove('active');setAudio(original)}
 playWindow(context?f.start-1:f.start,context?f.end+1:f.end);
}
function replayPanel(range,label){
 const s=checkedSegment();
 if(s?.eligibility?.listenOnly)label='仅回听 · '+rnd(s.metrics.sampleCount/16000,5)+' 秒';
 return '<section class="mixpanel neutral"><div class="mixsummary"><div class="mixlead">'+
   '<div><b class="mixresult">'+esc(label)+'</b><div class="mixline">'+issueTime(range)+'</div></div>'+
   button('hearRange','回听选区','small')+'</div></div></section>';
}
function pointLine(z){
 return z.points?.length?'<div class="pointLine">'+(z.kind==='breath'?'电平落点':'重点位置')+'　'+z.points.map(t=>time(t,2)).join('、')+'</div>':'';
}
function factsList(z){
 return [['判断依据',z.evidence],['可能原因',z.cause],['下一遍怎么改',z.advice],['如何验证',z.check]]
  .map(([k,t])=>'<p><b>'+k+'</b>　'+esc(t)+'</p>').join('');
}
// Suggest the neighboring voiced phrases. The user's selection stays put
// until confirmation, and the analysis never extends beyond the recording.
function issueContext(s,issue){
 const focus=issue.focus||issue;
 const phrases=wholeCheck.eligibility?.referenceRanges||[];
 const first=phrases.findIndex(r=>intersects(r,focus.start,focus.end));
 if(first<0)return {start:s.start,end:s.end};
 let last=first;
 while(last+1<phrases.length&&phrases[last+1].start<focus.end)last++;
 const a=phrases[Math.max(0,first-1)],b=phrases[Math.min(phrases.length-1,last+1)];
 return {start:Math.min(s.start,a.start),end:Math.min(dur,Math.max(s.end,b.end))};
}
function contextReturn(){
 return previousScope?button('returnScope','返回原选区 · '+issueTime(previousScope),'plain small'):'';
}
function bindReturn(){
 if(!previousScope)return;
 const prior=previousScope;
 on('returnScope',()=>{
   if(prior!==previousScope||editDirty)return;
   select(prior,false,prior.event);
   $('sa').focus?.({preventScroll:true});
 });
}
function bindIssue(s,z,i){
 const live=()=>s===checkedSegment()&&!editDirty;
 on('hearIssue'+i,()=>{
   if(!live())return;
   listenIssue(z);
 });
 on('contextIssue'+i,()=>{
   if(!live())return;
   const next=issueContext(s,z),preview=$('previewIssue'+i);
   const same=next.start===s.start&&next.end===s.end;
   preview.innerHTML='<p>'+(same?'没有更长的连续发声范围，将重算原选区':'建议重算范围')+'　'+issueTime(next)+'</p>'+
    '<div class="wrapflex">'+button('confirmIssue'+i,'确认重算','primary small')+button('cancelIssue'+i,'取消','plain small')+'</div>';
   on('cancelIssue'+i,()=>{
     if(!live())return;
     preview.innerHTML='';$('contextIssue'+i).focus?.();
   });
   on('confirmIssue'+i,()=>{
     if(!live())return;
     const prior=same?previousScope:{start:s.start,end:s.end,event:selectedEvent};
     select(next,false,null,prior,{force:true});
   });
   $('confirmIssue'+i).focus?.();
 });
}
function sectionPanel(s){
 const {summary,checks,issues:list}=reviewData(s);
 const heading='<p class="scopeNote reviewHeading">'+esc(reviewHeading(summary))+'</p>';
 if(summary.listenOnly)return heading+'<div class="scopeNote">'+esc(summary.reason)+
   (phraseFor(s)?' '+button('expandPhrase','选整句','plain small')+'<div id="phrasePreview" aria-live="polite"></div>':
    '请手动拖选包含前后发声的完整乐句。')+'</div>';
  const card=(v,i)=>'<article class="issueCard"><small>'+issueTime(v)+'</small><strong>'+esc(v.title)+'</strong>'+
    '<div class="wrapflex"><button class="small primary" id="hearIssue'+i+'" data-listenissue="'+i+'">听这一处</button><button class="small plain" id="contextIssue'+i+'" data-scopeissue="'+i+'">带前后句重算</button>'+(i?'':reviewActions('section'))+'</div>'+
    '<div id="previewIssue'+i+'" aria-live="polite"></div>'+
    '<details><summary>查看复听依据与练法</summary>'+pointLine(v)+factsList(v)+'</details></article>';
  return '<section class="vocalPanel">'+contextReturn()+'<div class="flex spread"><h3>选区点评</h3>'+button('sectionReport','导出选区报告','plain small')+'</div>'+heading+
    (list.length?'<div class="listenFirst">优先复听 · 原分析范围 '+issueTime(s)+'</div>'+card(list[0],0):
      '<div class="scopeNote">'+esc(summary.reason)+'</div>')+
    (list.length>1?'<details class="otherIssues"><summary>另有 '+(list.length-1)+' 处可复听</summary>'+list.slice(1).map((v,i)=>card(v,i+1)).join('')+'</details>':'')+
    checkMarkup(checks)+
    (s.limitations.length?'<div class="scopeNote">'+esc(s.limitations.join(' '))+'</div>':'')+
  '</section>';
}
function bindSection(s){
 if(reviewData(s).summary.listenOnly){
   if(!editDirty)put('scopeStatus','仅回听 · '+s.metrics.sampleCount+' 样本 · 保留原曲音高和字界');
   offerPhrase(s);return;
 }
 on('sectionReport',()=>exportSection(s));
 bindReturn();
 if(s.guidance.issues.length)bindPractice('section',s);
 s.guidance.issues.forEach((z,i)=>bindIssue(s,z,i));
}
function scopeReport(s){
 if(!s)return '';
 const m=s.metrics,{summary,checks,issues}=reviewData(s);
 const heading='<p>'+esc(reviewHeading(summary))+' · '+m.sampleCount+' 样本</p>';
 if(summary.status==='仅回听')return '<h2>选区仅回听</h2>'+heading+'<p>'+esc(summary.reason)+'</p>';
 return '<h2>选区复算　'+issueTime(s)+'</h2><p>'+esc(s.words.map(z=>z.text).join('').slice(0,80))+'　'+(s.mode==='dry'?'清唱':'带伴奏')+'　'+m.frameCount+' 帧 · 有效音高覆盖 '+m.voicedPct+'%'+(m.hz?' · 中位音 '+note(m.hz)+' / '+Math.round(m.hz)+' Hz':'')+'</p>'+
 heading+'<p>'+esc(summary.reason)+'</p>'+
 checks.map(c=>'<p><b>'+esc(c.label)+'　'+checkLabel(c)+'</b>　'+esc(c.reason)+'</p>').join('')+
 issues.map(v=>'<article><h3>'+issueTime(v)+'　'+esc(v.title)+'</h3>'+pointLine(v)+factsList(v)+'</article>').join('')+
 (s.highs.length?'<h2>选区高音与混声</h2>'+s.highs.map(z=>'<article><h3>'+issueTime(z)+'　'+esc(z.text)+'　'+note(z.hz)+' · '+z.hz+' Hz</h3><p><b>'+esc(z.mix.result)+'　'+esc(z.mix.strength)+'　'+esc(z.mix.color)+'</b></p><p>'+esc(z.cause)+'</p><p>'+esc(z.mix.evidence)+'</p>'+(z.crossCheck?'<p>'+esc(z.crossCheck)+'</p>':'')+'</article>').join(''):'')+
 '<p>'+esc(s.limitations.join(' '))+' 使用本段的实际音频重算，全曲只提供音区和电平参照。录音不能直接确认气流或喉部肌肉状态。</p>';
}
function exportSection(s){
 if(!s)return;
 const h='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>声迹 · 选区点评</title><style>body{font:16px/1.75 system-ui;margin:4vh auto;max-width:820px;padding:0 5%;color:#203351;overflow-wrap:anywhere}article{border:1px solid #dae5ff;border-radius:14px;padding:0 18px;margin:16px 0;break-inside:avoid}h2{color:#3055cb}small{color:#53688a}h3{font-size:17px}.pointLine{color:#a94c0e}</style><small>声迹　/　2.4　·　'+esc(file)+'</small>'+scopeReport(s)+
 '<h2>选区内的技巧与线索</h2>'+s.events.map(e=>'<p><b>'+issueTime(e)+'　'+esc(nameOf(e.id))+'</b>　'+esc(e.evidence)+'</p>').join('')+'</html>';
 download('声迹_选区点评_'+rnd(s.start)+'-'+rnd(s.end)+'.html',h,'text/html;charset=utf-8');
}

// Generated by oscillators. No labels or findings are passed to the engine.
function demoReviewTrack(){
const SR=16000,DURATION=3.6;
const pi=Math.PI,clamp=v=>Math.max(0,Math.min(1,v)),eased=x=>.5-.5*Math.cos(pi*clamp(x));
const rise=(t,c,w)=>eased(.5+(t-c)/w),box=(t,a,b,r)=>rise(t,a,r)-rise(t,b,r);
const shifts=[[.73,.085,9],[1.32,.095,11],[2.12,.125,8],[2.93,.082,10]];
function note(kind='steady',hz=392,level=0){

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

 }
 return out;
}

 const signal=new Float32Array(SR*12);
 const items=['waver','hard','vibrato'].map((kind,i)=>{
   const start=i*4+.2;
   signal.set(note(kind),Math.round(start*SR));
   return {start,end:start+DURATION,text:['甲','乙','丙'][i],source:'合成对照'};
 });
 return loadTake(signal,'问题示范 · 三段合成音','dry',{demo:true,words:items,sel:items[0],after:()=>{
   tab='words';syncTabs();rows();
   warn('合成音示范。点下方甲、乙、丙，分别比较反复变弱、同音突然变硬和规律颤音。算法只读取声音，演唱者的发力方式无法从示范推断。');
 }})
}
function showProblemDemo(){
 if(isDemo&&!marks.length)return demoReviewTrack();
 modal('打开问题示范','<p>将使用三段合成音检查复听提示。若要保留当前录音和标注，请先保存工程。</p><div class="wrapflex">'+button('saveBeforeDemo','保存当前工程')+button('acceptDemo','打开示范','primary')+'</div>');
 on('saveBeforeDemo',saveSession);
 on('acceptDemo',()=>{close();return demoReviewTrack()});
}
