/*
 * Inputs: regular frames, t sec, f Hz (0 unvoiced), conf 0..1, db RMS dBFS.
 * Score = rule strength × tracking support, never probability or vocal grade.
 * Nakano et al. INTERSPEECH 2006 eqs.12–13 vibrato rate and extent:
 * https://staff.aist.go.jp/m.goto/PAPER/INTERSPEECH2006nakano.pdf
 * Here alternating extrema replace STFT gating. 4–8.5 Hz, >=3 cycles.
 * Mayor et al. (AES 121, 2006) attack/sustain/release/transition concepts:
 * https://mtg.upf.edu/files/publications/a13c70-AES121-omayor-jonada-aloscos.pdf
 * Plateaus and slopes below are score-free proxies, not an HMM.
 * Titze et al. (1999) doi:10.1121/1.426906 Messa di voce envelope.
 * Recording level is not SPL. AGC, backing instruments and changing mic
 * distance can mimic dynamics. All thresholds are engineering choices.
 */
function detectPhrases(frames,ctx={}) {
  if(!Array.isArray(frames)||frames.length<5)return [];
  const mix=ctx.mode!=='dry',N=frames.length,out=[];
  const {abs,min,max,round,log2,sqrt}=Math,sum=x=>x.reduce((s,v)=>s+v,0);
  const avg=x=>sum(x)/(x.length||1),sd=x=>{const m=avg(x);return sqrt(avg(x.map(v=>(v-m)**2)));};
  function q(x,p=.5){if(!x.length)return 0;const z=x.slice().sort((a,b)=>a-b),a=(z.length-1)*p,i=Math.floor(a);return z[i]+(a-i)*(z[min(i+1,z.length-1)]-z[i]);}
  const med=x=>q(x),spread=x=>q(x,.9)-q(x,.1);
  const dt=med(frames.slice(1,101).map((e,i)=>e.t-frames[i].t));
  if(!(dt>0&&dt<=.05))return [];
  const k=t=>max(1,round(t/dt)),t=i=>i<N?frames[max(0,i)].t:frames[N-1].t+dt;
  const norm=(v,v0,v1)=>min(1,max(0,(v-v0)/(v1-v0)));
  const cut=(x,a,b)=>x.slice(max(0,a),min(N,b)),hz=c=>440*2**(c/1200);
  const volume=frames.map(v=>Number.isFinite(v.db)?v.db:-120);
  const conf=frames.map(v=>Number.isFinite(v.conf)?min(1,max(v.conf,0)):0);
  const hi=q(volume,.95),floor=max(-83,min(-42,hi-45));
  const pitch=frames.map((v,i)=>(v.f>=45&&v.f<2400&&volume[i]>floor&&conf[i]>=(mix ? 0.53 : 0.39))?1200*log2(v.f/440):NaN);
  const confSum=new Float64Array(N+1),active=Number.isFinite;
  for(let i=0;i<N;i++)confSum[i+1]=confSum[i]+(active(pitch[i])?conf[i]:0);
  const support=(a,b)=>(confSum[b]-confSum[a])/max(1,b-a);
  function emit(id,a,b,strength,evidence,advice,metrics) {
    a=max(0,a);b=min(N,b);
    if(a>=b||!Number.isFinite(strength))return;
    const score=min(mix ? 0.82 : 0.96,strength*(.64+.36*support(a,b))*(mix ? 0.86 : 1));
    const start=+t(a).toFixed(3),end=+t(b).toFixed(3);
    if(start>=end)return;
    const item={id,start,end,score:+score.toFixed(2),evidence,advice};
    if(metrics)item.metrics=metrics;
    out.push(item);
  }
  // Never bridge silence or a large instantaneous pitch jump.
  for(let i=1;i<N-1;i++)if(active(pitch[i-1])&&active(pitch[i+1])&&abs(pitch[i+1]-pitch[i-1])<95&&(!active(pitch[i])||abs(pitch[i]-pitch[i-1])>260)&&volume[i]>floor){
    pitch[i]=(pitch[i-1]+pitch[i+1])/2;
  }
  const chunks=[];
  for(let a=0;a<N;){
    if(!active(pitch[a])){a++;continue;}
    let b=a+1;
    while(b<N&&active(pitch[b])&&t(b)-t(b-1)<dt*1.6&&abs(pitch[b]-pitch[b-1])<415)b++;
    if(b-a>=k(.065)&&support(a,b)>=(mix ? 0.55 : 0.44))chunks.push({a,b});
    a=b;
  }
  if(!chunks.length)return [];
  const notes=[],vi=new Uint8Array(N),p=pitch.slice(),shape=pitch.slice();
  const syl=(Array.isArray(ctx.words)?ctx.words:[]).filter(w=>w&&Number.isFinite(w.end)&&Number.isFinite(w.start)&&w.end>w.start&&w.text&&Array.from(String(w.text).trim()).length===1).sort((a,b)=>a.start-b.start);
  const bpm=ctx.bpm>=30&&ctx.bpm<=260?Number(ctx.bpm):null;
  const level=volume.map((_,i)=>med(cut(volume,i-k(.025),i+k(.025)+1)));
  const f1=v=>v.toFixed(1),sec=n=>(dt*n).toFixed(2),ms=n=>round(dt*n*1000);
  function smooth(a,b){
    for(let i=a+1;i<b-1;i++){
      const l=pitch[i-1],m=pitch[i],r=pitch[i+1];
      const smoothM=abs(m-med([l,m,r]))>55?med([l,m,r]):m;
      shape[i]=p[i]=(l+2*smoothM+r)/4;
    }
  }
  function extrema(a,b,threshold){
    const turns=[];let dir=0,hi=a,lo=a;
    for(let i=a+1;i<b;i++){
      if(p[i]>p[hi])hi=i;if(p[i]<p[lo])lo=i;
      if(dir>=0&&p[hi]-p[i]>=threshold){
        turns.push(hi);dir=-1;lo=i;
      }else if(dir<=0&&p[i]-p[lo]>=threshold){
        turns.push(lo);dir=1;hi=i;
      }
    }
    if(dir)turns.push(dir>0?hi:lo);
    return turns;
  }
  function vibratos(a,b){
    if((b-a)*dt<.35)return;
    const turns=extrema(a,b,mix?24:17),windows=[];
    for(let i=0;i+6<turns.length;i++){
      const z=turns.slice(i,i+7),d=z.slice(1).map((v,j)=>(v-z[j])*dt);
      const periods=d.slice(1).map((v,j)=>v+d[j]),rate=1/avg(periods);
      if(rate<3.98||rate>8.51||min(...d)<.032||max(...d)>.185||sd(periods)*rate>.17)continue;
      const amp=d.map((v,j)=>abs(p[z[j+1]]-p[z[j]])/2),center=d.map((v,j)=>(p[z[j+1]]+p[z[j]])/2);
      if(med(amp)<(mix?24:17)||med(amp)>150||sd(amp)/med(amp)>.43||spread(center)>max(55,med(amp)))continue;
      const last=windows[windows.length-1];
      if(last&&i<=last.j-1)last.j=i+6;else windows.push({i,j:i+6});
    }
    for(const {i,j} of windows) {
      const z=turns.slice(i,j+1);
      // Parabolic peak interpolation reduces apparent cycle jitter from grid spacing.
      const peaks=z.filter(n=>n>a&&n<b-1).map(n=>{
        const s=p[n-1]-2*p[n]+p[n+1];
        return n+(abs(s)<1e-6?0:min(.5,max(-.5,.5*(p[n-1]-p[n+1])/s)));
      });
      const periods=peaks.slice(2).map((v,h)=>(v-peaks[h])*dt),rate=1/avg(periods);
      if(!(rate>=3.96&&rate<=8.54))continue;
      const amp=med(z.slice(1).map((v,h)=>abs(pitch[v]-pitch[z[h]])/2));
      if(amp>160||amp<(mix?24:17))continue;
      const c0=med(z.map(v=>pitch[v]).filter((_,i)=>i%2===0)),c1=med(z.map(v=>pitch[v]).filter((_,i)=>i%2===1)),mid=(c0+c1)/2;
      const u=max(a,z[0]-k(.25/rate)),v=min(b,z[z.length-1]+k(.25/rate)+1);
      // Stepped trills have more points on two plateaus and steeper edges.
      const plateau=avg(pitch.slice(u,v).map(x=>+(min(abs(x-c0),abs(x-c1))<max(9,amp*.17))));
      const abrupt=med(z.slice(1).map((x,h)=>{
        const d=[];for(let o=z[h]+1;o<=x;o++)d.push(abs(pitch[o]-pitch[o-1]));return max(...d)/(2*amp);
      }));
      const trill=amp>=43&&plateau>.68&&abrupt>.55;
      if(!trill&&(abrupt>.76||plateau>.81))continue;
      const cv=sd(periods)*rate,left=cut(p,max(a,u-k(.38)),u-k(.025));
      const delay=!trill&&left.length>=k(.24)&&spread(left)<42&&abs(med(left)-mid)<55&&v>b-k(.26);
      const score=.95-.28*norm(cv,0,.2)-.1*norm(.72-(v-u)*dt,0,.4);
      const metrics={rateHz:+rate.toFixed(2),extentCents:round(amp),peakToPeakCents:round(amp*2),periodCV:+cv.toFixed(3),centerHz:+hz(mid).toFixed(1),onsetSeconds:+t(u).toFixed(3)};
      const evidence=trill?
        '两个音相距约 '+round(amp*2)+' 音分，每秒交替 '+f1(rate)+' 次，平台帧占 '+round(plateau*100)+'%。':
        '约 '+f1(rate)+' Hz，半幅 ±'+round(amp)+' 音分，中心约 '+round(hz(mid))+' Hz。周期变异系数 '+f1(cv*100)+'%，从 '+(t(u)+(ctx.origin||0)).toFixed(2)+' 秒进入。';
      const adv=trill?'慢速交替唱这两个音，确认每个音都能短暂停稳，再加快。':'回放时听中心音是否稳定。先轻声唱直，再让声音自然起伏，别用下巴带动。';
      emit(trill?'pitch.trill':'pitch.vibrato',u,v,score,evidence,adv,metrics);
      if(delay)emit('pitch.delayed_vibrato',u,v,score-.03,'颤音前至少 '+sec(left.length)+' 秒较平直，'+t(u).toFixed(2)+' 秒起约 '+f1(rate)+' Hz。','同一句分别唱直声收尾和尾颤，选择更符合歌词的版本。',metrics);
      vi.fill(trill?2:1,u,v);
      for(let w=u;w<v;w++)shape[w]=mid;
    }
  }
  function plateaus(a,b){
    const list=[],w=k(.082),tolerance=mix?51:44;
    let i=a;
    while(i+w<=b){
      const x=shape.slice(i,i+w);
      if(spread(x)>tolerance){i++;continue;}
      let j=i+w,first=med(x),center=first;
      while(j<b&&abs(shape[j]-center)<tolerance){
        if((j-i)%w===0)center=med(shape.slice(max(i,j-2*w),j));
        if(abs(center-first)>65)break;
        j++;
      }
      let c=med(shape.slice(i,j)),old=list[list.length-1];
      if(old&&abs(c-old.c)<53&&i-old.b<=k(.04)){
        old.b=j;old.c=med(shape.slice(old.a,j));
      }else if(j-i>=w)list.push({a:i,b:j,c});
      i=j;
    }
    return list;
  }
  function slides(a,b){
    const slopes=[];
    let i=a;
    while(i<b-1){
      if(vi[i]||vi[i+1]||abs(shape[i+1]-shape[i])<dt*165){i++;continue;}
      let sign=Math.sign(shape[i+1]-shape[i]),v=i+1,anchor=v;
      while(v+1<b&&!vi[v+1]&&(v+1-i)*dt<.95){
        const step=(shape[v+1]-shape[v])*sign;
        if(step< -16||(shape[v+1]-shape[anchor])*sign< -28||v-anchor>k(.06))break;
        v++;if((shape[v]-shape[anchor])*sign>1)anchor=v;
      }
      v=anchor;
      const n=v-i,d=abs(shape[v]-shape[i]),steps=[];
      for(let j=i;j<v;j++)steps.push(abs(shape[j+1]-shape[j]));
      if(dt*n>=(mix ? 0.12 : 0.067)&&d>=(mix?154:86)&&d<=1100&&d/(dt*n)>=260&&d/sum(steps)>(mix ? 0.83 : 0.75)
          &&max(...steps)<(mix ? 0.31 : 0.49)*d&&max(...steps)<(mix?149:210)&&steps.filter(x=>x>2).length>=max(4,.31*n)
          &&(!mix||support(i,v+1)>=.67))slopes.push({a:i,b:v+1,d,sign});
      i=max(v,i+1);
    }
    // Slow modulation outside the vibrato gate is not a chain of glissandi.
    for(let h=0;h+3<slopes.length;h++){
      const four=slopes.slice(h,h+4);
      const widths=four.map(x=>x.b-x.a),heights=four.map(x=>x.d);
      if(avg(widths)*dt<.23&&avg(heights)<230&&sd(widths)<.16*avg(widths)&&sd(heights)<.18*avg(heights)
          &&four.every((x,j)=>!j||(x.a-four[j-1].b<=k(.04)&&x.sign!==four[j-1].sign)))for(const x of four)x.mod=true;
    }
    const stable=(s,e)=>e-s>=k(.092)&&spread(shape.slice(s,e))<53;
    for(let h=0;h<slopes.length;h++){
      const op=slopes[h],next=slopes[h+1],u=op.a,v=op.b,up=op.sign>0;
      if(op.mod)continue;
      let l=max(a,u-k(.16)),r=min(b,v+k(.16));
      const prev=stable(l,u)&&abs(shape[u]-med(shape.slice(l,u)))<65,after=stable(v,r)&&abs(shape[v-1]-med(shape.slice(v,r)))<65;
      let body=(up?'上行 ':'下行 ')+round(op.d)+' 音分，'+round(hz(shape[u]))+' → '+round(hz(shape[v-1]))+' Hz，历时 '+ms(v-u)+' 毫秒。';
      const sc=.7+.16*norm(op.d,95,350)+.08*norm((v-u)*dt,.08,.2);
      emit(up?'pitch.slide_up':'pitch.slide_down',u,v,sc,body,'分别录一次直接落到目标音、一次保留滑行的版本，比较哪一种更合拍。');
      if(prev&&after&&v-u>=k(.09)){
        emit('pitch.portamento',u,v,sc-.02,'两端各有约 '+ms(min(u-l,r-v))+' 毫秒较平稳的音。'+body,'先分别唱准两个音，再连成顺滑、可控的过渡。');
      }else if(up&&u-a<=k(.085)&&after&&abs(shape[v-1]-med(shape.slice(v,r)))<60){
        emit('pitch.scoop',u,v,sc,'起音从下方滑入，随后稳定在约 '+round(hz(med(shape.slice(v,r))))+' Hz。'+body,'用同一个字直接唱到目标音，再加回滑音，检查字头是否拖拍。');
      }else if(!up&&b-v<=k(.09)&&prev&&op.d<600){
        emit('pitch.drop',u,v,sc,'音尾'+body,'将收尾处的中心音多保持片刻，再对听带下滑的版本。');
      }
      if(next&&next.sign!==op.sign&&next.a-v<=k(.11)&&next.b-u<k(.65)&&prev&&stable(next.b,min(b,next.b+k(.15)))&&abs(shape[next.b-1]-shape[u])<50){
        emit('pitch.bend',u,next.b,.78,'单次偏离约 '+round(op.d)+' 音分，在 '+ms(next.b-u)+' 毫秒内回到邻近的中心音。','用一个元音慢唱，听清离开中心音和返回的位置。');
      }
    }
  }
  function dynamics({a,b,c}){
    const n=b-a;
    if(n<k(.4))return;
    const center=round(hz(c)),vibrating=vi.subarray(a,b).includes(1);
    let start=-1;
    for(let i=a;i<=b;i++){
      if(i<b&&!vi[i]){
        if(start<0)start=i;
      }else if(start>=0){
        if(i-start>=k(mix ? 0.6 : 0.43)){
          const range=spread(pitch.slice(start,i));
          if(range<41)emit('pitch.straight',start,i,.87,'持续 '+sec(i-start)+' 秒，中间 80% 的音高分布宽度约 '+round(range)+' 音分。','听音芯能否保持平稳，试着在同一音高放轻收尾。');
        }
        start=-1;
      }
    }
    const edge=k(min(.18,n*dt/4)),drift=med(shape.slice(b-edge,b))-med(shape.slice(a,a+edge));
    if(n>=k(.78)&&!vi.subarray(a,b).includes(2))emit('dynamics.sustain',a,b,.88,'中心约 '+center+' Hz，保持 '+sec(n)+' 秒，首尾中心差 '+(round(drift)>0?'+':'')+round(drift)+' 音分'+(vibrating?'，已平滑周期起伏。':'。'),'在舒适音区录下长音前后两段，对听音高与音色是否一致。',{centerHz:center,driftCents:round(drift)});
    if(vi.subarray(a,b).includes(2))return;
    const s=a+k(.045),e=b-k(.045),block=max(1,k(.065)),z=[];
    for(let i=s;i<=e-block;i+=block)z.push(med(level.slice(i,i+block)));
    const peak=z.indexOf(q(z,1)),last=z.length-1;
    function arm(u,v,d) {
      if((v-u)*block*dt<.38)return 0;
      const diff=(z[v]-z[u])*d;
      if(diff<(mix?7:5))return 0;
      let backward=0,active=0;
      for(let i=u+1;i<=v;i++){
        const jump=d*(z[i]-z[i-1]);
        if(jump>diff*.62)return 0;
        backward+=max(-jump,0);
        if(jump>.08)active++;
      }
      if(backward>diff*.42||active<.5*(v-u))return 0;
      emit(d>0?'dynamics.crescendo':'dynamics.decrescendo',s+u*block,s+(v+1)*block,.81,'约 '+sec((v-u)*block)+' 秒内录音电平'+(d>0?'上升 ':'下降 ')+f1(diff)+' dB，音高中心约 '+center+' Hz。','保持话筒距离，试着让强弱变化更均匀，回听音高是否随之改变。');
      return diff;
    }
    const up=arm(0,peak,1),down=arm(peak,last,-1);
    if(up&&down&&n>=k(1.15)&&abs(drift)<45){
      emit('dynamics.messa',a,b,.89,'约 '+center+' Hz 持续 '+sec(n)+' 秒，电平先增加 '+f1(up)+' dB，再减小 '+f1(down)+' dB。','用固定麦距录同一元音，检查渐弱阶段能否平稳回到起始响度。',{upDb:+f1(up),downDb:+f1(down),centerHz:center});
    }
  }
  function ornaments(a,b,list){
    for(let i=0;i<list.length;i++){
      const n=list[i],next=list[i+1];
      dynamics(n);
      if(next&&!mix&&n.b-n.a<=k(.13)&&next.b-next.a>=k(.29)&&next.a-n.b<=k(.035)&&abs(next.c-n.c)>=90&&abs(next.c-n.c)<=350&&n.a<=a+k(.04)){
        emit('pitch.grace',n.a,next.a,.58,'主音前出现约 '+ms(n.b-n.a)+' 毫秒的短音，两音相距 '+round(abs(next.c-n.c))+' 音分。需核对旋律。','对照原曲看它是否为倚音。暂时去掉短音，再加回去比较节奏。');
      }
    }
    const lim=min(.245,bpm?60/bpm*.48:.21);
    for(let i=0;i+2<list.length;){
      let j=i+1;
      while(j<list.length){
        const n=list[j-1],next=list[j];
        if(next.a-n.b>k(.085)||(n.b-n.a)*dt>lim||abs(n.c-next.c)<76||abs(n.c-next.c)>402)break;
        j++;
      }
      if(j-i>=4){
        const u=list[i].a,v=min(list[j-1].a+k(lim),list[j-1].b);
        if(spread(list.slice(i,j).map(n=>n.c))>192)emit('pitch.run',u,v,.77,sec(v-u)+' 秒内约有 '+(j-i)+' 个短音相连。'+(bpm?'参考速度 '+round(bpm)+' BPM。':'未提供节拍。'),'先把短音逐个唱准，再分组连起来。录音中应能听清每个落点。');
      }
      i=j;
    }
    if(list.length>=3&&b-a>k(.68)&&list.every((n,i)=>n.b-n.a>=k(.105)&&(!i||(n.a-list[i-1].b<=k(.095)&&abs(n.c-list[i-1].c)>=80)))){
      emit('phrasing.legato',a,b,.67,sec(b-a)+' 秒内约 '+list.length+' 个相邻音之间未检测到明显无声间隔。','先用单元音把旋律连起来，换回歌词时保留原来的连贯性。');
    }
  }
  // Context-dependent articulation cues. Suppress breath and onset judgements
  // in mix mode, where velocity and high-frequency noise may come from drums.
  function breathNoise(i){
    const x=frames[i];
    return !active(pitch[i])&&x.db>max(-62,hi-37)&&x.db<hi-3&&x.flat>.073&&x.centroid>850&&x.centroid<4600;
  }
  function boundaries(prev,a,b,next) {
    if(mix||b-a<k(.15))return;
    const l=prev?prev.b:0,r=next?next.a:N;
    let i=a,j=b;while(i>max(l,a-k(.26))&&breathNoise(i-1))i--;while(j<min(r,b+k(.22))&&breathNoise(j))j++;
    const entry=med(level.slice(a+k(.06),min(b,a+k(.14))));
    if(a-i>=k(.055)&&a-i<=k(.22)){
      emit('boundary.airy_onset',i,min(a+k(.09),b),.71,'稳定音高前有 '+ms(a-i)+' 毫秒的宽带气流样噪声。可能来自送气声母。','对照同音高的单元音起音，排除辅音造成的气声。');
    }else if(a-l>=k(.12)&&q(volume.slice(a-k(.10),a-k(.025)),.75)<entry-16){
      const rise=level[a+k(.025)]-level[a-k(.025)];
      const length=level.slice(a,min(a+k(.16),b)).findIndex(v=>v>=entry-2);
      if(rise>=17&&length>=0&&length<k(.035)){
        emit('boundary.hard_onset',a-k(.03),a+k(.1),.69,'字头约 '+ms(k(.025)*2)+' 毫秒内电平上升 '+f1(rise)+' dB。可能是辅音或剪辑。','同音量用元音单独起音一次，检查是否仍有明显冲击声。');
      }else if(length>=k(.035)&&length<=k(.13)&&level[a]<=entry-5){
        emit('boundary.smooth_onset',a,min(b,a+k(.15)),.63,'约 '+ms(length)+' 毫秒后进入稳定电平，未见持续气流前导。','保留这个字头，再加回原词比较起音。');
      }
    }
    let h=a;while(h<min(b,a+k(.22))&&frames[h].f<103&&frames[h].hnr<10)h++;
    if(h-a>=k(.058)&&h<b-k(.13)&&med(cut(pitch,h+k(.06),h+k(.13)))-med(pitch.slice(a,h))>550&&spread(pitch.slice(a,h))>55){
      emit('boundary.fry_onset',a,h+k(.07),.58,'开头约 '+ms(h-a)+' 毫秒呈低频且周期不稳，后续音高升高。需排除低音误跟踪。','对听原声中的瞬间颗粒感，比较直接进入清晰元音的版本。');
    }
    if(j-b>=k(.055)&&j-b<=k(.19)&&r-j>=k(.075)){
      emit('boundary.airy_release',b-k(.06),j,.67,'末端音高消失后，仍有约 '+ms(j-b)+' 毫秒的气流样噪声。','对照纯元音与带辅音的收尾，区分气声和字尾摩擦音。');
    }else if(r-b>=k(.17)&&level[b-k(.03)]-level[b+k(.025)]>20&&level[b-k(.085)]-level[b-k(.03)]<4){
      emit('boundary.cutoff',b-k(.10),b+k(.045),.79,'约 '+ms(k(.03)+k(.025))+' 毫秒内电平降低 '+f1(level[b-k(.03)]-level[b+k(.025)])+' dB。请排除剪辑或降噪。','比较迅速停音与逐渐收轻的效果。');
    }
    if(next&&r-b>=k(.28)&&r-b<=k(2.2)){
      let first=-1;
      for(let z=b;z<=r;z++){
        if(z<r&&breathNoise(z)){if(first<0)first=z;}
        else if(first>=0){
          if(z-first>=k(.14)&&first-b>=k(.045)&&r-z>=k(.04)){
            emit('phrasing.breath',first,z,.69,'两段演唱之间出现 '+ms(z-first)+' 毫秒的气流样噪声，可能是可闻换气。','回放停顿，区分吸气声和背景噪声，再决定是否调整换气位置。');break;
          }
          first=-1;
        }
      }
    }
  }
  for(let i=0;i<chunks.length;i++){
    const {a,b}=chunks[i];smooth(a,b);vibratos(a,b);slides(a,b);
    const list=plateaus(a,b);for(const note of list)notes.push(note);
    ornaments(a,b,list);boundaries(chunks[i-1],a,b,chunks[i+1]);
  }
  if(!mix)for(let i=0;i+2<chunks.length;i++){
    const list=chunks.slice(i,i+3),io=[list[1].a-list[0].a,list[2].a-list[1].a],space=avg(io);
    if(sd(io)>.18*space||space>k(.72)||space<k(.13))continue;
    if(list.some((n,h)=>n.b-n.a>space*.65||(h<2&&n.b>list[h+1].a-k(.055))))continue;
    emit('phrasing.staccato',list[0].a,list[2].b,.72,'三个短音的平均起音间隔约 '+ms(space)+' 毫秒，有声音长均不足间隔的 65%。','打拍复听每个字的收尾，确认空隙是否符合想要的律动。');i+=2;
  }
  const at=s=>min(N,max(0,round((s-t(0))/dt)));
  let idx=0;
  const groups=[];
  for(const word of syl){
    let a=at(word.start),b=at(word.end);
    if(b<=a)continue;
    while(idx<notes.length&&notes[idx].b<=a)idx++;
    const centers=[];
    for(let j=idx;j<notes.length&&notes[j].a<b;j++){
      const n=notes[j];if(min(n.b,b)-max(n.a,a)>=k(.07)&&(!centers.length||abs(n.c-centers[centers.length-1])>75))centers.push(n.c);
    }
    if(centers.length>=2&&centers.length<=12&&support(a,b)>.58&&spread(centers)>75){
      emit('pitch.melisma',a,b,.75,'对齐的单字内约有 '+centers.length+' 个可区分的音高，时长 '+sec(b-a)+' 秒。请复核字界。','先慢唱每一个落点，再用同一韵母连起来。');
    }
    const vals=level.slice(a,b).filter((_,i)=>active(pitch[a+i]));
    if(vals.length>=k(.08))groups.push({a,b,db:q(vals,.75)});
  }
  for(let j=1;j+1<groups.length;j++){
    const l=groups[j-1],m=groups[j],r=groups[j+1];
    if(m.a-l.b>k(.36)||r.a-m.b>k(.36))continue;
    const delta=m.db-max(l.db,r.db);
    if(delta>=(mix?4.8:3.7))emit('dynamics.accent',m.a,m.b,.79,'这个字的上四分位电平比两侧都高，差值至少 '+f1(delta)+' dB。','对照歌词语义，试着把重音移到相邻字，比较哪版更自然。');
  }
  return out.sort((a,b)=>a.start-b.start||b.score-a.score);
}
if(typeof module!=='undefined'&&module.exports)module.exports.detectPhrases=detectPhrases;
