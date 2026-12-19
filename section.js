/* Selected PCM only. Keep the recording's two scalar references, no old annotations. */
const VoiceSection=(()=>{
 const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
 const median=a=>a.length?a.sort((a,b)=>a-b)[Math.floor((a.length-1)/2)]:null;
 function attach(frames,events,words,mode,baseDb,seconds,review=VoiceHigh.reviewScope(frames,mode,Math.round(seconds*16000))){
   events=events.filter(e=>review.referenceRanges.some(r=>VoiceHigh.overlap(r,e)>0));
   const diag=VocalReview.scan(frames,{mode,events,words,baseDb,review});
   const canReview={mix:events.some(e=>e.method==='high')};
   for(const check of diag.checks)canReview[check.kind]=check.state!=='unknown';
   diag.eligibility={...review,target:{start:0,end:seconds},canReview};
   const extra=[];
   for(const v of diag.issues){
     v.start=clamp(v.start,0,seconds);v.end=clamp(v.end,0,seconds);
     if(v.end<=v.start)continue;
     v.focus={start:v.start,end:v.end};
     v.analysisRange={start:0,end:seconds};
     v.referenceRanges=v.referenceRanges.map(r=>({...r,start:Math.max(0,r.start),end:Math.min(seconds,r.end)}))
       .filter(r=>r.start<r.end);
     extra.push({focus:v.focus,analysisRange:v.analysisRange,referenceRanges:v.referenceRanges,
       id:'review.'+v.kind,start:v.start,end:v.end,source:'review',method:'listening',score:.65,
       title:v.title,evidence:v.evidence,cause:v.cause,advice:v.practice,check:v.check,points:v.points||[]});
   }
   return {diag,events:events.concat(extra).sort((a,b)=>a.start-b.start||b.score-a.score)};
 }
 function run(d,progress=()=>{}){
   const {x,mode,raw,entryNote,reference,ctx,model}=d;
   if(!x.length||!Number.isInteger(d.first)||d.first<0)throw Error('选区内没有采样点。');
   const length=x.length/16000,start=d.first/16000,end=(d.first+x.length)/16000;
   const actual=t=>clamp(Math.round((start+t)*1e7)/1e7,start,end);
   const bounded=rows=>rows.filter(v=>v.end>0&&v.start<length&&v.start<v.end)
    .map(v=>({...v,start:Math.max(v.start,0),end:Math.min(v.end,length)}));
   const range=v=>({...v,start:actual(v.start),end:actual(v.end)});
   const absolute=v=>{
     const r=range(v);
     if(v.compare)r.compare=absolute(v.compare);
     if(v.points)r.points=v.points.map(actual);
     if(v.original)r.original=absolute(v.original);
     return r;
   };
   const withEvidence=v=>{
     const r=absolute(v);
     if(v.focus)r.focus=range(v.focus);
     if(v.analysisRange)r.analysisRange=range(v.analysisRange);
     if(v.referenceRanges)r.referenceRanges=v.referenceRanges.map(range);
     return r;
   };
   const frames=extract(x,16000,mode,p=>progress(p*(raw?.56:.84)));
   // Clip in song time before subtracting the origin. 5.05 - 4.94 is
   // slightly less than 0.11 and would admit the next word at the right edge.
   const words=d.words.filter(v=>v.start<end&&v.end>start&&v.start<v.end)
     .map(v=>({...v,start:Math.max(v.start,start)-start,end:Math.min(v.end,end)-start}));
   const shift=(d.offset||0)-start;
   const notes=d.score.filter(z=>z.start+shift>=-1e-6&&z.end+shift<=length+1e-6);
   const against=notes.length?bounded(compareScore(frames,notes,{offset:shift})): [];
   const review=VoiceHigh.reviewScope(frames,mode,x.length);
   const supported=review.referenceRanges.length>0;
   const inContext=z=>review.referenceRanges.some(r=>VoiceHigh.overlap(r,z)>0);

   const templates=(ctx.templates||[]).map(t=>t.source===ctx.source?
       {...t,start:t.start-start,end:t.end-start}:t);
   const c={...ctx,mode,origin:start,words,segments:words,templates,excludeSelf:true};
   let events=supported?[...detectPhrases(frames,c),...detectTech(frames,{...c,deferHigh:true})]:[];
   if(supported&&model)events.push(...predictTrained(frames,model,c));
   for(const z of against)if(Number.isFinite(z.ms)&&Math.abs(z.ms)>70)
     events.push({id:z.ms>0?'phrasing.behind':'phrasing.ahead',start:z.start,end:z.end,score:.7,
       evidence:'相对参考谱起音'+(z.ms>0?'晚 ':'早 ')+Math.abs(z.ms)+' ms。',advice:'先排除录音延时，再慢速核对字头。'});
   const batch=VoiceHigh.integrate(frames,bounded(events),words,mode,{entryNote,reference,review});
   const highs=bounded(batch.rows);
   const {diag,events:local}=attach(frames,bounded(batch.events),words,mode,reference?.baseDb,length,review);
   const eligibility={...diag.eligibility,target:{start,end},referenceRanges:review.referenceRanges.map(absolute)};
   eligibility.canReview.mix=highs.some(h=>h.mix.reg||h.mix.dyn);
   if(!eligibility.reason&&!Object.values(eligibility.canReview).some(Boolean))eligibility.reason='暂时没有足够的技巧判断依据。';
   // Keep all measurements for the plot and score. Only coach notes with
   // their own continuous context, even if another phrase is long enough.
   const guidance=supported?buildCoach({frames,words:words.filter(inContext),events:local,mode,
     against:against.filter(inContext),highs,duration:length,diagnostics:diag,origin:start}):
     {summary:review.reason,issues:[],drills:[]};
   for(const v of diag.issues)if(!guidance.issues.some(w=>w.kind===v.kind&&Math.abs(w.start-v.start)<.001)){
     guidance.issues.push({...v,advice:v.practice});
   }
   for(const v of guidance.issues)if(!v.points){
     v.points=diag.issues.find(w=>w.kind===v.kind&&Math.abs(v.start-w.start)<.001)?.points||[];
   }
   guidance.issues.sort((a,b)=>b.priority-a.priority||a.start-b.start);
   if(guidance.issues.length)guidance.summary='优先复听'+guidance.issues[0].title+'。'+(mode==='mix'?'混音中的伴奏和和声可能影响判断。':'');
   if(raw?.length&&highs.length){
     const alt=extract(raw,16000,'mix',p=>progress(.56+p*.40));
     const rows=highNotes(alt,[],words,'mix',{entryNote,reference:d.rawReference,review:VoiceHigh.reviewScope(alt,'mix',raw.length)});
     for(const z of highs){
       const peer=rows.filter(r=>VoiceHigh.overlap(r,z)>=.38*Math.min(r.end-r.start,z.end-z.start)&&Math.abs(12*Math.log2(r.hz/z.hz))<1.25)
         .sort((a,b)=>VoiceHigh.overlap(b,z)-VoiceHigh.overlap(a,z))[0];
       z.original=peer?{start:peer.start,end:Math.min(length,peer.end),hz:peer.hz,result:peer.mix.result,color:peer.mix.color,strength:peer.mix.strength,evidence:peer.mix.evidence}:null;
       z.crossCheck=peer?('原音轨 '+peer.hz+' Hz · '+peer.mix.result+' · '+peer.mix.color+
         (peer.mix.result!==z.mix.result||peer.mix.color!==z.mix.color?'。两轨判断不同，建议对听。':'。两轨候选一致。')):'原音轨未找到可比的同音高段。';
     }
   }

   const voiced=frames.filter(v=>v.f>50&&v.f<=1650&&v.db> -70&&v.conf>=(mode==='mix'?.62:.53));
   let clipping=0;for(let v of x)if(Math.abs(v)>.998)clipping++;
   const metrics={sampleCount:x.length,frameCount:frames.length,voicedFrames:voiced.length,
      voicedPct:Math.round(100*voiced.length/frames.length),hz:median(voiced.map(v=>v.f)),db:median(voiced.map(v=>v.db)),
      clipped:clipping/x.length>.001,referenceLevel:reference?.baseDb,highThresholdHz:reference?.hz};
   const limitations=[];
   if(review.reason)limitations.push(review.reason);
   else if(voiced.length<12)limitations.push('可靠音高太少，请保留一段清楚的人声。');
   else if(metrics.voicedPct<35)limitations.push('稳定音高覆盖偏低。换气、伴奏或停顿可能干扰判断。');
   if(metrics.clipped)limitations.push('有削波迹象，音色发硬可能来自录音失真。');
   if(mode==='mix')limitations.push('带伴奏的结果需用清唱或分离人声复核。');
   if(d.score.length&&!against.length)limitations.push('当前选区没有完整的参考音，未对谱。');
   if(!d.score.length)limitations.push('未导入参考谱，只检查变化，不判定跑调或抢拍。');
   progress(1);
   return {start,end,mode,entryNote,engine:'2.4',sampleRate:16000,source:ctx.source,metrics,limitations,eligibility,
     checks:diag.checks,words:words.map(absolute),comparisons:against.map(absolute),
     frames:frames.map(v=>({...v,t:actual(v.t)})),events:local.map(withEvidence),
     highs:highs.map(v=>({...absolute(v),partial:true})),guidance:{...guidance,issues:guidance.issues.map(withEvidence)}};
 }
 return {run,attach};
})();
