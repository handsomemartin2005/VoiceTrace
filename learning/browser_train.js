// Same acoustic features and prediction rule as predict.js. Local fitting only.
// It is intentional that labels with no explicit user-supplied negative examples are skipped.
function trainLocal(packs) {
  'use strict';
  const api=typeof VoiceLabSupervised!=='undefined'?VoiceLabSupervised:require('./predict.js');
  const {checkFrames,windows,IDS,NAMES,SCHEMA,MIN}=api;
  if(!Array.isArray(packs)||!packs.length)throw Error('请先标注正反例，或选择导出的训练样本 JSON。');
  const dim=NAMES.length, d=dim+1, cutoff=.70;
  const modes=new Set(), byRecording=new Map(), byLabel=new Map(), summary=[];
  let frameCount=0, annotationCount=0, overlaps=0, weak=0, windowCount=0;
  const singerKey=s=>typeof s==='string'?s.normalize('NFKC').trim().toLowerCase():'';
  const labelName=id=>typeof lex!=='undefined'&&Array.isArray(lex.labels)?
    (lex.labels.find(k=>k.id===id)?.zh||id):id;
  // Deduplicate exact re-exports using the original acoustic sequences. The inexpensive
  // checksums are only an index; equality is always checked on the full arrays.
  const seen=new Map();
  const fields=['f','db','h12','bright','flat','hnr','centroid','conf'];
  const round=(v)=>Math.round(v*10000);
  function same(a,b){
    if(a.length!==b.length)return false;
    for(let i=0;i<a.length;i++)for(const k of fields)if(round(a[i][k])!==round(b[i][k]))return false;
    return true;
  }
  function sourceOf(frames,singer){
    let sum=1;
    for(const f of frames)sum=Math.imul(sum,31)+round(f.f)+round(f.db)*17+round(f.h12)*47|0;
    const key=frames.length+'-'+sum;
    if(!seen.has(key))seen.set(key,[]);
    const bucket=seen.get(key);
    for(const group of bucket)if(same(group.frames,frames)){
      if(group.singer!==singer)throw Error('同一录音标给了不同歌手，请修正歌手代号。');
      if(group.frames.some((v,i)=>Math.abs(v.t-frames[i].t)>.0001))throw Error('同一录音的时间轴不一致，请核对。');
      return group;
    }
    const group={singer,frames,m:new Map()};
    bucket.push(group);
    byRecording.set(group,byRecording.size);
    return group;
  }
  for(const [i,pack] of packs.entries()){
    const fail=s=>{throw Error('第 '+(i+1)+' 份样本 · '+s)};
    if(!pack||pack.format!=='voicelab.examples.v1')fail('请选择“导出样本”生成的 JSON 文件。');
    const singer=singerKey(pack.singer);
    if(!singer||singer.length>100)fail('请填写固定的歌手代号，最长 100 个字符。');
    if(!['dry','mix'].includes(pack.mode))fail('缺少录音类型。');
    modes.add(pack.mode);
    if(modes.size>1)fail('请将清唱和带伴奏的样本分开训练。');
    if(!Array.isArray(pack.examples)||!pack.examples.length)fail('没有人工标注。');
    annotationCount+=pack.examples.length;
    frameCount+=pack.frames?.length||0;
    if(frameCount>400000||annotationCount>4000)fail('单次浏览器训练最多处理 40 万帧和 4000 段标注，大数据请用包内 Python 训练器。');
    checkFrames(pack.frames);
    if(pack.frames.some(z=>fields.some(k=>Math.abs(z[k])>1e6)))fail('声学数据超出范围。');
    const g=sourceOf(pack.frames,singer),last=pack.frames.at(-1).t;
    for(const ex of pack.examples){
      if(!ex||!IDS.includes(ex.id)||!Number.isFinite(ex.start)||!Number.isFinite(ex.end)||
         ex.start<0||ex.end<=ex.start||ex.end>last+.1||(ex.present!==undefined&&typeof ex.present!=='boolean'))
        fail('请检查所选标签、时间范围和正反例标记。');
      if(!g.m.has(ex.id))g.m.set(ex.id,[]);
      g.m.get(ex.id).push({a:ex.start,b:ex.end,y:+(ex.present!==false)});
    }
  }
  // Merge overlapping positives with positives and negatives with negatives.
  // Any opposite judgement over the same time and label is a hard error.
  for(const [g,recording] of byRecording)for(const [id,items] of g.m){
    const merged=[];
    for(const z of items.sort((x,y)=>x.a-y.a||x.b-y.b)){
      const end=merged.at(-1);
      if(end&&z.a<end.b-1e-6){
        if(z.y!==end.y)throw Error(labelName(id)+' 在 '+z.a.toFixed(2)+' 秒附近有重叠的正反标注，请先修正。');
        end.b=Math.max(z.b,end.b);
        overlaps++;
      }else merged.push({...z});
    }
    if(!byLabel.has(id))byLabel.set(id,[]);
    for(const {a,b,y} of merged){
      if(b-a<MIN-1e-6){weak++;continue}
      if(b-a>600.01)throw Error('单段训练标注超过 10 分钟。');
      const rows=windows(g.frames,a,b);
      if(!rows.length){weak++;continue}
      windowCount+=rows.length;
      if(windowCount>12000)throw Error('本批训练超过 12000 个窗口。请缩短区间，或用包内 Python 训练器。');
      byLabel.get(id).push({s:g.singer,y,recording,rows});
    }
  }
  function paired(clips){
    const mask=new Map();
    for(const z of clips)mask.set(z.s,(mask.get(z.s)||0)|(1<<z.y));
    return clips.filter(z=>mask.get(z.s)===3);
  }
  function balance(clips){
    const counts=new Map();
    for(const z of clips){
      if(!counts.has(z.s))counts.set(z.s,[0,0]);
      counts.get(z.s)[z.y]++;
    }
    const out=[];
    for(const {s,y,rows} of clips){
      const w=clips.length/(2*counts.size*counts.get(s)[y]*rows.length);
      for(const {x} of rows)out.push({x,y,w});
    }
    return out;
  }
  function fit(clips){
    // Newton updates for L2 logistic regression. Positive diagonal regularization
    // on the slopes; the intercept is unpenalized. Standardize inside each fold.
    const rows=balance(clips),mean=Array(dim).fill(0),scale=Array(dim).fill(0),n=clips.length;
    for(const {x,w} of rows)for(let j=0;j<dim;j++)mean[j]+=w*x[j]/n;
    for(const {x,w} of rows)for(let j=0;j<dim;j++)scale[j]+=w*(x[j]-mean[j])**2/n;
    for(let j=0;j<dim;j++)scale[j]=scale[j]<1e-16?1:Math.sqrt(scale[j]);
    for(const r of rows)r.z=Float64Array.from([...r.x.map((v,j)=>(v-mean[j])/scale[j]),1]);
    const beta=new Float64Array(d),H=new Float64Array(d*d),gradient=new Float64Array(d);
    const step=new Float64Array(d);
    const score=(z,b)=>{let v=0;for(let j=0;j<d;j++)v+=z[j]*b[j];return v};
    function loss(b){
      let val=0;
      for(let j=0;j<dim;j++)val+=b[j]**2;
      for(const {z,y,w} of rows){
        const u=score(z,b)*(y?-1:1);
        val+=w*(Math.max(0,u)+Math.log1p(Math.exp(-Math.abs(u))));
      }
      return val;
    }
    for(let iter=0;iter<30;iter++){
      H.fill(0);gradient.fill(0);
      for(let j=0;j<dim;j++){gradient[j]=2*beta[j];H[d*j+j]=2}
      H[d*d-1]=1e-10;
      for(const {z,y,w} of rows){
        const p=1/(1+Math.exp(-score(z,beta))),g=w*(p-y),v=w*p*(1-p);
        for(let j=0;j<d;j++){
          gradient[j]+=g*z[j];
          const t=v*z[j];
          for(let k=0;k<=j;k++)H[j*d+k]+=t*z[k];
        }
      }
      if(Math.max(...gradient.map(Math.abs))<1e-7)break;
      // Cholesky solve of the positive definite Hessian.
      for(let j=0;j<d;j++)for(let k=0;k<=j;k++){
        let v=H[j*d+k];
        for(let l=0;l<k;l++)v-=H[j*d+l]*H[k*d+l];
        H[j*d+k]=j===k?Math.sqrt(Math.max(1e-12,v)):v/H[k*d+k];
      }
      for(let j=0;j<d;j++){
        let v=gradient[j];for(let k=0;k<j;k++)v-=step[k]*H[j*d+k];
        step[j]=v/H[j*d+j];
      }
      for(let j=d-1;j>=0;j--){
        let v=step[j];for(let k=j+1;k<d;k++)v-=step[k]*H[k*d+j];
        step[j]=v/H[j*d+j];
      }
      const before=loss(beta);
      let alpha=1,next;
      do{next=beta.map((v,j)=>v-alpha*step[j]);alpha*=.5}while(loss(next)>before&&alpha>1e-6);
      beta.set(next);
    }
    return {mean,scale,weights:Array.from(beta.slice(0,dim)),bias:beta[dim],threshold:cutoff};
  }
  function classify(h,x){
    let logit=h.bias,extreme=0,max=-Infinity;
    for(let j=0;j<dim;j++){
      const z=(x[j]-h.mean[j])/h.scale[j],c=z*h.weights[j];
      if(Math.abs(z)>6)extreme++;
      if(c>max)max=c;
      logit+=c;
    }
    return +(extreme<5&&max>0&&1/(1+Math.exp(-logit))>=h.threshold);
  }
  function stats(clips,singers){
    const many=singers>=3;
    const key=many?'s':'recording';
    const ids=[...new Set(clips.map(z=>z[key]))];
    const fallback={method:'unvalidated',folds:0,f1:null};
    if(ids.length<2||(!many&&ids.length>24))return fallback;
    if(ids.length*clips.reduce((n,c)=>n+c.rows.length,0)>160000)
      throw Error('本批验证工作量过大，请减少样本或用包内 Python 训练器。');
    const plans=ids.map(v=>({train:clips.filter(c=>c[key]!==v),test:clips.filter(c=>c[key]===v)}));
    if(plans.some(fold=>paired(fold.train).length!==fold.train.length))return fallback;
    let tp=0,fp=0,fn=0;
    const counts_unweighted={tn:0,fp:0,fn:0,tp:0};
    // Split whole recordings or singers before standardization. Test weights
    // are kept constant across folds when a recording contains only one class.
    const weightCounts=new Map();
    for(const {s,y} of clips){
      if(!weightCounts.has(s))weightCounts.set(s,[0,0]);
      weightCounts.get(s)[y]++;
    }
    for(const fold of plans){
      const h=fit(fold.train);
      for(const {s,rows,y} of fold.test)for(const {x} of rows){
        const pred=classify(h,x);
        const w=1/(weightCounts.get(s)[y]*rows.length);
        if(pred&&y){tp+=w;counts_unweighted.tp++}
        else if(pred){fp+=w;counts_unweighted.fp++}
        else if(y){fn+=w;counts_unweighted.fn++}
        else counts_unweighted.tn++;
      }
    }
    const ratio=(a,b)=>b?+(a/b).toFixed(5):0;
    return {method:many?'leave-one-singer-out':'leave-one-recording-out',folds:ids.length,
            f1:ratio(2*tp,2*tp+fp+fn),precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),counts_unweighted};
  }
  const model={format:'voicelab.linear.v1',schema:SCHEMA,features:NAMES.slice(),mode:packs[0].mode,
               source:'browser_manual_v1',labels:[]};
  for(const [id,raw] of byLabel){
    const clips=paired(raw);
    const singers=new Set(clips.map(z=>z.s)).size;
    const positive=clips.filter(c=>c.y===1).length,negative=clips.length-positive;
    if(!singers||Math.min(positive,negative)<2){
      const yes=raw.filter(c=>c.y===1).length;
      summary.push(labelName(id)+' 跳过。有效正例 '+yes+' 段，反例 '+(raw.length-yes)+' 段。'+
        (raw.length===clips.length?'':'仅计同时有正反例的歌手后，剩余正例 '+positive+' 段，反例 '+negative+' 段。'));
      continue;
    }
    const h=fit(clips);
    if(h.weights.every(v=>Math.abs(v)<1e-8)){
      summary.push(labelName(id)+' 跳过。正反样本的声学特征无法分开。');
      continue;
    }
    const validation=stats(clips,singers);
    const label={id,...h,singers,validation,positive,negative};
    if(singers<3)label.scope='personal';
    model.labels.push(label);
    const detail=validation.method==='unvalidated'?'未独立验证，请补充不同录音的正反例。':
      (singers>=3?'留一歌手':'留一录音')+'验证 '+validation.folds+' 折，窗口 F1 '+validation.f1.toFixed(2)+'。'+
      (validation.f1<.5?'效果偏弱，请复核示范和负例。':'');
    summary.push(labelName(id)+' · '+(singers<3?'个人模型':'跨歌手模型')+'，'+singers+' 位歌手，正例 '+positive+' 段，反例 '+negative+' 段。'+detail);
    if(clips.length<raw.length)summary.push(labelName(id)+' 有 '+(raw.length-clips.length)+' 段来自只有一类示范的歌手，未纳入。');
  }
  if(overlaps)summary.push('合并了 '+overlaps+' 段重复或相互重叠的同类标注。');
  if(weak)summary.push('跳过 '+weak+' 段不足 0.35 秒或无法跟踪音高的示范。');
  if(!model.labels.length)throw Error('没有可训练的标签。同一歌手需同时有正反例，每个标签合计至少两段正例、两段反例。\n'+summary.join('\n'));
  api.validate(model);
  const title='已训练 '+model.labels.length+' 个'+(model.mode==='dry'?'清唱':'带伴奏')+'分类器。';
  const note='个人模型仅作同歌手对照。当前录音可能参与训练，请换独立录音复核。F1 只反映这批标注的窗口表现。';
  return {model,report:[title,...summary,note].join('\n')};
}
if(typeof module!=='undefined'&&module.exports)module.exports={trainLocal};
