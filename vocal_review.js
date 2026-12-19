/* Acoustic listening checks. All cutoffs below are engineering heuristics.
 * These features do not measure airflow, laryngeal tension or vocal health.
 * Input: 100 Hz DSP frames in the same time coordinate as events and words.
 */
const VocalReview=(()=>{
 const finite=Number.isFinite;
 const med=(arr,key)=>{
   const vals=(key?arr.map(v=>v[key]):arr).filter(finite).sort((x,y)=>x-y),n=vals.length;
   return n?(vals[(n-1)>>1]+vals[n>>1])*.5:NaN;
 };
 const spread=(arr,key)=>{
   const vals=arr.map(v=>v[key]);
   return Math.max(...vals)-Math.min(...vals);
 };
 const db=n=>n.toFixed(1)+' dB';
 const round=t=>+t.toFixed(3);
 const gesture=/^(pitch\.(vibrato|delayed_vibrato|trill|slide_up|slide_down|portamento|scoop|run|bend|drop|grace)|effect\.|phrasing\.breath|boundary\.|dynamics\.(crescendo|decrescendo|messa))/;
 function scan(frames=[],{mode='dry',events=[],words=[],baseDb,review}={}){
  const mix=mode==='mix',issues=[],checks=[],step=4;
  const N=frames.length;
  const blocked=new Uint8Array(N);
  // Unscoped calls are local evidence probes, not independent selections.
  if(review){
   blocked.fill(1);
   for(const r of review.referenceRanges)blocked.fill(0,Math.round(r.start*100),Math.ceil(r.end*100-1e-7));
  }
  const block=(s,e)=>{
    if(finite(s)&&finite(e)&&e>0&&s<N/100)blocked.fill(1,Math.max(0,Math.floor(s*100)),Math.min(N,Math.ceil(e*100)));
  };
  for(const e of events)if(e&&gesture.test(e.id))block(e.start,e.end);
  for(const w of words)if(w){
   if(w.start>.025)block(w.start-.025,w.start+.025);
   if(w.end<N/100-.025)block(w.end-.025,w.end+.025);
  }
  // Four frame medians reject single-frame glitches, and do not bridge cuts.
  const bins=[];
  let voiced=0;
  for(let i=0;i+step<=N;i+=step){
   const w=frames.slice(i,i+step).filter(Boolean);
   const v=w.filter(z=>finite(z.f)&&z.f>=90&&z.f<=950&&finite(z.db)&&z.db> -62&&
      finite(z.conf)&&z.conf>=(mix?.68:.60)&&finite(z.hnr)&&!z.octaveUncertain&&
      (!finite(z.flat)||z.flat<.16));
   const f=med(v,'f'),hnr=med(v,'hnr'),level=med(w,'db'),t=w[0]?.t??i/100;
   const masked=!!blocked.subarray(i,i+step).some(Boolean);
   const ok=v.length>=3&&hnr>=(mix?3:4)&&med(v,'conf')>=(mix?.72:.65);
   if(ok)voiced++;
   const rough=med(v.slice(1).map((z,j)=>Math.abs(1200*Math.log2(z.f/v[j].f))));
   bins.push({t,ok,rough,masked,c:1200*Math.log2(f/440),db:level,hnr,h:med(v,'h12'),
    upper:med(v,'upperDb'),count:med(v,'upperCount'),cluster:med(v,'clusterDb')});
  }
  const base=finite(baseDb)?baseDb:med(bins.filter(v=>v.ok),'db');
  const comment=mix?'伴奏和压缩也会影响这个读数，优先用清唱核对。':'若音频经过分离或降噪，请对听未处理的同一段。';
  // A true vibrato may modulate level even when the singer intends a steady
  // sustain. Also guard vibrato if only the bare frame sequence was supplied.
  function regular(w,k,amp){
   let prev=0,turns=0;
   for(let i=1;i<w.length;i++){
    const d=w[i][k]-w[i-1][k];
    if(Math.abs(d)<amp)continue;
    const sign=Math.sign(d);
    if(prev&&prev!==sign)turns++;
    prev=sign;
   }
   return turns>=4&&turns>=w.length*.255;
  }
  const within=(w,tolerance)=>w.length&&w.every((x,j)=>!x.masked&&(!j||Math.abs(x.t-w[j-1].t-.04)<.005))
    &&spread(w,'c')<=tolerance;
  const protectedPhrase=w=>regular(w,'c',13)||regular(w,'db',2.1);
  const span=(group,role)=>({start:round(group[0].t),end:round(group.at(-1).t+.04),role});
  let breathWindows=0,pressureWindows=0;
  const dips=[];
  let maskedDips=0,ambiguousDips=0,lastAmbiguous=-Infinity;
  // RMS alone cannot establish clipping. Keep sustained near-full-scale
  // bins out of both comparisons and ask for a lower-level recording.
  const loud=bins.filter(z=>z.db>=-3.1);
  for(const z of loud)z.masked=true;
  // Compare both shoulders of each depression. A fade, one soft ending or
  // one onset cannot qualify. Only very short internal gaps are permitted.
  for(let i=4;i+4<bins.length;i++){
   const b=bins[i],around=bins.slice(i-4,i+5);
   const before=around.slice(0,3),after=around.slice(6,9),shoulders=before.concat(after);
   if(!finite(b.db)||!shoulders.every(z=>z.ok)||around.some(z=>z.masked)||spread(around.filter(z=>z.ok),'c')>88)continue;
   const left=med(before,'db'),right=med(after,'db');
   if(Math.abs(left-right)>4||spread(shoulders,'c')>70||Math.abs(med(before,'c')-med(after,'c'))>42)continue;
   const quiet=Math.min(left,right),drop=quiet-b.db;
   if(drop<4.5||Math.min(around[3].db,around[5].db)>quiet-2.5||
      b.db>Math.min(around[3].db,around[5].db)||quiet<base-9||med(shoulders,'hnr')<(mix?7:8))continue;
   // A very deep notch with continuous F0 or a simultaneous change
   // in the partial balance is also consistent with gain processing,
   // vowel changes or a separation artefact. Compare within this note.
   const altered=b.ok&&Math.abs(b.h-med(shoulders,'h'))>=6&&
     Math.abs(b.upper-med(shoulders,'upper'))>=5;
   if(b.ok&&(drop>=15||altered)){
     if(i-lastAmbiguous>=5)ambiguousDips++;
     lastAmbiguous=i;
     continue;
   }
   if(mix){
    // A drop in accompaniment alone is not cue enough. On smaller changes
    // require joint movement in periodicity AND the tracked pitch.
    const decline=med(shoulders,'hnr')-b.hnr;
    const joint=drop>=4.8&&decline>=4.5&&med(shoulders,'c')-b.c>=22;
    if(!b.ok||!(joint||(drop>=6.5&&decline>=3))){maskedDips++;continue}
   }
   const prev=dips.at(-1);
   if(prev&&i-prev.i<5){if(drop>prev.drop)dips[dips.length-1]={i,drop};continue}
   dips.push({i,drop});
  }
  function sustained(w){
   const clear=w.filter(x=>x.ok);
   if(!w.length||clear.length<w.length*(mix?.95:.78)||w.some((z,i)=>z.masked||(i&&Math.abs(z.t-w[i-1].t-.04)>.005)))return false;
   let gap=0;
   for(const z of w){gap=z.ok?0:gap+1;if(gap>2)return false}
   return spread(clear,'c')<=88&&med(clear,'hnr')>=(mix?6.5:7)&&!protectedPhrase(clear);
  }
  for(let i=0;i+17<=bins.length;i+=2)if(sustained(bins.slice(i,i+17)))breathWindows++;
  let breathEnd=-1;
  for(let n=1;n<dips.length;n++){
   const first=dips[n-1],second=dips[n],dist=second.i-first.i;
   if(dist<8||dist>37||bins[first.i].t<breathEnd)continue;
   const segment=bins.slice(first.i-4,second.i+5);
   if(!sustained(segment))continue;
   const weak=segment.filter(z=>!z.ok).length;
   const pitchSpread=Math.round(spread(segment.filter(z=>z.ok),'c'));
   const start=round(segment[0].t),end=round(segment.at(-1).t+.04);
   breathEnd=end;
   const points=[first,second].map(z=>round(bins[z.i].t+.02));
   const referenceRanges=[first,second].flatMap(({i})=>[
     span(bins.slice(i-4,i-1),'before'),span(bins.slice(i+2,i+5),'after')
   ]);
   issues.push({kind:'breath',points,start,end,referenceRanges,priority:Math.min(88,74+Math.round(Math.min(first.drop,second.drop))),
    title:weak?'长音中声音断续，复听两处变弱的位置':'长音忽强忽弱，中间两次变轻',
    evidence:'对比同一长音中两处变轻前后各 0.12 秒，可跟踪音高的跨度约 '+pitchSpread+' 音分。两次电平回落后均恢复，分别下降 '+db(first.drop)+' 和 '+db(second.drop)+'，相隔 '+(dist*.04).toFixed(2)+' 秒。'+
     (weak?'其中约 '+weak*40+' 毫秒未能稳定跟踪音高。':'')+comment,
    cause:'如果本想唱平，可能是维持长音时强弱控制不均。刻意分句、换元音、麦距变化和自动增益也会造成起伏，无法据此确定气流不足。',
    practice:'回听长音中两处变轻又恢复的地方。若想唱得均匀，固定麦距，同音唱两遍，只让中段和前后一样响。',
    check:'与原录音对听，两遍中这两处的音量起伏都变小，就更平稳。'});
  }
  // Within one note only. Require a sudden change of level, a sustained
  // spectral change, AND transient loss of periodicity. Bright or loud
  // high notes, belt and strong mix alone provide no positive evidence.
  let pressedEnd=-1;
  for(let i=4;i+7<=bins.length;i++){
   const window=bins.slice(i-4,i+7);
   if(!window.every(z=>z.ok&&[z.h,z.upper,z.count].every(finite))||!within(window,109))continue;
   const pre=window.slice(0,4),middle=window.slice(4,7),post=window.slice(7);
   if(Math.abs(med(pre,'c')-med(post,'c'))>43||spread(pre,'c')>50||spread(post,'c')>60)continue;
   const burst=window.slice(4);
   const rough=med(burst,'rough');
   const extended=med(burst,'hnr')<=13.5&&med(pre,'hnr')-med(burst,'hnr')>=7.5&&
     med(burst,'db')-med(pre,'db')>=4&&rough>=9&&rough-med(pre,'rough')>=6&&
     med(burst,'h')<=-3&&med(burst,'upper')>=-12;
   if(!extended&&protectedPhrase(window))continue;
   pressureWindows++;
   const start=round(pre[0].t),end=round(post.at(-1).t+.04);
   if(start<pressedEnd)continue;
   const now=med(middle,'db'),rise=now-med(pre,'db'),noise=med(pre,'hnr')-med(middle,'hnr');
   const shift=med(pre,'h')-med(middle,'h');
   const localPitch=med(middle,'c')-.5*(med(pre,'c')+med(post,'c'));
   const hard=med(middle,'h')<=-3&&med(middle,'upper')>=-12&&med(middle,'count')>=2;
   const spectral=shift>=(mix?6:4)&&med(middle,'upper')-med(pre,'upper')>=2.5;
   const level=rise>=(mix?5.5:4)&&now>=base+2&&spread(pre,'db')<=3.5;
   const unstable=noise>=(mix?5.5:4.5)&&med(middle,'hnr')<=(mix?12.5:15)&&
     (extended||med(post,'hnr')-med(middle,'hnr')>=2.5);
   if(!(hard&&spectral&&level&&unstable))continue;
   if(mix&&((Math.abs(localPitch)<28&&!extended)||med(middle,'cluster')< -22||!finite(med(middle,'cluster'))))continue;
   pressedEnd=end;
   const points=[round(middle[0].t+(extended?.14:.06))];
   const referenceRanges=[span(pre,'before'),span(post,'after')];
   issues.push({kind:'pressed',points,start,end,referenceRanges,priority:Math.min(93,78+Math.round(rise+noise/2)),
    title:'同音突然加重，复听声音是否变硬',
    evidence:'前后对照段的中位音高相差约 '+Math.round(Math.abs(med(pre,'c')-med(post,'c')))+' 音分。与前 0.16 秒相比，随后 0.12 秒电平上升 '+db(rise)+'，H1−H2 降低 '+db(shift)+'，估计谐噪比降低 '+db(noise)+(extended?'。随后的强声段相邻帧音高变动中位数约 '+Math.round(rough)+' 音分。':' 后回升。')+comment,
    cause:'同一音里突然加重，同时声音短暂变粗。可能是重音用力过急，也可能是换元音、刻意做粗或录音处理。录音无法确认喉部是否挤压。',
    practice:'回听同一个音里突然加重的那一拍。若想唱得平顺，固定麦距，用原元音唱两遍，只把那一拍唱轻一点。若有不适就停下。',
    check:'与原录音对听，两遍在同一拍突然变硬的感觉都减轻，就更平顺。'});
  }
  issues.sort((a,b)=>b.priority-a.priority||a.start-b.start);
  for(const [kind,label,total,minTime] of [['breath','气息稳定性',breathWindows,.68],['pressed','挤卡感',pressureWindows,.44]]){
   const flagged=issues.filter(x=>x.kind===kind).length;
   const ambiguous=kind==='breath'&&ambiguousDips>=2;
   const masked=ambiguous||kind==='breath'&&maskedDips>=2;
   const state=flagged?'flag':total&&!masked?'clear':'unknown';
   let reason;
   if(review?.reason)reason=review.reason;
   else if(flagged)reason=flagged+' 处需要复听。'+(kind==='breath'?'长音中多次变轻后恢复。':'同音内加重时，谱形变化与周期性下降同时出现。');
   else if(ambiguous)reason='两处回落较深或伴随明显音色变化，不宜归为气息问题。请对听原轨并核对换元音、增益或分离残留。';
   else if(masked)reason='混音中可见电平回落，但主唱的音高和周期性证据不足。请用清唱或分离人声核对。';
   else if(!total){
    if(loud.length>=2)reason='多帧电平接近满幅，缺少可比片段。请先排除失真或降低录音增益重试。';
    else if(N<minTime*100)reason='选段较短，至少保留 '+minTime.toFixed(2)+' 秒同一元音。';
    else if(voiced*.04<minTime*.7)reason='可稳定跟踪的声音太少。'+(mix?'建议改用清唱或分离后的人声。':'请保留清楚的持续元音。');
    else reason=kind==='breath'?'缺少足够长、可排除滑音或颤音干扰的持续音。':'同音对照片段或可靠的谐波数据不足。';
   }else reason=(kind==='breath'?'可比较的长音内未见反复变轻又恢复。':'未见同音突增、音色变化与周期性下降同时出现。')+(mix?'混音可能掩盖细节。':'');
   if(total>0)reason+=' 可比较的时间窗共 '+total+' 个，允许重叠。';
   checks.push({kind,label,state,reason,windows:total,minimumSeconds:minTime});
  }
  return {issues,checks};
 }
 return {scan};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=VocalReview;
