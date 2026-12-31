/* PCM mono 16 kHz. Standalone in a Worker and in Node. No global mutable state.
 * dry: time-domain YIN difference, CMNDF, first plausible minimum & interpolation.
 *   de Cheveigné and Kawahara 2002 https://pubmed.ncbi.nlm.nih.gov/12002874/
 * mix: local spectral peaks and harmonic salience inspired by Salamon & Gómez
 *   2012 https://mtg.upf.edu/node/2436 with our own candidate scoring and
 *   Viterbi-type continuity costs; not a port of MELODIA or a source separator.
 * HNR: 10 log10(r/(1-r)) after Boersma 1993, using a local fractional-lag NCC;
 *   not Praat-equivalent. H1-H2 is raw, not formant-corrected. All three spectral
 *   measures and HNR reflect the input mixture, not isolated vocal physiology.
 * conf is a heuristic quality index, not a probability. No frequency marks a
 *   specific vocal register. Pitch range roughly 55 to 1600 Hz.
 */
function extract(samples, sr, mode = 'mix', progress = () => {}) {
  if (!samples || !Number.isFinite(sr) || sr !== 16000)
    throw new Error('请先将单声道音频重采样到 16000 Hz。');
  const dry = mode === 'dry';
  const hop = 160, win = 1024, N = 2048, bins = N/2;
  const len = samples.length, count = Math.ceil(len/hop);
  const minHz=55,maxHz=1600;
  const frames=[], states=[];
  const clamp = (v,l=0,h=1)=>Math.min(h,Math.max(l,v));
  const x=new Float64Array(win), hann=new Float64Array(win);
  const re=new Float64Array(N),im=new Float64Array(N),p=new Float64Array(bins);
  const cos=new Float64Array(bins),sin=new Float64Array(bins),rev=new Uint16Array(N);
  for(let i=0;i<win;i++) hann[i]=0.5-0.5*Math.cos(2*Math.PI*i/win);
  for(let i=0;i<bins;i++) {
    cos[i]=Math.cos(Math.PI*i/bins);
    sin[i]=-Math.sin(Math.PI*i/bins);
  }
  for(let i=1;i<N;i++)rev[i]=(rev[i>>1]>>1)|((i&1)<<10);
  // Centered analysis frame. Partial frames are zero padded.
  function spectrum(center, dst) {
    let a=Math.max(0,win/2-center),b=Math.min(win,len+win/2-center);
    let bias=0,rms=0;
    x.fill(0);
    for(let j=a;j<b;j++){
      const s = samples[center-win/2+j];
      const v = Number.isFinite(s)?s:0;
      x[j]=v; bias+=v;
      if(j>=win/2-240 && j<win/2+240)rms+=v*v;
    }
    const n=Math.max(1,Math.min(b,win/2+240)-Math.max(a,win/2-240));
    dst.db=10*Math.log10(Math.max(1e-12,rms/n));
    if(dst.db<=-98) return false;
    bias/=Math.max(1,b-a);
    im.fill(0); re.fill(0);
    for(let j=a;j<b;j++)re[rev[j]]=(x[j]-=bias)*hann[j];
    for(let h=1;h<N;h*=2) {
      const step=bins/h;
      for(let i=0;i<N;i+=2*h)for(let j=i,k=0;j<i+h;j++,k+=step) {
        let u=j+h, a=cos[k]*re[u]-sin[k]*im[u], b=cos[k]*im[u]+sin[k]*re[u];
        re[u]=re[j]-a; im[u]=im[j]-b; re[j]+=a;im[j]+=b;
      }
    }
    let lo=0,hi=0,cluster=0,sum=0,weighted=0,log=0;
    for(let j=0;j<bins;j++) {
      let e=re[j]*re[j]+im[j]*im[j];
      p[j]=e;
      if(j<7||j>=960)continue;
      if(j<128)lo+=e;else hi+=e;
      if(j>=320&&j<448)cluster+=e;
      const amp=Math.sqrt(e);
      weighted+=amp*j;sum+=amp;
      log+=Math.log(e+1e-18);
    }
    if(hi+lo<1e-10)return false;
    dst.bright=clamp(10*Math.log10((hi+1e-16)/(lo+1e-16)),-90,90);
    // Relative power in 2.5–3.5 kHz. This is not a measured formant frequency.
    dst.clusterDb=clamp(10*Math.log10((cluster+1e-16)/(hi+lo+1e-16)),-100,0);
    dst.centroid=weighted/sum*sr/N;
    dst.flat=clamp(Math.exp(log/953)/((hi+lo)/953));
    return true;
  }
  function powerAt(hz) {
    const q=hz*N/sr,i=q|0;
    return p[i]+(q-i)*(p[i+1]-p[i]);
  }
  function h12(f) {
    return clamp(10*Math.log10((powerAt(f)+1e-16)/(powerAt(2*f)+1e-16)),-70,70);
  }
  function h3Peak(f) {
    const ref=Math.max(powerAt(f),powerAt(2*f));
    return clamp(10*Math.log10((powerAt(3*f)+1e-16)/(ref+1e-16)),-70,70);
  }
  // Track overtones by order rather than a fixed 1 kHz boundary. When F0
  // passes 500 Hz, H2 must stay on the same side of this measurement.
  function harmonicShape(dst,f) {
    let a=powerAt(f),b=powerAt(2*f),ref=Math.max(a,b,1e-16),sum=0,peaks=0;
    let upto=Math.min(8,Math.floor(7450/f));
    for(let h=3;h<=upto;h++){
      const hz=h*f, e=powerAt(hz), w=Math.min(.30*f,85);
      sum+=e;
      if(e>ref*.0016 && e>4*Math.max(powerAt(hz-w),powerAt(hz+w)))peaks++;
    }
    dst.upperDb=clamp(10*Math.log10((sum+1e-16)/(a+b+1e-16)),-90,60);
    dst.upperCount=peaks;
  }
  // 128 ms, 1 kHz power envelope. Three cascaded box filters before
  // decimation attenuate fold-over of periodic energy into the modulation band.
  // Measures modulation of broadband power, not a modulation power spectrum
  // of the spectrogram. Independent from the 100 fps output sampling grid.
  const env=dry?new Float32Array(Math.floor(len/16)):null;
  const envTaper=Float64Array.from({length:128},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/128));
  const envBins=Float64Array.from({length:16},(_,i)=>2*Math.cos(2*Math.PI*(i+4)/128));
  const tempEnv=new Float64Array(128);
  if(dry){
    const d0=new Float64Array(16),d1=new Float64Array(16),d2=new Float64Array(16);
    let p=0,r=0,t=0;
    for(let k=0;k<len;k++){
      const j=k&15,v=Number.isFinite(samples[k])?samples[k]**2:0;
      p+=v-d0[j]; d0[j]=v;
      r+=p-d1[j]; d1[j]=p;
      t+=r-d2[j]; d2[j]=r;
      if(j===15)env[k>>4]=Math.max(0,t/4096);
    }
  }
  function modulation(i,dst){
    const start=i*10-64;
    if(!dry||dst.f<190||dst.conf<.55||start<0||start+128>env.length)return;
    let mean=0,sum=0;
    for(let j=0;j<128;j++){sum+=envTaper[j]*env[start+j];mean+=envTaper[j];}
    if(sum<=1e-9)return;
    mean=sum/mean;
    for(let j=0;j<128;j++)tempEnv[j]=(env[start+j]-mean)*envTaper[j];
    let best=0,k=0;
    for(let h=0;h<envBins.length;h++){
      let a=0,b=0,c=envBins[h];
      for(let j=0;j<128;j++){let v=tempEnv[j]+c*a-b;b=a;a=v;}
      const energy=a*a+b*b-c*a*b;
      if(energy>best){best=energy;k=h+4;}
    }
    dst.amDepth=clamp(2*Math.sqrt(best)/sum);
    dst.amHz=dst.amDepth>=.04?k*1000/128:0;
  }
  const maxLag=Math.ceil(sr/minHz), minLag=Math.floor(sr/maxHz);
  const cm=new Float64Array(maxLag+2), rawDifference=new Float64Array(maxLag+2);
  const periods=[],threshold=.14,minConfidence=.54;
  function yin(dst,index) {
    const L=544, start=176;
    let cumulative=0;
    cm[0]=1;
    for(let lag=1;lag<=maxLag+1;lag++){
      let d=0;
      for(let i=start,j=start+lag;i<start+L;i++,j++){
        const v=x[i]-x[j];
        d+=v*v;
      }
      cumulative+=d; rawDifference[lag]=d;
      cm[lag]=cumulative>1e-18? d*lag/cumulative:1;
    }
    let k=-1;
    for(let lag=minLag;lag<=maxLag;lag++) {
      if(cm[lag]>cm[lag-1]||cm[lag]>=cm[lag+1])continue;
      if(k<0||cm[lag]<cm[k])k=lag;
      if(cm[lag]<threshold)break;
    }
    if(k<0)return;
    // Interpolate on raw differences to avoid the high-F0 bias of CMNDF.
    const d=rawDifference, curvature=d[k-1]-2*d[k]+d[k+1];
    const delta=clamp(0.5*(d[k-1]-d[k+1])/Math.max(1e-16,curvature),-.5,.5);
    const freq=sr/(k+delta), confidence=clamp(1-cm[k]);
    if(confidence<minConfidence || freq<minHz*.994 ||freq>maxHz*1.01)return;
    dst.f=freq;dst.conf=confidence;dst.h12=h12(freq);dst.h3Peak=h3Peak(freq);harmonicShape(dst,freq);
    // Only revisit YIN's global fallback in noisy, still-tonal frames.
    // Skip the extra peak search when H1 is supported and the whole search
    // range fits in the eight partials already measured by harmonicShape.
    if(cm[k]>=threshold&&dst.flat>.035&&dst.flat<.16&&
       (dst.h12< -12||dst.upperDb>10||freq*8<maxHz))checkPeriod(index,dst,cm[k]);
  }
  function checkPeriod(index,dst,level){
    // Noise can make a multiple of the true period slightly more periodic
    // than the first cycle. Require a distinct, resolved harmonic series.
    const [best,next]=salience();
    if(!best||best.f>maxHz||best.conf<.78||best.score<1.6||best.score-(next?.score||0)<.12||
       Math.abs(best.h12)>16||best.h3Peak< -20||!best.upperCount)return;
    const f=best.f,ref=Math.max(powerAt(f),powerAt(2*f));
    if(!(ref>0))return;
    // Count odd partials of a possible lower octave even on frames that
    // won't be changed. A weak fundamental can otherwise look like noise.
    const half=(powerAt(.5*f)+powerAt(1.5*f)+powerAt(2.5*f))/ref;
    const probe={f,half};
    periods[index]=probe;
    const m=Math.round(f/dst.f);
    if(half>.011||m<2||Math.abs(1200*Math.log2(f/(dst.f*m)))>40)return;
    // A matching YIN trough must independently clear the original floor.
    const center=Math.round(sr/f);
    let lag=center;
    if(center>minLag&&cm[center-1]<cm[lag])lag=center-1;
    if(cm[center+1]<cm[lag])lag=center+1;
    if(1-cm[lag]<minConfidence||cm[lag]>level+.06||cm[lag]>cm[lag-1]||cm[lag]>cm[lag+1])return;
    // Veto a competing series at the old spacing between H1, H2 and H3.
    let rest=0;
    for(let h=1;h<3*m;h++)if(h%m){
      const power=powerAt(f*h/m)/ref;
      if(power>.012)return;
      rest+=power;
    }
    if(rest>.003*3*(m-1))return;
    probe.fix={f,conf:Math.min(dst.conf,best.conf,1-cm[lag]),h12:best.h12,
      h3Peak:best.h3Peak,upperDb:best.upperDb,upperCount:best.upperCount};
  }
  function applyPeriods(gate){
    // A local vote can veto the frame's own proposal, never supply a pitch.
    // Keep both established corrections and unresolved octave evidence.
    periods.forEach(({f,fix},i)=>{
      const dst=frames[i];
      if(!fix||dst.db<gate||dst.correctedFrom||dst.octaveUncertain)return;
      let support=0,energy=0,n=0;
      for(let j=Math.max(0,i-5);j<=i+5&&j<count;j++){
        const other=periods[j];
        if(!other||frames[j].db<gate||Math.abs(1200*Math.log2(other.f/f))>=55)continue;
        if(other.fix&&!frames[j].octaveUncertain)support++;
        energy+=other.half;
        n++;
      }
      if(support>=4&&energy<.007*n)Object.assign(dst,{correctedFrom:dst.f},fix);
    });
  }
  // Taper low-frequency partials to reduce bass dominance.
  function salience() {
    let maxamp=0,peaks=[],total=0;
    for(let j=7;j<800;j++){
      if(p[j]<=p[j-1]||p[j]<p[j+1])continue;
      const a=Math.log(p[j-1]+1e-20),b=Math.log(p[j]+1e-20),c=Math.log(p[j+1]+1e-20);
      const dx=(c-a)*.5/Math.max(1e-16,2*b-a-c);
      const hz=(j+dx)*sr/N;
      const raw=Math.exp(.5*(b+.25*dx*(c-a)));
      const amp=raw*(.16+.84*clamp((hz-80)/110));
      maxamp=Math.max(maxamp,amp); total+=amp*amp;
      peaks.push({hz,amp});
    }
    if(maxamp<=1e-7||maxamp*maxamp<.022*total)return [];
    peaks=peaks.filter(v=>v.amp>maxamp*.065).sort((a,b)=>b.amp-a.amp).slice(0,30);
    for(const pt of peaks) pt.sal=Math.pow(pt.amp/maxamp,.7);
    const candidates=[];
    for(let i=0;i<Math.min(12,peaks.length);i++) for(let h=1;h<=6;h++){
      let f=peaks[i].hz/h;
      if(f<minHz*.994 || f>maxHz*1.01) continue;
      let seen=false;
      for(const c of candidates)if(Math.abs(c.f-f)<Math.max(2,.008*f)){seen=true;break;}
      if(seen)continue;
      let score=0,weights=0,weightedFreq=0,power=0,bits=0,odd=0,upper=0;
      for(let j=0;j<peaks.length;j++) {
        const q=peaks[j], k=Math.round(q.hz/f);
        if (k<1||k>11 || (bits & (1<<k)))continue;
        const dist=Math.abs(q.hz-k*f)/(7+.009*q.hz);
        if(dist>1.9)continue;
        const m=1/(1+dist*dist);
        const w=m*q.sal/(.82+.18*k);
        score+=w;
        if(k%2)odd+=w;
        if(k>1)upper+=w;
        const wf=w*Math.sqrt(k);
        weightedFreq+=wf*q.hz/k;
        weights+=wf;
        power+=q.amp*q.amp*m;
        bits|=1<<k;
      }
      if(!(weights>0))continue;
      f=weightedFreq/weights;
      if(!(bits&2))score*=.73;
      if(odd<.20*score)score*=.67;
      if(f<145)score*=.56+.44*clamp((f-75)/70);
      if(f>850&&upper<.25)score*=.75;
      const concentration=clamp(power/total);
      const conf=clamp(.54*Math.sqrt(concentration)+.35*clamp((score-.45)/1.55)+.11*clamp(upper/.35));
      score=.68*score+.62*Math.sqrt(concentration);
      if(score<.48)continue;
      candidates.push({f,score,conf,h12:h12(f),h3Peak:h3Peak(f)});
    }
    candidates.sort((a,b)=>b.score-a.score);
    const result=[];
    for(const c of candidates) {
      if(result.every(q=>Math.abs(c.f-q.f)>Math.max(4,.026*c.f)))result.push(c);
      if(result.length>=6)break;
    }
    for(const c of result)harmonicShape(c,c.f);
    return result;
  }
  // Viterbi with explicit unvoiced state, retaining raw pitch and vibrato.
  function track() {
    let prev=[{f:0,path:0}];
    for(let i=0;i<count;i++) {
      const now=states[i];
      now.push({f:0,score:0,conf:0,h12:0});
      let best=-Infinity;
      for(let j=0;j<now.length;j++) {
        const a=now[j];
        // Keep the old emission below 1.65. Above it, preserve a small
        // salience difference between a harmonic series and its octave:
        // hard clipping both can let a strong H2 win throughout a note.
        // The extra evidence is bounded at 0.08 per frame, below even
        // one semitone of transition cost. No bias toward a pitch range.
        const excess=Math.max(0,a.score-1.65);
        const emit=a.f===0?0:Math.min(1.65,a.score)-.95+.08*(1-Math.exp(-2*excess));
        let bestPrev=-Infinity,index=0;
        for(let k=0;k<prev.length;k++){
          const b=prev[k];
          const delta=(a.f&&b.f)? Math.abs(12*Math.log2(a.f/b.f)):0;
          const cost=(!a.f&&!b.f)?0:(!a.f||!b.f)?0.43:Math.min(1.14,.18*delta+.055*delta*delta);
          if(b.path-cost>bestPrev){bestPrev=b.path-cost;index=k;}
        }
        a.path=bestPrev+emit;
        a.back=index;
        if(a.path>best)best=a.path;
      }
      for(const q of now)q.path-=best;
      prev=now;
    }
    let j=prev.findIndex(q=>q.path===0);
    for(let i=count-1;i>=0;i--){
      const q=states[i][j],dst=frames[i];
      if(q.f && q.conf>=.29){
        dst.f=q.f;dst.conf=q.conf;dst.h12=q.h12;dst.h3Peak=q.h3Peak;dst.upperDb=q.upperDb;dst.upperCount=q.upperCount;
      }
      j=q.back;
    }
  }
  function periodicity(center,f){
    const period=sr/f, lag=period|0, frac=period-lag;
    const a=Math.max(0,center-320-Math.floor(period/2)),b=Math.min(len-lag-1,a+640);
    if(b-a<60)return 0;
    let xx=0,yy=0,xy=0,sx=0,sy=0;
    for(let i=a;i<b;i++){
      const u=samples[i],v=samples[i+lag]*(1-frac)+samples[i+lag+1]*frac;
      xx+=u*u;yy+=v*v;xy+=u*v;sx+=u;sy+=v;
    }
    const n=b-a;
    const r=(xy-sx*sy/n)/Math.sqrt(Math.max(1e-16,(xx-sx*sx/n)*(yy-sy*sy/n)));
    if(!Number.isFinite(r))return 0;
    const q=clamp(r,1e-3,1-1e-5);
    return 10*Math.log10(q/(1-q));
  }
  // YIN can follow 1/n of a note for a few frames. Re-check only a short
  // valley enclosed by independently tracked pitches. Context nominates
  // frames, it never supplies the replacement frequency.
  function guardSubharmonics(){
    const floor=Math.max(-82,peak-59);
    const near=(f,g,cents)=>f>0&&g>0&&Math.abs(1200*Math.log2(f/g))<=cents;
    function support(i,step){
      const a=frames[i];
      if(!a||a.db<floor||a.conf<.72||!a.f||a.correctedFrom)return 0;
      let n=0;
      for(let k=0;k<6;k++){
        const v=frames[i+k*step];
        if(v&&!v.correctedFrom&&v.conf>=.72&&near(v.f,a.f,90))n++;
      }
      return n;
    }
    for(let i=1;i<count-1;i++){
      const left=frames[i-1];
      // Restrict to upper notes. Lower pitches can contain real subharmonics.
      if(!frames[i].f||left.f<210||left.f<frames[i].f*1.8)continue;
      const before=support(i-1,-1);
      if(!before)continue;
      let j=i;
      while(j<count && j-i<=38 && frames[j].f>0 && frames[j].f<.62*left.f)j++;
      if(j>=count||j-i>38||!near(frames[j].f,left.f,140))continue;
      const after=support(j,1);
      if(!after||(Math.min(before,after)<3&&(j-i>1||before+after<5)))continue;
      const right=frames[j],changes=[];
      for(let k=i;k<j;k++){
        const dst=frames[k],target=left.f*(right.f/left.f)**((k-i+1)/(j-i+1));
        const n=Math.round(target/dst.f);
        if(n<2||n>6||dst.db<floor||!near(dst.f*n,target,125)||
           dst.db<Math.min(left.db,right.db)-7||dst.db>Math.max(left.db,right.db)+7)break;
        if(!spectrum(k*hop,dst))break;
        const [best,next]=salience();
        if(!best||best.conf<.84||best.score<1.6||best.score-(next?.score||0)<.12||
           !near(best.f,target,115)||!near(best.f,n*dst.f,48))break;
        const f=best.f,upper=periodicity(k*hop,f),lower=periodicity(k*hop,dst.f);
        // Require a resolvable harmonic series and periodicity at the higher
        // candidate. Preserve clean, periodic octave changes even when their
        // second harmonic dominates.
        if(upper<3||lower>upper+8||Math.abs(best.h12)>24||best.h3Peak< -24||
          (lower>17&&lower>upper+3))break;
        const fix={correctedFrom:dst.f,f,conf:Math.min(.92,best.conf,dst.conf),
          h12:best.h12,h3Peak:best.h3Peak};
        harmonicShape(fix,f);
        if(!fix.upperCount)break;
        changes.push({dst,fix});
      }
      // Never splice a partially supported proposal into a real lower note.
      if(changes.length===j-i){
        for(const {dst,fix} of changes) Object.assign(dst,fix);
      }
      i=j-1;
    }
  }
  // A very strong H2 can make *both* trackers lock onto twice F0.
  // Test the half-frequency hypothesis only if the missing odd series is
  // resolved above the local floor. Neither a large H1 nor note height is enough.
  function guardDominantSecond(){
    const probes=new Array(count);
    function oddPeak(freq,ref,spacing){
      const width=Math.min(23,9+.004*freq);
      const a=Math.max(3,Math.ceil((freq-width)*N/sr)),b=Math.floor((freq+width)*N/sr);
      if(b>=bins-2)return -100;
      let k=a;for(let j=a+1;j<=b;j++)if(p[j]>p[k])k=j;
      // Do not use a neighbouring harmonic (especially H2) as the
      // background floor when the candidate's partials are close together.
      const inner=Math.min(63,.40*spacing),outer=Math.min(92,.50*spacing);
      const side=Math.max(powerAt(freq-inner),powerAt(freq+inner),powerAt(freq-outer),powerAt(freq+outer));
      if(p[k]<=p[k-1]||p[k]<p[k+1]||p[k]<side*5||p[k]<ref*.00016)return -100;
      return 10*Math.log10(p[k]/ref);
    }
    for(let i=0;i<count;i++){
      const z=frames[i];
      if(!(z.f>=2*Math.max(minHz,5*sr/win)&&z.f<1530&&z.conf>=.46&&z.db>peak-40&&z.h12>4.5)||z.correctedFrom)continue;
      const f=z.f*.5,close=z.f<560;
      // At least five cycles in the Hann frame put the inner floor
      // probe outside the main lobe (0.4 * spacing >= 2 * sr / win).
      // With closely spaced partials, require a clear advantage at the
      // longer period before spending another FFT on this frame.
      const n=periodicity(i*hop,f),original=periodicity(i*hop,z.f);
      if(close&&(n<6||n<original+3))continue;
      if(!spectrum(i*hop,z))continue;
      const ref=powerAt(z.f);
      if(ref<1e-8)continue;
      const h1=oddPeak(f,ref,f),h3=oddPeak(3*f,ref,f),h5=oddPeak(5*f,ref,f),h7=oddPeak(7*f,ref,f);
      const hits=[h1,h3,h5,h7].filter(h=>h> -37).length;
      // More stringent than the upper range: require three independent
      // odd partials. Do not fill gaps from neighbours alone.
      if(close&&(hits<3||h3< -30)){
        if(hits>=2&&h3> -37)z.octaveUncertain=true;
        continue;
      }
      const support=h3>=-30&&hits>=2&&Math.max(h1,h5,h7)>-35&&n>1&&n>=original-5;
      const alternative={f,h12:h12(f),h3Peak:h3Peak(f)};
      harmonicShape(alternative,f);
      // The fundamental may be masked. Persistent H3 and H5 alongside
      // the putative H2 can also confirm the spacing across frames.
      probes[i]={alternative,support,weak:h3>=-34&&n> -1&&n>=original-6,
        pair:h3>=-26&&h5>=-34,hits};
    }
    const accepted=[];
    for(let i=0;i<count;i++){
      const test=probes[i];
      if(!test?.weak)continue;
      let support=0,strong=0,all=0,pairs=0;
      for(let j=Math.max(0,i-9);j<=Math.min(count-1,i+9);j++){
        const p=probes[j];
        if(!p||Math.abs(Math.log2(p.alternative.f/test.alternative.f))>.08)continue;
        all++;if(p.pair)pairs++; if(p.support){support++;if(p.hits>=3)strong++}
      }
      if(support<5||support<.50*all||strong<2&&pairs<Math.max(5,.49*all)||!test.support&&support<.63*all){
        if(support>=3&&support>=.27*all)frames[i].octaveUncertain=true;
        continue;
      }
      const z=frames[i];
      z.correctedFrom=z.f;z.pitchCorrection='dominant_H2';
      z.oddSupport=support;z.oddFrames=all;accepted[i]=true;
      Object.assign(z,test.alternative);z.conf=Math.min(z.conf,.90);
    }
    // Only bridge low support between verified runs if each new frame
    // independently has the odd partial and viable periodicity.
    for(let i=0;i<count;i++){
      const test=probes[i],z=frames[i];
      if(!test?.weak||accepted[i]||!z.octaveUncertain)continue;
      let prev=0,next=0;
      for(let j=Math.max(0,i-56);j<=Math.min(count-1,i+56);j++){
        if(accepted[j]&&Math.abs(Math.log2(frames[j].f/test.alternative.f))<.064){
          if(j<i)prev++;else next++;
        }
      }
      if(prev>=4&&next>=4){
        z.correctedFrom=z.f;z.pitchCorrection='dominant_H2_context';
        delete z.octaveUncertain;
        Object.assign(z,test.alternative);z.conf=Math.min(.82,z.conf);
      }
    }
  }

  let peak=-120;
  for(let i=0;i<count;i++){
    const dst={t:i/100,f:0,db:-120,conf:0,h12:0,bright:0,flat:0,hnr:0,centroid:0,
      h3Peak:0,clusterDb:-100,amDepth:0,amHz:0};
    const ok=spectrum(i*hop,dst);
    if(dry){ if(ok)yin(dst,i); }
    else states.push(ok?salience():[]);
    frames.push(dst);peak=Math.max(peak,dst.db);
    if((i&127)===0) progress(i/count*.89);
  }
  if(!dry)track();
  else guardSubharmonics();
  states.length=0;
  guardDominantSecond();
  progress(.93);
  const gate=Math.max(-82,peak-(dry?59:49));
  if(dry)applyPeriods(gate);
  let p90=-80;
  if(!dry){
    const levels=frames.filter(v=>v.db>gate).map(v=>v.db).sort((a,b)=>a-b);
    if(levels.length) p90=levels[Math.floor(levels.length*.90)];
  }
  function clearPitch(dst){delete dst.upperDb;delete dst.upperCount;dst.f=dst.conf=dst.h12=dst.hnr=dst.h3Peak=dst.amDepth=dst.amHz=0;}
  for(let i=0;i<count;i++){
    const dst=frames[i];
    if(dst.db<gate||!dst.f){clearPitch(dst);continue;}
    dst.hnr=periodicity(i*hop,dst.f);
    if(dry)modulation(i,dst);
    if(!dry) {
      // In a mix, reject many noisy/quiet frames before interpreting a line as
      // a soloist. This is a conservative mask, NOT vocal activity detection.
      const level=clamp((dst.db-p90+26)/14);
      const tonal=clamp((dst.hnr+10)/12);
      dst.conf*=level*tonal*clamp(1-2.5*dst.flat,.1,1);
    }
  }
  if(!dry) {
    const raw=frames.map(q=>q.conf);
    for(let i=0;i<count;i++) {
      const dst=frames[i];
      if(!dst.f)continue;
      // Median over nearby frames of similar pitch repairs isolated drops.
      const near=[];
      for(let k=Math.max(0,i-2);k<=Math.min(count-1,i+2);k++)
        if(Math.abs(frames[k].f/dst.f-1)<.055)near.push(raw[k]);
      near.sort((a,b)=>a-b);
      dst.conf=.25*raw[i]+.75*near[near.length>>1];
      if(dst.conf<.39)clearPitch(dst);
    }
  }
  progress(1);
  return frames;
}
if (typeof module!=='undefined' && module.exports) module.exports={extract};
