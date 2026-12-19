// Offline listening prompts, NOT a physiological classifier. See tech_methods.md.
const voiceToneV1 = (() => {
  'use strict';
  const clamp = (x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const rnd = (x,n=3)=>+x.toFixed(n);
  const q = (a,p=.5)=>{
    if(!a.length) return 0;
    const b=a.slice().sort((x,y)=>x-y), k=(b.length-1)*p, j=Math.floor(k);
    return b[j]+(b[Math.min(b.length-1,j+1)]-b[j])*(k-j);
  };
  const tap = (arr,key,p=.5)=>q(arr.map(v=>v[key]),p);
  const inc = (x,start,full)=>clamp((x-start)/(full-start));
  const idList = new Set((
    'reg.chest reg.head reg.falsetto reg.reinforced_falsetto reg.mix reg.chest_mix reg.head_mix reg.whistle reg.smooth_transition reg.flip '+
    'style.belt style.chesty_belt style.twangy_belt style.mix_belt style.speech_like style.cry style.sob '+
    'tone.twang tone.pharyngeal tone.nasal tone.breathy tone.clear tone.pressed tone.fry tone.covered tone.vowel_modify '+
    'effect.distortion effect.growl effect.rattle effect.scream effect.lip_trill dynamics.strong_mix dynamics.light_mix'
  ).split(' '));
  const gains = {
    'reg.chest':'拿同一个字的说话声和唱声对听，检查音高升高时是否也在加重。',
    'reg.head':'用相同元音轻声下行，听接入中音时有没有突然变厚。',
    'reg.falsetto':'同一个音分别用轻、实两种音色录一遍，保留音高，再比较气流声。',
    'reg.reinforced_falsetto':'回听标出的两处同音高片段。先核对元音和麦距，再听较响的一遍能否保持轻盈和连贯。',
    'reg.mix':'用轻声“呜”连唱这句，换回歌词后，听前后两个字能否保持连贯。',
    'reg.chest_mix':'上一字轻一点，换回原词时试着不把开口元音突然放大。',
    'reg.head_mix':'保留轻巧的音色，轻声换成原词，听字尾能否清楚地收住。',
    'reg.flip':'把这里放慢，先听音色切换是否符合原意。若想连贯，用同一个元音把两个音接起来。',
    'reg.smooth_transition':'放慢回听上行段，再用相同元音录一次，比较哪一版的音色变化更均匀。',
    'reg.whistle':'先核对人声与谱图，确认没有把乐器或高次谐波当作主音。',
    'style.belt':'保留原来重音，另录稍轻的版本，比较高音落稳后能否顺接下一个字。',
    'style.chesty_belt':'把前一个字的音量收小，听强音之后是否还有余力自然收尾。',
    'style.twangy_belt':'保留明亮色彩，试着少强调相邻的字，听强音是否更清楚。',
    'style.mix_belt':'录一遍较轻的同音，保持元音一致，检查强弱切换是否平顺。',
    'style.cry':'和不加哭腔的一遍对比，听字头的滑入和音色起伏是否符合你想表达的语气。',
    'tone.twang':'在舒适音量下对比“咿”和“啊”的亮度，再用原词试一遍。不要刻意挤喉。',
    'tone.pharyngeal':'回听自己或老师确认过的同元音示范。相似音色不能证明咽部动作一致。',
    'tone.breathy':'用同一个元音对比清晰声和气声，听气流声只在起音，还是持续到字尾。',
    'tone.clear':'先听这一段的元音中心，再听连接下一字时是否突然变虚。清晰感不代表声带闭合比例。',
    'tone.pressed':'降低一点音量，轻声哼鸣后再唱原句。若有不适就停止练习。',
    'tone.fry':'先听颗粒音出现的位置，再用干净起音唱一次，对比表达效果。',
    'effect.distortion':'先排除录音削波或效果器，再和同一音高的清晰人声对听。',
    'dynamics.strong_mix':'同音、同元音录一个稍轻的版本，听响度减弱时音高能否保留。',
    'dynamics.light_mix':'保持舒适音量，轻声连到下一个字，听虚实是否突然改变。',
    'review.shout_like':'先把伴奏调小并固定麦距，录一遍更轻的同调版本。听高音是否仍能站稳，后字能否顺接。',
    'review.tone_change':'先核对两个字的韵母。若想保持连贯，用一个“呜”唱过相同的旋律，再换回原词。',
    'review.accent_change':'对照歌词重音和鼓点。若这个字过抢，只轻放这个字，再听整句。',
    'review.drift':'用键盘给出参考音，去掉装饰音重录。先保持中心音稳定，再加回你希望的尾音。',
  };
  const fallback = id=>gains[id] || (id.startsWith('effect.')?
    '和同音高清晰声对听，先排除削波和效果器。该提示不说明发声动作或安全性。':
    '与同音高、同元音的个人示范对听。换字后仍相似，才保留这条听感标注。');
  const signed = (v,d=1)=> (v>=0?'+':'')+rnd(v,d);
  function prepare(frames,ctx) {
    const mix=ctx.mode!=='dry',rec=[];
    if(!Array.isArray(frames)||frames.length<5) return null;
    const dt=clamp(q(frames.slice(1,81).map((r,i)=>r?.t-frames[i]?.t).filter(v=>v>0&&v<.1)) || .02,.005,.05);
    let last=-1;
    for(const r of frames) {
      if(!r||!(r.t>=0&&r.t>last)||![r.t,r.f,r.db,r.conf,r.bright,r.centroid,r.flat,r.h12,r.hnr].every(Number.isFinite)) continue;
      last=r.t;
      if(r.f<45||r.f>2400||r.conf<.25||r.db< -67||r.centroid<55||r.centroid>8000) continue;
      rec.push({t:r.t,f:r.f,m:69+12*Math.log2(r.f/440),db:r.db,c:clamp(r.conf),
        a:clamp(r.bright,-50,30),h:clamp(r.h12,-34,34),
        b:10*Math.log10(clamp(r.flat,1e-8,1)),n:clamp(r.hnr,-15,50),z:r.centroid,
        h3Peak:r.h3Peak,clusterDb:r.clusterDb,amDepth:r.amDepth,amHz:r.amHz,upperDb:r.upperDb});
    }
    if(rec.length*dt<.145) return null;
    const floor=Math.max(-64,tap(rec,'db',.90)-(mix?22:36));
    const voiced=rec.filter(r=>r.db>floor && r.c>=(mix?.38:.36));
    if(voiced.length*dt<.145) return null;
    const mid=k=>tap(voiced,k);
    const base={d:mid('db'),a:mid('a'),b:mid('b'),n:mid('n'),z:mid('z'),m:mid('m'),h:mid('h'),
      lo:tap(voiced,'m',.10),hi:tap(voiced,'m',.90),dl:tap(voiced,'db',.15),dh:tap(voiced,'db',.85)};
    base.span=base.hi-base.lo;
    base.enough=voiced.length*dt>=1.2;
    return {dt,mix,voiced,base};
  }
  function stats(block,dt,base,extra=false) {
    if(!block.length) return null;
    const jump=[];
    for(let i=1;i<block.length;i++){
      const sec=block[i].t-block[i-1].t;
      if(sec<=dt*1.6) jump.push(Math.abs(block[i].m-block[i-1].m)*100*.02/sec);
    }
    const mid=k=>tap(block,k),start=block[0].t,end=block[block.length-1].t+dt;
    const h=mid('h'),a=mid('a'),n=mid('n'),b=mid('b'),z=mid('z'),db=mid('db'),m=mid('m'),c=mid('c'),f=mid('f');
    const s={start,end,len:end-start,c,f,m,db,h,a,b,n,z,dd:db-base.d,da:a-base.a,
      rough:q(jump),spread:tap(block,'m',.85)-tap(block,'m',.15),range:tap(block,'db',.85)-tap(block,'db',.15),
      cov:clamp(block.length*dt/(end-start)),count:block.length};
    s.pure=Math.abs(s.z-s.f)<Math.max(40,.22*s.f)&&s.h>=23&&s.a< -24;
    // Optional fields are absent in 1.0 frames. Never replace missing evidence
    // with zero energy, which would manufacture a contrast.
    if(extra){
      for(const key of ['h3Peak','clusterDb','amDepth']){
        const valid=block.map(r=>r[key]).filter(Number.isFinite);
        if(valid.length>=.8*block.length)s[key]=q(valid);
      }
      if(s.amDepth>.15){
        const hz=block.map(r=>r.amHz).filter(h=>Number.isFinite(h)&&h>=30&&h<=150);
        if(hz.length>=.75*block.length){s.amHz=q(hz);s.amSpread=q(hz,.85)-q(hz,.15);}
      }
    }
    return s;
  }
  function template(frames,id,start,end,ctx={}) {
    if(!idList.has(id)||!Number.isFinite(start)||!Number.isFinite(end)||end-start<.17999||start<0) return null;
    const r=prepare(frames,ctx);
    if(!r) return null;
    const x=r.voiced.filter(v=>v.t>=start&&v.t<end);
    if(x.length*r.dt<.18-1e-5||x.length*r.dt/(end-start)<.52) return null;
    const s=stats(x,r.dt,r.base,true);
    if(!s||s.c<.42||s.pure) return null;
    const ref={version:1,source:ctx.source??'',mode:r.mix?'mix':'dry',id,start,end};
    for(const k of ['f','a','h','b','n','z','rough','spread','range','c']) ref[k]=rnd(s[k]);
    for(const k of ['h3Peak','clusterDb','amDepth','amHz'])if(Number.isFinite(s[k]))ref[k]=rnd(s[k]);
    return ref;
  }
  function fits(ref) {
    return ref&&ref.version===1&&idList.has(ref.id)&&ref.f>0&&ref.z>0&&ref.end>ref.start&&
      ['start','end','f','a','h','b','n','z','rough','spread','range','c'].every(k=>Number.isFinite(ref[k]));
  }
  function nearest(s,refs,ctx,mix) {
    const pick=new Map();
    for(const t of refs){
      if(ctx.excludeSelf!==false&&t.source===(ctx.source??'')&&t.start<s.end+.06&&t.end>s.start-.06) continue;
      if(t.mode!==(mix?'mix':'dry')) continue;
      const gap=Math.abs(12*Math.log2(s.f/t.f));
      const dynamics=/^dynamics\.(strong|light)_mix$/.test(t.id);
      if(gap>(dynamics?1:4.5))continue;
      if(dynamics&&(s.c<(mix?.72:.66)||t.c<.66||Math.min(s.n,t.n)<5.6))continue;
      let extra=0;
      if((t.id==='tone.pharyngeal'||dynamics)&&[s.h3Peak,t.h3Peak,s.clusterDb,t.clusterDb].every(Number.isFinite)){
        extra+=((s.h3Peak-t.h3Peak)/9)**2+((s.clusterDb-t.clusterDb)/7)**2;
      }
      if(t.id.startsWith('effect.')&&s.f>=190&&t.f>=190&&!mix&&[s.amDepth,t.amDepth].every(Number.isFinite)){
        extra+=((s.amDepth-t.amDepth)/.32)**2;
        if([s.amHz,t.amHz].every(Number.isFinite))extra+=((s.amHz-t.amHz)/45)**2;
      }
      const d=Math.sqrt((extra+
        ((s.a-t.a)/5.2)**2+(.75*(s.h-t.h)/8)**2+((s.b-t.b)/8)**2+
        ((s.n-t.n)/7)**2+(Math.log(s.z/t.z)/.3)**2+.34*(Math.log((s.rough+8)/(t.rough+8)))**2+
        .18*((s.range-t.range)/4.5)**2+.25*((s.spread-t.spread)/2.5)**2+
        .6*(gap/3.5)**2)/6);
      const minsim=Math.exp(-d*d);
      if(minsim<(mix?.73:.65)) continue;
      const k=t.id.split('.')[0];
      const group=pick.get(k)||new Map();
      if(!group.has(t.id)||group.get(t.id).sim<minsim)
        group.set(t.id,{ref:t,sim:minsim,gap});
      pick.set(k,group);
    }
    const out=[];
    for(const g of pick.values()){
      const order=[...g.values()].sort((a,b)=>b.sim-a.sim);
      if(order.length<2 || order[0].sim-order[1].sim>=.075) out.push(order[0]);
    }
    return out.sort((a,b)=>b.sim-a.sim).slice(0,3);
  }
  function detect(frames,ctx={}) {
    const hasHarmonicShape=frames.some(v=>v&&Number.isFinite(v.upperDb));
    const prep=prepare(frames,ctx);
    if(!prep) return [];
    const {dt,mix,base:b,voiced}=prep;
    const refs=Array.isArray(ctx.templates)?ctx.templates.filter(fits):[];
    const cues=(Array.isArray(ctx.segments)?ctx.segments:Array.isArray(ctx.lyrics)?ctx.lyrics:[])
      .filter(s=>s&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.end>s.start)
      .sort((a,b)=>a.start-b.start);
    const useCues=mix&&cues.length>=2;
    let cursor=0;
    const pool=new Map();
    function emit(id,x,strength,msg,type='rule',peer=null){
      const score=clamp(strength*(.68+.32*x.c)*(mix?.77:1),0,type==='rule'?.72:type==='template'?.88:.9);
      if(score<.255 || !Number.isFinite(score)||x.end-x.start<.1) return;
      const out={id,start:rnd(x.start),end:rnd(x.end),score:rnd(score),source:type,
        evidence:msg+(mix?' 混合录音含乐器影响。':''),advice:fallback(id)};
      if(peer)out.compare={start:rnd(peer.start),end:rnd(peer.end)};
      const g=pool.get(id)||[];
      g.push({out,type});
      pool.set(id,g);
    }
    const blocks=[];
    let active=[];
    for(const v of voiced){
      while(cursor<cues.length&&cues[cursor].end+.025<v.t) cursor++;
      if(useCues&&(cursor>=cues.length||cues[cursor].start-.025>v.t))continue;
      if(mix&&v.db<b.d-11) continue;
      if(active.length&&(v.t-active[active.length-1].t>Math.max(.045,dt*2.1))){
        blocks.push(active); active=[];
      }
      active.push(v);
    }
    if(active.length)blocks.push(active);
    const ix=s=>Math.max(1,Math.round(s/dt));
    // Within-take comparisons use independent, non-overlapping high notes.
    // Only compare stable voiced windows and keep the actual time for A/B.
    const referenceNotes=new Map();
    if(!mix&&b.enough&&b.span>=4)for(const block of blocks){
      const width=ix(.22);
      for(let j=0;j+width<=block.length;j+=width){
        const w=block.slice(j,j+width);
        if(w[0].m<b.m+1)continue;
        const s=stats(w,dt,b,true);
        if(s.pure||s.c<.77||s.cov<.9||s.spread>.66||s.range>4||s.n<6||s.rough>21)continue;
        const key=Math.round(s.m),row=referenceNotes.get(key)||[];
        row.push(s);referenceNotes.set(key,row);
      }
    }
    function contrast(x,condition){
      if(!referenceNotes.size||x.c<.78||x.cov<.9||x.spread>.7||x.range>4.5||
          x.len<.19||x.n<8||x.rough>21)return;
      const key=Math.round(x.m);
      let best,score=Infinity;
      for(let k=key-1;k<=key+1;k++){
        for(const s of referenceNotes.get(k)||[]){
          if(s.start>x.end+12)break;
          if(s.end<x.start-12||s.start<x.end+.18&&s.end>x.start-.18)continue;
          const cents=100*Math.abs(s.m-x.m);
          if(cents>45||!condition(s))continue;
          const rank=cents+1.5*Math.abs(s.start-x.start);
          if(rank<score){score=rank;best=s;}
        }
      }
      return best;
    }
    // Narrow, audible "cry break" cue only. An isolated descending glide,
    // normal vibrato or a natural word accent must not trigger this rule.
    function checkCry(block){
      if(mix||block.length<ix(.37))return;
      const lead=stats(block.slice(0,ix(.075)),dt,b);
      const body=stats(block.slice(ix(.16),ix(.37)),dt,b);
      if(lead.pure||body.pure||body.end-lead.start>.41||
         Math.min(lead.c,body.c)<.76||Math.min(lead.n,body.n)<7||
         lead.spread>1||body.spread>.7||body.range>4.5)return;
      const drop=lead.m-body.m,gain=body.db-lead.db;
      if(drop<1.6||drop>5.8||gain<3||gain>11||lead.h-body.h<6||
        body.a-lead.a<3||lead.h<5||body.db<b.d-4)return;
      let sudden=false;
      for(let j=ix(.035);j<ix(.195);j++){
        const v=block[j],u=block[j-ix(.035)];
        if(v.t-u.t<=.055&&u.m-v.m>drop*.57)sudden=true;
      }
      if(!sudden)return;
      const x={start:lead.start,end:body.end,c:Math.min(lead.c,body.c)};
      const matches=nearest(stats(block.slice(0,ix(.26)),dt,b,true),refs,ctx,mix);
      if(matches.some(m=>m.ref.id.startsWith('style.')))return;
      emit('style.cry',x,.40,'哭腔待核。字头从上方回落 '+Math.round(drop*100)+
        ' 音分，随后电平升高 '+rnd(gain,1)+' dB，原始 H1−H2 减少 '+rnd(lead.h-body.h,1)+
        ' dB。也可能是上倚音或短暂翻转，只提示这种语气变化。','cue');
    }
    const reviewMotion=(block)=>{
      if(!mix&&b.span>=4.5)for(let i=0;i+ix(.8)<=block.length;i+=ix(.24)){
        const v=block.slice(i,i+ix(.8));
        if(v[v.length-1].t-v[0].t>.85||tap(v,'c')<.77||tap(v,'n')<8)continue;
        const x=stats(v,dt,b), lo=tap(v.slice(0,ix(.10)),'m'), hi=tap(v.slice(-ix(.10)),'m');
        if(x.pure||Math.abs(hi-lo)<4.5||Math.max(lo,hi)<b.m+1||Math.min(lo,hi)>b.m-1)continue;
        let jumps=0;
        for(let j=1;j<v.length;j++) if(
          Math.abs(v[j].m-v[j-1].m)>.9 || Math.abs(v[j].db-v[j-1].db)>4 ||
          Math.abs(v[j].a-v[j-1].a)>6
        )jumps++;
        if(jumps===0)emit('reg.smooth_transition',x,.49,'跨 '+rnd(Math.abs(hi-lo),1)+' 半音，音高、电平及高低频比连续变化。可听见平滑过渡，不能据此认定经过换声点。');
      }
      for(let i=0;i+ix(.63)<=block.length;i+=ix(.16)){
        const w=block.slice(i,i+ix(.63));
        if(w[w.length-1].t-w[0].t>.69||tap(w,'c')<(mix?.76:.60)||tap(w,'n')<(mix?2:3))continue;
        const notes=[];
        for(let j=0;j<5;j++)notes.push(tap(w.slice(ix(.06+j*.10),ix(.16+j*.1)),'m'));
        const drift=notes[4]-notes[0];
        if(Math.abs(drift)<.38||Math.abs(drift)>1.15)continue;
        const moves=notes.slice(1).map((v,j)=>(v-notes[j])*Math.sign(drift));
        if(Math.min(...moves)<-.08||Math.max(...moves)>.52*Math.abs(drift))continue;
        const x=stats(w,dt,b);
        if(x.spread>1.3||x.rough>19||x.pure) continue;
        emit('review.drift',x,.62+.18*inc(Math.abs(drift),.4,1),
          '长音中段约 0.4 秒内中心音'+(drift>0?'上行':'下行')+'约 '+Math.round(Math.abs(drift)*100)+' 音分。请核对是否有意弯音。','review');
      }
      for(let i=ix(.13);i+ix(.13)<=block.length;i+=ix(.04)){
        const L=stats(block.slice(i-ix(.13),i),dt,b),R=stats(block.slice(i,i+ix(.13)),dt,b);
        if(!L||!R||R.end-L.start>.34||Math.min(L.c,R.c)<(mix?.76:.59)||L.pure||R.pure)continue;
        if(Math.min(L.n,R.n)<(mix?-2:1)||Math.max(L.spread,R.spread)>1.55)continue;
        const x={start:L.start,end:R.end,c:(L.c+R.c)/2};
        const jump=Math.abs(R.m-L.m),a=R.a-L.a,h=R.h-L.h,d=R.db-L.db,z=R.z-L.z;
        if(Math.abs(z)>(mix?350:250)&&jump<1.6&&Math.abs(d)<8){
          // A stationary spectral envelope can look abruptly brighter as H2
          // crosses 1 kHz. Compare like harmonic orders on both sides instead.
          const width=ix(.13);
          const upperAt=j=>{
            const vals=block.slice(j,j+width).map(v=>v.upperDb).filter(Number.isFinite);
            return vals.length>=.8*width?q(vals):null;
          };
          const uL=upperAt(i-width),uR=upperAt(i),harmonic=uL!==null&&uR!==null;
          // Old or incomplete frames: exclude the 1 kHz crossover including
          // the ~31 Hz half main-lobe of the 64 ms Hann window, on H2.
          const nearH2=Math.min(L.f,R.f)<=516&&Math.max(L.f,R.f)>=484;
          const delta=harmonic?uR-uL:nearH2?null:a;
          if(delta!==null&&Math.abs(delta)>=(mix?10:8)){
            const metric=harmonic?'第 3–8 次与前两次谐波的功率比':'1 kHz 上下能量比';
            emit('review.tone_change',x,.61+.19*inc(Math.abs(delta),8,19),
              '相邻两窗的'+metric+'相差 '+rnd(Math.abs(delta),1)+' dB，频谱质心变化 '+signed(z,0)+' Hz。元音切换会产生相似变化。','review');
          }
        }
        if(d>(mix?6.7:8)&&R.db>=b.d+2&&L.db>=b.d-8&&Math.max(L.range,R.range)<6&&jump<4.5){
          emit('review.accent_change',x,.62+.24*inc(d,6,12),
            '后窗电平从 '+rnd(L.db,1)+' 增至 '+rnd(R.db,1)+' dBFS，增加 '+rnd(d,1)+' dB。核对落字和鼓点。','review');
        }
        if(jump>2&&jump<8&&Math.abs(d)>4.2&&Math.abs(h)>11&&Math.abs(a)>6&&Math.abs(z)>220&&
            Math.sign(a)===Math.sign(d)&&Math.sign(h)!==Math.sign(d)&&(!mix||Math.min(L.n,R.n)>4.5)){
          emit('reg.flip',x,.53,'两窗相差 '+rnd(jump,1)+' 半音，电平变化 '+signed(d)+' dB，高低频能量比变化 '+signed(a)+' dB。可能是旋律跳进或换字。');
        }
      }
    };
    // Between-syllable accent comparison with a short consonant gap allowed.
    let anchor=null;
    for(const block of blocks) {
      if(block.length<ix(.16))continue;
      const next=stats(block.slice(0,ix(.22)),dt,b);
      if(anchor&&next.start-anchor.end<=.23 && Math.min(next.c,anchor.c)>(mix?.72:.6)&&
          Math.min(next.n,anchor.n)>(mix?.2:2)&&!anchor.pure&&!next.pure&&
          next.db-anchor.db>(mix?6:7)&&next.dd>2.5&&anchor.dd> -6&&
          Math.abs(next.m-anchor.m)<6&&Math.max(next.spread,anchor.spread)<2) {
        emit('review.accent_change',{start:anchor.start,end:next.end,c:Math.min(anchor.c,next.c)},.74,
            '短暂断开后，下一段电平从 '+rnd(anchor.db,1)+' 增至 '+rnd(next.db,1)+' dBFS，增加 '+rnd(next.db-anchor.db,1)+' dB。','review');
      }
      anchor=stats(block.slice(-ix(.22)),dt,b);
    }
    for(const block of blocks) {
      if(block.length<ix(.15))continue;
      checkCry(block);
      reviewMotion(block);
      const len=Math.min(ix(.26),block.length);
      let from=0;
      while(from+len<=block.length) {
        const w=block.slice(from,from+len);
        const x=stats(w,dt,b,true);
        const prev=from>=ix(.1)?stats(block.slice(Math.max(0,from-ix(.15)),from),dt,b):null;
        from=from+len===block.length?block.length:Math.min(block.length-len,from+ix(.10));
        if(x.cov<.79||x.pure||x.c<(mix?.65:.43)) continue;
        const used=new Set();
        for(const match of nearest(x,refs,ctx,mix)){
          const t=match.ref;
          used.add(t.id.split('.')[0]);
          emit(t.id,x,.45+.42*match.sim,
            '与个人范例相似，音高相差 '+rnd(match.gap,1)+' 半音，高低频能量比相差 '+rnd(Math.abs(x.a-t.a),1)+' dB，质心相差 '+Math.round(Math.abs(x.z-t.z))+' Hz。','template');
        }
        const ev=(id,weight,msg,source='rule',peer=null)=>{
          if(!used.has(id.split('.')[0])) emit(id,x,weight,msg,source,peer);
        };
        const hz=Math.round(x.f)+' Hz';
        const h='原始 H1−H2 为 '+rnd(x.h,1)+' dB';
        const alpha='高低频能量比 '+rnd(x.a,1)+' dB';
        const db='电平较本段中位数 '+signed(x.dd)+' dB';
        const hnr='估计 HNR '+rnd(x.n,1)+' dB';
        if(!mix&&!used.has('tone')&&x.f<106&&x.n<10&&x.rough>=15&&x.rough<175&&
            x.b< -9&&x.c>.47&&(!b.enough||x.m<b.m-2)){
          ev('tone.fry',.53+.13*inc(x.rough,14,70),hz+' 附近，短时音高波动约 '+Math.round(x.rough)+' 音分/20 ms，'+hnr+'。先排除低频噪声。');
          continue;
        }
        // HNR alone misses rapidly modulated, yet still periodic tones.
        // Do not assign the mechanism or collapse all rough voices into scream.
        if(!mix&&x.c>.61&&x.f>=190&&x.f<950&&x.amDepth>.44&&x.amSpread<17&&
          x.n<14&&x.spread<1.2&&x.len>.19&&x.dd> -5&&x.range<6&&x.z>750){
          ev('effect.distortion',.44+.1*inc(x.amDepth,.44,.80),'粗糙音待核。功率包络约每秒起伏 '+
            Math.round(x.amHz)+' 次，相对调幅深度 '+rnd(x.amDepth,2)+'，'+hnr+
            '。可能有快速颤响。颤音效果器和叠声也可能产生这种现象，具体音效需对照示范。','cue');
          continue;
        }
        if(!mix&&x.f>=95&&x.c>.48&&x.b> -24&&x.n<7&&x.z>1150){
          if(x.a> -7&&x.dd> -3&&(x.rough>=18||x.n<3)&&x.h<10) {
            ev('effect.distortion',.48+.13*inc(x.rough,15,65),hnr+'，'+alpha+'，谱平坦度 '+rnd(x.b,1)+' dB。只能提示粗糙音色。');
          } else if(x.h>=3.8&&x.rough<28&&x.b> -21&&x.spread<1.25&&x.dd<3){
            ev('tone.breathy',.50+.13*inc(x.b,-18,-5),hnr+'，谱平坦度 '+rnd(x.b,1)+' dB，'+h+'。底噪也会降低周期性。');
          }
        }
        if(!mix&&x.f>1050&&x.spread<.7&&x.n>9&&x.h>6&&x.c>.86)ev('reg.whistle',.48,
            '极高音约 '+hz+'，'+hnr+'。先排除泛音和八度错误。');
        if(!b.enough||x.spread>2.1||x.rough>39||x.range>9||x.f<98||x.f>970||
            x.n<(mix?.2:3)||x.c<(mix?.71:.61)||x.dd<(mix?-5.2:-16))continue;
        const hi=b.span>=4&&x.m>=b.m+Math.max(2.3,.29*b.span);
        const nearTop=hi&&x.m>=b.hi-.8;
        const loud=x.dd>Math.max(2.1,.42*(b.dh-b.dl));
        const clear=x.n>(mix?1.5:6)&&x.spread<1.65;
        const ring=x.a> -9&&x.da>=3.4&&x.z>=Math.max(1000,b.z*1.07);
        const quality=.08*inc(x.c,.64,.94)+.06*inc(x.n,1,15);
        const neither=x.h> -11&&x.h<13;
        const twang=clear&&ring&&x.n>(mix?4.5:7)&&x.a> -5.4&&x.z>Math.max(1180,b.z+210)&&x.da>5.8&&x.c>.8;
        const belt=hi&&clear&&loud&&x.a> -10&&x.da>=3.1&&x.h<4.5&&x.z>b.z*.98&&x.c>.78&&x.n>(mix?2.5:6);
        let reg='',weak;
        if(b.span>=4&&!used.has('reg')){
          if(!mix&&hi&&x.h>=6&&x.dd>=-1.5&&x.a< -4&&x.n>=10&&x.f>=205) {
            weak=contrast(x,s=>s.h>=11&&s.a<b.a-2&&s.dd< -2.6&&s.z<b.z*1.07&&
              x.db-s.db>=4.5&&x.db-s.db<=15&&x.a-s.a>3.5&&x.h<s.h-1.5&&x.z>s.z*1.15);
          }
          if(weak)reg='reg.reinforced_falsetto';
          else if(hi&&x.h>=11&&x.da< -2&&x.dd< -2.6&&x.z<b.z*1.07&&x.spread<1.15)reg='reg.falsetto';
          else if(hi&&x.h>=6.5&&x.da<.8&&x.dd<=1&&clear&&x.z<b.z*1.03&&x.n>(mix?5:10)) reg='reg.head';
          else if(hi&&neither&&clear&&x.dd> -6&&x.da> -5.5&&x.da<16&&x.c>(mix?.78:.68)){
            if(x.h< -2.8&&x.dd>.9&&x.a> -15)reg='reg.chest_mix';
            else if(x.h>=5.5&&x.dd<1.5&&x.n>(mix?3:7))reg='reg.head_mix';
            else if(x.h>=-2.8&&x.h<=6.5&&x.da>=-3.5&&Math.abs(x.dd)<5.5)reg='reg.mix';
          }
          else if(x.m<b.m-1.5&&x.h<Math.min(11,b.h+1.5)&&x.a> -28&&x.n>(mix?9:8)&&x.dd> -4.5&&x.c>.78&&x.spread<=1.2)reg='reg.chest';
        }
        if(reg){
          const text=hz+'，'+db+'，'+h+'，'+alpha+'。元音会影响谐波。';
          if(weak){
            ev(reg,.41+quality,'强化假声待核。与 '+rnd(weak.start+(ctx.origin||0),2)+' 秒的偏轻假声候选相差 '+
              Math.round(Math.abs(weak.m-x.m)*100)+' 音分。此处电平高 '+rnd(x.db-weak.db,1)+' dB，高低频能量比高 '+
              rnd(x.a-weak.a,1)+' dB，'+h+'。头声、偏头混及换元音都有可能。','cue',weak);
          }else ev(reg,.46+quality,text);
          if(!hasHarmonicShape&&reg.includes('mix')&&Math.abs(x.dd)>=3&&b.dh-b.dl>5&&!used.has('dynamics')){
            ev(x.dd>0?'dynamics.strong_mix':'dynamics.light_mix',.41+quality,
              '混声候选中的相对强弱。'+hz+'，'+db+'，'+alpha+'。');
          }
        }
        if(!mix&&hi&&x.f>=350&&x.f<=660&&x.h3Peak>=2.5&&x.clusterDb>=-15&&
           x.n>=10&&x.dd<5&&!belt&&!used.has('tone')){
          const peer=contrast(x,s=>Math.abs(s.db-x.db)<=3&&x.clusterDb-s.clusterDb>=4&&x.h3Peak-s.h3Peak>=6);
          if(peer)ev('tone.pharyngeal',.39+quality*.5,
            '咽音色彩待核。第三谐波比前两者中较强者高 '+rnd(x.h3Peak,1)+' dB，2.5–3.5 kHz 频带占比较 '+
            rnd(peer.start+(ctx.origin||0),2)+' 秒附近的同音高片段高 '+rnd(x.clusterDb-peer.clusterDb,1)+
            ' dB。胸声和元音也可产生同样谱形，不能确认咽部发力或具体唱法。','cue',peer);
        }
        if(!mix&&b.span>=2.5&&x.c>.88&&x.n>=17&&x.b< -28&&x.rough<14&&
           x.len>=.21&&x.h<8&&x.h> -11&&x.a> -27&&x.dd> -4&&x.spread<.85&&x.range<4&&
           !twang&&reg!=='reg.falsetto'&&reg!=='reg.reinforced_falsetto'){
          ev('tone.clear',.43+quality*.5,hnr+'，谱平坦度 '+rnd(x.b,1)+' dB。周期性较强，听听元音中是否仍有气流噪声。');
        }
        if(twang) {
          ev('tone.twang',.45+quality,alpha+'，较本段 '+signed(x.da)+' dB，质心 '+Math.round(x.z)+' Hz。明亮也可能来自元音或均衡处理。');
        }
        if(belt){
          ev('style.belt',.51+quality+.06*inc(x.dd,3,8),hz+'，'+db+'，'+alpha+'。听起来有强声的特征，无法判断实际用力程度。');
          if(x.spread<1.05&&x.range<=5.5&&x.len>=.19&&x.c>(mix?.92:.81)&&x.n>(mix?6:8)){
            if(twang&&x.a>=-4&&x.da>7&&!used.has('tone')){
              ev('style.twangy_belt',.39+quality,'Belting 与 Twang 线索同时出现，'+alpha+
                '，质心 '+Math.round(x.z)+' Hz。请排除均衡器、麦距及辅音影响。','cue');
            }else if(reg==='reg.chest_mix'&&x.a<=-5.5&&x.dd>=4&&x.h< -4){
              ev('style.chesty_belt',.39+quality,'强声中出现偏胸听感，'+db+'，'+h+'，'+alpha+
                '。请与同元音较轻的版本对照。','cue');
            }else if(reg==='reg.mix'&&x.h>=-2&&x.h<=4&&!twang){
              ev('style.mix_belt',.38+quality,'本窗同时符合混声与强声候选，'+db+'，'+h+
                '。这是两类听感叠加，不能据此换算胸头比例。','cue');
            }
          }
        }
        if(nearTop&&clear&&x.h< -3.5&&x.dd>Math.max(2.8,.33*(b.dh-b.dl))&&x.a> -14&&x.da>1.1&&x.c>.81&&x.n>(mix?3:6)){
          const increase=prev&&prev.c>.63&&x.start-prev.end<.04?(x.db-prev.db):null;
          const surging=increase!==null&&increase>3.4&&(x.m-prev.m>.8||x.range>3);
          // A level and brightness rise is common in deliberate strong notes.
          // With measured harmonics require an abrupt, less periodic attack.
          const rougher=prev&&prev.n-x.n>=3;
          if(hasHarmonicShape?surging&&rougher:surging||(x.dd>=5&&x.da>=2&&x.h< -5.5)){
            emit('review.shout_like',x,.60+quality,hz+'，'+db+'，'+(surging?'较前窗增加 '+rnd(increase,1)+' dB':alpha)+'。有喊感的可能，也可能是刻意的强声。','review');
          }
        }
      }
    }
    const result=[];
    for(const rows of pool.values()){
      rows.sort((a,b)=>a.out.start-b.out.start);
      let last=null,method='';
      for(const {out:r,type} of rows) {
        if(last&&r.start<=last.end+.035&&method===type){
          last.end=Math.max(last.end,r.end);
          if(r.score>last.score){last.score=r.score;last.evidence=r.evidence;if(r.compare)last.compare=r.compare;}
        } else {
          result.push(last=r);method=type;
        }
      }
    }
    // Resolve conflicting register hypotheses generated by overlapping windows.
    // Transition events (flip, smooth) are not steady-state register choices.
    const ordered=result.sort((a,b)=>a.start-b.start||b.score-a.score);
    const steady=r=>/^reg\.(chest|head|falsetto|reinforced_falsetto|mix|chest_mix|head_mix|whistle)$/.test(r.id);
    const prior=[];
    for(const r of ordered){
      if(!steady(r))continue;
      const p=prior[prior.length-1];
      if(p&&p.end>r.start){
        const boundary=rnd((Math.min(p.end,r.end)+r.start)/2);
        if(r.end-boundary<.135 || boundary-p.start<.135){
          if(r.score>p.score+.03){p.end=-1;prior.pop();}
          else{r.end=-1;continue;}
        }else{p.end=boundary;r.start=boundary;}
      }
      prior.push(r);
    }
    return ordered.filter(r=>r.end>r.start).sort((a,b)=>a.start-b.start||b.score-a.score);
  }
  return {detect,template};
})();
function detectTech(frames,ctx={}){
 const raw=voiceToneV1.detect(frames,ctx);
 // The UI combines personal model output before running this once.
 if(ctx.deferHigh||!Array.isArray(frames))return raw;
 const engine=typeof VoiceHigh!=='undefined'?VoiceHigh:typeof require==='function'?require('./high.js').VoiceHigh:null;
 return engine?engine.integrate(frames,raw,ctx.words||ctx.segments||[],ctx.mode||'mix',ctx).events:raw;
}
function makeTechTemplate(frames,id,start,end,ctx={}){return voiceToneV1.template(frames,id,start,end,ctx);}
if(typeof module!=='undefined'&&module.exports)Object.assign(module.exports,{detectTech,makeTechTemplate});
