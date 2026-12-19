/**
 * Prioritised listening notes. All thresholds here are deliberately conservative
 * engineering choices for practice feedback, not clinical norms, labelling
 * probabilities or biomechanical measurements. Never infer a note target from
 * an equal-tempered rounding of the observed pitch.
 */
function buildCoach({frames=[],events=[],words=[],mode='dry',against=[],highs=[],duration=0,diagnostics=null,origin=0}={}){
  const mix=mode==='mix', num=Number.isFinite, abs=Math.abs, round=Math.round;
  const q=(a,p=.5)=>{
    if(!a.length)return null;
    const b=a.slice().sort((u,v)=>u-v),i=(b.length-1)*p,l=Math.floor(i);
    return b[l]+(b[Math.ceil(i)]-b[l])*(i-l);
  };
  const val=(a,k,p=.5)=>q(a.map(z=>z[k]).filter(num),p);
  const fmt=x=>(abs(x)<.05?'0.0':x.toFixed(1));
  const change=x=>abs(x)<.05?'相近':(x>0?'高 ':'低 ')+fmt(abs(x))+' dB';
  const overlap=(a,b)=>Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start));
  const len=a=>a.end-a.start;
  const low=(a,t,key='t')=>{
    let i=0,j=a.length;
    while(i<j){const k=(i+j)>>1;if(a[k][key]<t)i=k+1;else j=k}
    return i;
  };
  const clean=a=>a.filter(z=>z&&num(z.start)&&num(z.end)&&z.end>z.start&&z.end>0&&z.start<dur)
    .slice().sort((u,v)=>u.start-v.start);
  const step=q(frames.slice(1,65).map((v,i)=>v?.t-frames[i]?.t).filter(d=>d>=.004&&d<=.04))||.01;
  const dur=num(duration)&&duration>0?duration:((frames.at(-1)?.t||0)+step);
  const good=frames.filter(v=>v&&num(v.t)&&v.t>=0&&v.t<dur&&num(v.f)&&v.f>0&&num(v.db)&&v.db> -64&&
      num(v.conf)&&v.conf>=(mix?.66:.56)).map(v=>({...v,c:1200*Math.log2(v.f/440)}));
  const cut=(s,e)=>good.slice(low(good,s-.00001),low(good,e-.00001));
  const reliable=(a,t,min=.115,cov=.55)=>a.length*step>=Math.max(min,cov*t)-.0001&&val(a,'conf')>=(mix?.76:.63);
  const nothing={summary:'可稳定追踪的声音太少，暂不判断。请保留完整乐句，优先使用清晰的独唱干声。',issues:[],drills:[]};
  if(good.length*step<.45||!num(dur)||dur<.45)return nothing;
  const lyrics=clean(words), notes=clean(against), hi=clean(highs), ev=clean(events);
  const base=val(good,'db'),midC=val(good,'c'),topC=val(good,'c',.8);
  const pitched=v=>v.c>=Math.max(midC+135,topC-25);
  const mixed=mix?'伴奏与自动增益可能影响结果。':'';
  const usableTag=t=>typeof t==='string'?t.replace(/[\x00-\x1f<>]/g,'').trim().slice(0,10):'';
  const quote=t=>usableTag(t)?'“'+usableTag(t)+'”':'';
  function findWord(z){
    const i=low(lyrics,z.start,'start');
    let item=null, best=0;
    for(let j=Math.max(0,i-1);j<lyrics.length&&lyrics[j].start<z.end;j++){
      const u=lyrics[j],a=overlap(u,z);
      if(a>best&&a>=Math.min(.07,.45*len(z))){best=a;item=u}
    }
    return item;
  }
  // Active ranges sorted by start time. Intersect only the relevant event families.
  const families=new Map();
  for(const v of ev){if(!families.has(v.id))families.set(v.id,[]);families.get(v.id).push(v)}
  const list=k=>families.get(k)||[];
  const has=(z,keys,minimum=.055)=>keys.some(k=>list(k).some(v=>overlap(v,z)>=minimum));
  const gliss=['pitch.slide_down','pitch.slide_up','pitch.scoop','pitch.run','pitch.trill','pitch.portamento','pitch.bend'];
  const candidates=[];
  function add(type,priority,z,title,evidence,cause,advice,check,drillLabel){
    const start=Math.max(0,+z.start.toFixed(3)),end=Math.min(dur,+z.end.toFixed(3));
    if(end-start<.08||![start,end,priority].every(num))return;
    // Adjacent detections may already be merged. Keep their envelope,
    // never invent a split between the winning pair of windows.
    const referenceRanges=z.referenceRanges||
      (type==='transition'||type==='accent'?[{start,end,role:'event'}]:[]);
    // Rank by the score interval, but include an early attack when listening.
    // Otherwise the card would start after the sound it asks the user to hear.
    const early=(type==='timing'||type==='sync')&&z.ms<0;
    const focus={start:early?Math.max(0,round(start*1000+z.ms)/1000):start,end};
    candidates.push({type,priority,drillLabel,start,end,
      item:{kind:type,priority:round(priority),...focus,title,evidence,cause,advice,check,
        focus,analysisRange:{start:0,end:dur},referenceRanges}});
  }
  for(const v of diagnostics?.issues||[]){
    add(v.kind,v.priority,v,v.title,v.evidence,v.cause,v.practice,v.check);
  }
  // Reference notes. Detect systematic alignment problems before assigning blame
  // to individual notes. A user's unobservable onsets stay null throughout.
  const matches=[];
  for(const n of notes){
    if(n.start<0||len(n)<.18||n.end>dur+.025||(!num(n.cents)&&!num(n.ms)))continue;
    const a=cut(n.start+.17*len(n),n.end-.14*len(n));
    if(!reliable(a,.69*len(n),.10,.52))continue;
    const center=val(a,'c'),mad=q(a.map(v=>abs(v.c-center)));
    if(mad>(mix?36:43))continue;
    matches.push(n);
  }
  function offsetInfo(key,minErr,tolerance){
    const subset=matches.filter(n=>num(n[key])),dif=subset.map(n=>n[key]);
    const center=q(dif);
    if(dif.length<4||abs(center)<minErr)return null;
    const cluster=subset.filter(n=>abs(n[key]-center)<=tolerance&&n[key]*center>0);
    return cluster.length>=.75*subset.length?{center:round(center),cluster,n:subset.length}:null;
  }
  const tune=offsetInfo('cents',80,35),sync=offsetInfo('ms',70,38);
  if(sync){
    const d=sync.center;
    add('sync',125,sync.cluster[0],'先校准参考谱时间',
      sync.n+' 个可比较的起音中，'+sync.cluster.length+' 个向同一方向集中。起音偏差中位数为'+(d>0?'晚 ':'早 ')+abs(d)+' ms。',
      '整段同时错开，可能来自录音延迟、前奏长度或谱面的起点。',
      '回听第一个清晰字头，试将参考谱'+(d>0?'后移 ':'前移 ')+abs(d)+' ms，按原速播放一遍。',
      '核对开头、中段和结尾的字头。三处起音偏差都变小，才保留这次调整。');
  }
  if(tune){
    const d=tune.center;
    add('tune',122,tune.cluster[0],'先检查参考谱调性',
      tune.n+' 个可比较的音中，'+tune.cluster.length+' 个偏差接近。音高偏差中位数比参考谱'+(d>0?'高 ':'低 ')+abs(d)+' 音分。',
      '多数音在同一方向偏移，可能使用了不同调的伴奏、不同八度，或谱面没有对齐。',
      '回听首个稳定音。若确认伴奏已移调，试将参考谱'+(d>0?'上移 ':'下移 ')+abs(round(d/100))+' 个半音，再播放一遍。',
      '核对开头、中段和结尾的长音。三处音高偏差都变小，才保留这次调整。');
  }
  for(const n of matches){
    const tag=quote(n.text||findWord(n)?.text);
    if(!tune&&!sync&&num(n.cents)&&abs(n.cents)>=(mix?58:43)&&abs(n.cents)<180&&!has(n,gliss,len(n)*.25)){
      const up=n.cents>0;
      add('pitch',76+Math.min(17,abs(n.cents)/8),n,tag+'中心音偏'+(up?'高':'低'),
        '音符中间的稳定部分比参考谱'+(up?'高 ':'低 ')+abs(round(n.cents))+' 音分。'+mixed,
        '落音后仍偏离目标音。先检查参考音和字界是否对齐，再听是否从上一音滑入过多。',
        '回听这个音的中段。按原速唱两遍，只把这个音唱'+(up?'低':'高')+'一点。',
        '两遍的中心音与参考音相差都小于 '+abs(round(n.cents))+' 音分，就比原录音更接近目标。');
    }
    if(!sync&&!tune&&num(n.ms)&&abs(n.ms)>=(mix?110:85)&&abs(n.ms)<=.48*len(n)*1000){
      const late=n.ms>0;
      add('timing',69+Math.min(13,abs(n.ms)/16),n,tag+(late?'起音偏晚':'起音偏早'),
        '可追踪到的起音比参考音'+(late?'晚 ':'早 ')+abs(round(n.ms))+' ms。'+mixed,
        '辅音长短、换气或有意的切分都会移动可听到的起音。',
        '回听这个字的开头。若要对齐参考谱，按原速唱两遍，只把起音'+(late?'提前':'推迟')+'一点。',
        '两遍的起音偏差绝对值都小于 '+abs(round(n.ms))+' ms，就比原录音更接近参考拍点。');
    }
  }
  // Compare similar pitches only across other passages. Represent each 200 ms
  // window once and insist on more than one distinct observation period.
  const bins=[];
  for(let i=0;i<dur;i+=.20){
    const a=cut(i,i+.20);
    if(reliable(a,.2,.14)&&val(a,'c',.85)-val(a,'c',.15)<95){
      bins.push({t:i+.10,c:val(a,'c'),db:val(a,'db')});
    }
  }
  function peer(z,c){
    const refs=bins.filter(b=>(b.t<z.start-.45||b.t>z.end+.45)&&abs(b.c-c)<=100);
    if(refs.length<3||refs.at(-1).t-refs[0].t<1.2)return null;
    return {db:val(refs,'db'),n:refs.length};
  }
  function neighbours(w,db){
    if(!w)return [];
    const idx=lyrics.indexOf(w),out=[];
    for(let s of [-1,1]){
      const b=lyrics[idx+s];
      if(!b||(s<0?w.start-b.end:b.start-w.end)>.33||len(b)>2.2)continue;
      const a=cut(b.start,b.end);
      if(!reliable(a,len(b),.105,.43))continue;
      out.push({side:s,delta:db-val(a,'db'),text:quote(b.text)});
    }
    return out;
  }
  // Inspect the core of a sustain. A wide excursion alone is not a drift.
  // Require coherent movement across five bins and discard large melodic steps.
  function contour(z){
    const t=len(z);
    if(t<.49||t>5||has(z,[...gliss,'pitch.vibrato','pitch.delayed_vibrato','pitch.drop'],.08))return null;
    const bins=[];
    for(let i=0;i<5;i++){
      const span=.84*t/5,a=cut(z.start+t*.08+span*i,z.start+t*.08+span*(i+1));
      if(!reliable(a,span,.055,.60))return null;
      bins.push(val(a,'c'));
    }
    const d=bins.at(-1)-bins[0],steps=bins.slice(1).map((v,i)=>(v-bins[i])*Math.sign(d));
    if(abs(d)>119||abs(d)<(mix?51:40)||Math.min(...steps)<-10||Math.max(...steps)>.57*abs(d))return null;
    return round(d);
  }
  const driftHints=[...list('review.drift'),...list('dynamics.sustain'),...hi];
  for(const z of driftHints){
    const delta=contour(z);
    if(delta===null)continue;
    const w=findWord(z),a=cut(z.start,z.end),upper=pitched({c:val(a,'c')});
    add('drift',(upper?89:74)+abs(delta)/15,z,quote(w?.text)+(upper?'高音':'长音')+(delta>0?'逐渐上飘':'逐渐下坠'),
      '两端各去掉 8%，中间分五段比较，首尾音高中心相差 '+abs(delta)+' 音分。'+mixed,
      '中心音在持续改变，先核对这里是否有意滑动。没有指定目标音时只能判断变化方向。',
      '回听这个长音的开头和末尾。若想唱直声，同一元音唱两遍，只让音高保持在起始音上。',
      '两遍的首尾音高差都小于 '+abs(delta)+' 音分，说明长音比原来更平稳。');
  }
  for(const z of list('pitch.drop')){
    if(len(z)<.10||len(z)>.45||has(z,['pitch.run','pitch.trill','pitch.bend']))continue;
    const core=cut(z.start-.22,z.start),tail=cut(z.end-Math.min(.075,len(z)*.5),z.end);
    if(!reliable(core,.22,.155)||!reliable(tail,Math.min(.075,len(z)*.5),.04))continue;
    if(val(core,'c',.85)-val(core,'c',.15)>78||!pitched({c:val(core,'c')}))continue;
    const drop=round(val(core,'c')-val(tail,'c'));
    if(drop<70||drop>360)continue;
    const w=findWord(z);
    add('drift',72,{start:Math.max(0,z.start-.22),end:z.end},quote(w?.text)+'高音尾部明显下滑',
      '前段约 '+round(val(core,'f'))+' Hz，尾部降低约 '+drop+' 音分。'+mixed,
      '音高在收尾时下滑。可能是设计的尾滑，需核对旋律和表达。',
      '回听尾音开始下滑的地方。若想平收，按原速唱两遍，只把收尾改成在原音上直接停住。',
      '看音高线末尾。两遍的下滑幅度都比这次（'+drop+' 音分）减小，就更接近平收。','尾音平收');
  }
  const registers=new Map([
    ['reg.mix','混声'],['reg.chest_mix','偏胸混声'],['reg.head_mix','偏头混声'],['reg.chest','胸声'],
    ['reg.head','头声'],['reg.reinforced_falsetto','强化假声'],['reg.falsetto','假声']
  ]);
  function coTags(z,belt){
    // Require one contiguous candidate covering at least half the cue.
    // In particular, do not assign a register from a neighbouring syllable.
    const tags=[];
    for(const [key,label] of registers)if(has(z,[key],len(z)*.50))tags.push(label);
    const out=tags.length===1?[tags[0]]:[];
    if(has(z,['dynamics.strong_mix'],len(z)*.50))out.unshift('强混倾向');
    else if(has(z,['dynamics.light_mix'],len(z)*.50))out.unshift('弱混倾向');
    if(belt)out.push('Belting');
    if(has(z,['tone.twang'],len(z)*.42))out.push('Twang');
    if(has(z,['tone.pharyngeal'],len(z)*.50))out.push('咽音色彩待核对');
    return (out.length?'同段听感候选包括'+out.join('、')+'。':'')+
      (tags.length!==1?'声区线索不足或冲突。':'');
  }
  const shouts=list('review.shout_like');
  let controlled=0;
  for(const z of [...shouts,...list('style.belt')]){
    const a=cut(z.start,z.end);
    if(!reliable(a,len(z),.15,.62))continue;
    const shout=z.id==='review.shout_like';
    if(!shout&&has(z,['review.shout_like']))continue;
    const w=findWord(z),r=w&&len(w)<2.3?w:z;
    const center=val(a,'c'),db=val(a,'db'),hz=round(val(a,'f'));
    const p=peer(r,center),d=p?db-p.db:null,sides=neighbours(w,db);
    if(!w){
      for(const sign of [-1,1]){
        const t=sign<0?z.start-.20:z.end;
        const a=cut(t,t+.20);
        if(reliable(a,.2,.14,.65)&&val(a,'db')>=base-8){
          sides.push({side:sign,delta:db-val(a,'db'),text:''});
        }
      }
    }
    const both=sides.length===2&&sides.every(s=>s.delta>=4.5);
    const previous=sides.find(s=>s.side<0),burst=(d!==null&&d>=4.5)||both||previous?.delta>=5.5;
    const middle=cut(z.start+len(z)*.25,z.end-len(z)*.13);
    const stable=len(z)>=.42&&reliable(middle,len(z)*.62,.22,.7)&&
          val(middle,'c',.85)-val(middle,'c',.15)<=55;
    const slide=contour(z);
    const belt=has(z,['style.belt','style.mix_belt','style.chesty_belt','style.twangy_belt'],len(z)*.42);
    if(!shout&&!burst&&!slide){if(stable)controlled++;continue}
    if(!shout&&!slide&&stable){controlled++;continue}
    if(!shout&&!slide&&(d===null||d<5||!both))continue;
    const who=quote(w?.text);
    const parts=['约 '+hz+' Hz，录音电平比有效帧中位数'+change(db-base)+'。'];
    if(p)parts.push('比其他相差不超过一个半音的 '+p.n+' 个短窗的电平中位数'+change(d)+'。');
    for(const s of sides)parts.push('比'+(s.side<0?'前':'后')+(w?'字'+s.text:' 0.2 秒')+change(s.delta)+'。');
    parts.push(coTags(z,belt));
    if(slide)parts.push('段内中心音'+(slide>0?'上飘':'下移')+'约 '+abs(slide)+' 音分。');
    else if(stable)parts.push('保持段中间七成音高样本的跨度约 '+round(val(middle,'c',.85)-val(middle,'c',.15))+' 音分。');
    const risk=!!slide&&burst;
    const title=who+(risk?'强音突出，音高也在移动':burst?'高音明显加重':stable?'强声有喊感，保持段较稳':shout?'高音有喊感，需对听':'强声处中心音在移动');
    let cause=risk?'音量突出，同时中心音在变。可能在用音量补偿控制，先排除有意滑音。':
      stable?(w?'这个字':'这一段')+'较响，保持段的中心音较稳。亮度和响度本身不能证实硬喊。':
      burst?'可能把重音放在了这个字，也可能借增加音量完成跳进。需用同调轻唱版判断。':
      '能听到强声线索。短片段难以区分有意的强声和靠音量顶上去，先听尾音和下一字。';
    if(!shout&&slide&&!risk)cause='强声和音高变化重叠，先排除旋律滑动，再比较收轻后的中心音。';
    const prompt=(w?who:'这个高音');
    add('power',risk?109:burst?102:stable?90:83,z,title,parts.join('')+mixed,cause,
      '回听强声和后一个字。若想比较强弱，固定麦距，按原调唱两遍，只把'+prompt+'唱轻一点。',
      '两遍都能保持原来的音高并顺接下一字，说明唱轻后仍能唱稳。原有的强声也可以保留。');
  }
  for(const z of ev){
    const k=z.id;
    if((k==='review.tone_change'||k==='review.accent_change')&&diagnostics?.issues.some(v=>v.kind==='pressed'&&overlap(v,z)>.06))continue;
    if(!['review.tone_change','reg.flip','review.accent_change','tone.breathy'].includes(k))continue;
    const a=cut(z.start,z.end);
    if(!reliable(a,len(z),.115,k==='review.accent_change'?.40:.59))continue;
    const w=findWord(z),name=quote(w?.text);
    const evidence=String(z.evidence||'').trim();
    if(k==='tone.breathy'){
      if(mix||a.length*step<.22)continue;
      const h=val(a,'hnr');
      if(h===null||h>=8)continue;
      add('air',53,z,name+'气声较明显',
        '估计谐噪比中位数 '+fmt(h)+' dB，气声候选持续 '+len(z).toFixed(2)+' 秒。',
        '气流样噪声可能是有意的气声，也可能来自录音底噪。仅凭录音无法判断声带闭合程度。',
        '回听这段元音的中间。若想减少气声，固定麦距，同音唱两遍，只把中段唱得更清晰。',
        '和原录音对听，两遍中段的气流声都变小才算有改善。');
    }else if(k==='review.accent_change'){
      if(!evidence)continue;
      const marked=lyrics.filter(x=>overlap(x,z)>=.06).slice(0,3).map(x=>x.text).join('');
      add('accent',71,z,quote(marked)+'电平突然上升',evidence,
        '相邻两段的电平差明显。先核实歌词重音，再排除鼓点、爆破音和麦克风距离变化。',
        '回听突然变响的字。若这里不打算加重，固定麦距，按原速唱两遍，只把这个字唱轻一点。',
        '两遍里这个字与前一字的音量差都比原来小，就更接近平顺的效果。');
    }else{
      if(!evidence)continue;
      const flip=k==='reg.flip';
      add('transition',flip?84:73,z,name+(flip?'音高与音色同时跳变':'音色突然变亮或变暗'),evidence,
        flip?'可能是声区切换，也可能是旋律跳进或元音变化。一次跳变不能确定生理换声点。':
         '音色变化集中在短时间内。先排查换元音、和声和伴奏变化。',
        '回听音色跳变的前后两个音。按原旋律唱两遍，只把两个字换成同一个元音。',
        '两遍的跳变都比唱原词时小，说明用同一元音更容易连贯。');
    }
  }
  // Rank concrete issues, limit repetition and avoid double-counting a single
  // surge as several separate faults. Keep independent pitch/timing evidence.
  const chosen=[];
  const count={};
  for(const c of candidates.sort((a,b)=>b.priority-a.priority||a.start-b.start)){
    if(chosen.length>=8)break;
    if((count[c.type]||0)>=(c.type==='power'?3:2))continue;
    const conflict=chosen.some(p=>{
      const both=[c.type,p.type],d=overlap(p,c);
      if(c.type===p.type)return d>0||abs(p.start-c.start)<.32;
      if(both.includes('pressed')&&both.includes('power')&&d>=.10)return true;
      return both.includes('power')&&(both.includes('drift')||both.includes('accent'))&&d>=.10;
    });
    if(conflict)continue;
    chosen.push(c);count[c.type]=(count[c.type]||0)+1;
  }
  // Match the absolute time range on the corresponding playback card.
  const stamp=t=>{
    const cs=round((origin+t)*100);
    return String(Math.floor(cs/6000)).padStart(2,'0')+':'+((cs%6000)/100).toFixed(2).padStart(5,'0');
  };
  const drills=[],issues=chosen.map(c=>c.item),seen=new Set();
  for(const c of chosen){
    if(seen.has(c.type)||drills.length>=3)continue;
    seen.add(c.type);
    const z=c.item,at=stamp(z.start)+' – '+stamp(z.end);
    const label=c.drillLabel||{breath:'让长音更连贯',pressed:'同音加重处对听',sync:'校准伴奏与谱面',tune:'核对伴奏调性',pitch:'练准落音',timing:'对齐字头',power:'同音强弱对听',
      drift:'保持中心音',transition:'连贯换音',air:'气声与清晰声对照',accent:'调整重音'}[c.type];
    drills.push({title:label+' · '+at,text:z.advice+' '+z.check});
  }
  const summary=(issues.length?'优先复听'+issues[0].title+'。'+(issues.length>1?'共列出 '+issues.length+' 处，按优先级排列。':''):
    controlled?'检测到保持段较稳的强声，未发现足够证据将它列作硬喊。':'这次没有足够证据标出明确的复听问题。')+
    (!notes.length?'未导入参考谱，只描述录音中的变化。':!matches.length?'参考谱与可追踪的稳定音重合不足，先检查对齐。':'')+
    (mix?'当前为混音，需用清唱核对。':'');
  return {summary,issues,drills};
}

/** Only a measurement of the actual analysed PCM can clear the clipping gate. */
function evidenceClipped(samples){
  if(!samples?.length)return null;
  let count=0;
  for(const x of samples){
    if(!Number.isFinite(x))return null;
    if(Math.abs(x)>.998)count++;
  }
  return count/samples.length>.001;
}

/**
 * Independent practice criteria for the timeline and report. Supply absolute
 * seconds after selection transport. No register, alarm or coach rating enters
 * either measurement. The cutoffs are engineering choices, not accuracy claims.
 */
function evidenceStatus({frames=[],events=[],against=[],mode,start,end,clipped,interference=false}={}){
  const finite=Number.isFinite,abs=Math.abs,round=Math.round;
  if(!finite(start)||!finite(end)||start<0||start>=end)return [];
  const target={start,end};
  const limits={pitch:43,stability:41};
  const specs={
    pitch:{label:'目标音准',criterion:'中心音与参考音的偏差绝对值小于 '+limits.pitch+' 音分'},
    stability:{label:'长音稳定性',criterion:'保持段中间 80% 的音高分布宽度小于 '+limits.stability+' 音分'}
  };
  function row(kind,z,reason,value=null){
    const applicable=value!==null;
    const pass=applicable&&abs(value)<limits[kind];
    return {kind,...specs[kind],state:!applicable?'unknown':pass?'pass':'review',applicable,
      source:applicable?(kind==='pitch'?'score':'self'):null,start:z.start,end:z.end,value,unit:'音分',reason};
  }
  const blocked=round(end*16000)-round(start*16000)<16000?'独立片段不足一秒，仅供回听。':
    clipped===true?'检测到削波迹象。':clipped!==false?'缺少该段原始采样的削波检查。':
    mode!=='dry'||interference?'录音模式不明确或可能有伴奏、干扰，请用清晰的独唱核对。':'';
  if(blocked)return Object.keys(specs).map(k=>row(k,target,blocked));

  // Never bridge silence, a missing frame or uncertain pitch. A complete
  // comparison needs at least one second of continuous evidence around it.
  const good=[];
  let run,track;
  for(const v of frames){
    if(!v||!finite(v.t)||v.t<start||v.t>=end||!finite(v.f)||v.f<90||v.f>950||
        !finite(v.conf)||v.conf<.65||!finite(v.db)||v.db<=-62||!finite(v.hnr)||v.hnr<7||
        v.octaveUncertain||v.flat!=null&&(!finite(v.flat)||v.flat>=.16))continue;
    const c=1200*Math.log2(v.f/440),last=good.at(-1);
    if(!last||abs(v.t-last.t-.01)>.00001)run={start:v.t};
    run.end=Math.min(end,v.t+.01);
    // A smooth glide can yield two short sustain events at its extremities.
    // Retain its full excursion until a distinct pitch step or break.
    if(!last||last.run!==run||abs(last.c-c)>65)track={lo:c,hi:c};
    track.lo=Math.min(track.lo,c);track.hi=Math.max(track.hi,c);
    good.push({t:v.t,c,run,track});
  }
  const lower=t=>{
    let a=0,b=good.length;
    while(a<b){const m=(a+b)>>1;if(good[m].t<t-1e-6)a=m+1;else b=m}
    return a;
  };
  const gestures=events.filter(v=>/^pitch\.(slide_up|slide_down|scoop|drop|portamento|grace|run|bend|vibrato|delayed_vibrato|trill)$/.test(v.id));
  function measure(z,left,right){
    const a=lower(left),b=lower(right);
    if(a>=b)return null;
    const first=good[a],last=good[b-1],r=first.run;
    if(last.run!==r||round(r.end*16000)-round(r.start*16000)<16000||
        left<r.start-1e-6||right>r.end+1e-6||gestures.some(g=>g.start<z.end&&g.end>z.start))return null;
    const values=good.slice(a,b).map(v=>v.c).sort((x,y)=>x-y);
    const q=p=>{
      const i=(values.length-1)*p,k=Math.floor(i);
      return values[k]+(values[Math.ceil(i)]-values[k])*(i-k);
    };
    return {center:q(.5),width:q(.9)-q(.1),single:first.track===last.track&&first.track.hi-first.track.lo<=119};
  }
  const inside=z=>z&&finite(z.start)&&finite(z.end)&&z.start>=start&&z.end<=end&&z.end>z.start;
  const notes=against.filter(inside);
  const measurable=notes.filter(z=>finite(z.ms)&&finite(z.cents));
  function shifted(key,limit){
    if(measurable.length<4)return false;
    const a=measurable.map(n=>n[key]).sort((x,y)=>x-y),mid=Math.floor(a.length/2);
    return abs((a[mid]+a[Math.floor((a.length-1)/2)])/2)>=limit;
  }
  const suspect=shifted('ms',70)||shifted('cents',80);
  // compareScore may count the first frame as an attack. On a cropped
  // recording that could just be the middle of a vowel. Require a preceding
  // frame and a visible attack, pitch step or level rise in the same PCM.
  function heardOnset(n){
    const t=n.start+n.ms/1000,i=round((t-start)*100);
    const v=frames[i],prev=frames[i-1];
    if(!prev||!v||abs(v.t-t)>.00051||abs(v.t-prev.t-.01)>.00001||!(v.f>0))return false;
    return prev.f===0||v.db-prev.db>6||abs(1200*Math.log2(v.f/prev.f))>34;
  }
  const rows=[];
  if(!notes.length)rows.push(row('pitch',target,'缺少完整的参考谱音符。'));
  for(const n of notes){
    const len=n.end-n.start;
    if(suspect||len<.18||!finite(n.ms)||abs(n.ms)>=70||!heardOnset(n)||
       !finite(n.midi)||n.midi<0||n.midi>127||!finite(n.cents)||abs(n.cents)>=180){
      rows.push(row('pitch',n,'参考谱的时间、调性或稳定音证据不足，请先核对对齐。'));
      continue;
    }
    // Same central interval as compareScore. Refuse stale comparison values.
    const m=measure(n,n.start+len*.17,n.end-len*.14);
    const cents=m?round(m.center-100*(n.midi-69)):null;
    if(!m||!m.single||cents!==n.cents){
      rows.push(row('pitch',n,'缺少与参考谱一致的连续稳定音，或该音含滑音、颤音。'));
      continue;
    }
    rows.push(row('pitch',n,'参考音 MIDI '+n.midi+'，起音偏差 '+n.ms+' ms，中心音偏差 '+cents+' 音分。',cents||0));
  }
  const holds=events.filter(z=>z.id==='dynamics.sustain'&&inside(z));
  if(!holds.length)rows.push(row('stability',target,'缺少可独立比较的长音。'));
  for(const z of holds){
    // As in contour(), omit the attack and release when judging a sustain.
    const duration=z.end-z.start,trim=duration*.08;
    const m=duration>=.78-1e-6&&measure(z,z.start+trim,z.end-trim);
    if(!m||!m.single){
      rows.push(row('stability',z,'长音证据不足，或有滑音、颤音、旋律变化。'));
      continue;
    }
    // Match the central 80% spread used for pitch.straight in phrases.js.
    const width=round(m.width*10)/10;
    rows.push(row('stability',z,'去掉首尾各 8%，以保持段为参照。音高第 90 与第 10 百分位相差 '+width+' 音分。',width));
  }
  return rows;
}
if(typeof module!=='undefined'&&module.exports)module.exports={buildCoach,evidenceStatus,evidenceClipped};
