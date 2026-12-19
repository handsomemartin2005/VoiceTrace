'use strict';
// Runs in a local Node process. PCM stays on stdin. Stdout contains only
// reference features. The web page and packaged launcher never import this file.
const {extract}=require('../dsp');
const {estimateBeat}=require('../align');

function mono(pcm,channels,rate){
  if(![1,2].includes(channels)||rate<8000||rate>96000||pcm.length%(2*channels))throw Error('format');
  const n=pcm.length/(2*channels),x=new Float32Array(n);
  for(let i=0;i<n;i++){
    const j=i*channels*2;
    x[i]=channels===1?pcm.readInt16LE(j)/32768:(pcm.readInt16LE(j)+pcm.readInt16LE(j+2))/65536;
  }
  if(rate===16000)return x;
  // Windowed sinc. Tabulate fractional delays once per rate. Keep the
  // cutoff below both Nyquist limits when reducing the sampling rate.
  const k=Math.min(1,16000/rate)*.92,radius=Math.ceil(12/k);
  const weights=Array.from({length:257},(_,phase)=>{
    const w=[];
    for(let j=1-radius;j<=radius;j++){
      const d=j-phase/256,a=Math.PI*d;
      w.push((a?Math.sin(k*a)/a:k)*(.5+.5*Math.cos(a/radius)));
    }
    return w;
  });
  const y=new Float32Array(Math.round(n*16000/rate));
  for(let i=0;i<y.length;i++){
    const t=i*rate/16000,base=Math.floor(t),w=weights[Math.round((t-base)*256)];
    let value=0,total=0;
    for(let j=0;j<w.length;j++){
      const s=base+1-radius+j;
      if(s<0||s>=n)continue;
      value+=x[s]*w[j];total+=w[j];
    }
    y[i]=value/total;
  }
  return y;
}

function reference(pcm,channels,rate,source){
  const samples=mono(pcm,channels,rate);
  const mix=source==='mix';
  const frames=extract(samples,16000,mix?'mix':'dry');
  const f0=frames.map((z,i)=>{
    if(!(z.f>=65&&z.f<=1300&&z.db> -62&&z.hnr>=(mix?9:6)&&z.conf>=(mix?.83:.68)&&
        z.flat<.15&&!z.octaveUncertain))return 0;
    let clips=0;
    for(let j=Math.max(i*160-160,0);j<Math.min(samples.length,i*160+160);j++){
      if(Math.abs(samples[j])>=.998)clips++;
    }
    return clips>1?0:Math.round(z.f*100)/100;
  });
  // A brief tonal transient should not become a target note.
  for(let i=0;i<f0.length;){
    if(!f0[i]){i++;continue}
    const a=i;
    while(i<f0.length&&f0[i])i++;
    if(i-a<9)f0.fill(0,a,i);
  }
  return {f0,beat:estimateBeat(samples)};
}

if(require.main===module){
  const [channels,rate,source]=process.argv.slice(2);
  const pcm=require('node:fs').readFileSync(0);
  process.stdout.write(JSON.stringify(reference(pcm,+channels,+rate,source)));
}
module.exports={reference};
