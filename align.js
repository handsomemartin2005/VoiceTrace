/*
 * VoiceLab | 歌词对时、单旋律参考谱与节拍网格，纯 JS。
 * 参考资料与实现范围
 *   歌词粗对齐使用本项目的有声时长分配和局部边界搜索，不做语音识别。
 *   SMF 0/1 https://midi.org/standard-midi-files
 *   音分与起点误差依照常见 MIR 单位。此处没有运行 mir_eval 或给出 F1。
 *   https://mir-eval.readthedocs.io/latest/api/transcription.html
 *   速度估计借鉴 Ellis (2007) §3.2 的起音强度自相关。
 *   https://www.ee.columbia.edu/~dpwe/pubs/Ellis07-beattrack.pdf
 *   用简化的多频带能量包络和全局相位搜索，只拟合匀速节拍。
 */
;(function(root){
'use strict';
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const rounded=x=>Math.round(x*1000000)/1000000;
const asMidi=f=>69+12*Math.log2(f/440);
function lower(arr,t,key='t'){
 let lo=0,hi=arr.length;
 while(lo<hi){const mid=(lo+hi)>>>1; if(arr[mid][key]<t)lo=mid+1;else hi=mid}
 return lo;
}
function median(a){
 if(!a.length)return NaN;
 const b=a.slice().sort((x,y)=>x-y),j=b.length>>1;
 return b.length%2?b[j]:(b[j-1]+b[j])/2;
}
function hop(fr){
 if(fr.length<2)return .01;
 const n=Math.min(fr.length-1,128);
 return clamp((fr[n].t-fr[0].t)/n||.01,.001,.1);
}
function voiced(q){
 return !!q&&q.f>0&&Number.isFinite(q.f)&&(q.conf??1)>=.27&&(q.db??-20)>-80;
}
function clock(s){
 const v=s.trim().replace(',','.').split(':');
 if(!v.length||v.length>3||v.some(x=>!/^\d+(?:\.\d+)?$/.test(x)))return NaN;
 return v.reduce((t,x)=>t*60+Number(x),0);
}
function tokens(x){
 // Latin syllables retain apostrophes. Chinese/Japanese text is split by codepoint.
 return x.replace(/<\/?[a-zA-Z][^<>]*>/g,'').match(/[\p{Script=Latin}]+(?:['’\-][\p{Script=Latin}]+)*|[0-9]+|[\p{Letter}\p{Number}]/gu)||[];
}
function parseWords(text,frames=[],duration){
 text=String(text??'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(!text)return [];
 if(text.length>500000)throw Error('歌词过长，请分段导入。');
 const step=hop(frames);
 const D=+duration>0?+duration:(frames.length?frames[frames.length-1].t+step:0);
 const spans=[], words=[];
 let count=0;
 function add(a,b,s,source,pinned=false){
  let tok=tokens(s);
  if(!tok.length)return;
  count+=tok.length;
  if(count>50000)throw Error('一次请导入五万个字以内的歌词。');
  spans.push({a,b,tok,source,pinned});
 }
 // Parse timestamped cues before stripping metadata or punctuation.
 const cues=[...text.matchAll(/^(?:\s*)(\d+(?::\d+){1,2}[.,]\d+)\s*-->\s*(\d+(?::\d+){1,2}[.,]\d+)[^\n]*\n([\s\S]*?)(?=\n[\t ]*\n|$)/gm)];
 if(cues.length){
  for(const c of cues)add(clock(c[1]),clock(c[2]),c[3],'字幕',true);
 }else{
  const ofs=Number((text.match(/\[offset:\s*([+\-]?\d+)\]/i)||[])[1]||0)/1000;
  const stamp=/[\[<](\d+(?::\d+){1,2}(?:[.,]\d+)?)[\]>]/g;
  let hasTimed=false,plain=[];
  for(let line of text.split('\n')){
   line=line.trim().replace(/\[(?:al|ar|ti|by|au|re|ve|length|offset|tool|id|kana|language):[^\]]*\]/gi,'');
   if(!line)continue;
   const all=[...line.matchAll(stamp)];
   if(!all.length){plain.push(line);continue}
   hasTimed=true;
   const parts=all.map((m,j)=>({t:clock(m[1])+ofs,s:line.slice(m.index+m[0].length,all[j+1]?.index??line.length).trim()}));
   const inner=parts.some((p,j)=>j<parts.length-1&&tokens(p.s).length);
   if(inner){
    for(let j=0;j<parts.length;j++){
     const part=parts[j];
     if(tokens(part.s).length)add(part.t,parts[j+1]?.t,part.s,'逐字时间',true);
     else if(j===parts.length-1)spans.push({a:part.t,tok:[]});
    }
   }else{
    const unique=new Set();
    for(const part of parts)if(!unique.has(part.t)){
     unique.add(part.t);
     const lyrics=parts[parts.length-1].s;
     if(tokens(lyrics).length)add(part.t,undefined,lyrics,all[0][0].startsWith('<')?'逐字时间':'LRC',true);
     else spans.push({a:part.t,tok:[]});
    }
   }
  }
  if(!hasTimed)add(0,D,plain.join(' '),'普通歌词',false);
 }
 spans.sort((a,b)=>a.a-b.a);
 let last=-Infinity;
 function write(a,b,s,source){
  if(!(b>a&&a>=0&&Number.isFinite(b)))return;
  const x=rounded(a),y=rounded(b);
  if(y<=x)return;
  words.push({start:x,end:y,text:s,source});
 }
 for(let n=0;n<spans.length;n++){
  const seg=spans[n],N=seg.tok.length;
  // A translation on a second line with the same time is skipped.
  if(!N||seg.a===last)continue;
  last=seg.a;
  let next=n+1;
  while(spans[next]&&spans[next].a===seg.a)next++;
  const a=Math.max(0,seg.a), cap=D||Infinity;
  const b=Math.min(cap,seg.b??spans[next]?.a??(D||a+Math.max(.5,N*.35)));
  if(!(b>a))continue;
  if(N===1&&seg.pinned){
   write(a,b,seg.tok[0],seg.b==null?seg.source+'·尾估':seg.source);
   continue;
  }
  const i=lower(frames,a),j=lower(frames,b);
  let onset=i,off=j;
  while(onset<off&&!voiced(frames[onset]))onset++;
  while(off>onset&&!voiced(frames[off-1]))off--;
  const useVoiced=off-onset>=Math.max(3,N*2);
  // Separate long rests before distributing syllables. An isolated syllable
  // should keep its own onset even if a later one is held much longer.
  if(useVoiced&&N>1){
   const islands=[];
   for(let h=onset;h<off;h++)if(voiced(frames[h])){
    const lastIsland=islands[islands.length-1],time=frames[h].t;
    if(!lastIsland||time-lastIsland.end>.10)islands.push({start:time,end:time+step,weight:step});
    else{lastIsland.end=time+step;lastIsland.weight+=step}
   }
   const stable=islands.filter(g=>g.weight>=.055);
   if(stable.length>=2&&stable.length<=N){
    const total=stable.reduce((s,g)=>s+g.weight,0);
    let rem=N,done=0,consumed=0;
    for(let z=0;z<stable.length;z++){
     const g=stable[z],after=stable.length-z-1;
     consumed+=g.weight;
     const share=after===0?rem:clamp(Math.round(consumed/total*N)-done,1,rem-after);
     const begin=Math.max(a,g.start-step*.5),finish=Math.min(b,g.end);
     for(let u=0;u<share;u++){
      const l=u===0&&z===0&&seg.pinned?a:begin+(finish-begin)*u/share;
      write(l,begin+(finish-begin)*(u+1)/share,seg.tok[done+u],seg.source+'·估时');
     }
     rem-=share;done+=share;
    }
    continue;
   }
  }
  let from=useVoiced&&!seg.pinned?Math.max(a,frames[onset].t-step/2):a;
  let to=useVoiced?Math.min(b,frames[off-1].t+step):b;
  if(!(to>from)){from=a;to=b}
  const times=[from];
  if(useVoiced){
   const cum=[0];
   for(let k=onset;k<off;k++){
    // Suppress rests but retain a small share for unvoiced consonants.
    const f=frames[k];
    cum.push(cum[cum.length-1]+(voiced(f) ? .65+.35*clamp(f.conf??1,0,1) : .065));
   }
   let k=1;
   for(let t=1;t<N;t++){
    const target=cum[cum.length-1]*t/N;
    while(k<cum.length-1&&cum[k]<target)k++;
    const v=k+onset,rad=Math.max(1,Math.floor(Math.min(.14/step,.32*(off-onset)/N)));
    let best=frames[v]?.t??to,score=-Infinity;
    for(let h=Math.max(onset+1,v-rad);h<=Math.min(v+rad,off-1);h++){
     const q=frames[h],p=frames[h-1],f=frames[Math.min(off-1,h+2)],r=frames[Math.max(onset,h-2)];
     const valley=clamp(((f.db??-20)+(r.db??-20)-2*(q.db??-20))/16,0,1);
     const jump=voiced(q)&&voiced(p)?Math.min(1,Math.abs(Math.log2(q.f/p.f))*9):0;
     const s=(voiced(q)&&!voiced(p)?1.15:0)+valley*.6+jump*.35-1.05*((h-v)/rad)**2;
     if(s>score){score=s;best=q.t}
    }
    const minGap=Math.min(step,(to-from)/(3*N));
    times.push(clamp(best,times[t-1]+minGap,to-(N-t)*minGap));
   }
  }else{
   for(let t=1;t<N;t++)times.push(from+(to-from)*t/N);
  }
  times.push(to);
  for(let t=0;t<N;t++){
   let end=times[t+1];
   if(useVoiced&&t<N-1){
    let q=lower(frames,end)-1;
    while(q>=onset&&frames[q].t>times[t]&&!voiced(frames[q]))q--;
    if(q>=onset&&frames[q].t>times[t]&&end-frames[q].t>.12)end=frames[q].t+step;
   }
   write(times[t],end,seg.tok[t],seg.source+(useVoiced?'·估时':'·均分'));
  }
 }
 return words;
}
function parseScore(text){
 const notes=[];
 const names={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
 const rows=String(text??'').replace(/^\uFEFF/,'').split(/\r\n?|\n/);
 if(rows.length>60000)throw Error('参考谱太长，请导入单声部旋律。');
 for(let k=0;k<rows.length;k++){
  const row=rows[k].trim().replace(/["“”]/g,'');
  if(!row||/^(#|\/\/|;|start|onset|起|开始|时间|秒)/i.test(row))continue;
  const v=row.replace(/[，,;；\t]/g,' ').trim().split(/\s+/);
  const a=clock(v[0]||''),b=clock(v[1]||'');
  const p=v[2]||'',m=p.match(/^([A-Ga-g])([#b♯♭]?)(-?\d{1,2})$/);
  let midi=m?(1+Number(m[3]))*12+names[m[1].toUpperCase()]+(/[#♯]/.test(m[2])?1:/[b♭]/.test(m[2])?-1:0):(/^\d{1,3}$/.test(p)?+p:NaN);
  if(!(a>=0&&b>a&&Number.isFinite(b)&&midi>=0&&midi<=127))throw Error('参考谱第 '+(k+1)+' 行无法读取。格式示例为 0.20 0.85 C#4 爱。');
  notes.push({start:a,end:b,midi,text:v.slice(3).join(' ')});
 }
 notes.sort((a,b)=>a.start-b.start);
 for(let i=1;i<notes.length;i++){
  if(notes[i].start<notes[i-1].end-1e-6)throw Error('参考谱中有重叠音符，请导入一条不重叠的主旋律。');
 }
 return notes;
}
function parseMidi(buf){
 const bytes=ArrayBuffer.isView(buf)?new Uint8Array(buf.buffer,buf.byteOffset,buf.byteLength):new Uint8Array(buf);
 if(bytes.length>32*1024*1024)throw Error('MIDI 文件大于 32 MB，请先导出主旋律轨。');
 let pos=0,limit=bytes.length;
 function fail(){throw Error('MIDI 文件不完整或包含无效事件。')}
 function take(){if(pos>=limit)fail();return bytes[pos++]}
 function uint(n){let x=0;while(n--)x=x*256+take();return x}
 function chunk(){return String.fromCharCode(take(),take(),take(),take())}
 function vlq(){
  let v=0;
  for(let j=0;j<4;j++){const b=take();v=v*128+(b&127);if(b<128)return v}
  fail();
 }
 function string(n){
  const a=bytes.subarray(pos,pos+Math.min(n,4096));
  let res=new TextDecoder().decode(a);
  if(res.includes('\uFFFD')){try{res=new TextDecoder('gb18030').decode(a)}catch(e){}}
  return res.replace(/[\x00-\x1f]/g,'').trim();
 }
 if(chunk()!=='MThd')throw Error('请选择有效的 .mid 或 .midi 文件。');
 const head=uint(4),fmt=uint(2),nt=uint(2),div=uint(2);
 if(head<6||!nt||!div||nt>4096||head+8>limit)fail();
 if(fmt!==0&&fmt!==1)throw Error('请将独立序列另存为 0 型或 1 型 MIDI。');
 const fps=256-(div>>8),ticks=div&255;
 if((div&32768)&&(![24,25,29,30].includes(fps)||!ticks))fail();
 pos=8+head;
 const tempos=[{t:0,u:500000}],tracks=[],allLyrics=[];
 let events=0;
 for(let it=0;it<nt;){
  limit=bytes.length;
  const typ=chunk(),len=uint(4);
  if(pos+len>limit)fail();
  if(typ!=='MTrk'){pos+=len;continue}
  limit=pos+len;it++;
  const channels=new Map(),active=new Map(),lyrics=[];
  let t=0,run=0,name='';
  while(pos<limit){
   if(++events>1000000)throw Error('MIDI 事件过多，请先精简主旋律轨。');
   t+=vlq();
   let status=take();
   if(status<128){if(!run)fail();pos--;status=run}
   if(status===255){
    run=0;
    const tag=take(),n=vlq();
    if(pos+n>limit)fail();
    if(tag===0x51&&n===3){
     const u=uint(3);if(u)tempos.push({t,u});continue;
    }
    if(tag===0x03)name=string(n);
    if(tag===0x05){const s=string(n);if(s){const item={t,text:s};lyrics.push(item);allLyrics.push(item)}}
    pos+=n;
    if(tag===0x2f)break;
   }else if(status===240||status===247){
    run=0;const n=vlq();if(pos+n>limit)fail();pos+=n;
   }else if(status<240){
    run=status;
    const cmd=status>>4,ch=status&15,nn=take(),val=(cmd===12||cmd===13)?0:take();
    if(nn>127||val>127)fail();
    if(ch===9||(cmd!==8&&cmd!==9))continue;
    const key=(ch<<7)+nn;
    if(active.has(key)){
     const st=active.get(key);active.delete(key);
     if(st<t)channels.get(ch).push({t:st,end:t,midi:nn});
    }
    if(cmd===9&&val){
     if(!channels.has(ch))channels.set(ch,[]);
     active.set(key,t);
    }
   }else fail();
  }
  pos=limit;
  for(const [ch,music] of channels){
   if(!music.length)continue;
   music.sort((a,b)=>a.t-b.t||b.midi-a.midi);
   const n=music.length;
   let overlaps=0,inRange=0,last=0;
   for(const q of music){
    if(q.t<last)overlaps++;
    if(q.midi>=45&&q.midi<=84)inRange++;
    last=Math.max(last,q.end);
   }
   const strong=/(vocal|melod|sing|voice|lead|主旋律|人声|歌唱)/i.test(name);
   const weak=/(bass|drum|chord|accomp|伴奏|貝斯|贝斯)/i.test(name);
   const weight=(strong?3.5:0)-(weak?1.7:0)+Math.min(1,lyrics.length/n)*2+1.5*inRange/n-3.5*overlaps/n+.55*Math.log1p(n);
   tracks.push({weight,music,lyrics});
  }
 }
 if(!tracks.length)throw Error('未检测到完整的非打击乐音符，请导出单声部 MIDI。');
 tempos.sort((a,b)=>a.t-b.t);
 let prev=tempos[0];prev.seconds=0;
 for(const e of tempos){
  e.seconds=prev.seconds+(e.t-prev.t)*prev.u/(div*1e6);
  prev=e;
 }
 function time(t){
  if(div&32768)return t/(ticks*(fps===29?30000/1001:fps));
  const h=tempos[lower(tempos,t+1)-1];
  return h.seconds+(t-h.t)*h.u/(div*1e6);
 }
 const track=tracks.sort((a,b)=>b.weight-a.weight)[0],lyr=track.lyrics.length?track.lyrics:allLyrics.sort((a,b)=>a.t-b.t),out=[];
 let tick=-1;
 for(const q of track.music){
  if(q.t===tick)continue;
  tick=q.t;
  const a=rounded(time(q.t)),b=rounded(time(q.end));
  if(b<=a)continue;
  if(out.length)out[out.length-1].end=Math.min(out[out.length-1].end,a);
  const w=lyr[lower(lyr,tick)];
  out.push({start:a,end:b,midi:q.midi,text:w&&w.t===tick?w.text:''});
  if(out.length>60000)throw Error('旋律音符过多，请分段导入。');
 }
 return out.filter(k=>k.end>k.start);
}
// In a fixed reference window the pitch center and the onset are independent.
// For legato or repeated notes with no observable attack, timing stays null.
function compareScore(frames,score,opts={}){
 const shift=Number(opts.offset)||0,dt=hop(frames);
 const hzReference=Number(opts.tuning)>0?Number(opts.tuning):440;
 const refShift=12*Math.log2(hzReference/440);
 const pitch=q=>asMidi(q.f)-refShift;
 return score.map((q,i)=>{
  const a=rounded(+q.start+shift),b=rounded(+q.end+shift),len=b-a,midi=Number(q.midi);
  const value={start:a,end:b,midi,text:q.text||'',cents:null,ms:null};
  if(!frames.length||!Number.isFinite(midi)||!(len>=.04)||a<-.00001||a>frames[frames.length-1].t)return value;
  const first=lower(frames,a+len*.17),stop=lower(frames,b-len*.14);
  const core=[];
  for(let k=first;k<stop;k++)if(voiced(frames[k]))core.push(pitch(frames[k]));
  if(core.length<3||core.length*dt<len*.275)return value;
  const center=median(core),mad=median(core.map(v=>Math.abs(v-center)));
  if(!Number.isFinite(center)||mad>.95)return value;
  value.cents=Math.round(100*(center-midi));
  const left=i?Math.min(.24,(q.start-score[i-1].start)*.45):.24;
  const right=Math.min(.25,len*.48);
  const range=Math.max(2,Math.round(Math.min(.07,len*.25)/dt));
  let best=Infinity,chosen=null;
  for(let k=lower(frames,a-left);k<frames.length&&frames[k].t<=a+right;k++){
   const f=frames[k];
   if(!voiced(f))continue;
   const old=[],cur=[];
   for(let j=0;j<range;j++){
    if(voiced(frames[k+j]))cur.push(pitch(frames[k+j]));
    if(voiced(frames[k-j-1]))old.push(pitch(frames[k-j-1]));
   }
   if(cur.length<range*.67||Math.abs(median(cur)-center)>1.3)continue;
   const last=frames[k-1];
   const attack=(!voiced(last)&&old.length<=range*.35&&(!last||k>=Math.min(2,range)||frames[0].t<.04));
   const diff=old.length>=range*.6?Math.abs(median(old)-median(cur)):0;
   const change=voiced(last)&&diff>.69&&Math.abs(pitch(f)-pitch(last))>.34&&Math.abs(pitch(f)-center)<Math.abs(pitch(last)-center);
   const dbJump=voiced(last)&&(f.db-last.db)>6;
   if(!(attack||change||dbJump))continue;
   const distance=Math.abs(f.t-a)+(attack ? 0 : change ? .022 : .04);
   if(distance<best){chosen=f.t;best=distance}
  }
  if(chosen!==null)value.ms=Math.round(1000*(chosen-a));
  return value;
 });
}
function estimateBeat(samples,sr=16000){
 const none={bpm:0,offset:0,confidence:0};
 if(!(sr>=8000)||!samples||samples.length<3*sr)return none;
 const step=Math.round(sr/200),rate=sr/step,n=Math.floor(samples.length/step);
 // Low, mid and high bands using two first-order low passes.
 const x=new Float64Array(n),bl=1-Math.exp(-2*Math.PI*180/sr),bh=1-Math.exp(-2*Math.PI*1750/sr);
 let low=0,mid=0,z1=0,z2=0,z3=0,avg=0,energy=0;
 for(let i=0;i<n;i++){
  let u=0,v=0,w=0;
  for(let k=i*step;k<i*step+step;k++){
   const a=samples[k];low+=bl*(a-low);mid+=bh*(a-mid);
   u+=low*low;v+=(mid-low)**2;w+=(a-mid)**2;
  }
  const d=1;
  u=Math.log(d+u*4000/step);v=Math.log(d+v*4000/step);w=Math.log(d+w*4000/step);
  let flux=Math.max(0,u-z1)+Math.max(0,v-z2)+Math.max(0,w-z3);
  z1=.63*z1+.37*u;z2=.63*z2+.37*v;z3=.63*z3+.37*w;
  avg=.968*avg+.032*flux;
  x[i]=Math.max(0,flux-1.4*avg);
  energy+=x[i]*x[i];
 }
 if(energy<1e-7*n)return none;
 const env=new Float64Array(n);
 let mean=0;
 for(let i=0;i<n;i++){
  for(let j=-3;j<=3;j++)env[i]+=(4-Math.abs(j))*(x[i+j]||0)/16;
  mean+=env[i];
 }
 mean/=n;
 const min=Math.floor(60*rate/190),max=Math.min(Math.ceil(60*rate/52),Math.floor(n/2.5));
 const ac=new Float64Array(2*max+3);
 for(let lag=min-1;lag<ac.length;lag++){
  let z=0,y=0,p=0;
  for(let i=lag;i<n;i++){
   const l=env[i]-mean,r=env[i-lag]-mean;z+=l*r;y+=l*l;p+=r*r;
  }
  ac[lag]=z/Math.sqrt(1e-12+y*p);
 }
 let rank=-1,P=0;
 for(let lag=min;lag<=max;lag++){
  if(ac[lag]<ac[lag-1]||ac[lag]<ac[lag+1])continue;
  const prior=Math.exp(-.5*(Math.log2(60*rate/(lag*108))/1.05)**2);
  const val=(ac[lag]+.25*Math.max(ac[2*lag-1],ac[2*lag],ac[2*lag+1],0))*(.70+.30*prior);
  if(val>rank){rank=val;P=lag}
 }
 if(!(rank>.075&&ac[P]>.055))return none;
 // For a strongly periodic click train prefer the first equally strong
 // recurrence. For music keep both metrical levels plausible.
 if(ac[P]>.72&&P>=2*min){
  const h=Math.round(P/2);
  if(ac[h]>=.92*ac[P])P=h;
 }
 const p0=P+.5*(ac[P-1]-ac[P+1])/(ac[P-1]+ac[P+1]-2*ac[P]||1);
 // Refine the fractional period using onset peaks across the track.
 const peaks=[];
 for(let i=1;i<n-1;i++)if(env[i]>=env[i-1]&&env[i]>env[i+1]&&env[i]>mean*1.6)peaks.push([i,Math.sqrt(env[i])]);
 if(env[0]>env[1]&&env[0]>mean*1.6)peaks.push([0,Math.sqrt(env[0])]);
 if(peaks.length<4)return none;
 let periodic=0,per=p0,phase=0;
 const res=clamp(p0*p0/(n*10),.003,.05);
 const total=peaks.reduce((s,p)=>s+p[1],0);
 for(let q=p0-.85;q<=p0+.85;q+=res){
  const freq=2*Math.PI/q;
  let cx=0,cy=0;
  for(const [i,weight] of peaks){cx+=weight*Math.cos(freq*i);cy+=weight*Math.sin(freq*i)}
  const r=Math.hypot(cx,cy)/total;
  if(r>periodic){periodic=r;per=q;phase=Math.atan2(cy,cx)/freq}
 }
 // When equal subdivisions cancel, the tallest phase peak still defines
 // a possible beat grid. Equal peaks make its metrical level ambiguous.
 if(periodic<.21){
  per=p0;
  const bins=new Float64Array(Math.round(per));
  for(const [i,w] of peaks){
   const index=Math.round((i%per)*bins.length/per)%bins.length;
   for(let j=-5;j<=5;j++)bins[(index+j+bins.length)%bins.length]+=w*(6-Math.abs(j));
  }
  phase=bins.indexOf(Math.max(...bins))*per/bins.length;
 }
 const bpm=60*rate/per;
 if(!(bpm>=50&&bpm<=194))return none;
 const confidence=clamp(.63*Math.max(ac[P],0)+.37*periodic,0,1);
 // Very short recordings produce spurious peaks even for uncorrelated
 // noise. This empirical guard is a reliability filter, not a p value.
 if(confidence<Math.max(.11,.62/Math.sqrt(n/rate)))return none;
 let phaseSec=((phase%per+per)%per)/rate;
 if(phaseSec>per/rate-.012)phaseSec=0;
 return {bpm:Math.round(bpm*100)/100,offset:Math.round(phaseSec*1000)/1000,confidence:Math.round(confidence*1000)/1000};
}

// Local retrieval. Short interval and rhythm patterns nominate versions;
// only a coherent, bounded alignment can place one in a suggestion list.
function identifyMelody(recording,catalog){
 const empty=state=>({state,candidates:[]});
 const query=melodyNotes(recording);
 if(!query||query.count*query.dt<3||query.notes.length<8||
    query.count<recording.length*.23||new Set(query.notes.map(n=>Math.round(n.m))).size<4)
   return empty('insufficient');
 if(!Array.isArray(catalog))return empty('not_found');
 function patterns(notes){
   const out=[];
   for(let i=2;i<notes.length;i++){
     const a=notes[i-2],b=notes[i-1],c=notes[i];
     const d=b.t-a.t,e=c.t-b.t;
     if(Math.max(d,e)>2.5)continue;
     out.push({p:b.m-a.m,q:c.m-b.m,r:Math.log2(e/d)});
   }
   return out;
 }
 const probes=patterns(query.notes);
 if(probes.length<5)return empty('insufficient');
 const key=(p,q)=>p+','+q;
 function proximity(notes){
   const map=new Map();
   for(const v of patterns(notes)){
     const k=key(Math.round(v.p),Math.round(v.q));
     if(!map.has(k))map.set(k,[]);
     map.get(k).push(v.r);
   }
   // Compare the directions and sizes of two successive intervals and
   // the ratio of the two IOIs, independent of absolute pitch or speed.
   let sum=0;
   const stride=Math.max(1,Math.ceil(probes.length/80));
   for(let i=0;i<probes.length;i+=stride){
     const a=probes[i],p=Math.round(a.p),q=Math.round(a.q);
     let best=0;
     for(let x=p-1;x<=p+1;x++)for(let y=q-1;y<=q+1;y++){
       const shape=Math.abs(x-a.p)+Math.abs(y-a.q);
       if(x*a.p<0||y*a.q<0||shape>1.65)continue;
       const rhythms=map.get(key(x,y));
       if(rhythms)for(const r of rhythms)best=Math.max(best,1-.35*shape-.5*Math.abs(r-a.r));
     }
     sum+=best;
   }
   return sum/Math.ceil(probes.length/stride);
 }
 const frames=row=>row.f0.map((f,i)=>({t:i*row.step,f}));
 const shortlist=[];
 for(const row of catalog){
   if(!row||!Number.isSafeInteger(row.workId)||!Number.isSafeInteger(row.recordingId)||
      !['authorized','self_recorded'].includes(row.permission)||!['dry','mix','manual','separated'].includes(row.source)||
      row.step!==.01||!Array.isArray(row.f0)||row.f0.length>60001)continue;
   const ref=melodyNotes(frames(row));
   if(!ref)continue;
   const score=proximity(ref.notes);
   if(score>=.40)shortlist.push({row,score});
 }
 // Bound expensive comparisons. Round-robin across works prevents copies
 // of one recording from crowding out the other works.
 shortlist.sort((a,b)=>b.score-a.score);
 const counts=new Map();
 for(const s of shortlist){
   s.order=counts.get(s.row.workId)||0;
   counts.set(s.row.workId,s.order+1);
 }
 shortlist.sort((a,b)=>a.order-b.order||b.score-a.score);
 const byWork=new Map();
 for(const {row,score} of shortlist.slice(0,24)){
   const matches=alignMelody(recording,frames(row)).filter(m=>m.coverage>=.7&&m.confidence>=.48&&
     m.path.length>=7&&median(m.path.map(z=>Math.abs(z.cents)))<=48);
   if(!matches.length)continue;
   const m=matches[0],rank=.25*score+.35*m.coverage+.40*m.confidence;
   if(!byWork.has(row.workId))byWork.set(row.workId,{workId:row.workId,rank,versions:[]});
   const work=byWork.get(row.workId);
   if(work.versions.some(z=>z.recordingId===row.recordingId))continue;
   work.rank=Math.max(work.rank,rank);
   work.versions.push({recordingId:row.recordingId,rank,matches});
 }
 const candidates=[...byWork.values()].sort((a,b)=>b.rank-a.rank).slice(0,3).map(w=>{
   w.versions.sort((a,b)=>b.rank-a.rank);
   return {workId:w.workId,versionAmbiguous:w.versions.length>1&&w.rank-w.versions[1].rank<.08,
     versions:w.versions.map(({recordingId,matches})=>({recordingId,matches}))};
 });
 return {state:candidates.length?'candidates':'not_found',candidates};
}

// Opt-in local melody alignment. Original score/recording clocks are immutable.
// Keep note onsets, not every frame: a 10 minute 100 Hz take needs no 60k² matrix.
function melodyNotes(frames){
 if(!Array.isArray(frames)||frames.length<4)return null;
 const steps=[];
 let last=-Infinity;
 for(const v of frames){
   if(!v||!Number.isFinite(v.t)||v.t<0||v.t<=last)return null;
   if(steps.length<256&&last>=0)steps.push(v.t-last);
   last=v.t;
 }
 const dt=median(steps),notes=[];
 if(!(dt>0&&dt<=.200001))return null;
 let live=null,count=0;
 function close(){
   if(live&&live.end-live.t>=.085&&live.n*dt>=(live.end-live.t)*.7)notes.push(live);
   live=null;
 }
 for(const v of frames){
   if(!melodyUsable(v))continue;
   const m=asMidi(v.f);count++;
   if(live&&(v.t-live.end>Math.max(.048,dt*.55)||Math.abs(m-live.m)>.78)){
     live.end=Math.min(live.end,v.t);close();
   }
   if(!live)live={t:v.t,m,n:0};
   live.m+=(m-live.m)/++live.n;
   live.end=v.t+dt;
 }
 close();
 // Subtracting frame timestamps can round an exact 1.6 s just below the gate.
 if(notes.length<5||count*dt<1.6-1e-9)return null;
 return {notes,start:frames[0].t,end:last+dt,count,dt};
}

// Vote for transposition and an affine clock from short interval patterns.
// Binning brings near-identical votes together; retain distant chorus repeats.
function melodySeeds(a,b){
 const votes=new Map(),stride=Math.max(1,Math.floor((a.length-3)/64));
 const pivot=(a[0].t+a.at(-1).t)/2;
 for(const span of [3,5]){
   for(let i=0;i+span<a.length;i+=stride){
     const dx=a[i+span].t-a[i].t;
     if(dx<.45||dx>15)continue;
     for(let j=0;j+span<b.length;j++){
       const rate=(b[j+span].t-b[j].t)/dx;
       if(rate<.65||rate>1.5)continue;
       const shift=Math.round(a[i].m-b[j].m);
       if(Math.abs(shift)>12)continue;
       let matches=0,change=0;
       for(let k=0;k<=span;k++){
         const x=a[i+k],y=b[j+k];
         if(Math.abs(x.m-y.m-shift)>.72||Math.abs(y.t-b[j].t-rate*(x.t-a[i].t))>.30)continue;
         change=Math.max(change,Math.abs(x.m-a[i].m));matches++;
       }
       if(change<1.4||matches<Math.min(span+1,5))continue;
       const at=b[j].t+rate*(pivot-a[i].t);
       const key=[shift,Math.round(rate*25),Math.round(at*2)].join('/');
       let vote=votes.get(key);
       if(!vote){vote={shift,rates:[],at:[]};votes.set(key,vote)}
       vote.rates.push(rate);vote.at.push(at);
     }
   }
 }
 const ranked=[...votes.values()].sort((x,y)=>y.at.length-x.at.length);
 const seeds=[];
 for(const vote of ranked){
   const rate=median(vote.rates),at=median(vote.at);
   if(seeds.some(s=>s.shift===vote.shift&&Math.abs(s.at-at)<.65&&Math.abs(s.rate-rate)<.055))continue;
   seeds.push({rate,at,offset:at-rate*pivot,shift:vote.shift||0,votes:vote.at.length});
   if(seeds.length===12)break;
 }
 return seeds;
}

// Banded subsequence DTW on note onsets. Reference prefix/suffix are free;
// recording prefixes/suffixes cost one per note. (1,2) and (2,1) do not duplicate
// a clock point. Larger skips require a new independently supported band.
function traceMelody(a,b,seed,seeds){
 const {rate,offset,shift}=seed;
 const bands=[offset];
 for(const s of seeds){
   const distance=s.at-seed.at;
   if(s.shift!==shift||s.votes<2||Math.abs(s.rate-rate)>.045||Math.abs(distance)>12||
      bands.some(v=>Math.abs(v-offset-distance)<.7))continue;
   bands.push(offset+distance);
   if(bands.length>=4)break;
 }
 const width=.38;
 let prev=[],older=[],best=null,bestCost=a.length;
 for(let i=0;i<a.length;i++){
   const x=a[i],row=[];
   for(const base of bands){
     const target=base+rate*x.t;
     for(let j=lower(b,target-width);j<b.length&&b[j].t<=target+width;j++){
       const y=b[j],pitch=x.m-y.m-shift;
       if(Math.abs(pitch)>1.15)continue;
       const duration=Math.abs((x.end-x.t)*rate-(y.end-y.t));
       if(duration>Math.max(.4,(x.end-x.t)*rate*.55))continue;
       const cost=.32*Math.abs(pitch)+.45*Math.abs(y.t-target)+.38*duration;
       const node={i,j,base,cost:i+cost,prev:null,run:1,seeded:base===offset};
       for(const predecessors of [prev,older])for(const p of predecessors){
         if(j<=p.j)continue;
         const di=i-p.i,dj=j-p.j;
         const dt=x.t-a[p.i].t,dr=y.t-b[p.j].t;
         const drift=Math.abs(dr-rate*dt);
         let penalty;
         if(base===p.base){
           if(dj>2){
             // A rest in the take can retain the original tempo across
             // several unsung notes. Mark the interval as unmatched.
             if(x.t-a[p.i].end<.45||drift>.26)continue;
             penalty=.55+(di-1)+drift;
           }else{
             if(drift>Math.max(.26,.4*dt*rate))continue;
             penalty=(di+dj-2)*.5+drift*.55;
           }
         }else{
           if(p.run<3||drift<.7||drift>12||Math.abs(dr-rate*dt-(base-p.base))>.32)continue;
           penalty=1.5+(di-1)+.04*drift;
         }
         const next=p.cost+cost+penalty;
         if(next<node.cost){
           node.cost=next;node.prev=p;node.run=base===p.base?p.run+1:1;
           node.seeded=base===offset||p.seeded;
         }
       }
       row.push(node);
       const total=node.cost+a.length-i-1;
       if(node.seeded&&node.run>=3&&total<bestCost){best=node;bestCost=total}
     }
   }
   older=prev;prev=row;
 }
 const path=[];
 for(let p=best;p;p=p.prev)path.push(p);
 path.reverse();
 if(path.length<5)return null;
 return {path,cost:bestCost};
}

// Compare only original reliable time spans. A path supplies correspondences;
// the onset residual is measured against the global clock, never the warped one.
function melodyUsable(v){
 return voiced(v)&&v.valid!==false&&!v.octaveUncertain&&Number.isFinite(v.conf??1)&&
   (v.conf??1)>=.53&&v.f>=50&&v.f<=1650;
}
function compareMelody(recording,reference,candidate,options={}){
 const mode=options?.mode??'relative';
 if(!['original','relative'].includes(mode))throw new RangeError('无效的旋律比较模式。');
 const rec=melodyNotes(recording),ref=melodyNotes(reference);
 const {transpose,rate,offset}=candidate||{};
 // Keep the denominator, even when all frames are silent or unreliable.
 let start=0,end=0;
 if(rec){start=rec.start;end=rec.end}
 else if(Array.isArray(recording)&&recording.length>=2&&recording.every((f,i)=>f&&
    Number.isFinite(f.t)&&f.t>=0&&(!i||f.t>recording[i-1].t))){
   const dt=median(recording.slice(1,257).map((f,i)=>f.t-recording[i].t));
   if(dt<=.200001){start=recording[0].t;end=recording.at(-1).t+dt}
 }
 const totalSeconds=rounded(end-start);
 const result={status:'insufficient',mode,transpose:null,rate:null,offset:null,
   totalSeconds,comparedSeconds:0,uncomparedSeconds:totalSeconds,coverage:0,rows:[],
   unmatched:totalSeconds?[{start:rounded(start),end:rounded(end)}]:[],
   summary:{medianAbsCents:null,medianAbsOnsetMs:null,medianAbsDurationMs:null}};
 if(!rec||!ref||!Number.isInteger(transpose)||Math.abs(transpose)>12||
   !Number.isFinite(rate)||rate<.61||rate>1.54||!Number.isFinite(offset)||
   !Number.isFinite(candidate.confidence)||candidate.confidence<.4||candidate.confidence>1||
   !Number.isFinite(candidate.coverage)||candidate.coverage<.55||candidate.coverage>1||
   !Array.isArray(candidate.path)||candidate.path.length<5||!Array.isArray(candidate.intervals))return result;
 if(candidate.ambiguous&&options?.confirmed!==true){result.status='ambiguous';return result}
 const links=[],eps=1e-6;
 let k=0;
 for(const p of candidate.path){
   const last=links.at(-1);
   if(!p||!Number.isFinite(p.recording)||!Number.isFinite(p.reference)||
     !Number.isFinite(p.expectedReference)||Math.abs(p.expectedReference-rate*p.recording-offset)>eps*(2+p.recording)||
     last&&(p.recording<=last.x.t||p.reference<=last.y.t))return result;
   const x=rec.notes[lower(rec.notes,p.recording-eps)],y=ref.notes[lower(ref.notes,p.reference-eps)];
   // A result for different notes or a different transpose is stale.
   if(!x||!y||Math.abs(x.t-p.recording)>eps||Math.abs(y.t-p.reference)>eps||
     Math.round(100*(x.m-y.m-transpose))!==p.cents)return result;
   while(candidate.intervals[k]?.recordingEnd<=x.t)k++;
   const s=candidate.intervals[k];
   // Identical frame times reconstructed via i * step and i / fps can
   // differ by one ULP. Use the same tolerance at both interval edges.
   if(!s||!(x.t>=s.recordingStart-eps&&x.end<=s.recordingEnd+eps&&
            y.t>=s.referenceStart-eps&&y.end<=s.referenceEnd+eps))return result;
   links.push({x,y,k,delta:y.t-rate*x.t});
 }
 const spans=[],rows=[];
 function boundary(v,t,dt){
   // Observed silence can bound an onset. Dropped or uncertain pitch cannot.
   return v&&Math.abs(v.t-t)<=dt*.55&&!v.octaveUncertain&&(v.f===0||melodyUsable(v));
 }
 function compare({x,y},base){
   const pieces=[];
   let i=lower(recording,x.t),j=lower(reference,y.t),seconds=0;
   const onsetKnown=boundary(recording[i-1],x.t-rec.dt,rec.dt)&&boundary(reference[j-1],y.t-ref.dt,ref.dt);
   const endKnown=boundary(recording[lower(recording,x.end-eps)],x.end,rec.dt)&&
     boundary(reference[lower(reference,y.end-eps)],y.end,ref.dt);
   // Intersect the two sample grids in recording seconds. A missing frame
   // leaves a hole; neither a sustain nor a rest is stretched to fill it.
   while(i<recording.length&&j<reference.length){
     const r=recording[i],s=reference[j];
     if(r.t>=x.end-eps||s.t>=y.end-eps)break;
     const a=Math.max(r.t,(s.t-base)/rate);
     const u=Math.min(x.end,r.t+rec.dt,recording[i+1]?.t??Infinity);
     const v=(Math.min(y.end,s.t+ref.dt,reference[j+1]?.t??Infinity)-base)/rate;
     const b=Math.min(u,v);
     if(b-a>eps&&melodyUsable(r)&&melodyUsable(s)){
       pieces.push({a,b,cents:1200*Math.log2(r.f/s.f)});seconds+=b-a;
     }
     if(u<=v+eps)i++;
     if(v<=u+eps)j++;
   }
   const dx=x.end-x.t,dy=(y.end-y.t)/rate;
   if(seconds<.08-eps||seconds<.45*Math.min(dx,dy))return;
   for(const p of pieces){
     const last=spans.at(-1);
     if(last&&p.a<=last.end+eps)last.end=p.b;
     else spans.push({start:p.a,end:p.b});
   }
   // Weight by time rather than by how many grid boundaries subdivided it.
   let left=seconds/2;
   const middle=pieces.sort((u,v)=>u.cents-v.cents).find(p=>(left-=p.b-p.a)<=0);
   const originalCents=Math.round(middle.cents)||0,relativeCents=originalCents-100*transpose;
   rows.push({recordingStart:x.t,recordingEnd:rounded(x.end),referenceStart:y.t,referenceEnd:rounded(y.end),
     cents:mode==='original'?originalCents:relativeCents,originalCents,relativeCents,
     onsetMs:onsetKnown&&base===offset?Math.round(1000*(offset+rate*x.t-y.t)/rate)||0:null,
     durationMs:onsetKnown&&endKnown?Math.round(1000*(dx-dy))||0:null,
     comparedSeconds:rounded(seconds)});
 }
 // A skipped phrase can introduce a structural jump. Recover pitch overlap
 // after three corroborating anchors, but do not score a new local onset clock.
 for(let i=0;i<links.length;){
   let j=i+1;
   while(j<links.length){
     const a=links[j-1],b=links[j];
     if(a.k!==b.k&&Math.abs(b.delta-a.delta)>.65)break;
     j++;
   }
   const part=links.slice(i,j),local=median(part.map(p=>p.delta));
   const base=i&&Math.abs(local-offset)>.65?local:offset;
   if(base===offset||part.length>=3){
     for(const p of part)if(Math.abs(p.delta-base)<=.45)compare(p,base);
   }
   i=j;
 }
 if(!rows.length)return result;
 const unmatched=[];let t=start,seconds=0;
 for(const s of spans){
   if(s.start-t>eps)unmatched.push({start:rounded(t),end:rounded(s.start)});
   t=s.end;seconds+=s.end-s.start;
 }
 if(end-t>eps)unmatched.push({start:rounded(t),end:rounded(end)});
 const comparedSeconds=rounded(seconds);
 const deviation=key=>{
   const values=rows.map(r=>r[key]).filter(Number.isFinite).map(Math.abs);
   return values.length?median(values):null;
 };
 return {...result,status:'ok',transpose,rate,offset,rows,unmatched,
   comparedSeconds,uncomparedSeconds:rounded(totalSeconds-comparedSeconds),coverage:rounded(seconds/(end-start)),
   summary:{medianAbsCents:deviation('cents'),medianAbsOnsetMs:deviation('onsetMs'),medianAbsDurationMs:deviation('durationMs')}};
}
function melodyCandidate(rec,ref,seed,seeds){
 const a=rec.notes,b=ref.notes,trace=traceMelody(a,b,seed,seeds);
 if(!trace)return null;
 const {path:links,cost}=trace;
 const samples=links.reduce((n,p)=>n+a[p.i].n,0),coverage=samples/rec.count;
 if(coverage<.55||samples*rec.dt<1.5||new Set(links.map(p=>Math.round(a[p.i].m))).size<3)return null;
 // Refine a single tempo from distant pairs in uninterrupted runs. The
 // robust onset intercept deliberately leaves a single late attack intact.
 const slopes=[];
 for(let i=0;i<links.length;i++){
   const p=links[i],q=links[i+Math.min(12,Math.floor(links.length/2))];
   if(!q||p.base!==q.base||a[q.i].t-a[p.i].t<1.2)continue;
   slopes.push((b[q.j].t-b[p.j].t)/(a[q.i].t-a[p.i].t));
 }
 const rate=slopes.length>=3?clamp(median(slopes),seed.rate-.035,seed.rate+.035):seed.rate;
 const first=links[0].base;
 const offset=median(links.filter(p=>p.base===first).map(p=>b[p.j].t-rate*a[p.i].t));
 const intervals=[],path=[];
 let prev=null;
 for(const p of links){
   const x=a[p.i],y=b[p.j],expected=rate*x.t+offset;
   path.push({recording:x.t,reference:y.t,expectedReference:rounded(expected),
     timingMs:Math.round(1000*(expected-y.t)/rate),cents:Math.round(100*(x.m-y.m-seed.shift))});
   if(!prev||p.base!==prev.base||p.i!==prev.i+1||p.j!==prev.j+1||
      x.t-a[prev.i].end>.18||y.t-b[prev.j].end>.18){
     intervals.push({recordingStart:x.t,referenceStart:y.t});
   }
   Object.assign(intervals.at(-1),{recordingEnd:rounded(x.end),referenceEnd:rounded(y.end)});
   prev=p;
 }
 function complement(track,key){
   const gaps=[];let t=track.start;
   for(const segment of intervals){
     if(segment[key+'Start']-t>1e-6)gaps.push({start:rounded(t),end:segment[key+'Start']});
     t=segment[key+'End'];
   }
   if(track.end-t>1e-6)gaps.push({start:rounded(t),end:rounded(track.end)});
   return gaps;
 }
 const confidence=coverage*clamp(1-cost/a.length,0,1)*Math.min(1,links.length/8,samples*rec.dt/3);
 return {transpose:seed.shift,rate:rounded(rate),offset:rounded(offset),coverage:rounded(coverage),
   confidence:rounded(confidence),ambiguous:false,path,intervals,
   unmatched:{recording:complement(rec,'recording'),reference:complement(ref,'reference')}};
}
function alignMelody(recording,reference){
 const rec=melodyNotes(recording),ref=melodyNotes(reference);
 if(!rec||!ref)return [];
 const seeds=melodySeeds(rec.notes,ref.notes);
 const matches=seeds.map(s=>melodyCandidate(rec,ref,s,seeds)).filter(m=>m&&m.confidence>=.40)
   .sort((a,b)=>b.confidence-a.confidence||a.path[0].reference-b.path[0].reference);
 const out=[];
 for(const m of matches){
   if(m.confidence<matches[0].confidence-.085)break;
   if(out.some(o=>o.transpose===m.transpose&&Math.abs(o.offset-m.offset)<.65))continue;
   out.push(m);if(out.length===3)break;
 }
 if(out.length>1)for(const m of out){m.ambiguous=true;m.confidence=Math.min(m.confidence,.65)}
 return out;
}
const api={parseWords,parseScore,parseMidi,compareScore,estimateBeat,alignMelody};
api.compareMelody=compareMelody;
Object.assign(root,api);
root.identifyMelody=api.identifyMelody=identifyMelody;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
