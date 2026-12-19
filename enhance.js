/* F0-guided soft harmonic mask for audition only. Input: mono 16 kHz PCM plus
 * extract() frames. Preserves phase and input timing. May leave accompaniment
 * sharing vocal frequencies and can follow instruments during instrumental breaks.
 * General approach: https://www.audiolabs-erlangen.de/resources/MIR/FMP/C8/C8S2_MelodyExtractSep.html
 * Here the soft mask, dynamics and consonant treatment are custom heuristics.
 * Always infer acoustic features on the original, not this filtered output.
 */
function enhance(samples,sr,frames,progress=()=>{}) {
  if(!samples||sr!==16000||!Array.isArray(frames))throw new Error('增强需要 16 kHz 单声道和原始分析轨迹');
  const N=1024,H=160,L=samples.length,half=N/2,count=Math.ceil(L/H);
  const out=new Float32Array(L), re=new Float64Array(N),im=new Float64Array(N),
    win=new Float64Array(N),rev=new Uint16Array(N),
    cos=new Float64Array(half),sin=new Float64Array(half),
    norm=new Float64Array(H);
  const clamp=x=>Math.max(0,Math.min(1,x));
  for(let i=0;i<N;i++){
    win[i]=.5-.5*Math.cos(2*Math.PI*i/N);
    rev[i]=(rev[i>>1]>>1)|((i&1)<<9);
    norm[(i-half+N*H)%H]+=win[i]*win[i];
    if(i<half){cos[i]=Math.cos(2*Math.PI*i/N);sin[i]=Math.sin(2*Math.PI*i/N);}
  }
  function fft(inverse){
    for(let i=0;i<N;i++){
      const j=rev[i];
      if(i<j){
        let u=re[i],v=im[i];
        re[i]=re[j];im[i]=im[j];re[j]=u;im[j]=v;
      }
    }
    for(let h=1;h<N;h*=2){
      const step=half/h;
      for(let i=0;i<N;i+=h*2)for(let j=i,k=0;j<i+h;j++,k+=step) {
        const u=j+h,s=inverse?sin[k]:-sin[k];
        const a=cos[k]*re[u]-s*im[u],b=cos[k]*im[u]+s*re[u];
        re[u]=re[j]-a;im[u]=im[j]-b;re[j]+=a;im[j]+=b;
      }
    }
  }
  const f0=new Float32Array(count),qual=new Float32Array(count);
  for(const r of frames) {
    const i=Math.round(r.t*sr/H);
    if(i<0||i>=count||!(r.f>=45&&r.f<=2000))continue;
    f0[i]=r.f;
    qual[i]=r.conf==null?1:clamp((Number(r.conf||0)-.28)/.45);
  }
  // Bridge short detection dropouts only when pitches stay within one tone.
  let last=-1;
  for(let i=0;i<count;i++)if(f0[i]){
    if(last>=0&&i-last<=8&&Math.abs(Math.log2(f0[i]/f0[last]))<.17) {
      for(let j=last+1;j<i;j++) {
        f0[j]=f0[last]+(f0[i]-f0[last])*(j-last)/(i-last);
        qual[j]=.74*Math.min(qual[last],qual[i]);
      }
    }
    last=i;
  }
  // Compute the soft envelope in both directions for transitions and consonants.
  const proximity=qual.slice();
  for(let i=1;i<count;i++)proximity[i]=Math.max(proximity[i],.88*proximity[i-1]);
  for(let i=count-2;i>=0;i--)proximity[i]=Math.max(proximity[i],.91*proximity[i+1]);
  const extra=Math.floor(half/H);
  for(let i=-extra;i<=count+extra;i++) {
    const start=i*H-half,m=Math.min(count-1,Math.max(0,i));
    const f=f0[m]||0,near=proximity[m]||0;
    const quality=qual[m]||0;
    let energy=0;
    im.fill(0);
    for(let j=0;j<N;j++){
      const x=samples[start+j];
      re[j]=Number.isFinite(x)?x*win[j]:0;
      energy+=re[j]*re[j];
    }
    if(energy>1e-16){
      fft(false);
      let energyHigh=0;
      for(let j=160;j<=half;j++)energyHigh+=re[j]*re[j]+im[j]*im[j];
      const sibilant=clamp(energyHigh*2/(N*energy)*2.5);
      for(let j=0;j<=half;j++) {
        const hz=j*sr/N;
        const hf=clamp((hz-1250)/2200);
        const consonant=hf*(.16+.37*sibilant);
        const base=.105+near*(.055+consonant);
        let gain=base;
        if(f>0&&hz>.48*f){
          const k=Math.max(1,Math.round(hz/f));
          const width=Math.min(.30*f,17+.010*hz);
          const d=(hz-k*f)/Math.max(11,width);
          const mask=1/(1+d*d*d*d);
          gain+=(1-base)*mask*(.18+.82*quality);
        }
        re[j]*=gain;im[j]*=gain;
        if(j>0&&j<half){re[N-j]=re[j];im[N-j]=-im[j];}
      }
      fft(true);
      for(let j=Math.max(0,-start);j<Math.min(N,L-start);j++)
        out[start+j]+=re[j]*win[j]/N;
    }
    if(i>=0&&(i&127)===0)progress(.97*i/Math.max(1,count));
  }
  let peak=0;
  for(let i=0;i<L;i++){
    out[i]/=norm[i%H];peak=Math.max(peak,Math.abs(out[i]));
  }
  if(peak>.98)for(let i=0;i<L;i++)out[i]*=.98/peak;
  progress(1);
  return out;
}
if(typeof module!=='undefined'&&module.exports)module.exports={enhance};
