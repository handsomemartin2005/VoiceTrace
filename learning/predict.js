// Shared training / inference feature definitions. No code is executed from a model.
const VoiceLabSupervised = (() => {
  'use strict';
  const WIDTH=0.80, HOP=0.20, MIN=0.35, SCHEMA='vl-acoustic-1';
  const IDS='reg.chest reg.head reg.falsetto reg.reinforced_falsetto reg.mix reg.chest_mix reg.head_mix reg.whistle reg.smooth_transition reg.flip style.belt style.chesty_belt style.twangy_belt style.mix_belt style.speech_like style.cry style.sob tone.twang tone.pharyngeal tone.nasal tone.breathy tone.clear tone.pressed tone.fry tone.covered tone.vowel_modify boundary.airy_onset boundary.smooth_onset boundary.hard_onset boundary.fry_onset boundary.airy_release boundary.cutoff pitch.straight pitch.vibrato pitch.delayed_vibrato pitch.slide_up pitch.slide_down pitch.scoop pitch.bend pitch.drop pitch.portamento pitch.melisma pitch.run pitch.trill pitch.grace dynamics.crescendo dynamics.decrescendo dynamics.messa dynamics.accent dynamics.sustain phrasing.legato phrasing.staccato phrasing.breath phrasing.ahead phrasing.behind effect.distortion effect.growl effect.rattle effect.scream effect.lip_trill dynamics.strong_mix dynamics.light_mix'.split(' ');
  const FIELDS=['t','f','db','conf','h12','bright','flat','hnr','centroid'];
  const NAMES = ['voiced','range_db','pitch_iqr','pitch_range','pitch_jitter','mod_4_8','mod_amplitude'];
  for(const key of ['h12','bright','flat','hnr','centroid','conf']) NAMES.push(key+'_med',key+'_iqr',key+'_range');
  const HINTS=['有声帧占比','电平跨度','音高四分位距','音高跨度','相邻音高差','颤动规律性','颤动幅度'];
  for(const name of ['原始谐波差','高低频能量比','谱平坦度','周期噪声比','频谱质心','跟踪可靠度']) {
    HINTS.push(name+'中位数',name+'四分位距',name+'跨度');
  }
  const finite=Number.isFinite, clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const sort=a=>a.sort((x,y)=>x-y);
  function pct(a,frac) {
    if (!a.length) return 0;
    const pos=(a.length-1)*frac, left=Math.floor(pos), d=pos-left;
    return a[left]*(1-d)+a[Math.min(a.length-1,left+1)]*d;
  }
  const spread=(a,lo=.1,hi=.9)=>pct(a,hi)-pct(a,lo);
  // Project a detrended contour onto 4-8 Hz test sinusoids. This is not a vibrato diagnosis.
  function modulation(v,notes) {
    const n=v.length;
    if (v[n-1].t-v[0].t<.3) return [0,0];
    const t=v.map(x=>x.t-v[0].t);
    let mx=0, my=0, xx=0, xy=0;
    for(let i=0;i<n;i++) {mx+=t[i]/n;my+=notes[i]/n;xx+=t[i]*t[i]/n;xy+=t[i]*notes[i]/n;}
    const slope=(xy-mx*my)/(xx-mx*mx+1e-12);
    const r=notes.map((a,i)=>clamp(a-my-slope*(t[i]-mx),-2,2));
    const e=r.reduce((s,z)=>s+z*z,0)/n;
    let best=0;
    for(let f=4;f<=8;f+=.5){
      let si=0,co=0;
      for(let i=0;i<n;i++){
        const arg=2*Math.PI*f*t[i];
        si+=r[i]*Math.sin(arg);co+=r[i]*Math.cos(arg);
      }
      best=Math.max(best,2*Math.hypot(si,co)/n);
    }
    return [Math.min(1,best*best/(2*e+0.001)),best];
  }
  function summarize(chunk) {
    const v=chunk.filter(r=>r.f>=45&&r.f<=2100&&r.conf>=.18&&r.db>=-80);
    if(v.length<9 || v.length<chunk.length*.55 || v[v.length-1].t-v[0].t<.18) return null;
    const p=v.map(x=>12*Math.log2(x.f/440)),sorted=sort(p.slice()),diff=[];
    for(let i=1;i<v.length;i++) if(v[i].t-v[i-1].t<.035)diff.push(Math.abs(p[i]-p[i-1]));
    const out=[v.length/chunk.length, spread(sort(v.map(r=>r.db))), spread(sorted,.25,.75), spread(sorted),pct(sort(diff),.50),...modulation(v,p)];
    for (const key of ['h12','bright','flat','hnr','centroid','conf']) {
      const col=sort(v.map(x=>x[key]));
      out.push(pct(col,.5),spread(col,.25,.75),spread(col));
    }
    return out.every(finite)?out:null;
  }
  function checkFrames(frames) {
    if (!Array.isArray(frames)||frames.length<2) throw Error('训练文件需要完整逐帧声学参数');
    let prev=-Infinity;
    for (const row of frames){
      if(!row||!FIELDS.every(key=>finite(row[key]))||row.t<=prev||row.t<0||row.f<0||row.conf<0||row.conf>1) throw Error('逐帧记录格式不符，或时间戳未按严格递增排列');
      prev=row.t;
    }
  }
  function windows(frames,start=0,end=Infinity) {
    if(!frames.length)return [];
    const first=frames[0].t, last=frames[frames.length-1].t;
    const dt=clamp((last-first)/(frames.length-1),.005,.04);
    end=Math.min(end,last+dt);
    start=Math.max(first,start);
    const len=end-start;
    if(len<MIN-1e-6) return [];
    const result=[];
    let left=0,right=0;
    const total=Math.ceil(Math.max(0,len-WIDTH)/HOP-1e-8);
    for(let i=0;i<=total;i++) {
      const a=total===0?start:start+(len-WIDTH)*i/total, b=Math.min(a+WIDTH,end);
      while(left<frames.length && frames[left].t<a-1e-6)left++;
      right=Math.max(right,left);
      while(right<frames.length && frames[right].t<b-1e-6)right++;
      if((right-left)*dt<(b-a)*.75)continue;
      const feature=summarize(frames.slice(left,right));
      if(feature)result.push({start:a,end:b,x:feature});
    }
    return result;
  }
  function validate(m) {
    const bad=msg=>{throw Error('模型无效 · '+msg)};
    if(!m||m.format!=='voicelab.linear.v1'||m.schema!==SCHEMA||!['dry','mix'].includes(m.mode))bad('需要 voicelab.linear.v1 模型与 vl-acoustic-1 特征');
    if(!Array.isArray(m.labels)||!m.labels.length||m.labels.length>IDS.length)bad('标签数量异常');
    if(!Array.isArray(m.features)||m.features.length!==NAMES.length||!NAMES.every((k,i)=>m.features[i]===k))bad('特征列不匹配');
    const seen=new Set();
    for(const h of m.labels){
      if(!h||!IDS.includes(h.id)||seen.has(h.id))bad('标签不存在或重复');
      seen.add(h.id);
      if(!finite(h.bias)||Math.abs(h.bias)>1e5||!finite(h.threshold)||h.threshold<.5||h.threshold>.99)bad('截距或阈值异常');
      for(const key of ['mean','scale','weights']) {
        if(!Array.isArray(h[key])||h[key].length!==NAMES.length||!h[key].every(z=>finite(z)&&Math.abs(z)<=1e8&&(key!=='scale'||z>1e-12)))bad('特征向量异常');
      }
      const v=h.validation;
      if(!Number.isInteger(h.singers)||h.singers<1||!v)bad('缺少歌手或验证记录');
      const hasF1=finite(v.f1)&&v.f1>=0&&v.f1<=1;
      if(h.scope==='personal'){
        if(m.source!=='browser_manual_v1'||h.singers>2||
          ![h.positive,h.negative].every(n=>Number.isInteger(n)&&n>=2))bad('个人模型来源或正反例数量异常');
        if(v.method==='unvalidated'){
          if(v.f1!==null||v.folds!==0)bad('未验证的模型不能填写验证分数');
        }else if(v.method!=='leave-one-recording-out'||!Number.isInteger(v.folds)||v.folds<2||!hasF1)bad('缺少独立录音的验证记录');
      }else if(h.singers<3||!hasF1||h.scope!==undefined||
        (v.method!==undefined&&v.method!=='leave-one-singer-out'))bad('缺少歌手隔离验证记录');
    }
    return true;
  }
  function predict(frames,model,ctx={}) {
    if(!model || !frames || !frames.length)return [];
    validate(model);
    if((ctx.mode||'dry')!==model.mode)return [];
    const res=[];
    const chunks=windows(frames);
    for(const h of model.labels) {
      let current=null;
      function flush() {
        if(!current)return;
        const {start,end,score,idx,delta}=current;
        const info=h.scope==='personal'?
          '个人模型，'+(h.validation.f1===null?'尚无独立验证。':'留一录音验证 F1 为 '+h.validation.f1.toFixed(2)+'。')+'请用没有参与训练的同歌手录音复测。':
          '模型由 '+h.singers+' 位歌手的样本训练，留一歌手验证 F1 为 '+h.validation.f1.toFixed(2)+'。';
        res.push({id:h.id,start,end,score,source:'trained',evidence:
          '本机监督模型 · '+HINTS[idx]+(delta>0?'偏高':'偏低')+'是主要正向线索。'+
          info+'窗口分值仅供排序。',
          advice:'在相同音高、元音和录音条件下对听已标注的正反例。若与听感不符，先复核示范标签，再加入独立歌手样本。'});
        current=null;
      }
      for(const w of chunks) {
        let logit=h.bias, max=-Infinity, idx=0, delta=0, extreme=0;
        for(let i=0;i<w.x.length;i++) {
          const z=(w.x[i]-h.mean[i])/h.scale[i], c=z*h.weights[i];
          if(Math.abs(z)>6)extreme++;
          logit+=c;
          if(c>max){max=c;idx=i;delta=z;}
        }
        const score=1/(1+Math.exp(-logit));
        if(score<h.threshold||extreme>=5||max<=0)continue;
        if(current && w.start>current.end+.001)flush();
        if(!current) current={start:w.start,end:w.end,score,idx,delta};
        if(score>current.score) Object.assign(current,{score,idx,delta});
        current.end=w.end;
      }
      flush();
    }
    return res.sort((x,y)=>x.start-y.start||y.score-x.score);
  }
  return {windows,validate,predict,checkFrames,IDS,NAMES,SCHEMA,WIDTH,HOP,MIN};
})();
function validateTrainedModel(model){return VoiceLabSupervised.validate(model);}
function predictTrained(frames,model,ctx={}){return VoiceLabSupervised.predict(frames,model,ctx);}
if(typeof module!=='undefined' && module.exports)module.exports=VoiceLabSupervised;
