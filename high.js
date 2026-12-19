/* 100 Hz. Pitch opens a comparison, never a register verdict. */
const VoiceHigh=(()=>{
 const round=(x,n=2)=>Number(x.toFixed(n))+0;
 const med=(a,k,p=.5)=>{
   const b=a.map(v=>v[k]).filter(Number.isFinite).sort((x,y)=>x-y);
   return b.length?b[Math.floor((b.length-1)*p)]:null;
 };
 const dist=(f,g)=>12*Math.log2(f/g);
 const overlap=(x,y)=>Math.max(0,Math.min(x.end,y.end)-Math.max(x.start,y.start));
 const steady=/^reg\.(chest|head|falsetto|reinforced_falsetto|mix|chest_mix|head_mix|whistle)$/;
 const kind=/^dynamics\.(strong|light)_mix$/;
 const scoped=/^(reg\.|style\.|tone\.|review\.|dynamics\.(light|strong)_mix)/;
 const names={'reg.chest':'胸声感','reg.head':'头声感','reg.falsetto':'假声感','reg.reinforced_falsetto':'强化假声感','reg.whistle':'哨音感','reg.mix':'混声','reg.chest_mix':'偏胸混声','reg.head_mix':'偏头混声'};
 const RATE=16000, MAX_GAP=.095;
 const usable=(x,mode)=>x&&x.f>50&&x.f<=1650&&Number.isFinite(x.db)&&x.db> -70&&x.conf>=(mode==='mix'?.62:.53);
 // Only a known PCM length decides the one-second boundary. Partial last
 // frames make a frame count ambiguous. Legacy frame-only callers can still
 // check continuity, but cannot establish the exact target length.
 const listenOnly=n=>Number.isInteger(n)&&n>=0&&n<RATE;
 function reviewScope(frames,mode,sampleCount){
  const short=listenOnly(sampleCount),ranges=[];
  let first=null,last=null;
  function flush(){
   if(first===null)return;
   const a=Math.round(first*RATE),b=Math.min(sampleCount??Infinity,Math.round(last*RATE)+160);
   if(b-a>=RATE)ranges.push({start:a/RATE,end:b/RATE});
   first=last=null;
  }
  // Group all voiced pitches before splitting by height or word. A brief
  // change inside a phrase keeps its context, silence around a syllable does not.
  if(!short)for(const frame of frames){
   if(!usable(frame,mode))continue;
   if(last!==null&&frame.t-last>MAX_GAP)flush();
   if(first===null)first=frame.t;
   last=frame.t;
  }
  flush();
  const reason=short?'独立片段不足一秒，仅供回听。':!ranges.length?'缺少连续一秒的可靠有声片段。':'';
  return {listenOnly:short,reason,referenceRanges:ranges};
 }
 function threshold(valid,entry){
   const low=med(valid,'f',.25),upper=med(valid,'f',.85),mid=med(valid,'f');
   const abs=440*2**((entry-69-.5)/12);
   const rel=valid.length>=50&&dist(upper,low)>=3.6
      ?Math.max(upper*2**(-1.8/12),mid*2**(1.4/12),low*2**(2.5/12)):Infinity;
   return {hz:Math.min(abs,rel),abs,rel};
 }
 // Pitch first. Word boundaries can split a run but may not hide a note.
 function runs(valid,limit,words){
   const output=[];let run=[],i=0;
   const flush=()=>{if(run.length>=10)output.push(run);run=[]};
   const cuts=words.filter(w=>w.end-w.start>=.16).map(w=>w.start).sort((x,y)=>x-y);
   for(let k=0;k<valid.length;k++){
     const z=valid[k];
     if(z.f<limit.hz*(run.length?.98:1))continue;
     const last=run.at(-1);
   if(last&&z.t-last.t>MAX_GAP)flush();
     while(i<cuts.length&&cuts[i]<=z.t+.0001){
       if(run.length>=14&&last&&last.t<cuts[i]&&valid[k+10]?.t-z.t<=.15&&valid[k+10].f>=limit.hz)flush();
       i++;
     }
     if(run.length>=14&&Math.abs(dist(z.f,run[Math.max(0,run.length-10)].f))>1.15){
       const before=med(run.slice(-15),'f'),next=valid.slice(k,k+12).filter(x=>x.t-z.t<.16&&x.f>=limit.hz*.98);
       if(next.length>=10&&Math.abs(dist(med(next,'f'),before))>=1.4&&Math.abs(dist(z.f,before))>.93)flush();
     }
     run.push(z);
   }
   flush();
   return output;
 }
 // A comparison never borrows frames from outside this analysis. Screen
 // both notes separately before using relative level and harmonic balance.
 function anchor(group){
   const start=group[0].t,end=group.at(-1).t+.01;
   if(group.length<24||group.length<90*(end-start))return null;
   const core=group.slice(4,-4).filter(v=>!v.octaveUncertain&&v.conf>=.78&&v.hnr>=8&&
     Number.isFinite(v.upperDb)&&v.upperCount>=2&&Number.isFinite(v.h12));
   if(core.length<.85*(group.length-8)||med(core,'db',.85)-med(core,'db',.15)>4.5)return null;
   const width=dist(med(core,'f',.85),med(core,'f',.15));
   if(width<.02||width>.70)return null;
   return {start,end,hz:med(core,'f'),db:med(core,'db'),power:med(core,'upperDb')};
 }
 function compareNote(notes,i){
   const x=notes[i];if(!x)return null;
   let best=null;
   for(const step of [-1,1])for(let j=i+step;j>=0&&j<notes.length;j+=step){
     const y=notes[j];if(!y)continue;
     const gap=Math.max(y.start-x.end,x.start-y.end);
     if(gap>12)break;
     if(gap<.18)continue;
     const cents=Math.abs(100*dist(x.hz,y.hz)),db=x.db-y.db,power=x.power-y.power;
     if(cents>45||Math.abs(db)<4.5||Math.abs(db)>15||Math.sign(db)*power<4)continue;
     const rank=cents+gap;
     if(!best||rank<best.rank)best={db,power,cents,rank};
   }
   return best;
 }
 function assess(group,base,limit,mode,near,peer=null){
   const mix=mode==='mix',start=group[0].t,end=round(group.at(-1).t+.01,3),span=end-start;
   const center=med(group,'f'),hz=Math.round(center);
   const trim=Math.min(.11,span*.10);
   let core=group.filter(v=>v.t>=start+trim&&v.t<end-trim&&Math.abs(dist(v.f,center))<=1.15);
   if(core.length<8)core=group;
   const delta=round(med(core,'db')-base,1);
   const valid=core.filter(r=>[r.h12,r.hnr,r.centroid,r.upperDb,r.upperCount].every(Number.isFinite));
   const h=med(valid,'h12'),n=med(valid,'hnr'),power=med(valid,'upperDb'),peaks=med(valid,'upperCount'),confidence=med(core,'conf');
   const width=100*dist(med(core,'f',.85),med(core,'f',.15));
   const ratio=group.length/(100*span),data=valid.length>=core.length*.75;
   // The 2.2 register windows are auxiliary. They must never veto a high
   // note comparison, and their H1-H2 is not a second independent vote.
   const enough=span>=.2199&&core.length>=16&&ratio>=.68&&core.length>=.55*group.length&&width<=155;
   const clear=data&&confidence>=(mix?.72:.66)&&n>=(mix?4.8:5.6)&&delta>=(mix?-8:-13)&&center<980;
   const tonal=data&&h>=21&&power< -24&&peaks<1;
   const flat=data&&width<2&&(n>=40||med(core,'db',.85)-med(core,'db',.15)<.16);
   const frac=fn=>valid.filter(fn).length/Math.max(1,valid.length);
   const uncertainty=frac(v=>v.octaveUncertain===true);
   const own=e=>['trained','template'].includes(e.source);
   const tags=[...new Set(near.filter(e=>!own(e)||!steady.test(e.id)&&!kind.test(e.id)).map(v=>v.id))];
   const supported=near.filter(e=>overlap(e,{start,end})>=.48*span).sort((a,b)=>overlap(b,{start,end})-overlap(a,{start,end})||b.score-a.score);
   const existing=supported.find(e=>steady.test(e.id)&&!own(e));
   const reliable=enough&&clear&&!tonal&&!flat&&uncertainty<.20;
   // Compare three timbre patterns. Strong upper partials with a less
   // prominent H2 need corroborating high-band energy and periodicity.
   const h3=med(valid,'h3Peak'),cluster=med(valid,'clusterDb');
   const full=v=>v.h12<=1&&v.h12>=-32&&v.upperDb>=-15&&v.upperCount>=2&&v.hnr>=3.8;
   const second=v=>v.h12<=-8&&v.h12>=-39&&v.h3Peak>=-26&&v.upperDb>=-19&&v.upperCount>=3&&v.hnr>=4;
   const rich=v=>v.upperCount>=3&&v.upperDb>=-8&&v.h3Peak>=-12&&v.clusterDb>=-18&&v.hnr>=7;
   const recurrent=frac(v=>full(v)||second(v)||rich(v));
   // The harmonic balance of H1 vs H2 describes colour, not soft singing.
   const lightShare=frac(v=>v.upperDb< -9&&v.upperDb>=-21&&v.upperCount>=1&&v.upperCount<4&&v.hnr>5);
   const articulation=h<=-1.5&&h>=-30&&power>=-12&&peaks>=2;
   const anchored=h<=-9&&h>=-36&&power>=-17&&peaks>=3&&h3!==null&&h3>=-24;
   const ring=power>=-6&&peaks>=3&&cluster!==null&&cluster>=-16&&h3!==null&&h3>=-10&&n>=8;
   const lightShape=lightShare>=.58&&power< -9&&power>=-21&&peaks>=1&&peaks<=3;
   const relativeRing=peer?.db>0&&power>=-8&&peaks>=3&&cluster!==null&&cluster>=-18&&h3!==null&&h3>=-12&&n>=8;
   const dense=(articulation||anchored||ring||relativeRing)&&recurrent>=(mix?.61:.54);
   const supportsMix=dense||lightShape||power>=-18&&peaks>=2&&n>=6;
   const headPaint=h>=4&&h<13&&power>=-18&&peaks>=1&&frac(v=>v.h12>=3)>=.65;
   const chestPaint=h<=-4&&power>=-18&&peaks>=2&&frac(v=>v.h12< -2)>=.65;
   let reg=null,dyn=null,result='证据不足',why='',color='暂不细分',strength='强弱待定',method='insufficient';
   if(!enough){
     why=span<.22?'持续时间不足 0.22 秒，无法比较混声强弱。':'段内有间断或滑动，稳定的元音帧不足。';
   }else if(!data){
     if(existing)reg=existing.id;
     why='缺少按阶次测量的谐波。可用原音频重新分析。';
   }else if(uncertainty>=.20){
     why='一部分帧可能把第二谐波跟成了基频，暂不据此判断头混或强弱。';
   }else if(tonal||flat){
     why='信号接近单音或机械恒定音，不能可靠判断演唱声区。';
   }else if(!clear){
     why=center>=980?'频率极高，先排除倍频或哨音。':'跟踪质量、相对电平或周期性不足。先核对主唱是否被伴奏遮盖。';
   }else if(h>=9&&power< -13||peaks<1&&power< -20){
     if(h>=9)reg=delta<=-3?'reg.falsetto':'reg.head';
     method='sparse';
     why='高阶谐波稀少。先对听元音、头声和假声，无法用高音或单一谐波认定弱混。';
   }else if(supportsMix){
     reg=chestPaint?'reg.chest_mix':headPaint?'reg.head_mix':'reg.mix';
     const lighter=lightShape&&(delta<=-2.5||peer?.db<0);
     const stronger=dense&&delta>=-4.5;
     if(stronger&&!lighter){
       dyn='dynamics.strong_mix';
       method=(ring||relativeRing)&&!articulation&&!anchored?'upper':anchored?'dominantH2':'full';
       why=method==='upper'?'高阶谐波与 2.5–3.5 kHz 能量持续突出，周期清晰，电平保持。基频较突出也可以有强声听感。':
         '第二谐波突出，较高阶谐波持续可见，周期清晰，电平保持。支持强混听感，也可能带有 Belting 色彩。';
     }else if(lighter&&!stronger){
       dyn='dynamics.light_mix';method='light';
       why='相对电平较低，高阶谐波偏弱但仍可见，元音保持周期性。弱混线索来自这几项的组合。';
     }else{
       method='mixed';
       why='持续音有周期性和多阶谐波。强弱线索不足或不一致，保留混声候选。';
     }
   }else{
     why='音高已达到筛查范围，但缺少能区分声区和强弱的持续证据。';
   }
   // A personal colour cannot supply missing harmonics or certify strength.
   const prior=reliable&&supported.find(e=>steady.test(e.id)&&own(e)&&
     (!e.id.includes('mix')||reg?.includes('mix')));
   if(prior){
     if(!prior.id.includes('mix')){
       reg=prior.id;dyn=null;why='个人声区范例提示其他声区，请优先对听范例。';
     }else if(prior.id!=='reg.mix'){
       reg=prior.id;why+='音色参考个人标注或模型。';
     }
   }
   const personal=reliable&&reg?.includes('mix')&&supported.find(e=>kind.test(e.id)&&own(e));
   if(personal){
     if(dyn!==personal.id||supported.some(e=>kind.test(e.id)&&own(e)&&e.id!==personal.id)){
       dyn=null;why='本次强弱证据不足或与个人范例冲突，需对听同音高片段。';
     }else{
       dyn=personal.id;why='强弱参考个人范例或训练模型候选。音色另行评估。';
     }
   }
   const isMix=!!reg?.includes('mix');
   if(reg==='reg.head_mix')color='偏头色彩';
   else if(reg==='reg.chest_mix')color='偏胸色彩';
   else if(reg&&!isMix)color=names[reg]+'候选';
   else if(method==='sparse')color='高阶谐波偏少';
   if(dyn)strength=result=dyn==='dynamics.strong_mix'?'强混倾向':'弱混倾向';
   else if(isMix)result='混声倾向 · 强弱待定';
   else if(reg)result='混声依据不足 · '+names[reg]+'候选';
   if(!dyn)strength=isMix?'强弱待定':'证据不足';
   const flag=tags.find(k=>k==='review.shout_like')||tags.find(k=>k.startsWith('review.'))||null;
   const caution=(mix?'伴奏和和声可能影响谐波。':'')+(flag==='review.shout_like'?'另有喊感线索，需单独复听。':'')+(dyn==='dynamics.strong_mix'?'录音无法确认是否硬喊。':'');
   // A register candidate alone is not a reason to change the performance.
   const tip=prior||personal?'回听这个高音的中段。若有个人范例，可对照同一元音的音色。':
     method==='insufficient'?'回听这段高音，确认能否听清完整的元音。证据不足时暂不判断。':
     '回听这个高音的起音、中段和收尾，听听强弱和音色怎样变化。';
   const snap=x=>x==null?null:round(x,1);
   const metrics={h12:snap(h),upperDb:snap(power),upperCount:peaks,h3Peak:snap(h3),clusterDb:snap(cluster),hnr:snap(n),spreadCents:Math.round(width),supportedPct:data?Math.round(100*recurrent):null,lightPct:data?Math.round(100*lightShare):null,coreSeconds:round(core.length*.01),coveragePct:Math.min(100,Math.round(ratio*100)),pitchRepairs:group.filter(z=>z.correctedFrom).length,octaveDown:group.filter(z=>z.pitchCorrection?.startsWith('dominant_H2')).length,octaveUncertainPct:Math.round(100*uncertainty)};
   const evidence='高音中心 '+hz+' Hz，取样 '+metrics.coreSeconds+' 秒，电平较录音中位数 '+(delta>0?'+':'')+delta+' dB。'+
     (center<limit.abs&&Number.isFinite(limit.hz)?'按录音相对音区进入评估，筛查起点约 '+Math.round(limit.hz)+' Hz。':'')+
     (peer?'与相差 '+Math.round(peer.cents)+' 音分的清唱段相比，电平差 '+snap(peer.db)+' dB，高阶谐波比值差 '+snap(peer.power)+' dB。':'')+
     (data?'原始 H1−H2 为 '+metrics.h12+' dB，H3–8 / H1–2 为 '+metrics.upperDb+' dB，估计 HNR '+metrics.hnr+' dB。':'')+
     (data&&!personal?'强声线索覆盖 '+metrics.supportedPct+'% 的取样帧，偏轻线索覆盖 '+metrics.lightPct+'%。两者可同时缺失。':'');
   return {start:round(start,3),end,hz,delta,tagIds:tags,flag,cause:why+caution,tip,mix:{result,strength,color,method,reg,dyn,trigger:center>=limit.abs?'绝对音高':'相对音区',metrics,evidence,personal:!!(prior||personal),colorSource:prior?.id===reg?prior.source:'rule',strengthSource:personal?.source||'rule'}};
 }

 // A cropped sustained vowel cannot define the singer's relative high
 // range or the track-wide level by itself. Pass only these two scalars.
 function profile(valid,entry){
   // Keep uncertain pitches in candidate runs for inspection, but do not
   // let an octave tracking error move the singer's range or level reference.
   const trusted=valid.filter(v=>!v.octaveUncertain);
   return {limit:threshold(trusted,entry),baseDb:med(trusted,'db')};
 }
 function reference(frames,mode,entry=67){
   const {limit,baseDb}=profile(frames.filter(x=>usable(x,mode)),entry);
   return {hz:limit.hz,baseDb};
 }
 function scan(frames,events=[],words=[],mode='dry',opts={}){
  const valid=frames.filter(x=>usable(x,mode));
   if(valid.length<10)return [];
   const entry=Number.isInteger(opts.entryNote)&&opts.entryNote>=55&&opts.entryNote<=84?opts.entryNote:67;
   const {limit,baseDb}=profile(valid,entry),ref=opts.reference;
   if(Number.isFinite(ref?.hz))limit.hz=Math.min(limit.abs,ref.hz);
   const base=Number.isFinite(ref?.baseDb)?ref.baseDb:baseDb??med(valid,'db'),out=[];
   const relevant=events.filter(e=>e.id&&scoped.test(e.id));
   const groups=runs(valid,limit,words).filter(g=>!opts.review||opts.review.referenceRanges.some(r=>
     r.start<g.at(-1).t+.01&&r.end>g[0].t));
   const notes=mode==='dry'&&groups.length>1?groups.map(anchor):[];
   for(const [i,group] of groups.entries()){
     const slice={start:group[0].t,end:group.at(-1).t+.01};
     const near=relevant.filter(e=>overlap(e,slice)>=.055);
     let z=assess(group,base,limit,mode,near,compareNote(notes,i));
     z.text=words.filter(w=>overlap(w,z)>=Math.min(.075,.32*(w.end-w.start))).map(w=>w.text).join('').slice(0,32);
     const {dyn,reg}=z.mix;
     if(dyn&&!z.tagIds.includes(dyn))z.tagIds.unshift(dyn);
     if(reg&&!z.tagIds.includes(reg))z.tagIds.push(reg);
     out.push(z);
   }
   return out;
 }
 function integrate(frames,events,words,mode,opts={}){
  const review=opts.review||reviewScope(frames,mode,opts.sampleCount);
  // detectTech also uses this function for low-level, frame-only probes.
  // Only a caller with an explicit target may suppress the original events.
  if(opts.review||Number.isInteger(opts.sampleCount)){
   if(!review.referenceRanges.length)return {rows:[],events:[]};
   events=events.filter(e=>review.referenceRanges.some(r=>overlap(r,e)>0));
  }
  const rows=scan(frames,events,words,mode,{...opts,review}),extra=[];
   for(const z of rows){
     const m=z.mix;
     if(m.metrics.upperDb===null)continue;
     for(const id of [m.dyn,m.reg].filter(Boolean)){
       if((kind.test(id)?m.strengthSource:m.colorSource)!=='rule')continue;
       extra.push({id,start:z.start,end:z.end,source:'rule',method:'high',score:mode==='mix'?.54:.65,evidence:m.evidence+z.cause,advice:z.tip});
     }
   }
   const retained=[];
   // Keep low-register windows outside a high run. Clip rather than leaking
   // an older short-window classification back into the high-note table.
   for(const e of events){
     const own=e.source==='trained'||e.source==='template';
     if((!own&&!['rule','cue'].includes(e.source))||(!steady.test(e.id)&&!kind.test(e.id))||e.id==='reg.whistle'||e.id==='reg.reinforced_falsetto'){
       retained.push(e);continue;
     }
     let a=e.start;
     for(const z of rows){
       if(z.start>=e.end)break;
       if(z.end<=a||!own&&z.mix.metrics.upperDb===null)continue;
       if(own&&(e.id===z.mix.reg||e.id===z.mix.dyn))continue;
       if(z.start-a>=.12)retained.push({...e,start:a,end:z.start});
       a=Math.max(a,z.end);
     }
     if(a===e.start||e.end-a>=.12)retained.push(a===e.start?e:{...e,start:a});
   }
   const merged=retained.concat(extra).sort((a,b)=>a.start-b.start||b.score-a.score);
   for(const z of rows){
     const other=merged.filter(e=>overlap(z,e)>=.055&&scoped.test(e.id));
     z.tagIds=Array.from(new Set([z.mix.dyn,z.mix.reg,...other.map(e=>e.id)].filter(Boolean)));
   }
   return {rows,events:merged};
 }
 function focus(frames,events,mode,z,start,end,baseDb){
   const a=Math.max(z.start,start),b=Math.min(z.end,end);
   if(a<=z.start+.005&&b>=z.end-.005)return z;
   const group=frames.slice(Math.max(0,Math.ceil(a*100-1e-6)),Math.ceil(b*100-1e-6))
     .filter(x=>x.f>50&&x.f<=1650&&x.db> -70&&x.conf>=(mode==='mix'?.62:.53));
   if(!group.length)return null;
   const near=events.filter(e=>e.method!=='high'&&scoped.test(e.id)&&overlap(e,{start:a,end:b})>=.055);
   const item=assess(group,baseDb,{abs:z.mix.trigger==='绝对音高'?0:Infinity},mode,near);
   return {...item,text:z.text,partial:true,tagIds:[...new Set([item.mix.dyn,item.mix.reg,...item.tagIds].filter(Boolean))]};
 }
 return {scan,integrate,overlap,focus,reference,listenOnly,reviewScope};
})();
function highNotes(frames,events,words=[],mode='dry',opts={}){return VoiceHigh.scan(frames,events,words,mode,opts)}
if(typeof module!=='undefined')module.exports={highNotes,VoiceHigh};
