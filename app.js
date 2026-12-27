const $=s=>document.getElementById(s), $$=s=>Array.from(document.querySelectorAll(s)),esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k])),on=(i,fn)=>$(i).onclick=fn,put=(i,t)=>$(i).textContent=t,show=(i,b)=>$(i).hidden=!b;
const paths={play:'M6 4L20 12L6 20Z',pause:'M8 5v14M16 5v14',loop:'M4 11V7h15l-3-3m3 9v4H4l3 3M19 7l-3 3M4 17l3-3',book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',out:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',mic:'M8 6a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0ZM5 12a7 7 0 0 0 14 0M12 19v3',upload:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',note:'M9 17V5l11-2v12M9 10l11-2M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0M20 15a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',type:'M4 7V4h16v3m-8-3v16m-4 0h8',plus:'M5 12h14M12 5v14',minus:'M5 12h14',x:'M5 5l14 14M5 19L19 5',fit:'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5',back:'M6 5v14M18 5L8 12l10 7Z',voice:'M3 10v4m4-9v14m5-16v18m5-14v10m4-7v4'},
icon=k=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'" '+(k==='play'?'style="fill:currentColor"':'')+'/></svg>';
$$('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
$('art').innerHTML=Array.from({length:19},(_,i)=>'<path fill="none" stroke="'+(i%2?'#fff':'#8efbff')+'" stroke-opacity=".76" stroke-width=".7" d="M-4 '+(51-i)+' C 22 '+(59-i*3)+' 27 '+(-10+i*4)+' 44 '+(25+i)+' S 65 '+(10+i)+' 71 '+(12+i)+'"/>').join('');
let audio=$('audio'),F=[],evs=[],words=[],score=[],against=[],marks=[],mode='dry',beat={},dur=0,source='',samples=null,original='',enhanced='',file='',lyricText='',offset=0,selection=null,view='pitch',tab='events',left=0,right=0,repeat=false,stopAt=null,backend=null,worker=null,version=0,model=null,selectedEvent=null,displayed=[],spec=null,recorder=null,actx,rawFile,baseStats={},isDemo=true,autoRange,refFormat='',lastTranscript=[],pendingRec=false;
const read=(key,fallback=[])=>{try{return JSON.parse(localStorage.getItem('vt1.'+key))??fallback}catch{return fallback}},save=(key,v)=>{try{localStorage.setItem('vt1.'+key,JSON.stringify(v));return true}catch{notify('本机存储不可用，请导出数据');return false}};
let templates=read('templates'),historyList=read('history');
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b)),rnd=(x,n=2)=>Number(x.toFixed(n)),q=(a,p=.5)=>a.length?a.slice().sort((u,v)=>u-v)[Math.floor((a.length-1)*p)]:0,valid=z=>z.f>0&&z.conf>=.53,mid=f=>69+12*Math.log2(f/440),freq=m=>440*2**((m-69)/12),nn=m=>{let n=Math.round(m);return ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][(n%12+12)%12]+(Math.floor(n/12)-1)},note=f=>f?nn(mid(f)):'—',p2=x=>String(x).padStart(2,'0'),time=(t,d=1)=>{let i=Math.max(0,Math.round((t||0)*10**d));return p2(Math.floor(i/(60*10**d)))+':'+(i/10**d%60).toFixed(d).padStart(d?3+d:2,'0')},rel=(x,u)=>x==null?'—':(x>0?'+':'')+Math.round(x)+' '+u;
const titles=Object.fromEntries(lex.labels.map(z=>[z.id,z.zh]));Object.assign(titles,{'review.breath':'气息不稳待核','review.pressed':'挤卡感待核','reg.head_mix':'偏头色彩（混声）','reg.chest_mix':'偏胸色彩（混声）','tone.pharyngeal':'咽音色彩待核','style.cry':'哭腔待核','style.belt':'Belting','tone.twang':'Twang','review.shout_like':'喊感复听','review.tone_change':'音色突变','review.accent_change':'重音突变','review.drift':'长音漂移','dynamics.strong_mix':'强混倾向','dynamics.light_mix':'弱混倾向'});
const nameOf=id=>titles[id]||id,section=(s,e)=>F.slice(Math.max(0,Math.round(s*100)),Math.ceil(e*100)),intersects=(v,a,b)=>v.start<b&&v.end>a,wind=()=>selection||[0,dur],part=()=>checkedSegment()?.frames||section(...wind()),getCtx=()=>({words,mode,segments:words,source,templates,excludeSelf:true,bpm:beat.bpm});
let comparedAudio=null,comparedFrames=null,rawUrl='',takeOrigin='input';
const separatedTake=()=>!!comparedAudio||takeOrigin==='separated';
const canCompareTracks=()=>!!comparedAudio&&comparedAudio.length>=samples.length;
const hearingRaw=()=>!!rawUrl&&audio.src===rawUrl;
function measurementTrack(kind=mode){
 const label=kind==='mix'?'带伴奏':'清唱';
 return separatedTake()?'分离人声':takeOrigin==='project'?'工程内音轨（'+label+'模式）':label;
}
function trackLabels(){
 const measured=measurementTrack();
 const monitor=hearingRaw()?'分离前原音轨':enhanced&&audio.src===enhanced?'人声增强':measured;
 return '测量轨　'+measured+'　·　监听轨　'+monitor;
}
function updateMonitor(){
 put('trackStatus',trackLabels());
 if($('reviewTracks'))put('reviewTracks',trackLabels());
 if($('switchTrack'))put('switchTrack',hearingRaw()?'切回分离人声':'切至原音轨');
}
function installTracks(){
 const panel=document.createElement('div');
 panel.className='wrapflex note';panel.style.paddingBottom='12px';
 panel.innerHTML='<span id="trackStatus" role="status"></span><span id="trackChoice"></span>';
 document.querySelector('.transport').after?.(panel);
}
function showTracks(){
 updateMonitor();
 const reason=comparedAudio?'原音轨未覆盖整段。':takeOrigin==='project'?'工程只保存测量轨。':
   takeOrigin==='separated'?'缺少分离前原音轨。':takeOrigin==='fallback'?'分离未完成，使用导入的音轨。':'';
 const help=reason?'请在本机增强版中重新导入原媒体并启用人声分离。':'如需对听，请在本机增强版导入带伴奏的原媒体并启用人声分离。';
 $('trackChoice').innerHTML=canCompareTracks()?button('switchTrack',hearingRaw()?'切回分离人声':'切至原音轨','small'):
   reason?reason+help:'<details><summary>如何对听两轨？</summary>'+help+'</details>';
 if(canCompareTracks())on('switchTrack',()=>switchMonitor(!hearingRaw()));
}
// "original" is the measured WAV. Both monitors use one media clock and
// keep the selection, loop, preview boundaries and analysis untouched.
function switchMonitor(raw,keepPlaying=true){
 if(raw&&!canCompareTracks())return;
 if(raw&&!rawUrl)rawUrl=URL.createObjectURL(wav(comparedAudio.subarray(0,samples.length)));
 const url=raw?rawUrl:original;
 if(audio.src===url)return;
 const play=keepPlaying&&!audio.paused,t=audio.currentTime;
 $('isolate').classList.remove('active');
 setAudio(url,t);
 if(play)resumePlay();
}
function trackEvidence(z){
 const peer=z.original;
 if(!peer)return z.crossCheck||'';
 const differs=['result','strength','color'].some(k=>peer[k]&&z.mix[k]&&peer[k]!==z.mix[k]);
 const verdict=differs?'待对听。伴奏或分离伪影都可能造成差异，不能据此认定演唱有误。':'两轨候选一致。';
 return '原音轨 '+peer.hz+' Hz · '+peer.result+' · '+peer.strength+' · '+peer.color+'。'+verdict;
}
let originalHighs=[],analysisBaseline=0,originalBaseline=0,currentHigh=null;
function compareOriginal(){
 originalHighs=[];
 if(!comparedFrames)return;
 originalHighs=highNotes(comparedFrames,[],words,'mix',{entryNote});
 originalBaseline=q(comparedFrames.filter(x=>x.f>50&&x.f<=1650&&x.db> -70&&x.conf>=.62).map(x=>x.db));
 for(const z of highs)compareOne(z);
}
function compareOne(z){
 const base=originalHighs;
  const peers=base.filter(r=>VoiceHigh.overlap(r,z)>=.38*Math.min(r.end-r.start,z.end-z.start)&&Math.abs(mid(r.hz)-mid(z.hz))<1.25);
  let peer=peers.sort((a,b)=>VoiceHigh.overlap(z,b)-VoiceHigh.overlap(z,a))[0];
  if(peer&&z.partial)peer=VoiceHigh.focus(comparedFrames,[],'mix',peer,z.start,z.end,originalBaseline);
  z.original=peer?{start:peer.start,end:peer.end,hz:peer.hz,result:peer.mix.result,color:peer.mix.color,strength:peer.mix.strength,evidence:peer.mix.evidence}:null;
  z.crossCheck=peer?('原音轨 '+note(peer.hz)+' · '+peer.hz+' Hz · '+peer.mix.result+' · '+peer.mix.color+(peer.mix.result!==z.mix.result||peer.mix.color!==z.mix.color?'。两轨判断不同，建议对听。':'。两轨候选一致。')):'原音轨未找到可比的同音高段。';
}
const entryOptions=[60,62,64,65,66,67,68,69,70,71,72];
let toastTimer,highs=[],entryNote=read('mixEntry',67);
if(!entryOptions.includes(entryNote))entryNote=67;
const highText=z=>[z.mix.result,z.mix.color,...z.tagIds.filter(k=>k!==z.mix.dyn&&k!==z.mix.reg&&!k.startsWith('review.')).map(nameOf),z.flag?nameOf(z.flag):''].filter(Boolean).join(' · ');
const pickHigh=(items,scope=null)=>{
 const weight=z=>(scope?VoiceHigh.overlap(z,scope):z.end-z.start)*Math.min(740,z.hz)**1.4*(z.mix.reg?1:.65);
 return items.slice().sort((x,y)=>weight(y)-weight(x))[0];
};
function rangeHighs(a,b){
 const focus={start:a,end:b};
 return songHighs().filter(z=>VoiceHigh.overlap(z,focus)>=Math.min(.09,.35*(z.end-z.start),.5*(b-a)));
}
function highPanel(z,local){
 if(!z)return selection?replayPanel({start:selection[0],end:selection[1]},'暂无可评估的持续高音'):'';
 const m=z.mix;
 const parts=local.map((part,i)=>({part,i})).sort((a,b)=>a.part.start-b.part.start);
 const line=v=>esc((v.text?'「'+v.text+'」 ':'')+note(v.hz)+' · '+v.hz+' Hz');
  const play=button('hearHigh',separatedTake()?'听分离人声':'听这个高音','small');
  return '<section class="mixpanel'+(m.reg||m.dyn?'':' neutral')+'" aria-label="高音混声分析"><div class="mixsummary">'+
    '<div class="mixlead"><div><b class="mixresult">'+esc(m.result)+'</b><div class="mixline">'+(local.length>1?'仅指当前段　':'')+issueTime(z)+'</div></div>'+play+'</div>'+
    '<div class="mixaxes"><div><small>混声强弱</small><div class="mixchoice">'+esc(m.strength)+'</div></div><div><small>音色线索</small><b>'+esc(m.color)+'</b></div></div></div>'+
    '<div class="mixcap"><b>高音 · 混声分析</b><span>'+line(z)+'</span></div>'+
    (m.reg==='reg.head_mix'?'<div class="mixhint">偏头描述音色，不能据此认定弱混。</div>':'')+
    (z.crossCheck||z.original?'<p class="crosscheck"><b>分离前对照</b>　'+esc(trackEvidence(z))+'</p>':'')+
    '<details><summary>查看判断依据</summary><small>'+(z.partial?'按选区重算 · ':'')+esc(m.trigger)+'</small><p>'+esc(z.cause)+'</p>'+
    (m.metrics.octaveDown?'<p class="mixhint">已复核倍频。'+m.metrics.octaveDown+' 帧的高峰更符合第二谐波，已下调一个八度。</p>':'')+
    '<p>'+esc(m.evidence)+'</p>'+(z.original?'<p>原音轨　'+esc(z.original.evidence)+'</p>':'')+
 (m.metrics.pitchRepairs?'<p>有 '+m.metrics.pitchRepairs+' 帧经相邻音高和谐波复核后修正。原估计值保留在 JSON 中。</p>':'')+
 '<small>帧占比表示符合规则的时间比例，不代表识别准确率。原始谐波也受元音和录音处理影响。</small></details>'+
    (canCompareTracks()||local.length>1?'<div class="wrapflex">'+(canCompareTracks()?button('hearRaw','听原音轨','small'):'')+(local.length>1?button('listHighs','查看高音列表','plain small'):'')+'</div>':'')+
 (parts.length>1?'<div class="altmix">按时间回听 · '+parts.length+' 段'+parts.map(({part:v,i})=>
   '<button class="plain small" id="hearPart'+i+'" data-hi="'+i+'"><span>'+icon('play')+issueTime(v)+(v===z?' · 当前段':'')+'</span>'+
   '<b>'+line(v)+'</b>'+esc(v.mix.result)+' · '+esc(v.mix.color)+'</button>').join('')+'</div>':'')+'</section>';
}
const whyFlag={
 'review.shout_like':'高音的音量和谐波同时突出。可能是有意加重，也可能靠音量推高。对照稍轻版，听是否能维持音高并顺接下一个字。',
 'review.drift':'持续音中间的音高中心在移动。先区分旋律滑动和意外偏移，有谱时核对目标音。',
 'review.accent_change':'这个字的相对电平突然上升。麦距、辅音爆破和鼓点也能造成同样变化。',
 'review.tone_change':'前后两小段的高低频比例变化明显。先查换元音或伴奏变化，再听是否出现意外断层。'
};
function notify(s){put('toast',s);show('toast',1);clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',0),3900)}
function modal(title,html){put('mtitle',title);$('mbody').innerHTML=html;if(!$('dialog').open)$('dialog').showModal();$('dialog').scrollTop=0}
const close=()=>$('dialog').close();on('close',close);
const warn=s=>{show('notice',!!s);put('notice',s||'')};
function busy(s,p){show('busy',!!s);put('stage',s||'');if(p!=null)document.querySelector('progress').value=p;else document.querySelector('progress').removeAttribute('value')}
const context=()=>{if(!actx)actx=new AudioContext();return actx};
const button=(id,t,style='')=>'<button id="'+id+'" class="'+style+'">'+t+'</button>';
const opt=(v,t,sel=false)=>'<option value="'+esc(v)+'" '+(sel?'selected':'')+'>'+esc(t)+'</option>';
function download(name,data,type='application/json'){let a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
function wav(x,rate=16000){let buf=new ArrayBuffer(44+x.length*2),v=new DataView(buf),w=(i,s)=>[...s].forEach((c,j)=>v.setUint8(i+j,c.charCodeAt(0))),u=(i,v1)=>v.setUint32(i,v1,true),s=(i,v1)=>v.setInt16(i,v1,true);w(0,'RIFF');u(4,36+x.length*2);w(8,'WAVEfmt ');u(16,16);s(20,1);s(22,1);u(24,rate);u(28,rate*2);s(32,2);s(34,16);w(36,'data');u(40,x.length*2);for(let i=0;i<x.length;i++)s(44+i*2,clamp(x[i],-1,1)*32767);return new Blob([buf],{type:'audio/wav'})}
let rejectJob=null,controller=null;
function job(data,title){busy(title,0);return new Promise((ok,no)=>{
let u=URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'}));
let w=worker=new Worker(u);URL.revokeObjectURL(u);rejectJob=no;
w.onmessage=e=>{if(e.data.p!=null){busy(title,e.data.p);return}w.terminate();worker=null;rejectJob=null;e.data.error?no(new Error(e.data.error)):ok(e.data.out)};
w.onerror=e=>{no(new Error(e.message||'引擎启动失败'));w.terminate()};w.postMessage(data)})}
on('cancel',()=>{version++;resetPrep();worker?.terminate();controller?.abort();rejectJob?.(Error('取消'));busy('');$('mode').value=mode;notify('已取消')});
async function decode(ab){let buf;try{buf=await context().decodeAudioData(ab)}catch{throw Error('浏览器无法解码，请使用 WAV、MP3 或本机版 FFmpeg。')}
if(buf.duration>600||buf.duration<.3)throw Error('请使用 0.3 秒到 10 分钟的片段');
let offline=new OfflineAudioContext(1,Math.ceil(buf.duration*16000),16000),n=offline.createBufferSource();n.buffer=buf;n.connect(offline.destination);n.start();return (await offline.startRendering()).getChannelData(0).slice()}
const unbase=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)).buffer;
function synthetic(){
let x=new Float32Array(16000*16),s=[],w=[],phase=0;
const notes=[57,59,61,62,64,66,64,61,62,64,66,69,68,66,64,62,61,59,57],lengths=[1,1,1,1,2,1,1,4,1,1,2,3,1,1,1,1,1,1,4];let cursor=.35;
notes.forEach((m,i)=>{let len=lengths[i]*.5-.055,base=cursor,a=base+(i%4)*.012,end=a+len,label=nn(m);if(end>16.01)return;
w.push({start:a,end,text:label,source:'合成练声'});s.push({start:base,end:base+len,midi:m,text:label});
for(let k=0;k<len*16000;k++){
let t=k/16000,amp=(.19+.08*Math.sin(i*1.9)+.09*Math.sin(Math.PI*t/len))*Math.min(1,t/.046,(len-t)/.085);
let hz=freq(m+Math.sin(i*4)*.125-(i%4===0?2.8:.44)*Math.max(0,1-t/.21)+(len>1&&t>.36?.34*Math.sin(t*34):.035*Math.sin(26*t)));phase+=hz*Math.PI/8000;
let y=0;for(let j=1;j<=14;j++) y+=Math.sin(j*phase)*(.57+1.15*Math.exp(-(((j*hz-800)/260)**2))+.89*Math.exp(-(((j*hz-1240)/280)**2)))/j**1.08;
x[Math.floor(a*16000)+k]=amp*y}
cursor+=lengths[i]*.5});
return {x,w,s}}
function setAudio(u,t=0){
 audio.pause();audio.src=u;audio.defaultPlaybackRate=audio.playbackRate=+$('speed').value;
 audio.currentTime=t;updateMonitor();
}
async function loadTake(data,name,kind,config={}){
cancelEdits();resetSegment();preferSection=true;let id=++version;audio.pause();busy('准备录音');warn('');let startWords=config.words||[],demo=config.demo||false,warnings=[];
try{
let x,raw=null,comparison=null,origin=config.project?'project':'input';
if(data instanceof Float32Array){x=data;if(data===samples){raw=comparedAudio;comparison=comparedFrames;origin=takeOrigin}}
else if(config.server){
controller=new AbortController();prepStatus();
let r=await fetch('/api/prepare?separate='+Number(config.sep)+'&lyrics='+Number(config.asr),{method:'POST',body:data,signal:controller.signal});
let res=await r.json();resetPrep();if(!r.ok)throw Error(res.error||'本机增强失败');x=await decode(unbase(res.audio));startWords=res.words||[];warnings=res.warnings||[];
 origin=res.separated?'separated':config.sep?'fallback':'input';
 if(res.separated){
 kind='dry';name+=' · 分离人声';
 if(res.originalAudio&&id===version){
  try{
    raw=await decode(unbase(res.originalAudio));if(id!==version)return;
    comparison=(await job({x:raw,mode:'mix'},'复核分离前的高音与混声')).frames;
  }catch{raw=null;comparison=null;warnings.push('原音对照未完成，保留分离人声分析。')}
 }
}
}else{if(data.size>210*1024*1024)throw Error('文件超过 210 MB，请截取片段。');x=await decode(await data.arrayBuffer())}
if(id!==version)return;
let out=await job({x,mode:kind},kind==='dry'?'分析清唱的基频与音色':'从伴奏中寻找主旋律');if(id!==version)return;
if(original)URL.revokeObjectURL(original);if(enhanced)URL.revokeObjectURL(enhanced);
if(rawUrl)URL.revokeObjectURL(rawUrl);
rawUrl='';takeOrigin=origin;
let peak=0,clipped=0,hash=11;for(let i=0;i<x.length;i++){let a=Math.abs(x[i]);if(a>peak)peak=a;if(a>.998)clipped++;if(i%253===0)hash=(hash*31+Math.round(x[i]*32767))|0}
if(clipped/x.length>.001)warnings.push('录音可能削波。');
if(peak<.005)warnings.push('音量过小，建议靠近麦克风重录。');
enhanced='';$('isolate').classList.remove('active');clearPlayback();samples=x;comparedAudio=raw;comparedFrames=comparison;
original=URL.createObjectURL(wav(x));setAudio(original);dur=x.length/16000;source=x.length+'-'+hash;
if(entryOptions.includes(config.entryNote))entryNote=config.entryNote;mode=kind;isDemo=demo;file=name;F=out.frames;beat=config.beat||out.beat;offset=config.offset||0;words=startWords.map(z=>({...z,source:z.source||'自动转写·估时'}));lyricText=config.lyricText||'';score=config.score||[];marks=config.marks||[];refFormat=config.refFormat||'';left=0;right=Math.min(dur,config.view||16);spec=null;selection=null;selectedEvent=null;tab=config.sel?'highs':'events';view='pitch';$('filter').value='';$('mode').value=kind;
put('filename',file);put('meta',[demo?(personal&&config.sel?'副歌已标字 · 01:09–02:00':'示范音频'):'本机录音分析',time(dur,0),kind==='dry'?'清唱模式':'伴奏模式','16 kHz'].join('　·　'));transportLabel();showTracks();
processTake();if(!F.some(valid))warnings.push('没有找到可靠的音高，检查是否为空录音。');
const highlight=!demo&&!config.sel&&pickHigh(songHighs().filter(z=>z.end-z.start>=.22&&z.mix.reg));
if(highlight)tab='highs';
let first=words[startWords.indexOf(config.sel)]||config.sel||highlight||evs.find(z=>z.id==='pitch.vibrato'&&z.start<right)||evs.find(z=>z.id.startsWith('pitch.')&&z.end-z.start>.15)||evs[0];
preferSection=!!config.sel;
if(first){selectedEvent=first;selection=[first.start,first.end];if(first.end>right){left=clamp(first.start-2,0,Math.max(0,dur-16));right=Math.min(dur,Math.max(left+16,first.end+.2));seek(first.start)}}
warn(warnings.join(' '));go('desk');render();if(config.after)config.after();
}catch(e){if(id===version)warn('处理失败。'+e.message);$('mode').value=mode}
finally{if(id===version){resetPrep();busy('')}}}
function openDemo(synth=false){
if(personal&&!synth)return loadTake(new Blob([unbase(personal.a)]),'天后 · 副歌对听','mix',{words:personal.w,demo:true,sel:personal.w.find(z=>z.text==='爱'),view:12});
let {x,s,w}=synthetic();return loadTake(x,'滑音与颤音 · 合成练声','dry',{words:w,score:s,demo:true,beat:{bpm:120,offset:.35,confidence:1,manual:true},refFormat:'示范谱'})}
on('demo',()=>openDemo());$('mode').onchange=()=>{if(samples)loadTake(samples,file,$('mode').value,{words,score,marks,demo:isDemo,offset,refFormat,lyricText})};
function processTake(){
cancelEdits();resetSegment();
let ctx=getCtx();
against=score.length?compareScore(F,score,{offset}):[];
evs=[...detectPhrases(F,ctx),...detectTech(F,{...ctx,deferHigh:true})];
if(model) evs.push(...predictTrained(F,model,ctx));
for(let n of against)if(n.ms!=null&&Math.abs(n.ms)>70)evs.push({id:n.ms>0?'phrasing.behind':'phrasing.ahead',start:n.start,end:n.end,evidence:'相对参考谱起音 '+rel(n.ms,'ms'),score:.7,advice:'对照参考节拍，排除录音延时后，再慢速唱准字头。'});
evs=evs.filter(z=>z.start>=0&&z.start<dur&&z.end>z.start).map(z=>({...z,end:Math.min(z.end,dur)})).sort((a,b)=>a.start-b.start);
const combined=VoiceHigh.integrate(F,evs,words,mode,{entryNote});
evs=combined.events;highs=combined.rows;
for(const z of [...highs,...evs])z.end=Math.min(z.end,dur);
analysisBaseline=q(F.filter(x=>x.f>50&&x.f<=1650&&x.db> -70&&x.conf>=(mode==='mix'?.62:.53)).map(x=>x.db));
songReference=VoiceHigh.reference(F,mode,entryNote);
rawReference=comparedFrames?VoiceHigh.reference(comparedFrames,'mix',entryNote):null;
const checked=VoiceSection.attach(F,evs,words,mode,analysisBaseline,dur);
wholeCheck=checked.diag;evs=checked.events;
compareOriginal();stats();reviewRecording()}
function chooseFile(f){if(!f)return;if(f.name.toLowerCase().endsWith('.vtrace'))return restoreSession(f);
modal('导入音视频','<h3>'+esc(f.name)+'</h3><p>文件只在本机解码，最长 10 分钟。支持 WAV、MP3 和浏览器可解码的 MP4 等格式。</p><label>录音类型<select id="kind"><option value="mix">带伴奏 / KTV / 演唱视频</option><option value="dry">清唱 / 单独人声</option></select></label>'+(backend?.ffmpeg?'<label><input id="useServer" type="checkbox" checked>使用本机 FFmpeg 解码</label><label><input type="checkbox" id="sep" '+(backend.separate?'':'disabled')+'> Demucs 人声分离　<small id="sepText"></small></label><label><input type="checkbox" id="asr" '+(backend.lyrics?'':'disabled')+'> Whisper 中文转写　<small id="asrText"></small></label>':'<div class="boxnote">可直接导入歌词和旋律参考谱。自动转写及深度人声分离请使用本机增强包。</div>')+'<p id="liveLoad" class="note"></p>'+button('startAnalyze','开始分析','primary wide'));renderStatus();
if($('kind'))$('kind').onchange=()=>{if($('sep')&&backend?.separate)$('sep').checked=$('kind').value==='mix'};
if($('asr')&&backend?.lyrics)$('asr').checked=true;
if($('sep')&&backend?.separate)$('sep').checked=true;
on('startAnalyze',()=>{let sep=!!$('sep')?.checked,asr=!!$('asr')?.checked,server=$('useServer')?.checked||sep||asr;close();loadTake(f,f.name,$('kind').value,{sep,asr,server})})}
$('choose').onchange=e=>{chooseFile(e.target.files[0]);e.target.value=''};on('import',()=>$('choose').click());document.ondragover=e=>e.preventDefault();document.ondrop=e=>{e.preventDefault();if(!recorder&&!$('dialog').open&&$('busy').hidden)chooseFile(e.dataTransfer.files[0])};
async function resumePlay(){try{await audio.play()}catch(e){if(e.name!=='AbortError')notify('请再次点击播放，或使用支持 WAV 的浏览器')}}
// The media clock remains in source seconds at every playback rate.
let playStart=0,preview=null,endTimer=null,queuedFrame=false;
function transportLabel(){
 const name=preview?'临时预听':repeat?'循环':stopAt!==null?'选区':'全曲';
 $('play').title=name+(audio.paused?' · 播放':' · 暂停');
 $('play').setAttribute?.('aria-label',$('play').title);
 $('repeat').classList.toggle('active',repeat);
 $('repeat').setAttribute?.('aria-pressed',String(repeat));
 $('playSel').textContent=preview?'结束预听':stopAt!==null&&!repeat?'重听选区':'听选区';
 put('total',' / '+time(dur,0)+' · '+name);
}
function clearPlayback(){
 clearTimeout(endTimer);playStart=0;stopAt=null;preview=null;repeat=false;
 transportLabel();
}
function playPart(){
 if(!dur)return;
 preview=null;[playStart,stopAt]=wind();
 audio.currentTime=playStart;transportLabel();resumePlay();
}
function seek(t){
 const next=clamp(t,0,dur);
 if(stopAt!==null&&(next<playStart||next>=stopAt)){
   const loop=repeat;
   clearPlayback();
   if(loop)notify('已跳出选区，退出循环。');
 }
 audio.currentTime=next;cursor();armEnd();
}
function queueTick(){
 if(queuedFrame||audio.paused)return;
 queuedFrame=true;
 requestAnimationFrame(()=>{queuedFrame=false;tick()});
}
// Timers can wake slightly late. Bound the compensation to 1% of a
// loop, scale it with playback rate, and never shorten normal playback.
function loopGuard(){
 return repeat?Math.min((stopAt-playStart)*.01,.006*audio.playbackRate):0;
}
function armEnd(){
 clearTimeout(endTimer);
 if(stopAt===null||audio.paused)return;
 const delay=(stopAt-loopGuard()-audio.currentTime)*1000/audio.playbackRate;
 endTimer=setTimeout(()=>{if(!audio.paused&&!checkEnd())armEnd()},Math.max(4,delay));
}
function finishPreview(){
 const prev=preview;
 if(!prev)return;
 preview=null;audio.pause();
 playStart=prev.start;stopAt=prev.end;repeat=prev.loop;
 audio.currentTime=prev.t;cursor();transportLabel();
 if(prev.playing)resumePlay();
}
function checkEnd(ended=false){
 if(stopAt===null||(!ended&&audio.currentTime<stopAt-loopGuard()))return false;
 clearTimeout(endTimer);
 if(preview)finishPreview();
 else if(repeat){
   audio.currentTime=playStart;
   if(ended&&audio.paused)resumePlay();
   armEnd();
 }else{
   audio.pause();if(audio.currentTime!==stopAt)audio.currentTime=stopAt;cursor();transportLabel();
 }
 return true;
}
audio.onplay=()=>{$('play').innerHTML=icon('pause');transportLabel();armEnd();queueTick()};
audio.onpause=()=>{clearTimeout(endTimer);$('play').innerHTML=icon('play');transportLabel();cursor()};
audio.onended=()=>{if(audio.ended)checkEnd(true)};
audio.onratechange=audio.onseeked=armEnd;
function tick(){
 if(audio.paused)return;
 checkEnd();
 if(audio.paused)return;
 const t=audio.currentTime;
 if(t>right+.03||t<left-.05)zoom(1,t);
 cursor();queueTick();
}
function cursor(){let t=audio.currentTime||0;put('now',time(t));show('guide',t>=left&&t<=right);$('guide').style.left=xp(t)+'px'}
on('play',()=>{
 if(!audio.paused){audio.pause();return}
 if(stopAt!==null){
   if(audio.currentTime<playStart||audio.currentTime>=stopAt)audio.currentTime=playStart;
 }else if(audio.ended||audio.currentTime>=dur-.02)audio.currentTime=0;
 resumePlay();
});
on('back',()=>{audio.pause();clearPlayback();seek(0);zoom(1,0)});
on('repeat',()=>{
 repeat=!repeat;
 if(repeat)playPart();
 else transportLabel();
});
$('speed').onchange=()=>audio.playbackRate=+$('speed').value;
on('isolate',async()=>{if(!samples)return;let t=audio.currentTime,r=!audio.paused;audio.pause();
try{if(!enhanced){let b=await job({enhance:true,x:samples,frames:F},'按主旋律增强人声');enhanced=URL.createObjectURL(wav(b))}
let enabled=$('isolate').classList.toggle('active');setAudio(enabled?enhanced:original,t);notify(enabled?'增强只改变监听，测量轨保持不变。':'已恢复测量轨监听');if(r)resumePlay()
}catch(e){notify(e.message)}finally{busy('')}});
document.onkeydown=e=>{if($('dialog').open||/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName))return;if(e.code==='Space'&&$('lab').hidden){e.preventDefault();$('play').click()}};
const W=()=>$('plot').clientWidth,L=()=>W()<480?40:52,xp=t=>L()+(W()-L()-6)*(t-left)/(right-left||1),tp=x=>clamp(left+(x-L())/(W()-L()-6)*(right-left),left,right);
function canvas(id){let c=$(id),w=c.clientWidth,h=c.clientHeight,d=Math.min(2,devicePixelRatio||1);c.width=w*d;c.height=h*d;let g=c.getContext('2d');g.scale(d,d);return [g,w,h]}
// Keep the canvases as static layers. The transport cursor and selection use
// independent overlays so that a drag never has to copy or resample the track.
let peakCache,plotKey,waveKey;
const unchanged=(a,b)=>a&&a.length===b.length&&a.every((v,i)=>v===b[i]);
function selectionLayer(id){
 const box=document.createElement('div');
 box.className='selectionLayer';box.hidden=true;$(id).append(box);
 return box;
}
const plotBox=selectionLayer('plotbox'),waveBox=selectionLayer('wavebox');
function positionBox(box,range,start,end,x){
 box.hidden=!range||range[1]<=start||range[0]>=end;
 if(box.hidden)return;
 const a=x(Math.max(start,range[0])),b=x(Math.min(end,range[1]));
 box.style.left=a+'px';box.style.width=(b-a)+'px';
}
function wave(){
 const [g,w,h]=canvas('wave');if(!samples||!w)return;
 const a=left/dur*w,b=right/dur*w;g.fillStyle='#dfe8fd';g.fillRect(a,0,b-a,h);
 if(peakCache?.samples!==samples||peakCache.width!==w){
   const peaks=new Float32Array(Math.ceil(w/2)),step=Math.max(1,Math.floor(samples.length/w/48));
   for(let i=0;i<w;i+=2){
     const end=Math.min(samples.length,(i+2)/w*samples.length);
     for(let j=Math.floor(i/w*samples.length);j<end;j+=step)peaks[i/2]=Math.max(peaks[i/2],Math.abs(samples[j]));
   }
   peakCache={samples,width:w,peaks};
 }
 for(let i=0;i<w;i+=2){
   const y=Math.max(.6,Math.sqrt(peakCache.peaks[i/2])*h*.51);
   g.fillStyle=i<a||i>b?'#a9b8d9':'#5379ea';g.fillRect(i,h/2-y,1.5,2*y);
 }
 g.strokeStyle='#8daaff';g.strokeRect(a+.5,.5,b-a-1,h-1);
}
function spectrum(g,x0,w,h){
let key=[left,right,w,h].join();if(spec?.key===key){g.drawImage(spec.img,x0,0);return}
let img=document.createElement('canvas');img.width=w;img.height=h;let c=img.getContext('2d'),data=c.createImageData(w,h),d=data.data;
const N=1024,C=new Float64Array(N),S=new Float64Array(N),rev=new Int32Array(N),x=new Float64Array(N),y=x.slice();
for(let i=0;i<N;i++){C[i]=Math.cos(i*2*Math.PI/N);S[i]=Math.sin(i*2*Math.PI/N);rev[i]=parseInt(i.toString(2).padStart(10,'0').split('').reverse().join(''),2)}
for(let j=0;j<w;j++){
let start=Math.round((left+j/w*(right-left))*16000)-N/2;y.fill(0);
for(let i=0;i<N;i++)x[rev[i]]=(samples[i+start]||0)*(1-C[i])/N;
for(let l=1;l<N;l*=2)for(let i=0;i<N;i+=2*l)for(let a=0;a<l;a++){
let k=a*N/(2*l),p=i+a,r=p+l,b=C[k]*x[r]-S[k]*y[r],e=S[k]*x[r]+C[k]*y[r];x[r]=x[p]-b;y[r]=y[p]-e;x[p]+=b;y[p]+=e}
for(let i=0;i<h;i++){let k=Math.round((h-1-i)/h*384),z=clamp((10*Math.log10(x[k]**2+y[k]**2+1e-14)+78)/68,0,1),u=(i*w+j)*4;d[u]=14+z*32+235*z**3;d[u+1]=30+z*211;d[u+2]=62+Math.sin(z*2.8)*176;d[u+3]=255}}
c.putImageData(data,0,0);spec={key,img};g.drawImage(img,x0,0)}
// Only a completed analysis can own evidence. Never substitute song-wide
// measurements while a selection is pending or an edit is uncommitted.
const statusBand=document.createElement('div');
statusBand.id='plotEvidence';statusBand.hidden=true;
$('plotbox').after?.(statusBand);
let evidenceCache,bandKey;
function statusRows(scope){
 if(evidenceCache?.samples!==samples||evidenceCache.analysis!==wholeCheck){
   evidenceCache={samples,analysis:wholeCheck,rows:new WeakMap()};
 }
 const cache=evidenceCache.rows,key=scope||wholeCheck;
 if(!cache.has(key)){
   const data=scope?{...scope,against:scope.comparisons,clipped:scope.metrics.clipped}:
     {frames:F,events:evs,against,mode,start:0,end:dur,clipped:typeof evidenceClipped==='function'?evidenceClipped(samples):null};
   cache.set(key,evidenceStatus(data));
 }
 return cache.get(key);
}
function drawEvidence(){
 if(typeof evidenceStatus!=='function'||!samples||!W())return;
 const scope=checkedSegment(),pcm=samples,analysis=wholeCheck;
 const current=()=>!editDirty&&!drag&&$('busy').hidden&&samples===pcm&&wholeCheck===analysis&&
   (scope?checkedSegment()===scope:!selection);
 // Preserve the chart layout while dragging, including on narrow screens.
 statusBand.style.visibility=drag?'hidden':'';
 if(drag)return;
 if(!current()||scope?.eligibility?.listenOnly){statusBand.hidden=true;return}
 const rows=statusRows(scope),key=[rows,left,right,W()];
 statusBand.hidden=false;
 if(unchanged(bandKey,key))return;
 bandKey=key;
 const visible=rows.filter(r=>intersects(r,left,right));
 const state=r=>r.applicable&&Number.isFinite(r.value)&&r.source&&['pass','review'].includes(r.state)?r.state:'unknown';
 const name=r=>({pass:'达标',review:'需复听',unknown:'不可评价'})[state(r)];
 const title=r=>r.label+' · '+name(r)+' · '+time(r.start,2)+' – '+time(r.end,2);
 const explain=r=>r.reason+(state(r)==='unknown'?'':' 练习标准为'+r.criterion+'。')+
   (state(r)==='review'?' 请结合演唱意图复听。':'');
 const pct=t=>100*(clamp(t,left,right)-left)/(right-left);
 const track=(kind,label)=>'<div class="plotTrack" style="padding-left:'+L()+'px"><span>'+label+'</span><div>'+
   visible.map((r,i)=>{
     if(r.kind!==kind)return '';
     const x=pct(r.start),text=esc(title(r)+'　'+explain(r));
     return '<button type="button" tabindex="-1" data-evidence="'+i+'" class="'+state(r)+'" style="left:'+x+
       '%;width:'+(pct(r.end)-x)+'%" title="'+text+'" aria-label="'+text+'"></button>';
   }).join('')+'</div></div>';
 statusBand.innerHTML=track('pitch','音准')+track('stability','长音')+
   '<div class="plotReadout"><span class="pass">达标</span><span class="review">需复听</span><span>不可评价</span>'+
   '<select id="plotChoice" aria-label="选择时段查看依据"><option value="">查看依据与回听</option>'+
   visible.map((r,i)=>'<option value="'+i+'">'+esc(title(r))+'</option>').join('')+
   '</select></div><div id="plotReason" aria-live="polite"></div>';
 const choice=$('plotChoice'),reason=$('plotReason');
 choice.onchange=()=>{
   const r=visible[choice.value];
   if(!r||!current()){reason.textContent='';return}
   reason.innerHTML=esc(title(r)+'　'+explain(r))+' '+button('listenEvidence','回听此段','plain small');
   on('listenEvidence',()=>{
     if(bandKey!==key||!current())return;
     playWindow(r.start,r.end);
   });
 };
 statusBand.onclick=e=>{
   const item=e.target.closest('[data-evidence]');
   if(item&&current()){choice.value=item.dataset.evidence;choice.onchange()}
 };
}
// The range editor can restore an unchanged interval without calling draw().
if(typeof MutationObserver==='function'){
 const observer=new MutationObserver(drawEvidence);
 observer.observe($('scopeStatus'),{childList:true});
 observer.observe($('busy'),{attributes:true,attributeFilter:['hidden']});
}
function draw(){
 const w=W();if(!F.length||!w)return;
 if(drag&&drag.version!==version){drag=dragPreview=pendingMove=null;show('hover',0)}
 const ww=$('wave').clientWidth,d=devicePixelRatio||1;
 const wk=[samples,ww,$('wave').clientHeight,d,dur,left,right];
 if(!unchanged(waveKey,wk)){wave();waveKey=wk}
 const key=[samples,F,wholeCheck,checkedSegment(),evs,words,words.length?selection:null,against,score,beat,
   view,left,right,w,$('plot').clientHeight,d];
 if(!unchanged(plotKey,key)){drawBackground();plotKey=key}
 const box=dragPreview||selection;
 positionBox(plotBox,box,left,right,xp);
 positionBox(waveBox,box,0,dur,t=>t/dur*ww);
 positionGrips(box);
 drawEvidence();cursor();
}
function drawBackground(){
let [g,w,h]=canvas('plot'),span=right-left,pitch=view==='pitch',sp=view==='spec',l=L(),bottom=h-29,ff=sectionTrace(left,right),ms=ff.filter(valid).map(z=>mid(z.f)),a=ms.length?Math.floor(q(ms,.012))-2:50,b=ms.length?Math.ceil(q(ms,.988))+2:70;
const xp=t=>l+(w-l-6)*(t-left)/(span||1);
if(pitch)for(let n of against)if(intersects(n,left,right)){a=Math.min(a,n.midi-1);b=Math.max(b,n.midi+1)}
if(b-a<10){a-=Math.floor((10-b+a)/2);b=a+10}
if(sp){a=0;b=6000;spectrum(g,l,w-l-6,bottom)}
if(!pitch&&!sp){a=-65;b=0}
let yt=v=>bottom-(v-a)/(b-a)*(bottom-9),line=(x,y,u,v,c,z=1)=>{g.strokeStyle=c;g.lineWidth=z;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()};
const face=globalThis.getComputedStyle?.($('plot')).getPropertyValue('--jacket') || '"VT Pen", "VT Brush", sans-serif';
g.font='13px '+face;g.textBaseline='middle';g.textAlign='right';
let step=pitch?Math.max(1,Math.ceil((b-a)/8)):sp?1000:10;
for(let v=Math.ceil(a/step)*step;v<=b;v+=step){
let y=yt(v);g.fillStyle='#637490';g.fillText(pitch?nn(v):sp?(v?v/1000+'k':'0'):v,l-10,y);line(l,y,w-6,y,sp?'#ffffff22':'#e7ecf6')}
let dt=[.1,.2,.5,1,2,3,5,10,15,30,60,120,180,300].find(v=>span/v<=(w-l)/52)||300;
g.textAlign='center';for(let t=Math.ceil(left/dt)*dt;t<right-dt*.18;t+=dt){let x=xp(t);line(x,0,x,bottom,sp?'#ffffff18':'#eef2f8');g.fillStyle='#74839a';g.fillText(time(t,dt<1?1:0),Math.min(w-22,x),h-11)}
g.save();g.beginPath();g.rect(l,0,w-l-6,bottom+2);g.clip();
if(beat.bpm&&span*beat.bpm/60<55){let d=60/beat.bpm;for(let i=Math.ceil((left-beat.offset)/d);i<(right-beat.offset)/d;i++){let x=xp(beat.offset+i*d);g.setLineDash([2,4]);line(x,0,x,bottom,sp?'#fff4':'#d8dfef');g.setLineDash([])}}
if(pitch)for(let n of against)if(intersects(n,left,right))line(xp(n.start),yt(n.midi),xp(n.end),yt(n.midi),'#f3ad6a',5);
if(!sp){
let prev=null;g.lineCap='round';g.lineJoin='round';
for(let z of ff){if(pitch&&!z.f){prev=null;continue}let v=pitch?mid(z.f):z.db,x=xp(z.t),y=yt(v);
if(prev&&(!pitch||Math.abs(prev.v-v)<2.2)){let strong=!pitch||valid(z);line(prev.x,prev.y,x,y,strong?'#305bea':'#b8c8ec',strong?(span>30?1.5:2.7):1)}prev={v,x,y}}}
const focused=checkedSegment();
for(let z of evs)if(z.id.startsWith('review.')&&intersects(z,left,right)){
 if(!focused||!intersects(z,focused.start,focused.end))line(xp(z.start),bottom-2,xp(z.end),bottom-2,'#e57548',3);
 else{
   if(z.start<focused.start)line(xp(z.start),bottom-2,xp(focused.start),bottom-2,'#e57548',3);
   if(z.end>focused.end)line(xp(focused.end),bottom-2,xp(z.end),bottom-2,'#e57548',3);
 }
}
markers(g,xp,bottom,left,right);
let last=-1;g.font='600 14px '+face;for(let z of words)if(intersects(z,left,right)){let x=xp((z.start+z.end)/2),str=z.text.slice(0,8),tw=g.measureText(str).width;if(x-tw/2<last+4)continue;last=x+tw/2;g.fillStyle=sp?'#fff':selection&&intersects(z,...selection)?'#3158d0':'#506286';g.fillText(str,x,12)}
g.restore();$('legend').innerHTML=pitch?'<b></b>主旋律 '+(score.length?'<b class="ref"></b>参考音':'')+'<b class="aux"></b>弱证据':sp?'频率 Hz · 亮色表示能量较强':'<b></b>相对电平 dBFS';if(focused?.guidance.issues.length||evs.some(z=>z.id.startsWith('review.')&&intersects(z,left,right)))$('legend').innerHTML+='<b style="background:#e57548"></b>重点复听'}
function zoom(k,t=(left+right)/2){let span=Math.min(dur,Math.max(.65,(right-left)*k));left=clamp(t-span/2,0,dur-span);right=left+span;draw()}
// View changes never select audio. In the close view, a 10 ms grid is
// available only when its points are at least two CSS pixels apart.
let priorView=null;
const grips=[$('startGrip'),$('endGrip')];
function positionGrips(box){
 if(priorView?.version!==version)priorView=null;
 $('zoomRange').textContent=priorView?'返回原视图':'局部放大';
 const points=box?.map(t=>Math.round(t*16000));
 const count=points&&points[1]-points[0];
 $('rangeReadout').textContent=points?rnd(count/16000,7)+' 秒 · '+count+' 样本':'单击定位，拖动选区';
 grips.forEach((el,i)=>{
   el.hidden=!box||box[i]<left||box[i]>right;
   if(el.hidden)return;
   el.style.left=xp(box[i])+'px';
   el.setAttribute?.('aria-valuemin',i?(points[0]+1)/16000:0);
   el.setAttribute?.('aria-valuemax',i?samples.length/16000:(points[1]-1)/16000);
   el.setAttribute?.('aria-valuenow',points[i]/16000);
   el.setAttribute?.('aria-valuetext',points[i]/16000+' 秒');
 });
}
on('zoomRange',()=>{
 if(!dur||drag)return;
 if(priorView?.version===version){
   ({left,right}=priorView);priorView=null;draw();return;
 }
 priorView={left,right,version};
 const [a,b]=selection||[audio.currentTime,audio.currentTime];
 zoom(Math.min(1,(b-a)*1.5/(right-left)),(a+b)/2);
});
on('plus',()=>zoom(.55,selection?(selection[0]+selection[1])/2:undefined));on('minus',()=>zoom(1.8));
on('fit',()=>{priorView=null;zoom(1000)});
$('views').onclick=e=>{let v=e.target.closest('button')?.dataset.view;if(v){view=v;draw();syncTabs()}};
$('wave').onpointerdown=e=>{let t=e.offsetX/$('wave').clientWidth*dur;seek(t);zoom(1,t)};
let drag=null,dragPreview=null,pendingMove=null,moveQueued=false;
function adjustEdge(points,edge,sample){
 const [a,b]=points;
 return edge===0?[clamp(sample,0,b-1),b]:[a,clamp(sample,a+1,samples.length)];
}
function setEdge(points){
 const [a,b]=boundsSamples();
 if(points[0]===a&&points[1]===b)return;
 select({start:points[0]/16000,end:points[1]/16000},false,words.includes(selectedEvent)?selectedEvent:null);
}
grips.forEach((el,i)=>{
 el.onpointerdown=e=>beginPointer(e,i);
 el.onkeydown=e=>{
   if(!selection||drag||editDirty)return;
   const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
   if(!d&&e.key!=='Home'&&e.key!=='End')return;
   e.preventDefault();
   const points=boundsSamples();
   const sample=d?points[i]+d*(e.shiftKey?1:160):e.key==='Home'?0:samples.length;
   setEdge(adjustEdge(points,i,sample));
 };
});
function beginPointer(e,edge=null){
 if(drag||e.isPrimary===false||e.button>0||edge!==null&&(!selection||editDirty))return;
 const plot=$('plot'),x=edge===null?e.offsetX:e.clientX-plot.getBoundingClientRect().left;
 pendingMove=null;
 drag={x,pointer:e.pointerId,version,key:sliceKey(),edge,
   gap:edge===null?0:xp(selection[edge])-x,points:boundsSamples()};
 plot.setPointerCapture(e.pointerId);audio.pause();
 statusBand.style.visibility='hidden';
}
$('plot').onpointerdown=e=>beginPointer(e);
function pointerSamples(from,x){
 const step=(right-left)/(W()-L()-6);
 const sample=px=>{
   const t=tp(px);
   const snapped=priorView&&step<=.005&&t>left&&t<right?clamp(Math.round(t*100)/100,left,right):t;
   return Math.round(snapped*16000);
 };
 if(from.edge!==null){
   if(x===from.x)return null;
   const points=adjustEdge(from.points,from.edge,sample(x+from.gap));
   return points[from.edge]===from.points[from.edge]?null:points;
 }
 // At overview scale a real short selection may occupy only two pixels.
 if(Math.abs(from.x-x)<clamp(.04/step,1,4))return null;
 const a=sample(from.x),b=sample(x);
 return a===b?null:[Math.min(a,b),Math.max(a,b)];
}
$('plot').onpointermove=e=>{
 if(drag&&drag.pointer!==e.pointerId)return;
 pendingMove={offsetX:e.offsetX,offsetY:e.offsetY,pointerId:e.pointerId,version};
 if(moveQueued)return;
 moveQueued=true;
 if(typeof requestAnimationFrame==='function')requestAnimationFrame(flushPointer);
 else flushPointer();
};
function flushPointer(){
 moveQueued=false;
 const e=pendingMove;pendingMove=null;
 if(!e||e.version!==version||drag&&drag.version!==version)return;
 let t=tp(e.offsetX),local=checkedSegment(),z=local&&!local.eligibility?.listenOnly&&t>=local.start&&t<local.end?local.frames[clamp(Math.round((t-local.start)*100),0,local.frames.length-1)]:F[clamp(Math.round(t*100),0,F.length-1)];if(!z)return;
if(drag&&drag.pointer===e.pointerId){
 const points=pointerSamples(drag,e.offsetX);
 if(points||dragPreview){
   dragPreview=points&&points.map(v=>v/16000);
   draw();
 }
}
let h=$('hover');h.hidden=false;h.style.left=clamp(e.offsetX+12,0,Math.max(0,W()-182))+'px';h.style.top=(e.offsetY<90?105:16)+'px';h.textContent=time(t,2)+'  '+note(z.f)+'  '+Math.round(z.f)+' Hz\n'+rnd(z.db,1)+' dBFS  ·  '+(valid(z)?'可用':'需复听')}
$('plot').onpointerleave=()=>{if(!drag)pendingMove=null;show('hover',0)};
function finishPointer(e,cancel){
 if(!drag||e.pointerId!==drag.pointer)return;
 const from=drag,redraw=!!dragPreview;
 drag=dragPreview=pendingMove=null;show('hover',0);
 if(cancel||from.version!==version||from.key!==sliceKey()){if(redraw)draw();else drawEvidence();return}
 const points=pointerSamples(from,e.offsetX);
 if(!points){
   if(redraw)draw();else drawEvidence();
   if(from.edge===null)seek(tp(e.offsetX));
   return;
 }
 if(from.edge!==null)setEdge(points);
 else select({start:points[0]/16000,end:points[1]/16000},false);
}
$('plot').onpointerup=e=>finishPointer(e,false);
$('plot').onpointercancel=$('plot').onlostpointercapture=e=>finishPointer(e,true);
window.onresize=()=>draw();
if(typeof ResizeObserver==='function'){
 const observer=new ResizeObserver(()=>draw());
 observer.observe($('plot'));observer.observe($('wave'));
}
function watchDensity(){
 window.matchMedia?.('(resolution: '+devicePixelRatio+'dppx)').addEventListener('change',()=>{
   draw();watchDensity();
 },{once:true});
}
watchDensity();
function stats(){
let held=[],i=0;
while(i<F.length){if(!valid(F[i])){i++;continue}let a=i;while(i<F.length&&valid(F[i]))i++;if(i-a>=10)for(let j=a;j<i;j++)held.push(F[j])}
let f=held.map(z=>z.f),levels=held.map(z=>z.db),a=q(f,.02),b=q(f,.98),span=f.length?note(a)+' – '+note(b):'—',dynamic=f.length?rnd(q(levels,.9)-q(levels,.1),1):null;
let c=against.filter(n=>n.cents!=null).map(n=>Math.abs(n.cents)),ms=against.filter(n=>n.ms!=null).map(n=>Math.abs(n.ms)),flags=evs.filter(z=>z.id.startsWith('review.')).length;
baseStats={range:span,lowHz:rnd(a),highHz:rnd(b),dynamic,bpm:beat.bpm||null,cents:c.length?q(c):null,ms:ms.length?q(ms):null,flags,vibratoCount:evs.filter(z=>z.id==='pitch.vibrato').length,validSeconds:rnd(f.length*.01)};
let cell=(k,v,u='')=>'<div class="stat"><small>'+k+'</small><b>'+v+'<sup>'+u+'</sup></b></div>';
$('stats').innerHTML=cell('主要音域',span)+cell('速度'+(beat.manual?' · 已指定':' · 估计'),beat.bpm?Math.round(beat.bpm):'—','BPM')+(score.length?cell('音准绝对偏差',baseStats.cents??'—','音分')+cell('起音绝对偏差',baseStats.ms??'—','ms'):cell('电平跨度',dynamic??'—','dB')+cell('全曲复听标记',flags,'处'));
put('quality',(mode==='mix'?'伴奏模式跟踪主旋律，乐器与和声可能混入。':isDemo&&refFormat==='示范谱'?'合成信号用于检查曲线，不用于评价歌手。':'清唱模式适合单人、无修音的干声。')+(score.length?'偏差取中位数，成功匹配 '+c.length+' / '+score.length+' 个音。':'导入参考谱可对照音准和节奏。'))}
// Read a single note on demand. Persist only its text under two opaque digests.
const lyricAudioIds=new WeakMap();
async function lyricMemoKey(pcm,position){
 async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 }
 if(!pcm?.length||!globalThis.crypto?.subtle)throw Error();
 let track=lyricAudioIds.get(pcm);
 if(!track){track=await digest(pcm);lyricAudioIds.set(pcm,track)}
 return track+':'+await digest(new TextEncoder().encode(track+':'+position));
}
function lyricMemoStore(key,action,current,previous,text){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('VoiceTrace.LyricNotes.1',1);
  let blocked=false;
  request.onblocked=()=>{blocked=true;reject()};
  request.onerror=()=>reject();
  request.onupgradeneeded=()=>request.result.createObjectStore('notes');
  request.onsuccess=()=>{
   const db=request.result;
   try{
    if(blocked||!current())return resolve();
    const tx=db.transaction('notes',action==='read'?'readonly':'readwrite'),store=tx.objectStore('notes');
    let result;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject();
    // Check and write in the same transaction so two tabs cannot silently replace each other's edits.
    const read=store.get(key);
    read.onsuccess=()=>{
     if(!current())return;
     const old=read.result;
     if(old!==undefined&&typeof old!=='string'){tx.abort();return}
     if(action==='read'){result=old;return}
     if(old!==previous){result='conflict';return}
     if(action==='save')store.put(text,key);
     else if(action==='delete')store.delete(key);
     else if(action==='clear'){
      const prefix=key.slice(0,key.indexOf(':')+1);
      store.delete(IDBKeyRange.bound(prefix,prefix+'\uffff'));
     }
    };
   }catch{reject()}finally{db.close()}
  };
 });
}
async function openLyricMemo(list,i){
 const word=words[i],pcm=samples,epoch=version;
 if(!word||!pcm)return;
 const position=()=>JSON.stringify([i,Math.round(word.start*16000),Math.round(word.end*16000),word.text]);
 const original=position();
 modal('本机笔记 · 第 '+(i+1)+' 字',
  '<label for="lyricMemo"><b>'+esc(word.text)+'</b>　'+time(word.start,3)+'–'+time(word.end,3)+'</label>'+
  '<textarea id="lyricMemo" autocomplete="off" spellcheck="false" disabled placeholder="记下这次想调整的地方"></textarea>'+
  '<p id="lyricMemoStatus" role="status">正在读取本机笔记…</p>'+
  '<div class="wrapflex">'+button('memoSave','保存笔记','primary')+button('memoCancel','取消')+button('memoDelete','删除本条')+'</div>'+
  '<p class="note">只在此浏览器的当前站点保存笔记和识别码，不写入工程、报告或训练数据。清除站点数据、退出隐私窗口或更换浏览器后可能无法找回。</p>'+
  '<p class="note">重开时请使用相同录音、字序、文字和字界。更改后不自动套用旧笔记，恢复原字界后可再查看。</p>'+
  button('memoClear','清除此录音的全部逐字笔记','plain'));
 const field=$('lyricMemo'),dialog=$('dialog');
 const current=()=>dialog.open&&field===$('lyricMemo')&&version===epoch&&samples===pcm&&tab==='words'&&
  list===$('wordNotes')&&words[i]===word&&position()===original;
 const status=msg=>put('lyricMemoStatus',msg);
 let key,previous;
 function lock(busy){
  field.disabled=$('memoSave').disabled=$('memoClear').disabled=busy;
  $('memoDelete').disabled=busy||previous===undefined;
 }
 dialog.addEventListener('close',function discard(){
  if(dialog.open&&field===$('lyricMemo'))return;
  dialog.removeEventListener('close',discard);field.value='';
  if(!dialog.open&&field===$('lyricMemo'))$('mbody').replaceChildren();
 });
 on('memoCancel',close);
 lock(true);
 try{
  key=await lyricMemoKey(pcm,original);
  if(!current())return;
  previous=await lyricMemoStore(key,'read',current);
 }catch{
  if(current())status('无法读取本机笔记。请检查浏览器的本地存储权限和安全环境。');
  return;
 }
 if(!current())return;
 field.value=previous??'';
 status(previous===undefined?'本字还没有笔记。点击保存后才会保留。':'已读入本机笔记。编辑后请点保存。');
 lock(false);field.focus();
 async function write(action){
  if(!current()||field.disabled)return;
  if(action==='save'&&!field.value.trim()){status('请填写笔记，或用删除本条移除旧笔记。');return}
  if(action==='delete'&&!confirm('删除这个字的本机笔记？'))return;
  if(action==='clear'&&!confirm('永久清除此录音的全部逐字笔记，包括旧字界的笔记？此操作无法撤销。'))return;
  lock(true);
  try{
   const result=await lyricMemoStore(key,action,current,previous,field.value);
   if(!current())return;
   if(result==='conflict'){
    status('笔记已在别处更改，本次未覆盖。请先复制草稿，再关闭重开。');lock(false);return;
   }
   close();notify(action==='save'?'笔记已保存到本机':action==='delete'?'已删除本条笔记':'已清除此录音的逐字笔记');
  }catch{
   if(current()){status('写入失败，未更改笔记。请检查本机存储空间或权限。');lock(false)}
  }
 }
 on('memoSave',()=>write('save'));on('memoDelete',()=>write('delete'));on('memoClear',()=>write('clear'));
}
// Use the same 16 kHz sample boundaries as select(). against is already shifted by compareScore.
function renderWordNotes(target){
 const refs=against.slice().sort((a,b)=>a.start-b.start),clips=[];
 const sample=t=>Math.round(t*16000),last=sample(dur);
 const span=(a,b)=>time(a/16000,3)+'–'+time(b/16000,3);
 // A frame belongs to [a,b) only when its timestamp is inside it.
 const measured=(a,b)=>{
  // Pitch windows can reach into a voiced neighbour even when this clip is digitally silent.
  if(!samples?.subarray(a,b).some(v=>v!==0))return 0;
  return q(F.slice(Math.ceil(a/160),Math.ceil(b/160)).filter(valid).map(z=>z.f));
 };
 // detectPhrases emits a word-level candidate on the 10 ms frame grid, not note boundaries.
 const key=z=>Math.round(z.start*100)+':'+Math.round(z.end*100);
 const candidates=new Map(evs.filter(z=>z.id==='pitch.melisma').map(z=>[key(z),z]));
 const hint=refs.length
  ?'参考谱时间已计入偏移量，请核对对齐。点谱音听字内片段。实测是片段中位音，音分差沿用完整谱音的核心段。横线表示证据不足。'
  :'无参考谱。实测为整字中位音，不判断音准。';
 let first=0,previous=0;
 const lines=words.map((word,i)=>{
  const a=Math.max(0,sample(word.start)),b=Math.min(last,sample(word.end));
  if(a<previous)first=0;
  previous=a;
  while(first<refs.length&&sample(refs[first].end)<=a)first++;
  const steps=[];
  for(let j=first;j<refs.length&&sample(refs[j].start)<b;j++){
   const ref=refs[j],start=sample(ref.start),end=sample(ref.end);
   const left=Math.max(a,start),right=Math.min(b,end);
   if(!(right>left))continue;
   const hz=measured(left,right),pitch=Number.isFinite(ref.midi)?nn(ref.midi):'—';
   const clipped=start<left||end>right;
   const delta=clipped?'跨字或截断，不计偏差':'偏差 '+rel(hz&&Number.isFinite(ref.cents)?ref.cents:null,'音分');
   const index=clips.push([left/16000,right/16000])-1;
   steps.push('<button data-wordclip="'+index+'"><span>'+icon('play')+' 第 '+(steps.length+1)+' 音 · 谱 '+pitch+
    '</span><span>实测 '+note(hz)+' · '+delta+'</span><small>'+span(left,right)+'</small></button>');
  }
  const source=word.source||'来源未知',uncertain=/估|均分|普通歌词/.test(source);
  const candidate=candidates.get(key(word));
  return '<div class="wordLine"><div class="wordButtons"><button data-row="'+i+'" class="'+(word===selectedEvent?'chosen':'')+'">'+
   '<b>'+esc(word.text)+'</b><small>第 '+(i+1)+' 字 · 听整字</small></button>'+
   '<button data-wordmemo="'+i+'" aria-label="第 '+(i+1)+' 字的本机笔记">本机笔记</button></div>'+
   '<div class="wordBody"><div>实测中位音 '+note(measured(a,b))+' · '+span(a,b)+'</div>'+
   '<small>字界 · '+esc(source)+(uncertain?' · 时间为估算，请核对':'')+'</small>'+
   (steps.length?'<div class="wordSteps">'+steps.join('')+'</div>':refs.length?'<small>本字没有重叠的谱音</small>':'')+
   (candidate?'<div class="wordCandidate">一字多音候选 · '+esc(candidate.evidence)+' 各音边界未确认。</div>':'')+
   '</div></div>';
 });
 target.innerHTML='<div class="strip">点字回听整字，可微调字界。'+hint+'</div><div id="wordNotes">'+lines.join('')+'</div>';
 const list=$('wordNotes');
 list.onclick=e=>{
  if(list!==$('wordNotes')||tab!=='words'||editDirty)return;
  const memo=e.target.closest('[data-wordmemo]');
  if(memo)return openLyricMemo(list,+memo.dataset.wordmemo);
  const button=e.target.closest('[data-wordclip]');
  if(!button)return;
  const clip=clips[+button.dataset.wordclip];
  if(clip)playWindow(...clip);
 };
}
function syncTabs(){for(let [k,v] of Object.entries({tab,view}))$$('[data-'+k+']').forEach(b=>b.classList.toggle('on',b.dataset[k]===v));show('filter',tab==='events')}
function render(){syncTabs();setEditor();draw();rows();detail()}
function select(z,play=true,keepWord=null,back=null,options={}){
if(!z||!dur)return;
let a=clamp(z.start,0,dur-1/16000),b=clamp(z.end,a+1/16000,dur);
if(!Number.isFinite(a+b))return;
cancelEdits();
selection=[Math.round(a*16000)/16000,Math.round(b*16000)/16000];selectedEvent=keepWord||z;
prepareSegment(options);
previousScope=back;
preferSection=true;setEditor();
if(highs.includes(z)&&words.length)selectedEvent=words.find(u=>u.start===z.start&&u.end===z.end)||z;
if(b>right||a<left||right-left>40&&b-a<5){let size=Math.min(dur,Math.max(6,(b-a)*2.1,Math.min(right-left,14)));left=clamp((a+b-size)/2,0,dur-size);right=left+size}
audio.pause();clearPlayback();seek(a);draw();detail();if(play)playPart();
$$('#rows [data-row]').forEach(r=>r.classList.toggle('chosen',displayed[+r.dataset.row]===(keepWord||z)))}
on('allsel',()=>{priorView=null;cancelEdits();resetSegment();selectedEvent=selection=null;clearPlayback();zoom(1000);render()});
// Match whole-take coaching by note bounds. An ornament is context, never an exemption.
function pitchContexts(notes,events,issues){
 const groups=[
  {name:'滑音候选',ids:['pitch.slide_down','pitch.slide_up','pitch.scoop','pitch.portamento','pitch.bend']},
  {name:'转音候选',ids:['pitch.run','pitch.melisma','pitch.trill']},
  {name:'颤音候选',ids:['pitch.vibrato','pitch.delayed_vibrato']}
 ].map(group=>({...group,next:0,items:events.filter(e=>group.ids.includes(e.id)).sort((a,b)=>a.start-b.start)}));
 // The coach rounds note boundaries to milliseconds.
 const key=n=>n.start.toFixed(3)+'/'+n.end.toFixed(3);
 const flagged=new Set(issues.filter(x=>x.kind==='pitch').map(key));
 const labels=[];
 for(const i of notes.map((_,i)=>i).sort((i,j)=>notes[i].start-notes[j].start)){
  const n=notes[i], parts=[];
  for(const group of groups){
   while(group.items[group.next]?.end<=n.start)group.next++;
   if(group.items[group.next]?.start<n.end)parts.push(group.name);
  }
  if(!Number.isFinite(n.cents))parts.push('中心音证据不足');
  else if(flagged.has(key(n)))parts.push(n.cents>0?'中心音偏高待复听':'中心音偏低待复听');
  else parts.push('未列为偏差提示');
  labels[i]=parts.join(' · ');
 }
 return labels;
}
function rows(){
let bad=tab==='flags',idx=tab==='events',target=$('rows'),hdr='';
if(bad){
 const s=checkedSegment();
 if(selection&&!s){
   displayed=[];target.innerHTML='<div class="strip">'+(segError?'选区复算失败':'正在准备选区结果')+'</div>';return;
 }
 const view=reviewData(s);
 displayed=view.issues;
 target.innerHTML='<div class="strip">'+esc(reviewHeading(view.summary))+' · '+displayed.length+' 处</div>'+
   displayed.map((z,i)=>'<button data-row="'+i+'" class="row"><span class="time">'+time(z.start,2)+'</span><b>'+esc(z.title)+'</b><span>'+esc(z.evidence)+'</span>'+icon('play')+'</button>').join('');
 return;
}
displayed=idx?evs.filter(z=>!z.id.startsWith('review.')&&(!$('filter').value||z.id.startsWith($('filter').value+'.'))):tab==='words'?words:tab==='score'?against:marks;
if(tab==='highs'){
 displayed=songHighs();
 target.innerHTML='<div class="strip highfilter"><label>从 <select id="highEntry" aria-label="自动分析混声的起始音">'+entryOptions.map(k=>'<option value="'+k+'" '+(entryNote===k?'selected':'')+'>'+nn(k)+'</option>').join('')+'</select> 起分析混声</label><span>全曲高音 · 共 '+displayed.length+' 段</span></div>'+(displayed.length?displayed.map((z,i)=>'<button data-row="'+i+'" class="row '+(selection&&Math.abs(selection[0]-z.start)<.01?'chosen':'')+'"><span class="time">'+time(z.start,2)+'</span><b>'+esc((z.text&&z.text!==note(z.hz)?z.text+'　':'')+note(z.hz)+' · '+z.hz+' Hz')+'</b><span>'+esc(highText(z))+'</span>'+icon('play')+'</button>').join(''):'<div class="empty">暂无可独立分析的持续高音。短音仍可在曲线和逐字列表中回听。</div>');
 $('highEntry').onchange=()=>{
   const next=+$('highEntry').value;if(!entryOptions.includes(next))return;
   entryNote=next;save('mixEntry',next);processTake();selectedEvent=null;render();
   notify('已按 '+nn(next)+' 和相对高音重新分析');
 };
 return
}
if(!displayed.length){
let [t,b,act]=({words:['导入歌词后可按字回听。','导入歌词','lyrics'],score:['需要参考音符才能判断偏高、偏低、抢拍或拖拍。','添加参考谱','score'],marks:['在音高图拖出选区，添加你确认的技巧。','标注选区','mark'],events:['该类别未检出可靠片段。部分音色需要先添加个人范例。','查看识别方法','sources']})[tab];
target.innerHTML='<div class="empty">'+t+(b?'<br>'+button('act',b):'')+'</div>';if(b)on('act',()=>act==='mark'?mark():$(act).click());return}
if(tab==='words')return renderWordNotes(target);
const context=tab==='score'?pitchContexts(against,evs,guidance.issues):null;
if(context)hdr='正值为偏高或偏晚，横线表示证据不足。装饰音仅表示时间重叠。偏差提示来自全曲点评，未列出也可能因证据不足或需要先校准。';
if(idx)hdr='共 '+displayed.length+' 个片段 · 允许重叠，声区和音色为听感候选';
target.innerHTML=(hdr?'<div class="strip">'+hdr+'</div>':'')+displayed.map((z,i)=>{
let label=tab==='score'?nn(z.midi)+(z.text&&z.text!==nn(z.midi)?' '+z.text:''):(z.present===false?'排除 · ':'')+nameOf(z.id),ex=tab==='score'?rel(z.cents,'音分')+'　'+rel(z.ms,'ms'):z.evidence||z.memo||'人工标注';
return '<button data-row="'+i+'" class="row '+(z===selectedEvent?'chosen':'')+'"><span class="time">'+time(z.start,2)+'</span><b>'+esc(label)+'</b><span'+(context?' class="pitchContext"':'')+'>'+esc(ex)+(context?'<small>'+esc(context[i])+'</small>':'')+'</span>'+icon('play')+'</button>'}).join('')}
$('rows').onclick=e=>{
 const r=e.target.closest('[data-row]'),z=r&&displayed[+r.dataset.row];
 if(!z)return;
 if(tab==='flags')listenIssue(z);else select(z);
};
$('filter').innerHTML=opt('','全部类别')+lex.categories.map(z=>opt(z.id,z.name)).join('');
$('filter').onchange=rows;$('tabs').onclick=e=>{let k=e.target.closest('button')?.dataset.tab;if(k){tab=k;syncTabs();rows();$('rows').scrollTop=0}};
function detail(){
if(editDirty){showDraft();return}
beginSegment();
const scope=checkedSegment();
scopeActions(!!selection&&!scope);
if(!selection||scope)lastScope={analysis:wholeCheck,version,key:sliceKey(),result:scope,event:selectedEvent,back:previousScope};
if(tab==='flags')rows();
updateReviewCount(selection&&!scope?0:reviewData(scope).summary.issueCount);
if(!editDirty)put('scopeStatus',!selection?'拖选音高曲线或输入时间，自动重算片段。':scope?
 '选区已重算 · '+scope.metrics.frameCount+' 帧 · 有效音高 '+scope.metrics.voicedPct+'%':segError?'重算失败，请点击重新分析。':'正在重算选区…');
if(selection&&!scope){
 $('details').innerHTML=segError?contextReturn()+'<div class="alert">'+esc(segError)+'</div>':'<div class="scopeNote pending">正在从选区音频重新提取音高和谐波，检查气息与挤卡感。</div>';
 if(segError)bindReturn();
 return;
}
const found=scope?scope.events:evs;

let [a,b]=wind(),f=part().filter(z=>valid(z)&&(!scope||mode==='dry'||z.conf>=.62)),v=scope?scope.metrics.hz:q(f.map(z=>z.f)),e=selectedEvent,
 active=found.filter(z=>intersects(z,a,b)).sort((u,v)=>v.score-u.score);
let best=scope?(active.find(z=>z.id===e?.id)||active.find(z=>z.id.startsWith('review.'))||active[0]):null;
const ref=(scope?.comparisons||against).find(z=>intersects(z,a,b));
let msg=selection?words.filter(z=>intersects(z,a,b)).map(z=>z.text).join('').slice(0,15):'';
let local=scope?scope.highs:rangeHighs(a,b),high=pickHigh(local,{start:a,end:b});
currentHigh=high;
const focusMix=high&&(!e?.id||e.method==='high'||!active.some(z=>z.id===e.id));
if(focusMix)best=active.find(z=>z.id===(high.mix.dyn||high.mix.reg)&&intersects(z,high.start,high.end))||null;
let targeted=scope?.guidance.issues.find(z=>best&&intersects(z,best.start,best.end));
let row=best?.id.startsWith('review.'),style=best?.source==='cue'?'线索待核':best?.source==='trained'?'模型候选':best?.evidence?.includes('个人范例')?'范例匹配':row?'需要复听':best?.id.startsWith('pitch.')?'轨迹分析':best?'规则候选':'区间测量';
let sample=best?.evidence||'此处没有足够的技巧判据。可以标注为个人范例，或换用清唱录音。';
if(focusMix){row=false;style='高音分析'}
let tags=Array.from(new Set([best?.id,high?.mix.dyn,high?.mix.reg,...active.filter(z=>/^(reg|tone|style|review)\./.test(z.id)).map(z=>z.id),...active.map(z=>z.id)].filter(Boolean))).slice(0,12);
  const reveal=scope&&preferSection&&!editDirty&&$('details').querySelector?.('.pending');
  $('details').innerHTML=highPanel(high,local)+(scope?sectionPanel(scope):'<p class="scopeNote reviewHeading">'+esc(reviewHeading(reviewData(null).summary))+'</p>')+
    '<div class="selhead"><b>'+esc(e?.id&&(best?.id===e.id||marks.includes(e))?nameOf(e.id):msg||(!selection?'全曲':note(v)+' · 选段'))+'</b><span class="badge '+(row?'warn':'')+'">'+style+'</span></div>'+
'<div class="note">'+(msg&&e?.id?'「'+esc(msg)+'」 · ':'')+(high?(b-a>high.end-high.start+.20?'选区中位音　':''):'')+(v?note(v)+'　'+Math.round(v)+' Hz　'+rnd(q(f.map(z=>z.db)),1)+' dBFS':'音高不确定')+'　'+rnd(b-a,scope?.eligibility?.listenOnly?5:2)+' 秒</div>'+
(ref&&selection?'<div class="note">参考 '+nn(ref.midi)+' · '+rel(ref.cents,'音分')+' · '+rel(ref.ms,'ms')+'</div>':'')+
(selection&&tags.length?'<div class="pills">'+tags.map((s,i)=>'<button class="chip '+(best?.id===s?'active':'')+'" data-ev="'+i+'">'+esc(nameOf(s))+'</button>').join('')+'</div>':'')+
(best?.compare?button('hearContrast','听同音高对照','plain'):'')+
(!focusMix&&best&&(!row||!targeted)?'<details><summary>查看技巧判断依据</summary><p>'+esc(sample)+'</p>'+
 (row?'<div class="note"><strong>可能原因</strong>　'+esc(best.cause||whyFlag[best.id]||high?.cause||'')+'</div>':'')+'</details>':'')+

'<div class="wrapflex">'+button('mark','标注与范例')+button('saveRecord','保存练习')+(words.includes(e)?button('cutWord','更新字界'):'')+(marks.includes(e)?button('dropMark','删除标注'):'')+'</div>'+
'<details style="margin-top:14px"><summary>更多声学指标</summary><div class="note">'+(v?['原始 H1−H2　'+rnd(q(f.map(z=>z.h12)),1)+' dB','谐噪比估计　'+rnd(q(f.map(z=>z.hnr)),1)+' dB','频谱质心　'+Math.round(q(f.map(z=>z.centroid)))+' Hz','1 kHz 上下能量比　'+rnd(q(f.map(z=>z.bright)),1)+' dB',...(mode==='dry'?['第三谐波相对强度　'+rnd(q(f.map(z=>z.h3Peak).filter(Number.isFinite)),1)+' dB','2.5–3.5 kHz 能量占比　'+rnd(q(f.map(z=>z.clusterDb).filter(Number.isFinite)),1)+' dB','快速调幅相对深度　'+rnd(q(f.map(z=>z.amDepth).filter(Number.isFinite)),3)]:[]),'指标取有效帧中位数。谐波受元音与伴奏影响，不能据此推断声带闭合比例。'].join('<br>'):'有效音不足')+'</div></details>';
  if(scope)bindSection(scope);
  if(scope&&!high)on('hearRange',()=>editDirty?commitScope(false,true):playPart());
  if(reveal&&!grips.includes(document.activeElement)&&document.activeElement!==$('sa')&&document.activeElement!==$('sb')){
    const head=$('details').querySelector('.mixsummary'), rect=head.getBoundingClientRect();
    if(rect.height&&(rect.bottom>window.innerHeight||rect.top<0))head.scrollIntoView({block:'nearest'});
  }
const change=()=>!editDirty||commitScope();
if(high){
 const hearPart=(part,raw=false)=>{
   if(editDirty||scope!==checkedSegment()||raw&&!canCompareTracks())return;
   const start=Math.max(a,part.start),end=Math.min(b,part.end);
   const switching=preview&&playStart===start&&stopAt===end&&!audio.paused&&raw!==hearingRaw();
   if(switching)switchMonitor(raw);
   else playWindow(start,end,raw);
 };
 on('hearHigh',()=>hearPart(high));
 if(canCompareTracks())on('hearRaw',()=>hearPart(high,true));
 if(local.length>1)on('listHighs',()=>{tab='highs';syncTabs();rows();$('rows').scrollTop=0;$('rows').scrollIntoView({block:'nearest'})});
 if(local.length>1)local.forEach((part,i)=>on('hearPart'+i,()=>hearPart(part)));
}
if(best?.compare)on('hearContrast',()=>openClip(best.compare));
on('mark',()=>{if(change())mark()});on('saveRecord',()=>{if(change())saveRecord()});
if(words.includes(e))on('cutWord',()=>{if(change()){let i=words.indexOf(e);if(words[i-1]?.start>=selection[0]||words[i+1]?.end<=selection[1])return notify('字界超出相邻字范围');if(i>0)words[i-1].end=Math.min(selection[0],words[i-1].end);if(i+1<words.length)words[i+1].start=Math.max(selection[1],words[i+1].start);[e.start,e.end]=selection;e.source='人工校正';lyricText='';processTake();render();notify('已更新字界')}});
if(marks.includes(e))on('dropMark',()=>{marks=marks.filter(z=>z!==e);selectedEvent=null;render()});
$$('[data-ev]').forEach(z=>z.onclick=()=>{
 const matches=active.filter(u=>u.id===tags[+z.dataset.ev]);
 if(high)matches.sort((x,y)=>VoiceHigh.overlap(high,y)-VoiceHigh.overlap(high,x));
 select(matches[0],false)
})}
function refresh(k=tab){processTake();tab=k;selection=selectedEvent=null;render();if(!$('review').hidden)reviewPanel()}
function modalError(t){let node=$('merror')||document.createElement('p');node.id='merror';node.className='alert';node.textContent=t;$('mbody').append(node);node.scrollIntoView({block:'nearest'})}
const inputFile=(id,accept)=>'<input type="file" id="'+id+'" accept="'+accept+'">';
const lrc=()=>words.map(z=>'['+time(z.start,3)+']'+z.text+'['+time(z.end,3)+']').join('\n');
on('lyrics',()=>{
modal('按字定位','<p>粘贴完整歌词，或导入 TXT、LRC、逐字 LRC 和 SRT。普通文本按有声时长估算，带伴奏时建议加时间码。</p>'+inputFile('txtf','.lrc,.txt,.srt')+'<textarea id="ly" rows="8" placeholder="[00:02.10]爱[00:03.02]">'+esc(lyricText||lrc())+'</textarea><div class="wrapflex">'+button('setly','应用歌词','primary')+button('clearWords','移除')+button('dlly','导出逐字 LRC')+'</div>');
$('txtf').onchange=async e=>{if(e.target.files.length)$('ly').value=await e.target.files[0].text()};
on('dlly',()=>words.length?download('声迹_逐字.lrc',lrc(),'text/plain;charset=utf-8'):modalError('请先应用歌词'));
on('clearWords',()=>{words=[];lyricText='';close();refresh('events')});
on('setly',()=>{try{let s=$('ly').value,w=parseWords(s,F,dur);if(!w.length||w.length>5000)throw Error('没有可对齐的歌词或字数超过 5000。');words=w;lyricText=s;close();refresh('words')}catch(e){modalError(e.message)}})});
on('score',()=>{
modal('导入参考谱','<p>每行填写起点秒、终点秒、音名或 MIDI 音高、歌词字（可省）。也支持 MIDI 旋律轨、CSV、TXT。参考谱需要与录音同调、同速度。</p>'+inputFile('sf','.mid,.midi,.csv,.txt')+'<textarea id="scoretext" rows="7" placeholder="0.30 1.00 E4 爱&#10;1.00 1.60 F#4 你">'+esc(score.map(z=>[z.start,z.end,z.midi,z.text].join(' ')).join('\n'))+'</textarea><div class="wrapflex"><label>整体后移（秒）<input id="offs" type="number" step=".01" value="'+offset+'"></label><label>移调（半音）<input id="trans" type="number" value="0" min="-36" max="36"></label></div><label><input type="checkbox" id="importw">用谱上的歌词替换现有字界</label><div class="wrapflex">'+button('setscore','开始对谱','primary')+button('delScore','移除参考谱')+'</div>');
$('sf').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{if(f.size>5e6)throw Error('参考谱大于 5 MB');$('scoretext').value=/\.midi?$/i.test(f.name)?parseMidi(await f.arrayBuffer()).map(z=>[z.start,z.end,z.midi,z.text].join(' ')).join('\n'):await f.text()}catch(e){modalError(e.message)}};
on('delScore',()=>{score=[];offset=0;refFormat='';close();refresh('events')});
on('setscore',()=>{try{let off=+$('offs').value,tr=+$('trans').value,ss=parseScore($('scoretext').value).map(z=>({...z,midi:z.midi+tr}));
if(!ss.some(z=>intersects(z,-off,dur-off))||ss.length>6000||ss.some(z=>z.midi<0||z.midi>127))throw Error('请检查谱面范围与录音时长。');
score=ss;offset=off;refFormat='导入谱';if($('importw').checked)words=ss.filter(n=>n.text&&intersects(n,-off,dur-off)).map(n=>({text:n.text,start:Math.max(0,n.start+off),end:Math.min(dur,n.end+off),source:'参考谱'}));lyricText='';close();refresh('score')}catch(e){modalError(e.message)}})});
on('tempo',()=>{modal('设置匀速拍点','<p>自动估算可能出现半速和倍速。第一拍填写任一已知拍点的位置，点击打拍可估计速度。</p><label>BPM<input type="number" min="30" max="260" id="bpm" value="'+(beat.bpm||'')+'"></label><label>第一拍（秒）<input id="phase" type="number" value="'+(beat.offset||0)+'" step=".01"></label><div class="wrapflex">'+button('tap','连续打拍')+button('tempoOk','应用','primary')+button('resetTempo','恢复自动')+'</div>');
let taps=[];on('tap',()=>{let n=performance.now();if(n-taps.at(-1)>2200)taps=[];taps.push(n);if(taps.length>=2)$('bpm').value=rnd((taps.length-1)*60000/(n-taps[0]),1)});
on('tempoOk',()=>{let bpm=+$('bpm').value;if(!(bpm>=30&&bpm<=260))return modalError('BPM 需在 30–260 之间');beat={bpm,offset:clamp(+$('phase').value,-600,600),manual:true};close();refresh()});
on('resetTempo',()=>{beat=estimateBeat(samples,16000);close();refresh()})});
function mark(){
let [a,b]=wind();if(b-a>10)return notify('请先拖选 10 秒以内的片段');
let pick=selectedEvent?.id||currentHigh?.mix.dyn||currentHigh?.mix.reg||'reg.chest';
modal('添加人工标注','<p>'+time(a,2)+' – '+time(b,2)+'　选区 '+rnd(b-a)+' 秒</p><select id="label" class="wide">'+Object.entries(titles).map(([id,t])=>opt(id,t+' · '+(lex.labels.find(z=>z.id===id)?.en||id),id===pick)).join('')+'</select><select id="truth"><option value="yes">存在该特征</option><option value="no">明确没有该特征</option></select><input id="memo" class="wide" placeholder="复听笔记或老师意见"><label><input type="checkbox" id="template">保存为跨录音的个人音色范例</label><p>只选已确认的单一元音，建议 0.35–1 秒。限声区、音质、风格、特殊音效及强弱混的正例。范例保存在此浏览器，只比较邻近音高、相同录音模式的片段。</p>'+button('yesMark','保存标注','primary'));
on('yesMark',()=>{let id=$('label').value,present=$('truth').value==='yes',m={start:rnd(a,3),end:rnd(b,3),id,present,memo:$('memo').value};
if($('template').checked){let t=present&&makeTechTemplate(F,id,a,b,getCtx());if(!t||b-a>3)return modalError('无法建立范例，请选择支持的正例和 0.2–3 秒清晰有声片段。');templates.push(t);save('templates',templates)}
marks.push(m);selectedEvent=m;close();tab='marks';processTake();render()})}
on('model',()=>{
modal('模型与个人范例','<p>当前使用声学规则和个人范例。可载入配套训练器生成的 JSON 分类器。未载入时不运行监督分类。</p><div class="boxnote">'+(model?'已载入 '+model.labels.length+' 个分类器 · '+(model.mode==='dry'?'仅用于清唱':'仅用于混音'):'未载入监督模型')+'</div>'+'<div class="wrapflex">'+button('teachModel','用手工标注训练','primary')+button('saveModel','保存模型')+'</div>'+inputFile('mf','.json')+button('detach','卸载模型')+'<h3>个人范例 · '+templates.length+'</h3><p>跨录音保存在本机，不包含原声。与同录音的重叠选区不作自我匹配。</p><div class="wrapflex">'+button('exportTpl','导出范例')+inputFile('tf','.json')+'</div>'+templates.map((z,i)=>'<div class="flex spread"><span>'+esc(nameOf(z.id))+' · '+time(z.start)+' · '+(z.mode==='dry'?'清唱':'混音')+'</span><button data-del="'+i+'">删除</button></div>').join(''));
on('teachModel',showTrainer);on('saveModel',saveModel);$('saveModel').disabled=!model;
$('mf').onchange=async e=>{try{let m=JSON.parse(await e.target.files[0].text());validateTrainedModel(m);model=m;modelReport='';refresh();$('model').click()}catch(e){modalError(e.message)}};
$('tf').onchange=async e=>{try{let t=JSON.parse(await e.target.files[0].text());if(!Array.isArray(t)||t.length>500||t.some(z=>!z||!Object.hasOwn(titles,z.id)||z.version!==1||!Number.isFinite(z.start)))throw Error('不支持的范例文件');templates.push(...t);save('templates',templates);refresh();$('model').click()}catch(e){modalError(e.message)}};
on('detach',()=>{model=null;modelReport='';refresh();close()});on('exportTpl',()=>download('声迹_范例.json',JSON.stringify(templates)));
$$('[data-del]').forEach(b=>b.onclick=()=>{templates.splice(+b.dataset.del,1);save('templates',templates);refresh();$('model').click()})});
function go(page,practice){if(editDirty&&page==='review'){notify('请先确认时间或恢复上次范围。');return}if(!$('lab').hidden)stopLabPlayback();window.VoiceDuet.leave();if(page!=='desk')audio.pause();$$('.page').forEach(z=>z.hidden=z.id!==page);$$('nav [data-page]').forEach(z=>z.classList.toggle('on',z.dataset.page===page));if(page==='desk')draw();else if(page==='review')reviewPanel();else if(page==='dict')lib();else if(page==='lab')lab(practice);else records()}
$('nav').onclick=e=>{let k=e.target.closest('button')?.dataset.page;if(k)go(k)};
function lib(){$('dict').innerHTML='<div class="pagehead"><div><h1>技巧库</h1><p class="muted">62 个教学词条和 6 项复听提示 · 点已检出的片段回听</p></div><div class="wrapflex"><input id="search" placeholder="查找混声、Belting…"><select id="cats">'+$('filter').innerHTML+opt('review','问题复听')+'</select></div></div><div id="cards" class="lib"></div>';
function search(){let kw=$('search').value.trim().toLowerCase(),cat=$('cats').value;$('cards').innerHTML=lex.labels.concat(lex.review_flags.map(v=>({...v,category:'review',observation:v.check,approach:'复听',en:''}))).filter(z=>(!cat||cat===z.category)&&[z.en,z.zh,z.observation,z.caution].join(' ').toLowerCase().includes(kw)).map(z=>{
let m=evs.findIndex(e=>e.id===z.id),expert=['tone.nasal','tone.covered','tone.vowel_modify','tone.pressed','style.speech_like','style.sob','effect.growl','effect.rattle','effect.scream','effect.lip_trill'].includes(z.id);
return '<article><div class="flex spread"><h3>'+esc(z.zh)+'</h3><span class="badge '+(expert?'warn':'ok')+'">'+(expert?'需范例或模型':z.approach)+'</span></div><small class="muted">'+esc(z.en)+'</small><p>'+esc(z.observation)+'</p><p class="note">'+esc(z.caution)+'</p>'+(m<0?'':'<p><button class="chip" data-match="'+m+'">回听 '+time(evs[m].start)+'</button></p>')+'</article>'}).join('')||'<p>没有匹配的词条</p>'}
$('search').oninput=search;$('cats').onchange=search;$('cards').onclick=e=>{let m=e.target.dataset.match;if(m!=null){go('desk');select(evs[+m])}};search()}
let recording=false,discard=false;
async function record(done,title='录制清唱',limit=600,accept='结束并分析'){
if(pendingRec||recording)return;audio.pause();pendingRec=true;let stream,timer,ctx;
try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('请使用 HTTPS 网站或本机服务，或直接导入已有录音。');
ctx=context();await ctx.resume();stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,autoGainControl:false,noiseSuppression:false}});
let chunks=[],r=recorder=new MediaRecorder(stream),start=performance.now(),an=ctx.createAnalyser(),buffer=new Uint8Array(1024);an.fftSize=1024;ctx.createMediaStreamSource(stream).connect(an);discard=false;
r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
r.onstop=async()=>{clearInterval(timer);stream.getTracks().forEach(t=>t.stop());recording=false;recorder=null;if(!discard){close();try{await done(new Blob(chunks,{type:r.mimeType}))}catch(e){warn(e.message)}}};
r.start();recording=true;modal(title,'<p>保持麦距不变，使用舒适音量。需要时可以提前停止。</p><h1 id="rt">00:00</h1><progress max="1" id="meter"></progress><div class="flex">'+button('stopRec',esc(accept),'primary')+button('cancelRec','放弃')+'</div>');
on('stopRec',()=>{if(r.state!=='inactive')r.stop()});on('cancelRec',close);
timer=setInterval(()=>{if(!recording)return;let t=(performance.now()-start)/1000;an.getByteTimeDomainData(buffer);if($('meter'))$('meter').value=Math.max(...buffer.map(v=>Math.abs(v-128)))/128;if($('rt'))put('rt',time(t));if(t>limit-.45&&r.state==='recording')r.stop()},100)
}catch(e){stream?.getTracks().forEach(t=>t.stop());recorder=null;recording=false;modal('没有启动录音','<p>'+esc(e.message)+'。可授权麦克风后再试，或导入本地音视频。</p>')}finally{pendingRec=false}}
$('dialog').onclose=()=>{if(recording&&recorder?.state==='recording'){discard=true;recorder.stop()}};
on('rec',()=>record(f=>loadTake(f,'清唱 · '+new Date().toLocaleTimeString(),'dry')));
function exercise(fr){
let vv=fr.filter(valid);if(vv.length<120)return {text:'至少需要 1.2 秒连续清晰的有声片段。',ok:false};
let a=vv[0].t,b=vv.at(-1).t,v=vv.filter(z=>z.t>=a+.07&&z.t<b-.07),f=v.map(z=>z.f),center=q(f),p=f.map(x=>1200*Math.log2(x/center)),range=rnd(q(p,.9)-q(p,.1)),db=v.map(z=>z.db);
let d=(u,w)=>q(v.filter(z=>z.t>a+(b-a)*u&&z.t<=a+(b-a)*w).map(z=>z.db)),l=d(.07,.26),m=d(.4,.6),r=d(.74,.93);
let corr=(x,y)=>{let mean=a=>a.reduce((s,n)=>s+n,0)/a.length,X=mean(x),Y=mean(y),s=0,b=0,c=0;for(let i=0;i<x.length;i++){s+=(x[i]-X)*(y[i]-Y);b+=(x[i]-X)**2;c+=(y[i]-Y)**2}return b*c>1e-6?rnd(s/Math.sqrt(b*c)):null};
if(v.length/(100*(b-a))<.72||Math.max(l,m,r)>0||Math.min(l,m,r)===0)return{ok:false,text:'有声片段过于分散，请选取一段连续的长音。'};
return {ok:true,center:rnd(center),range,low:rnd(l,1),peak:rnd(m,1),tail:rnd(r,1),correlation:corr(p,db),text:note(center)+' · 中心音 '+rnd(center,1)+' Hz，音高跨度 '+range+' 音分（P90−P10）。前、中、后段电平依次为 '+[l,m,r].map(z=>rnd(z,1)).join(' / ')+' dBFS。'+(range>120?'音高跨幅超过一个半音，先检查是否为单音或颤音。':m-l>=3&&m-r>=3?'中段至少高出两端 3 dB，录到了先强后弱的走势。':'中段和两端的差别较小或方向不一致。麦克风自动增益也可能抹平动态。')}}
function transition(){
if(mode!=='dry')return '当前为伴奏模式。请录制单人清唱滑音，再观察重复出现的音色变化。';
let intervals=evs.filter(z=>['reg.flip','review.tone_change','reg.smooth_transition'].includes(z.id)&&intersects(z,...wind()));
let x=part().filter(valid).map(v=>v.f);
if(!x.length||mid(q(x,.95))-mid(q(x,.05))<5)return '选区音域不足。请用同一元音平顺地上行和下行，覆盖舒适的五度或更宽音程。';
if(!intervals.length)return '没有找到可靠的音色转折点。无明显断层也可能是平滑过渡。';
return intervals.slice(0,12).map(z=>{let f=q(section(z.start,z.end).filter(valid).map(v=>v.f));return '<button class="chip" data-jump="'+evs.indexOf(z)+'">'+time(z.start)+' · '+note(f)+' '+nameOf(z.id)+'</button>'}).join(' ')}
// Local practice only. No reference audio, catalog or anchors enter the analysis,
// project, practice history or network. Times belong to each track separately.
window.VoiceDuet=(()=>{
 const rate=16000,at=t=>Math.round(t*rate),tools=new Set();
 const keys=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
 const fields={refStart:'duetRefStart',takeStart:'duetTakeStart',duration:'duetDuration',shift:'duetShift'};
 const range={refStart:0,takeStart:0,duration:8,shift:0};
 let rows=[],reference=null,ref=null,take=null,matched=false,tonic='',slot=null;
 let revision=0,loading=0,linking=0,importing=0,playback=0,player=null;
 let mix=null,balance=50;
 const active=()=>slot&&slot===$('duetBox')&&!$('lab').hidden;
 const snapshot=()=>({revision,reference,take,attached:!!ref,...range,matched});
 function mountTools(){
   if(!active())return;
   const root=$('duetTools');root.innerHTML='';
   for(const fn of tools){
     const el=document.createElement('div');root.append(el);
     try{fn(el,snapshot())}catch{el.textContent='附加工具未能加载，可继续手动对听。'}
   }
 }
 function registerTool(fn){
   tools.add(fn);mountTools();
   return ()=>{tools.delete(fn);mountTools()};
 }
 function notice(s){if(active())put('duetStatus',s)}
 function stop(){
   playback++;
   if(player){player.onended=null;player.stop();player=null}
   if(mix){
     for(const {node,gain} of mix.tracks){
       node.onended=null;
       try{node.stop()}catch{} // Also clean up a partial start.
       node.disconnect();gain.disconnect();
     }
     mix=null;
   }
   if(active())put('duetPlaying','');
 }
 function change(message,confirmed=false){
   stop();matched=confirmed;revision++;
   if(active()){refresh();notice(message);mountTools()}
 }
 // Accept only the offline library export. Never resolve paths or remote URLs.
 function validate(doc){
   const check=ok=>{if(!ok)throw Error('曲库条目、授权或时段无效，请重新导出本机曲库。')};
   check(doc?.format==='VoiceTrace.Library.1'&&Array.isArray(doc.recordings));
   const ids=new Set(),id=n=>Number.isSafeInteger(n)&&n>0,label=s=>typeof s==='string'&&s.trim();
   for(const r of doc.recordings){
     check(r&&id(r.workId)&&id(r.recordingId)&&!ids.has(r.recordingId));
     ids.add(r.recordingId);
     check(label(r.title)&&label(r.version)&&label(r.featureVersion)&&typeof r.sha256==='string'&&
       /^[a-f0-9]{64}$/.test(r.sha256)&&['self_recorded','authorized'].includes(r.permission)&&
       ['manual','dry','mix','separated','instrumental'].includes(r.source));
     const inTrack=t=>Number.isFinite(t)&&t>=0&&t<=r.duration;
     check(Number.isFinite(r.duration)&&r.duration>0&&r.duration<=600&&r.step===.01&&
       Array.isArray(r.f0)&&r.f0.length>0&&Math.abs(r.f0.length-Math.ceil(r.duration*100))<=1&&
       r.f0.every(f=>Number.isFinite(f)&&f>=0&&f<=13000));
     check(Array.isArray(r.onsets)&&r.onsets.every(inTrack)&&Array.isArray(r.sections)&&
       r.sections.every(z=>Array.isArray(z)&&z.length===2&&z.every(inTrack)&&z[1]>z[0]));
   }
   return doc.recordings;
 }
 async function loadCatalog(input){
   const token=++loading;
   stop();
   if(input.size>64*1024*1024)throw Error('目录超过 64 MiB，请分批导出。');
   const data=await input.text();
   if(token!==loading)return false;
   let doc;
   try{doc=JSON.parse(data)}catch{throw Error('请选本机曲库导出的 JSON 目录。')}
   rows=validate(doc);
   if(active())$('duetSearch').value='';
   select(null);notice(rows.length?'请选择作品和版本，再核对本地 WAV。':'目录为空，仍可练唱。');
   return true;
 }
 function select(id){
   const next=id==null?null:rows.find(r=>r.recordingId===id);
   if(next===undefined)throw Error('当前目录中没有此版本。');
   loading++;linking++;reference=next;ref=null;tonic='';
   range.refStart=range.shift=0;
   if(next)range.duration=Math.min(8,next.duration);
   fitSolo();
   sources();change(next?'请确认使用许可，选择此版本的原轨 WAV。':'未匹配作品，可单独录唱。');
 }
 function cancel(){select(null)}
 function fitSolo(){
   if(!take||bounds(take,range.takeStart,range.duration))return;
   if(!bounds(take,range.takeStart,1/rate))range.takeStart=0;
   const remaining=(take.length-at(range.takeStart))/rate;
   if(active())$('duetPart').value='';
   range.duration=Math.min(range.duration>0?range.duration:8,remaining);
 }
 function detach(){
   linking++;ref=null;fitSolo();
   change('已断开原轨，可继续听自己的录音。');
 }
 async function attach(input){
   if(!reference)throw Error('请先选择作品和版本。');
   const token=++linking;
   ref=null;change('正在核对原轨…');
   if(!globalThis.crypto?.subtle)throw Error('当前环境不能核对文件，请在本机安全环境中打开。');
   if(input.size>240*1024*1024)throw Error('原轨超过 240 MiB。');
   const bytes=await input.arrayBuffer();
   if(token!==linking)return false;
   const header=String.fromCharCode(...new Uint8Array(bytes,0,Math.min(bytes.byteLength,12)));
   if(!header.startsWith('RIFF')||header.slice(8)!=='WAVE')throw Error('请选择普通 WAV 原轨。');
   const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
   if(token!==linking)return false;
   if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==reference.sha256)
     throw Error('原轨与所选版本不一致，请重新选择 WAV。');
   const x=await decode(bytes);
   if(token!==linking)return false;
   if(Math.abs(x.length/rate-reference.duration)>.001)throw Error('原轨时长与目录不一致。');
   ref=x;change('原轨已核对，请分别设置两轨起点。');return true;
 }
 function useTake(x){
   if(!(x instanceof Float32Array)||!x.length||x.length>rate*600)throw Error('练唱音频无效。');
   importing++;take=x.slice();range.takeStart=0;
   if(active()&&range.duration>x.length/rate)$('duetPart').value='';
   range.duration=Math.min(reference&&range.duration>0?range.duration:8,x.length/rate);
   change('已换练唱录音，请试听后标出自己的起点。');
 }
 async function importTake(input){
   const token=++importing;
   stop();
   if(input.size>210*1024*1024)throw Error('练唱录音超过 210 MiB。');
   const x=await decode(await input.arrayBuffer());
   if(token===importing)useTake(x);
 }
 function bounds(x,start,duration){
   const first=at(start),length=at(duration);
   return x&&Number.isFinite(start)&&start>=0&&length>0&&first+length<=x.length;
 }
 function anchor({refStart,takeStart,duration,shift=0}){
   if(!Number.isInteger(shift)||Math.abs(shift)>12||
      !Number.isFinite(duration)||!bounds(ref,refStart,duration)||!bounds(take,takeStart,duration))
     throw Error('请核对调高与两轨范围。起点加时长不能超过任一轨的长度。');
   for(const [k,v] of Object.entries({refStart,takeStart,duration}))range[k]=at(v)/rate;
   range.shift=shift;change('已手动标记相同乐段，可交替回听或同步混听。',true);
   return snapshot();
 }
 // Only confirmed manual pairs share equal-length buffers. Native loops keep one audio clock.
 function updateBalance(){
   const label='原唱 '+balance+'% · 我的录音 '+(100-balance)+'%';
   put('duetMixLevels',label);
   $('duetBalance').setAttribute?.('aria-valuetext',label);
   if(!mix)return;
   const when=mix.ac.currentTime;
   mix.tracks[0].gain.gain.setValueAtTime(balance/100,when);
   mix.tracks[1].gain.gain.setValueAtTime((100-balance)/100,when);
 }
 function startMix(ac,buffers,token,loop){
   mix={ac,tracks:[]};
   try{
     for(const buffer of buffers){
       const node=ac.createBufferSource(),gain=ac.createGain();
       mix.tracks.push({node,gain});
       node.buffer=buffer;node.loop=!!loop;
       node.connect(gain);gain.connect(ac.destination);
       node.onended=()=>{if(token===playback)stop()};
     }
     updateBalance();
     // Schedule both starts after building the graph, never from separate ended callbacks.
     const when=ac.currentTime+.02;
     for(const {node} of mix.tracks)node.start(when);
     put('duetPlaying','同步混听'+(loop?' · 循环':''));
   }catch(e){stop();throw e}
 }
 // A verified alignment can play independent half-open spans, leaving the
 // equal-duration manual player and its confirmation untouched.
 async function play(mode,loop=false,region=null){
   stop();
   if(mode==='mix'&&(!matched||region!==null))throw Error('同步混听请先手动确认两轨起点与共同片段。');
   if(!['ref','take','ab','mix'].includes(mode)||mode==='ab'&&region===null&&!matched)throw Error('请先确认两轨起点。');
   if(!active()||slot.closest?.('[hidden]')||recording||pendingRec)throw Error('请在练习室完成录音后回听。');
   const tracks=mode==='ab'||mode==='mix'?['ref','take']:[mode];
   const plan=tracks.map(k=>{
     const x=k==='ref'?ref:take,key=k==='ref'?'reference':'recording';
     const start=region===null?range[k+'Start']:region[key+'Start'];
     let end=region===null?at(start)+at(range.duration):at(region[key+'End']);
     // attach() accepts a sub-millisecond duration difference after decoding.
     if(x&&region!==null&&end>x.length&&end-x.length<=16)end=x.length;
     if(!x||!Number.isFinite(start)||start<0||!Number.isSafeInteger(end)||end<=at(start)||end>x.length||
        region!==null&&!Number.isFinite(region[key+'End']))throw Error('请检查此轨的起点和时长，确认音频覆盖了整段。');
     return x.subarray(at(start),end);
   });
   const token=playback,ac=context();
   audio.pause();if(abPlayer)abPlayer.stop();
   await ac.resume();
   if(token!==playback)return false;
   const buffers=plan.map(x=>{
     const buf=ac.createBuffer(1,x.length,rate);buf.copyToChannel(x,0);return buf;
   });
   function next(i){
     if(token!==playback)return;
     const node=player=ac.createBufferSource();node.buffer=buffers[i];node.connect(ac.destination);
     node.onended=()=>{
       if(token!==playback||node!==player)return;
       player=null;
       if(i+1<tracks.length||loop)next((i+1)%tracks.length);
       else put('duetPlaying','');
     };
     put('duetPlaying',(tracks[i]==='ref'?'A 原轨':'B 我的录音')+(loop?' · 循环':''));
     node.start();
   }
   notice('');
   if(mode==='mix')startMix(ac,buffers,token,loop);
   else next(0);
   return true;
 }
 function filterSongs(){
   const term=$('duetSearch').value.trim().toLowerCase();
   const choices=rows.filter(r=>(songLabel(r.title)+' '+songLabel(r.version)).toLowerCase().includes(term)||r===reference);
   $('duetSong').innerHTML=opt('',choices.length?'请选择作品和版本':rows.length?'没有匹配的版本':'先打开曲库目录')+
     choices.map(r=>opt(r.recordingId,songLabel(r.title)+' · '+songLabel(r.version)+' (#'+r.workId+'/'+r.recordingId+')',r===reference)).join('');
 }
 function refresh(){
   const shift=range.shift,relative=(shift>0?'+':'')+shift+' 半音';
   const key=s=>tonic===''?'':keys[(+tonic+s+12)%12];
   put('duetKey',reference?'原调 '+(key(0)||'未标记')+'　·　练习调 '+key(shift)+'（'+relative+'）':'无参考 · 自由练唱');
   put('duetRefInfo',ref?'已核对 · '+time(ref.length/rate,2):reference?'未连接 · '+time(reference.duration,2):'未选曲');
   put('duetTakeInfo',take?'已录入 · '+time(take.length/rate,2):'未录入');
   put('duetRecord',take?'重新录唱':'录一遍');
   put('duetPair',matched?'手动匹配 · 仅回听':'手动起点未确认 · 仅回听');
   $('duetPickRef').disabled=$('duetCancel').disabled=$('duetShift').disabled=$('duetTonic').disabled=!reference;
   $('duetDetach').disabled=$('duetPlayRef').disabled=!ref;
   $('duetPlayTake').disabled=!take;
   $('duetMatch').disabled=!ref||!take;
   $('duetAB').disabled=$('duetMix').disabled=$('duetBalance').disabled=!matched;
   $('duetTonic').value=tonic;
   for(const [name,id] of Object.entries(fields)){
     if(document.activeElement!==$(id))$(id).value=Number.isFinite(range[name])?range[name]:'';
   }
   for(const k of ['ref','take']){
     const slider=$('duetSlide'+k),length=k==='ref'?reference?.duration:take?.length/rate;
     slider.disabled=!length;slider.max=length||0;slider.value=range[k+'Start']||0;
   }
 }
 function sources(){
   if(!active())return;
   filterSongs();
   const spans=reference?.sections||[];
   $('duetPart').innerHTML=opt('','手动选段')+spans.map(([a,b],i)=>opt(i,time(a,2)+' – '+time(b,2))).join('');
   $('duetPart').disabled=!spans.length;
 }
 const picker=(id,t,accept)=>button('duetPick'+id,t)+'<input hidden id="duetFile'+id+'" type="file" accept="'+accept+'">';
 const startField=(k,id,label)=>'<label>'+label+'起点（秒） <input type="number" min="0" step="any" style="width:8em" id="'+id+'"></label>'+
   '<input type="range" min="0" step="0.01" class="wide" aria-label="调整'+label+'起点" id="duetSlide'+k+'">';
 let savedView;
 function mount(){
   slot=$('duetBox');
   slot.innerHTML='<details open><summary>手动选歌 · 原轨与我的录音</summary>'+
    '<p class="note">打开本机曲库导出的 JSON，选定作品与版本后再选有使用权的原轨。仅本页临时保留，不写入工程。</p>'+
    '<div class="wrapflex">'+picker('Index','打开曲库目录','.json')+'<input type="search" id="duetSearch" placeholder="搜索作品或版本" aria-label="搜索作品或版本">'+
    '<select id="duetSong" aria-label="作品和版本"></select>'+button('duetCancel','取消匹配','plain')+'</div>'+
    '<div class="cols"><article class="boxnote"><div class="wrapflex"><b>A　原唱 / 参考</b><span id="duetRefInfo"></span></div>'+
    '<div class="wrapflex">'+picker('Ref','连接原轨 WAV','.wav')+button('duetDetach','断开')+'<select id="duetPart" aria-label="按停顿选段"></select></div>'+
    startField('ref','duetRefStart','原轨')+button('duetPlayRef','听原轨')+'</article>'+
    '<article class="boxnote"><div class="wrapflex"><b>B　我的录音</b><span id="duetTakeInfo"></span></div>'+
    '<div class="wrapflex">'+button('duetRecord','录一遍','primary')+picker('Take','导入练唱','audio/*')+button('duetCopy','用分析台选区')+'</div>'+
    startField('take','duetTakeStart','我的录音')+button('duetPlayTake','听我的录音')+'</article></div>'+
    '<div class="wrapflex"><label>每轨时长（秒） <input id="duetDuration" type="number" min="0" step="any" style="width:7em"></label>'+
    '<label>原调主音 <select id="duetTonic">'+opt('','未知')+keys.map((k,i)=>opt(i,k)).join('')+'</select></label>'+
    '<label>练习移调 <select id="duetShift">'+Array.from({length:25},(_,i)=>opt(i-12,(i>12?'+':'')+(i-12)+' 半音')).join('')+'</select></label></div>'+
    '<p class="note"><b id="duetKey"></b>　手动标记，回放保持录音原速和音高。可从空拍处开始，两轨保留相同时长。</p>'+
    '<div class="wrapflex">'+button('duetMatch','确认两轨起点')+button('duetAB','A / B 交替听','primary')+button('duetMix','同步混听')+
    '<label><input id="duetLoop" type="checkbox">循环</label>'+button('duetStop','停止')+'<span class="badge" id="duetPair"></span>'+
    '<b id="duetPlaying" role="status"></b></div>'+
    '<p class="wrapflex"><label for="duetBalance">混听 · 原唱增益（%）</label>'+
    '<input type="range" id="duetBalance" min="0" max="100" step="1" aria-describedby="duetMixHint">'+
    '<output id="duetMixLevels" for="duetBalance"></output></p>'+
    '<small id="duetMixHint">确认两轨起点后可同步混听。向左减小原唱，0% 只听自己，100% 只听原唱。两轨增益之和为 100%。</small>'+
    '<p id="duetStatus" role="status"></p><div id="duetTools"></div></details>';
   $('duetBalance').value=balance;
   $('duetBalance').oninput=()=>{balance=clamp(+$('duetBalance').value||0,0,100);updateBalance()};
   updateBalance();
   const attempt=fn=>async()=>{
     try{await fn()}catch(e){notice(e instanceof Error?e.message:'未能读取录音，请重新选择。')}
   };
   for(const [k,fn] of Object.entries({Index:loadCatalog,Ref:attach,Take:importTake})){
     const el=$('duetFile'+k);
     on('duetPick'+k,()=>el.click());
     el.onchange=attempt(()=>{const f=el.files[0];el.value='';if(f)return fn(f)});
   }
   $('duetSearch').oninput=filterSongs;
   $('duetSong').onchange=()=>select(+$('duetSong').value||null);
   $('duetPart').onchange=()=>{
     const val=$('duetPart').value;
     if(val==='')return;
     const [a,b]=reference.sections[+val];
     range.refStart=a;range.duration=rnd(b-a,6);change('可再微调起点与时长。');
   };
   for(const [k,id] of Object.entries(fields))$(id).oninput=()=>{
     const v=$(id).value;
     range[k]=v===''?NaN:+v;
     if(k==='refStart'||k==='duration')$('duetPart').value='';
     change('');
   };
   for(const k of ['ref','take'])$('duetSlide'+k).oninput=()=>{
     const el=$(fields[k+'Start']);el.value=$('duetSlide'+k).value;el.oninput();
   };
   $('duetTonic').onchange=()=>{tonic=$('duetTonic').value;change('')};
   $('duetLoop').onchange=stop;slot.querySelector?.('details').addEventListener('toggle',e=>{if(!e.target.open)stop()});
   on('duetRecord',()=>{
     stop();if(abPlayer)abPlayer.stop();
     record(attemptTake,'录制我的练唱',600,'结束并保留');
   });
   async function attemptTake(blob){await attempt(()=>importTake(blob))()}
   on('duetCopy',attempt(()=>{
     if(editDirty||!selection||!samples)throw Error('请先在分析台确认选区。');
     useTake(samples.subarray(at(selection[0]),at(selection[1])));
   }));
   on('duetCancel',cancel);on('duetDetach',detach);on('duetStop',stop);
   on('duetMatch',attempt(()=>anchor(range)));
   for(const [id,k] of Object.entries({PlayRef:'ref',PlayTake:'take',AB:'ab',Mix:'mix'}))
     on('duet'+id,attempt(()=>play(k,$('duetLoop').checked)));
   if(savedView?.revision===revision){
     $('duetSearch').value=savedView.search;
     $('duetLoop').checked=savedView.loop;
   }
   sources();refresh();mountTools();
   if(savedView?.revision===revision)$('duetPart').value=savedView.part;
 }
 function leave(){
   if(active())savedView={revision,search:$('duetSearch').value,loop:$('duetLoop').checked,part:$('duetPart').value};
   stop();slot=null;
 }
 document.addEventListener?.('click',e=>{if(active()&&!slot.contains(e.target))stop()},true);
 return {catalog:()=>rows.slice(),snapshot,loadCatalog,select,attach,useTake,anchor,play,stop,detach,cancel,registerTool,mount,leave};
})();
function songLabel(s){return /[\\/:]/.test(s)?'未显示路径':s.slice(0,120)}
let manualPair=[],reviewPair=[],abPlayer=null;
let labMode='free',labPitch=57;
function stopLabPlayback(){
 window.VoiceDuet.stop();
 if(abPlayer){
   const node=abPlayer;abPlayer=null;
   node.onended=null;
   try{node.stop()}catch{}
   node.disconnect?.();
 }
 audio.pause();
 if(preview){preview.playing=false;finishPreview()}
}
function labSource(node){
 abPlayer=node;
 node.onended=()=>{node.disconnect?.();if(abPlayer===node)abPlayer=null};
 return node;
}
function practiceModes(panels){
 const modes=[
   ['free','自由演唱','听选区，录两遍对比'],
   ['duet','原唱模仿','连接原唱，按句交替听'],
   ['drill','专项训练','练强弱控制与换声']
 ];
 const tabs=modes.map(([id,name,hint])=>
   '<button type="button" role="tab" id="labTab-'+id+'" aria-controls="labPanel-'+id+'" aria-selected="'+
   (labMode===id)+'" tabindex="'+(labMode===id?0:-1)+'"><b>'+name+'</b><span>'+hint+'</span></button>');
 return '<div class="labModes" role="tablist" aria-label="练习模式">'+tabs.join('')+'</div>'+
   modes.map(([id])=>'<section role="tabpanel" id="labPanel-'+id+'" aria-labelledby="labTab-'+id+'"'+
     (labMode===id?'':' hidden')+'>'+panels[id]+'</section>').join('');
}
function bindPracticeModes(){
 const tabs=$$('#lab [role=tab]');
 function pick(button){
   const id=button.id.slice('labTab-'.length);
   if(id===labMode)return;
   stopLabPlayback();
   labMode=id;
   for(const tab of tabs){
     const active=tab===button;
     tab.tabIndex=active?0:-1;
     tab.setAttribute('aria-selected',String(active));
     $(tab.getAttribute('aria-controls')).hidden=!active;
   }
 }
 tabs.forEach((button,i)=>{
   button.onclick=()=>pick(button);
   button.onkeydown=e=>{
     const next={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,
       Home:0,End:tabs.length-1}[e.key];
     if(!Number.isInteger(next))return;
     e.preventDefault();tabs[next].focus();tabs[next].click();
   };
 });
}
function openPractice(s,recordAgain){
 if(editDirty||s&&s!==checkedSegment())return;
 const {summary,issues}=reviewData(s),first=issues[0];
 if(!first)return;
 const f=first.focus||first,outer=first.analysisRange||summary;
 // Keep both recordings on the same passage. Never replace the manual pair.
 let {start,end}=outer;
 if(end-start>30){
   const ranges=(s?s.eligibility:wholeCheck.eligibility)?.referenceRanges||[];
   const r=ranges.find(r=>r.start<=f.start&&r.end>=f.end&&r.end-r.start<=30);
   if(!r)return notify('请先在分析台选择包含问题处的完整乐句，最长 30 秒。');
   ({start,end}=r);
 }
 const a=Math.round(start*16000),b=Math.round(end*16000);
 const frames=(s?s.frames:F).filter(v=>v.t>=start&&v.t<end);
 if(frames.filter(valid).length<18||b-a>30*16000)return notify('请先选择有清晰人声的完整乐句。');
 const key=[version,mode,entryNote,a,b].join('/');
 if(reviewPair[0]?.key!==key)reviewPair=[];
 go('lab',{s,start,end,a,b,frames,key,recordAgain});
}
// Candidate listening never selects a reference or creates a duet anchor.
(function registerSongChoices(duet){
 let panel,revision,serial=0,player=null,linked=null,heard=null,query=null;
 const live=id=>id===serial&&panel?.isConnected&&!$('lab').hidden&&duet.snapshot().revision===revision;
 // A preview owns its chooser and all browser waits, before a player exists.
 let observer,awaitingPreview=false;
 const currentPreview=id=>live(id)&&!panel.closest?.('[hidden],details:not([open])');
 const permitted=r=>['self_recorded','authorized'].includes(r.permission)&&['dry','mix','separated','manual'].includes(r.source);
 const name=s=>esc(songLabel(s));
 const status=t=>put('songStatus',t);
 function stop(){
   serial++;awaitingPreview=false;
   if(player){player.onended=null;player.stop();player=null}
 }
 function interrupt(){
   if(!awaitingPreview&&!player)return;
   stop();
   if(panel?.isConnected)status('试听已停止。');
 }
 function release(){
   stop();linked=null;heard=null;query=null;
 }
 function cancel(){
   release();window.VoiceAlignment?.clear?.();duet.cancel();
 }
 function resetChoice(){
   // Discard visibility changes queued for a previous audition.
   observer?.takeRecords();
   if(heard)$(heard.confirm).disabled=true;
   heard=null;
   stop();duet.stop();
 }
 // M29 filters weak positions. Recover the index in the full M28 result
 // instead of treating the card number as an alignment index.
 function alignmentIndex(choice){
   const {row,match}=choice;
   const ref=row.f0.map((f,i)=>({t:i*row.step,f}));
   return alignMelody(query,ref).findIndex(m=>m.transpose===match.transpose&&m.offset===match.offset&&
     m.path.length===match.path.length&&m.path.every((p,i)=>p.reference===match.path[i].reference&&
       p.recording===match.path[i].recording));
 }
 async function confirm(choice){
   if(!live(serial)||heard!==choice||!$('songPermit').checked||!linked||linked.row!==choice.row)return;
   if(!permitted(choice.row)||!duet.catalog().includes(choice.row))return status('授权或目录已变化，请重新核对。');
   const index=alignmentIndex(choice);
   if(index<0)return status('这个位置已不可用，请重新查找。');
   const {file,row}=linked,take=duet.snapshot().take,slot=$('duetBox');
   window.VoiceAlignment.clear();
   duet.select(row.recordingId);
   const pending=duet.attach(file),loading=duet.snapshot().revision;
   const current=()=>{
     const s=duet.snapshot();
     return slot===$('duetBox')&&!$('lab').hidden&&s.reference===row&&s.take===take&&
       s.revision===loading+Number(s.attached);
   };
   try{
     if(!await pending||!current())return;
     if(!permitted(row))throw Error();
     await window.VoiceAlignment.open(index);
   }catch{
     if(!current())return;
     cancel();status('无法核对原轨或打开对齐。请重新连接获准的 WAV，或手选歌曲。');
   }
 }
 async function listen(choice,file){
   resetChoice();
   const id=serial,{row,start,end}=choice;
   if(!permitted(row)||!$('songPermit').checked)return status('未确认授权，无法回放。');
   awaitingPreview=true;
   status('正在本机核对 WAV…');
   try{
     if(linked?.row!==row||linked.file!==file){
       linked=null;
       if(!globalThis.crypto?.subtle||file.size>240*1024*1024)throw Error();
       const bytes=await file.arrayBuffer();
       if(!currentPreview(id))return;
       const header=String.fromCharCode(...new Uint8Array(bytes,0,12));
       if(!header.startsWith('RIFF')||header.slice(8)!=='WAVE')throw Error();
       const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
       if(!currentPreview(id))return;
       if(Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')!==row.sha256)throw Error();
       const pcm=await decode(bytes);
       if(!currentPreview(id))return;
       if(Math.abs(pcm.length/16000-row.duration)>.001)throw Error();
       linked={row,file,pcm};
     }
     audio.pause();if(abPlayer)abPlayer.stop();
     const ac=context();await ac.resume();
     if(!currentPreview(id)||!permitted(row)||!$('songPermit').checked)return;
     const chunk=linked.pcm.subarray(Math.round(start*16000),Math.round(end*16000));
     const buffer=ac.createBuffer(1,chunk.length,16000);buffer.copyToChannel(chunk,0);
     const node=player=ac.createBufferSource();node.buffer=buffer;node.connect(ac.destination);
     node.onended=()=>{
       if(!currentPreview(id)||player!==node||!$('songPermit').checked||!permitted(row))return;
       player=null;heard=choice;$(choice.confirm).disabled=false;
       status('试听完毕。请核对作品、版本及位置，确认后再对齐。');
     };
     node.start();status('正在试听原轨 · '+time(start,2)+' – '+time(end,2)+'　尚未确认。');
   }catch{
     if(!currentPreview(id))return;
     linked=null;stop();status('无法播放。请找回获准的同一版 WAV 并重试，确认文件完整、版本相符。');
   }finally{
     if(id===serial)awaitingPreview=false;
   }
 }
 function request(choice){
   resetChoice();
   if(!permitted(choice.row)||!$('songPermit').checked)return status('未确认授权，无法回放。请先核对使用许可。');
   if(linked?.row===choice.row)return listen(choice,linked.file);
   const input=$('songWav'),id=serial;
   awaitingPreview=true;input.value='';
   input.oncancel=()=>{if(id===serial)interrupt()};
   input.onchange=()=>{
     if(!currentPreview(id))return;
     const file=input.files[0];input.value='';
     if(file)return listen(choice,file);
     interrupt();
   };
   status('请选择此版本获准的原轨 WAV。没有原文件时可重唱或手选。');
   input.click();
 }
 function results(found,rows){
   const choices=[];
   const cards=found.candidates.slice(0,3).map((work,i)=>{
     const versions=work.versions.map(v=>{
       const row=rows.find(r=>r.recordingId===v.recordingId&&r.workId===work.workId);
       if(!row||!permitted(row))return '';
       return '<p><b>'+name(row.title)+'</b>　'+name(row.version)+' · 录音 #'+row.recordingId+
         (v.matches.length>1?'　有多个相似位置':'')+'</p>'+v.matches.map(match=>{
           const start=match.intervals[0].referenceStart;
           const end=Math.min(start+4,match.intervals.at(-1).referenceEnd,row.duration);
           const n=choices.length,confirm='songConfirm'+n;
           choices.push({row,match,start,end,confirm});
           return '<div class="wrapflex"><span>原轨 '+time(start,2)+' – '+time(end,2)+'</span>'+
             button('songListen'+n,'试听','small')+button(confirm,'确认此位置并对齐','primary small')+'</div>';
         }).join('');
     }).join('');
     return versions?'<article class="boxnote"><b>候选 '+(i+1)+' · 作品 #'+work.workId+'</b>'+
       (work.versionAmbiguous?'　版本相近，请逐一核对':'')+versions+'</article>':'';
   }).join('');
   $('songChoices').innerHTML=cards;
   choices.forEach((c,i)=>{
     const confirmButton=$(c.confirm);
     confirmButton.disabled=true;
     on('songListen'+i,()=>{if(query&&live(serial)&&$(c.confirm)===confirmButton)return request(c)});
     on(c.confirm,()=>confirm(c));
   });
   status(choices.length?'先核对使用许可并试听，每段最长 4 秒。候选不代表已匹配。':
     found.state==='insufficient'?'旋律证据不足，请再唱一段有变化的旋律。':'没有找到可用候选。可以重唱或手选歌曲。');
 }
 async function find(){
   cancel();
   const id=serial,rows=duet.catalog().filter(permitted),take=duet.snapshot().take;
   if(!take)return status('请先录唱、导入练唱或使用分析台选区。');
   if(!rows.length)return status('没有可用的人声参考，请打开已获授权的本机曲库目录。');
   if(!window.VoiceAlignment?.frames||!window.VoiceAlignment.open||!window.VoiceAlignment.clear)return status('对齐工具未就绪。可先手选歌曲。');
   status('正在本机查找相近的旋律…');
   try{
     const frames=await window.VoiceAlignment.frames(take);
     if(!live(id))return;
     query=frames;
     results(identifyMelody(frames,rows),rows);
   }catch{if(live(id))status('暂时无法识别，请更换录音或手选歌曲。')}
 }
 duet.registerTool((el,s)=>{
   release();panel=el;revision=s.revision;
   el.innerHTML='<h3>按练唱旋律找歌</h3><p class="note">仅查本机曲库。重新查找或更换版本会清除上次对齐与比较。</p>'+
     '<div class="wrapflex">'+button('songFind',s.reference?'重新查找 / 更正版本':'查找候选','primary')+
     button('songReject','都不是')+button('songRetry','再唱一段')+button('songManual','手选歌曲')+'</div>'+
     '<p id="songStatus" role="status"></p><div class="wrapflex"><label><input type="checkbox" id="songPermit">已确认所选版本允许本机回听和分析</label>'+
     button('songStop','停止试听','small')+'<input id="songWav" type="file" accept=".wav" hidden></div><div id="songChoices"></div>';
   on('songFind',find);
   on('songReject',()=>{cancel();status('已取消匹配，保留本次练唱。')});
   on('songRetry',()=>{cancel();$('duetRecord').click()});
   on('songManual',()=>{cancel();$('duetSearch').focus?.();$('duetSearch').scrollIntoView({block:'nearest'})});
   on('songStop',()=>{resetChoice();status('试听已停止。')});
   $('songPermit').onchange=()=>{if(!$('songPermit').checked){resetChoice();linked=null;status('未确认授权，无法回放。')}};
 });
 const outside=e=>{if((awaitingPreview||player)&&!panel.contains(e.target))interrupt()};
 for(const type of ['pointerdown','focusin','click'])document.addEventListener?.(type,outside,true);
 if(typeof MutationObserver!=='undefined'){
   observer=new MutationObserver(changes=>{
     if($('lab').hidden||!panel?.isConnected)return release();
     // Hiding and reopening an ancestor in the same turn also ends a preview.
     if((awaitingPreview||player)&&changes.some(c=>c.type==='attributes'&&c.target.contains(panel)&&
       (c.attributeName==='hidden'?c.oldValue===null:c.oldValue!==null)))interrupt();
   });
   observer.observe($('lab'),{attributes:true,attributeFilter:['hidden','open'],attributeOldValue:true,
     childList:true,subtree:true});
 }
})(window.VoiceDuet);

function lab(practice){
 const pair=practice?reviewPair:manualPair;
 const [a,b]=practice?[practice.start,practice.end]:wind(),frames=practice?practice.frames:part();
 const result=exercise(frames),s=practice?practice.s:checkedSegment();
 const first=(!practice&&selection&&!s)?null:reviewData(s).issues[0];
 const header='<div class="pagehead"><div><h1>练习室</h1><p class="muted">'+(practice?'本次对比':'当前范围')+'　'+esc(file)+'　'+issueTime({start:a,end:b})+'</p></div>'+button('return','回分析台选区')+'</div>';
 const compareBox='<article class="panel padded"><h2>两遍对听</h2><p>'+(practice?'A 为本次分析轨上的原句。按同一练法录 B，分别试听两遍。':'可存入分析台选区，也可以直接录音。先录 A，再录 B。继续录音会替换 B。')+'</p><div id="abbox"></div><div class="wrapflex">'+button('setA','选区存入 A')+button('setB','选区存入 B')+button('abrec',practice?'录第二遍':'录制一遍')+'</div></article>';
 const advice='<article class="panel padded"><h2>本次练习建议</h2><div id="todo"></div><div class="wrapflex">'+button('saveLab','保存练习')+button('sample','打开合成练习')+'</div></article>';
 const drills='<article class="panel padded"><h2>同音强弱控制</h2><p>用一个舒适的音唱 5–8 秒，先轻，逐渐增强，再收轻，保持同一个元音。唱到不适就停。</p><div class="boxnote">'+(mode==='mix'?'请使用清唱，避免鼓点影响电平。':result.text)+'</div><div class="wrapflex">'+button('refTone','听参考音')+'<select id="refPitch">'+Array.from({length:29},(_,i)=>opt(i+45,nn(i+45),i+45===labPitch)).join('')+'</select>'+button('messa','录一遍','primary')+'</div></article>'+
   '<article class="panel padded"><h2>换声区复听</h2><p>轻声唱连续的“呜”，从低到高再回到低音。用两三次相同练习核对反复出现的音色变化。</p><div class="boxnote">'+transition()+'</div><p class="note">显示转折处附近的音名。元音切换、破音和换气也会产生变化，单次测试不确定生理换声点。</p>'+button('siren','录制滑音','primary')+'</article>';
 const free='<article class="panel padded"><h2>'+(selection?'回听当前选区':'回听整段录音')+'</h2>'+
   '<p>无需连接原唱。先听一遍，选一句想练的旋律，再按自己的速度唱。</p>'+
   '<div class="boxnote">'+(editDirty?'有未确认的时间，请先回分析台确认。':issueTime({start:a,end:b})+
     '　·　'+(b-a>30?'对比时请选取不超过 30 秒的一句。':'对比时尽量保持同调、同一句。'))+'</div>'+
   '<div class="wrapflex">'+button('labListen',selection?'听当前选区':'听整段录音','primary')+button('labStop','停止回听')+'</div></article>';
 const imitation='<article class="panel padded" id="duetBox"></article>';
 // A review links to one particular passage, independently of the last general mode.
 $('lab').innerHTML=header+(practice?'<div class="cols">'+compareBox+advice+drills+'</div>':practiceModes({
   free:'<div class="cols">'+free+compareBox+'</div>',
   duet:imitation,
   drill:'<div class="cols">'+drills+'</div>'+advice
 }));
 if(!practice){
   bindPracticeModes();window.VoiceDuet.mount();
   $('labListen').disabled=$('setA').disabled=$('setB').disabled=editDirty||!samples||!(b>a);
   on('labListen',()=>{stopLabPlayback();playWindow(a,b)});
   on('labStop',stopLabPlayback);
 }
 $('refPitch').onchange=()=>labPitch=+$('refPitch').value;
on('return',()=>go('desk'));on('refTone',()=>{stopLabPlayback();let ac=context();ac.resume();let t=ac.currentTime,o=labSource(ac.createOscillator()),g=ac.createGain();o.frequency.value=freq(+$('refPitch').value);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.12,t+.04);g.gain.linearRampToValueAtTime(0,t+1.5);o.connect(g);g.connect(ac.destination);o.start();o.stop(t+1.5)});
let take=label=>{stopLabPlayback();return record(f=>loadTake(f,label,'dry',{after:()=>{selection=selectedEvent=null;zoom(1000);go('lab')}}),label,30)};on('messa',()=>take('同音渐强渐弱'));on('siren',()=>take('换声区滑音'));
$('todo').innerHTML=first?'<div class="coach"><strong>'+issueTime(first)+'　'+esc(first.title)+'</strong>'+esc(first.advice)+'<p>'+esc(first.check)+'</p>'+button('hearPractice','听问题处','small')+'</div>':'<p>当前范围暂无针对性建议。</p>';
if(first)on('hearPractice',()=>{stopLabPlayback();listenIssue(first)});
$$('[data-jump]').forEach(el=>el.onclick=()=>{go('desk');select(evs[+el.dataset.jump])});
on('saveLab',saveRecord);on('sample',()=>openDemo(true));
function ab(){let ready=pair[0]&&pair[1],delta=ready?Math.round(1200*Math.log2(pair[1].f/pair[0].f)):0;
$('abbox').innerHTML=[0,1].map(i=>'<div class="boxnote">'+(i?'B':'A')+'　'+(pair[i]?note(pair[i].f)+' · '+pair[i].db+' dBFS · '+pair[i].span+' 音分跨度 <button class="chip" data-ab="'+i+'">试听</button>':'未选择')+'</div>').join('')+(ready?'<p>B 相对 A 中位音高 '+rel(delta,'音分')+'，电平相差 '+rnd(pair[1].db-pair[0].db,1)+' dB。'+(Math.abs(delta)>60?'两遍音高相差较大，请用同调同字复测。':'按同一练法比较两遍的变化。')+'</p>':'');
$$('[data-ab]').forEach(z=>z.onclick=()=>{stopLabPlayback();let ac=context();ac.resume();let data=pair[+z.dataset.ab].x,n=labSource(ac.createBufferSource()),buf=ac.createBuffer(1,data.length,16000);buf.copyToChannel(data,0);n.buffer=buf;n.connect(ac.destination);n.start()})}
function set(i,x,fr){let u=fr.filter(valid);if(u.length<18||x.length>16000*30)return notify('请选取 0.2–30 秒清晰有声片段');let f=u.map(z=>z.f);pair[i]={x,f:q(f),db:rnd(q(u.map(z=>z.db)),1),span:Math.round(1200*Math.log2(q(f,.9)/q(f,.1)))};ab();return true}
const copyPassage=()=>samples.slice(Math.round(a*16000),Math.round(b*16000));
ab();on('setA',()=>set(0,copyPassage(),frames));on('setB',()=>set(1,copyPassage(),frames));
const slot=$('abbox');
on('abrec',()=>{stopLabPlayback();return record(async f=>{
 const x=await decode(await f.arrayBuffer());
 try{
   const d=await job({x,mode:'dry'},'分析对照片段');
   if($('abbox')===slot)set(!pair[0]?0:1,x,d.frames);
 }finally{busy('')}
},'录制对照 · '+(!pair[0]?'A':'B'),29)});
if(practice){
 $('setA').hidden=$('setB').hidden=true;
 if(!pair[0]){
   if(!set(0,copyPassage(),frames))return;
   pair[0].key=practice.key;
 }
 $('abbox').scrollIntoView({block:'center'});
 if(practice.recordAgain)$('abrec').click();
}
}
function saveRecord(){let [a,b]=wind(),ex=exercise(part());
modal('保存到练习记录','<p>仅在本机浏览器保存指标和笔记，不保存录音。主要音域、复听提示与对谱偏差按整段计算。清唱选区音高跨度不超过 120 音分时记录同音强弱。</p><input id="recName" class="wide" value="'+esc(file)+'" maxlength="100"><textarea id="comment" placeholder="本次练习、调性与感受"></textarea>'+button('persist','保存','primary'));
on('persist',()=>{let name=$('recName').value.trim()||file;historyList.unshift({name,date:new Date().toISOString(),mode,a,b,ref:score.length?JSON.stringify(score.map(z=>[z.start,z.end,z.midi])).split('').reduce((h,c)=>(h*31+c.charCodeAt(0))|0,7):null,stats:baseStats,ex:mode==='dry'&&ex.ok&&ex.range<=120?ex:null,notes:$('comment').value.slice(0,1000)});if(save('history',historyList))notify('已保存在练习记录');close();if(!$('history').hidden)records()})}
// History contains summary measurements only. Never infer a location or a cause from them.
function transferStatus(rows,task,now=new Date()){
 // The current history has no audio. Only link unique records, never infer mastery.
 const invalid={state:'invalid'},stamp=Date.parse(task?.started),at=+new Date(now);
 if(!Number.isFinite(stamp)||!Number.isFinite(at)||stamp>at||!transferSkills.includes(task.skill))return invalid;
 const day=new Date(stamp);
 day.setHours(0,0,0,0);
 day.setDate(day.getDate()+1);
 const due=[day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
 const byDate=new Map();
 for(const row of rows){
  if(Number.isFinite(Date.parse(row.date)))byDate.set(row.date,byDate.has(row.date)?null:row);
 }
 const from=byDate.get(task.from),to=byDate.get(task.to);
 if(!from||!to||from.name===to.name||Date.parse(from.date)>Date.parse(to.date)||Date.parse(to.date)>stamp)return invalid;
 const options=rows.filter(r=>byDate.get(r.date)===r&&r.name===to.name&&r.mode===to.mode&&r.ref===to.ref&&
   Date.parse(r.date)>=+day&&Date.parse(r.date)<=at);
 const view={due,from,to,options};
 if(task.retest||task.result){
  const record=options.find(r=>r.date===task.retest);
  if(!record||!transferResults.includes(task.result))return invalid;
  return {...view,record,state:'done'};
 }
 return {...view,state:at<+day?'wait':options.length?'ready':'record'};
}
const transferSkills=['滑音','转音','颤音','起音','同音强弱'];
const transferResults=['能复现','仍需练习','暂不确定'];
function openTransfer(){
 const key='vt1.transfer',title='技巧迁移与隔日复测',rows=historyList;
 const describe=r=>r.name+' · '+(r.mode==='dry'?'清唱':'带伴奏')+' · '+new Date(r.date).toLocaleString();
 const options=list=>opt('','请选择')+list.map(z=>opt(z.date,describe(z))).join('');
 const choices=list=>opt('','请选择')+list.map(z=>opt(z,z)).join('');
 const error='未能读写本机存储，本次操作未保存。';
 let raw,task;
 try{raw=localStorage.getItem(key)}catch{return modal(title,'<p>'+error+'</p>')}
 try{task=raw===null?null:JSON.parse(raw)}catch{task={}}
 function write(value){
  try{
   if(localStorage.getItem(key)!==raw)return modalError('另一页面已经更新，请关闭后重新打开。');
   if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);
  }catch{return modalError(error)}
  openTransfer();
 }
 if(raw===null){
  modal(title,'<p>从练习 A 选一种技巧，换到不同练习 B 试唱。两次都保存练习记录后，再登记这次尝试。</p>'+
   '<label>技巧<select id="transferSkill">'+choices(transferSkills)+'</select></label>'+
   '<label>A · 原练习<select id="transferFrom" class="wide">'+options(rows)+'</select></label>'+
   '<label>B · 迁移尝试<select id="transferTo" class="wide">'+options(rows)+'</select></label>'+
   '<p>每次保留一组。本机仅另存记录时间、技巧和复测自评。次日起请先试唱 B 再听 A。</p>'+
   button('transferSave','记录本次迁移','primary'));
  on('transferSave',()=>{
   const value={from:$('transferFrom').value,to:$('transferTo').value,skill:$('transferSkill').value,started:new Date().toISOString()};
   if(transferStatus(rows,value).state!=='wait')return modalError('请选择技巧和两项不同名称的练习，B 的记录时间应晚于 A。');
   write(value);
  });
  return;
 }
 const v=transferStatus(rows,task);
 let body='';
 if(v.state==='invalid')body='<p>关联记录缺失、时间异常或无法唯一辨认。请检查本机日期或清除后重建。</p>';
 else{
  body='<h3>'+esc(task.skill)+'</h3><p>A · '+esc(describe(v.from))+'<br>B · '+esc(describe(v.to))+'</p>'+
   '<p>复测从 '+v.due+' 开始。历史只保留摘要，请自行回听，以下结果由本人填写。</p>';
  if(v.state==='done')body+='<p>复测记录 · '+esc(describe(v.record))+'</p><b>我的自评 · '+esc(task.result)+'</b>';
  else body+='<p>先不听 A，按 B 的录音类型和参考谱重录，使用相同名称保存新记录。对比前后两遍中这项技巧出现的位置和稳定性。</p>';
  if(v.state==='ready')body+='<label>新一遍<select id="transferRepeat" class="wide">'+options(v.options)+'</select></label>'+
   '<label>回听后自评<select id="transferResult">'+choices(transferResults)+'</select></label>'+button('transferFinish','保存复测自评','primary');
  if(v.state==='record')body+='<p>暂时没有符合条件的新记录。</p>';
 }
 modal(title,body+'<p>'+button('transferClear','清除本组任务')+'</p>');
 if(v.state==='ready')on('transferFinish',()=>{
  const value={...task,retest:$('transferRepeat').value,result:$('transferResult').value};
  if(transferStatus(rows,value).state!=='done')return modalError('请选择本次复测记录和回听结果。');
  write(value);
 });
 on('transferClear',()=>{if(confirm('只清除这组任务和自评，保留练习记录？'))write(null)});
}
function dailyPractice(records,now=new Date()){
 const y=now.getFullYear(),m=now.getMonth(),d=now.getDate();
 const date=[y,m+1,d].join('-');
 const recent=records.filter(z=>z&&typeof z.name==='string'&&['dry','mix'].includes(z.mode)&&
  Number.isFinite(Date.parse(z.date))&&Date.parse(z.date)<=now.getTime()).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 const first=recent[0];
 if(!first)return {date,kind:'empty',steps:[],reason:'暂无可用记录。先在分析台选择一段，保存练习后回到这里。'};
 const group=recent.filter(z=>z.name===first.name&&z.mode===first.mode&&z.ref===first.ref);
 const choices=[];
 function add(kind,label,unit,pick,how,review){
  const values=group.map(pick).filter(x=>Number.isFinite(x)&&x>=0);
  const latest=pick(first);
  if(!Number.isFinite(latest)||latest<0||values.length<2)return;
  choices.push({kind,title:label,reason:'最近两次可比记录的'+label+'为 '+values[1]+' → '+latest+' '+unit+'。',how,review});
 }
 if(Number.isFinite(first.ref)){
  add('cents','全曲绝对音准偏差中位数','音分',z=>z.stats?.cents,
   '对照同一份谱听一句。先用单个元音唱到落点，再带回原词。','以相同调和范围重录，对照中心音和全曲音分偏差。');
  add('ms','全曲绝对起音偏差中位数','ms',z=>z.stats?.ms,
   '先核对参考谱和录音起点，再打拍念一遍字头，最后带上旋律。','保持同一速度和起点重录，对照字头与全曲起音偏差。');
 }
 if(first.mode==='dry'&&Number.isFinite(first.a)&&first.b>first.a){
  add('range','同音练习的选区音高跨度','音分',z=>z.a===first.a&&z.b===first.b?z.ex?.range:null,
   '在相同选段保持一个舒适的音，轻声起音后平稳收尾。','用相同选段和元音重录，对比音高跨度，并回听强弱变化。');
 }
 // Rotate comparable measurements by local calendar day, without ranking unlike units.
 const task=choices[Math.floor(Date.UTC(y,m,d)/86400000)%choices.length]||{
  kind:'baseline',title:'建立可比记录',reason:'最近一次缺少可复验的同类指标，暂不判断变化。',
  how:'有谱时核对调性与起点。无谱时选一段清唱同音练习，并记下选区。',
  review:'保持同名、同录音类型、同谱和相同范围，重录后再保存一条练习。'
 };
 return {date,kind:task.kind,title:task.title,name:first.name,reason:task.reason,
  key:JSON.stringify([date,first.name,first.mode,first.ref,first.date,task.kind,task.reason]),
  steps:['重新打开该练习，回听想改善的一句。历史记录没有保存录音。',task.how,task.review]};
}
let practiceChecks={};
function showDailyPractice(records){
 const plan=dailyPractice(records),host=$('trends');
 if(!plan.steps.length){host.innerHTML='<p class="note">'+esc(plan.reason)+'</p>';transferLink();return}
 function transferLink(){
  host.insertAdjacentHTML('beforeend','<p>'+button('transferOpen','技巧迁移与隔日复测')+'</p>');
  on('transferOpen',openTransfer);
 }
 if(practiceChecks.key!==plan.key)practiceChecks={key:plan.key,done:new Set()};
 host.innerHTML='<section class="boxnote" aria-label="今日练习" style="overflow-wrap:anywhere"><h3>今日练习 · '+esc(plan.date)+'</h3>'+
  '<b>'+esc(plan.name)+' · '+esc(plan.title)+'</b><p>'+esc(plan.reason)+'</p>'+
  plan.steps.map((line,i)=>'<p><label><input type="checkbox" data-daily="'+i+'" '+(practiceChecks.done.has(i)?'checked':'')+'> '+
    ['回听','练习','复验'][i]+' · '+esc(line)+'</label></p>').join('')+
  '<small>按筛选结果中最新一组的可用指标逐日轮换。勾选只记录当前计划的进度，不代表测量结果。</small></section>'+trend(records);
 transferLink();
 for(const input of host.querySelectorAll('[data-daily]'))input.onchange=()=>{
  if(dailyPractice(records).key!==plan.key){showDailyPractice(records);return}
  const i=Number(input.dataset.daily);
  if(input.checked)practiceChecks.done.add(i);else practiceChecks.done.delete(i);
 };
}
function trend(arr){
 if(!arr.length)return '';
 let first=arr[0],same=arr.filter(z=>z.name===first.name&&z.mode===first.mode&&z.ref===first.ref).slice(0,12).reverse();
 if(same.length<2)return '<p class="note">同名、同录音类型和同一参考谱的记录满两次后显示趋势。</p>';
 let lines=[['绝对音准偏差','音分',z=>z.stats.cents],['绝对起音偏差','ms',z=>z.stats.ms],['同音练习音高跨度','音分',z=>z.ex?.range],['电平跨度','dB',z=>z.stats.dynamic]];
 let cards=lines.map(([label,unit,pick])=>{
 let xs=same.map(pick).filter(Number.isFinite);if(xs.length<2)return '';
 let min=Math.min(...xs),max=Math.max(...xs),xy=xs.map((v,i)=>[5+170*i/(xs.length-1),max===min?22:38-32*(v-min)/(max-min)]);
 return '<div style="flex:1;min-width:165px"><div class="note">'+label+'</div><strong>'+xs[0]+' → '+xs.at(-1)+' '+unit+'</strong><svg viewBox="0 0 180 44" style="display:block;width:100%;max-width:220px" role="img" aria-label="'+label+'趋势"><polyline points="'+xy.map(t=>t.join(',')).join(' ')+'" stroke="#345bea" stroke-width="2" fill="none"/>'+xy.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="3" fill="#345bea"><title>'+xs[i]+' '+unit+'</title></circle>').join('')+'</svg></div>'
 }).join('');
 return cards?'<div class="boxnote"><b>'+esc(first.name)+'</b>　最近 '+same.length+' 次 · 按时间先后排列，跳过缺失值<div class="wrapflex">'+cards+'</div></div>':'';
}
// The history stores whole-take summaries, not frames. Use the same 10-frame
// minimum as stats(), and never infer a person's identity from a title.
function voiceProfileExclusion(row){
 if(row?.mode!=='dry')return row?.mode==='mix'?'伴奏录音，不参与':'录音类型未知，不参与';
 const s=row.stats;
 if(!(Number.isFinite(s?.validSeconds)&&s.validSeconds>=.1&&Number.isFinite(s.lowHz)&&s.lowHz>0&&Number.isFinite(s.highHz)&&s.highHz>=s.lowHz))return '缺少可靠音高，不参与';
 return '';
}
function voiceProfileSummary(rows){
 const dry=rows.filter(z=>!voiceProfileExclusion(z)),groups=new Map();
 function median(records,key){
  const values=records.map(z=>z.stats[key]).filter(v=>Number.isFinite(v)&&v>=0).sort((a,b)=>a-b);
  const count=values.length,i=Math.floor(count/2);
  return {count,value:!count?null:count%2?values[i]:(values[i-1]+values[i])/2};
 }
 for(const z of dry){
  if(typeof z.name!=='string'||!z.name.trim()||!Number.isInteger(z.ref))continue;
  const key=JSON.stringify([z.name,z.ref,z.mode]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(z);
 }
 const scores=Array.from(groups.values(),group=>({
  name:group[0].name,ref:group[0].ref,count:group.length,cents:median(group,'cents'),ms:median(group,'ms')
 }));
 return {count:dry.length,low:median(dry,'lowHz').value,high:median(dry,'highHz').value,level:median(dry,'dynamic'),scores};
}
function voiceProfileReport(rows){
 const p=voiceProfileSummary(rows);
 if(!p.count)return '<p>没有可用的清唱记录。</p>';
 const pitch=hz=>note(hz)+'（'+rnd(hz,3)+' Hz）';
 const metric=(x,unit)=>(x.count?rnd(x.value,3)+' '+unit:'缺失')+' · '+x.count+' 条';
 const scores=p.scores.map(g=>'<div class="boxnote"><b>'+esc(g.name)+'</b> · 清唱 · 参考谱编号 '+g.ref+' · '+g.count+' 条<br>音准绝对偏差 '+metric(g.cents,'音分')+'<br>起音绝对偏差 '+metric(g.ms,'ms')+'</div>').join('');
 return '<h3>所选清唱 · '+p.count+' 条</h3><b>估计主要音域</b> '+pitch(p.low)+' – '+pitch(p.high)+'<br><b>录音电平跨度</b> '+metric(p.level,'dB')+
  '<p class="note">来自勾选记录的整段分析。音域取有效帧的第 2 和 98 百分位，电平跨度取第 90 与第 10 百分位之差。各项按记录取中位数，偶数条取中间两值的平均，缺失项跳过。麦距和增益会影响电平，所选音域不能代表演唱极限。</p>'+
  '<h3>同名练习、同谱、同录音类型</h3><p class="note">分别汇总每条记录的绝对偏差中位数。缺少练习名或参考谱编号的记录不参与对谱。</p>'+(scores||'<p>没有可分组的对谱记录。</p>');
}
function mountVoiceProfile(){
 const tools=$('hfilter').closest?.('.wrapflex');
 if(!tools)return;
 const entry=document.createElement('button');
 entry.type='button';entry.id='voiceProfile';entry.textContent='个人练习档案';
 tools.append(entry);
 entry.onclick=()=>{
  const key=$('hfilter').value.trim().toLowerCase();
  const rows=historyList.filter(z=>z.name.toLowerCase().includes(key));
  if(!rows.length)return modal('个人练习档案','<p>当前筛选下没有记录。请先保存清唱练习，或调整筛选。</p>');
  const sources=rows.map(z=>{
   const reason=voiceProfileExclusion(z),date=new Date(z.date);
   const when=Number.isFinite(date.getTime())?date.toLocaleString():'时间未知';
   const s=z.stats,field=(value,unit)=>Number.isFinite(value)&&value>=0?value+' '+unit:'缺失';
   const info=reason||'清唱 · 有效 '+s.validSeconds+' 秒 · '+s.lowHz+' – '+s.highHz+' Hz · 跨度 '+field(s.dynamic,'dB')+
    (Number.isInteger(z.ref)?'<br>参考谱编号 '+z.ref+' · 音准 '+field(s.cents,'音分')+' · 起音 '+field(s.ms,'ms'):' · 无谱');
   return '<label><input type="checkbox" '+(reason?'disabled':'')+'><b>'+esc(z.name)+'</b> · '+when+'<br><span class="muted">'+info+'</span></label>';
  }).join('');
  modal('个人练习档案','<div id="voiceProfileForm"><p>请只勾选同一位演唱者的清唱记录。仅在本页查看，关闭后清空选择。</p>'+
   '<fieldset tabindex="0"><legend>当前筛选 · '+rows.length+' 条</legend>'+sources+'</fieldset>'+
   '<div class="wrapflex"><button id="showProfile" class="primary" disabled>确认同一人并查看</button><span id="profileCount" role="status">已选 0 条</span></div>'+
   '<section id="profileReport" tabindex="-1" aria-label="本次汇总"></section></div>');
  const form=$('voiceProfileForm'),checks=Array.from(form.querySelectorAll('input')),report=$('profileReport');
  const selected=()=>rows.filter((z,i)=>checks[i].checked&&!checks[i].disabled);
  form.onchange=()=>{
   const count=selected().length;
   $('showProfile').disabled=!count;
   put('profileCount','已选 '+count+' 条');
   report.replaceChildren();
  };
  on('showProfile',()=>{
   report.innerHTML=voiceProfileReport(selected());
   report.focus();
  });
  $('dialog').addEventListener('close',()=>form.remove(),{once:true});
 };
}
function records(){let list=historyList;$('history').innerHTML='<div class="pagehead"><div><h1>练习记录</h1><p class="muted">保存在当前设备。建议对比同一首歌、同一谱面、同一录音条件。</p></div><div class="wrapflex">'+button('blind','双人盲听','primary')+button('log','导出记录')+'</div></div><div class="panel padded"><div class="wrapflex"><label>筛选 <input id="hfilter" placeholder="歌名或练习名"></label></div><div id="trends"></div><div id="htable"></div></div>';
function filter(){let arr=list.filter(z=>z.name.toLowerCase().includes($('hfilter').value.trim().toLowerCase()));showDailyPractice(arr);$('htable').innerHTML=arr.length?'<div class="hscroll"><table class="tbl"><thead><tr><th>练习 / 本地时间</th><th>音域</th><th>偏差中位数</th><th>复听</th><th>同音电平（前 / 中 / 后）</th><th>笔记</th><th></th></tr></thead><tbody>'+arr.map(z=>'<tr><td>'+esc(z.name)+'<br><small>'+new Date(z.date).toLocaleString()+'</small></td><td>'+esc(z.stats.range)+'</td><td>'+(z.stats.cents??'—')+' 音分<br>'+(z.stats.ms??'—')+' ms</td><td>'+z.stats.flags+' 处</td><td>'+(z.ex?[z.ex.low,z.ex.peak,z.ex.tail].join(' / ')+' dBFS':'—')+'</td><td>'+esc(z.notes)+'</td><td><button data-remove="'+list.indexOf(z)+'">删除</button></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">还没有匹配记录。完成分析后点击「保存练习」。</div>';
$$('[data-remove]').forEach(el=>el.onclick=()=>{if(confirm('删除这条本机练习记录？')){list.splice(+el.dataset.remove,1);save('history',list);filter()}})}
mountVoiceProfile();
$('hfilter').oninput=filter;filter();on('blind',startBlind);on('log',()=>download('声迹_练习记录.json',JSON.stringify(list,null,2)))}
const papers=[['声质紧张感的声学研究综述','https://doi.org/10.1016/j.jvoice.2025.08.018'],['Dromey 等 · 颤音中的幅度调制','https://pubmed.ncbi.nlm.nih.gov/17658720/'],['Collyer 等 · 歌唱中的呼吸模式','https://pubmed.ncbi.nlm.nih.gov/18506039/'],['YIN · 清唱基频','https://pubmed.ncbi.nlm.nih.gov/12002874/'],['Salamon 与 Gómez · 主旋律提取','https://mtg.upf.edu/node/2436'],['Ellis · 节拍跟踪','https://www.ee.columbia.edu/~dpwe/pubs/Ellis07-beattrack.pdf'],['Nakano 等 · 演唱颤音分析','https://staff.aist.go.jp/m.goto/PAPER/INTERSPEECH2006nakano.pdf'],['FMP · 谐波掩膜分离','https://www.audiolabs-erlangen.de/resources/MIR/FMP/C8/C8S2_MelodyExtractSep.html'],...lex.references.map(z=>[z.title,z.url])];
on('sources',()=>modal('方法与依据','<h3>音高、节拍与频谱</h3><p>音频转为 16 kHz 单声道，每 10 毫秒分析一帧。清唱用 YIN 差分与累积均值归一化，混音用频谱峰、多谐波显著性和跨帧路径选择。人声增强用谐波软掩膜，只影响回听。频谱使用 1024 点 Hann 窗，显示至 6 kHz。</p><p>主要音域取连续 100 毫秒以上、质量指标至少 0.53 的音高第 2 至 98 百分位。电平跨度取第 90 和第 10 百分位之差。节拍用起音包络自相关和匀速拍点，不跟踪自由变速。</p><h3>气息和挤卡感</h3><p>气息稳定性检查同音长音内多次减弱后恢复。挤卡感检查同音突然加重时，谐波分布和周期性是否同步变化。尽量排除换字、规律颤音和渐弱。证据不足表示没有合适的对照片段。未检出线索仅指符合条件的窗口。音频不能测出气流或喉部肌肉紧张程度。这两项为复听提示，工程阈值未用独立演唱者盲标验证。</p><h3>技巧与复听</h3><p>每段可跟踪的高音都会进入混声分析。默认从 G4 起，同时检查相对高音，起始音可在高音页调整。增强版分离成功后还会独立分析分离前的原音轨，方便比较。音名只决定是否检查。强混候选综合稳定时长、音高分布、原始 H1−H2、第三至八次谐波与前两次谐波的功率比、周期性和相对电平。先检查突出峰值是否为第二谐波，再分别给出混声强弱和偏头、偏胸等音色线索。两者可以并存，偏头不自动解释为弱混。在拖选或改时间后直接用这段采样重算。整段音频只提供相对音区和电平参照，原音轨可用时也会单独重算。只有音高线索时会说明证据不足。选区中位音和局部高音分别计算。橙红短线表示待复听区间。</p><p>颤音基于音分轨迹峰谷、周期及幅度的规则判别。音色约每 100 毫秒移动一次，综合约 260 毫秒窗内音高位置、相对电平、谐波、频谱重心和周期性。基于研究线索设计的阈值未经过跨歌手校准。</p><p>清唱模式可比较同音高音色，第三谐波、2.5–3.5 kHz 频带与起音动态只提供咽音色彩、哭腔等非特异性线索。具体失真类型、鼻化、遮盖、紧压感等需要范例或训练模型。个人范例按同模式、音高相差不超过 4.5 半音匹配。喊感提示可以与 Belting 重叠。原始 H1−H2 受元音影响，不等于闭合率。混音中的乐器、和声、压缩与混响都会影响结果。</p><h3>参考谱和字界</h3><p>音高偏差为 1200 × log₂(实测频率 / 参考频率)，起音偏差用毫秒表示。歌词估时按发声长度分配，校正后可导出。参考音符和音频必须对齐。</p><details open><summary>研究论文和资料</summary><ol>'+papers.map(([t,u])=>'<li><a target="_blank" rel="noopener noreferrer" href="'+esc(u)+'">'+esc(t)+'</a></li>').join('')+'</ol></details>'));
const csv=rows=>'\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/^([=+@-])(?=[^0-9])/,"'$1").replaceAll('"','""')+'"').join(',')).join('\r\n');
on('export',()=>{
const focused=checkedSegment();
if(editDirty||selection&&!focused){notify(editDirty?'请先确认时间或恢复上次范围。':'请等选区分析成功后再导出。');return}
modal('导出分析','<p>报告和片段使用测量轨（'+esc(measurementTrack())+'）。切换监听不会改变导出。分析数据不含音频，片段为 16 kHz 单声道 WAV。规则分数用于排序，不代表概率。</p><div class="wrapflex">'+(focused?button('exportSection','仅选区 · HTML','primary')+button('exportLocalCSV','选区点评 · CSV'):'')+button('report','全曲报告 · HTML',focused?'':'primary')+button('json','完整数据 · JSON')+button('ecsv','技巧片段 · CSV')+button('hcsv','全曲高音 · CSV')+button('scsv','对谱偏差 · CSV')+button('downloadAudio','选区音频 · WAV')+'</div><h3>训练用人工标注</h3><p>仅导出手工确认的正反例及声学帧。请用固定代号区分不同歌手。</p><div class="wrapflex"><input id="singer" placeholder="歌手代号">'+button('train','导出样本')+'</div>');
let title=file.replace(/[^a-zA-Z0-9_一-龥.-]/g,'_').slice(0,60);
if(focused){
 on('exportSection',()=>exportSection(focused));
 on('exportLocalCSV',()=>download(title+'_选区点评.csv',csv(reviewCSV(reviewData(focused))),'text/csv'));
}
let rowData=[['起始秒','结束秒','类型','歌词','判断依据','练习建议'],...evs.map(z=>[z.start,z.end,nameOf(z.id),words.filter(w=>intersects(w,z.start,z.end)).map(w=>w.text).join(''),z.evidence,z.advice])],nt=[['起始秒','结束秒','参考音','歌词','偏差（音分）','偏差（毫秒）'],...against.map(n=>[n.start,n.end,nn(n.midi),n.text,n.cents,n.ms])];
const highData=[['起始秒','结束秒','歌词','局部高音','混声强弱','音色线索','复核倍频帧数','筛查依据','测量','分离前对照','判断与限制','怎么练','混声判断','范围'],...songHighs().map(z=>[z.start,z.end,z.text,note(z.hz)+' · '+z.hz+' Hz',z.mix.strength,z.mix.color,z.mix.metrics.octaveDown,(z.partial?'按选区重算 · ':'')+z.mix.trigger,z.mix.evidence,trackEvidence(z)||'—',z.cause,z.tip,z.mix.result,'全曲'])];
on('hcsv',()=>highData.length>1?download(title+'_全曲高音与混声.csv',csv(highData),'text/csv'):modalError('本次还没有可用的高音片段。'));
on('ecsv',()=>download(title+'_技巧.csv',csv(rowData),'text/csv'));on('scsv',()=>against.length?download(title+'_对谱.csv',csv(nt),'text/csv'):modalError('请先导入参考谱。'));
on('downloadAudio',()=>{let [a,b]=wind();download(title+'_选区.wav',wav(samples.slice(a*16000,b*16000)))});
on('json',()=>download(title+'_分析.json',JSON.stringify({file,mode,entryNote,duration:dur,metrics:baseStats,beat,words,reference:score,offset,comparisons:against,coaching:guidance,review:reviewData(null).summary,selectionAnalysis:focused?{...focused,review:reviewData(focused).summary}:null,selectedHigh:currentHigh?{...currentHigh,parent:undefined}:null,highNotes:songHighs(),events:evs,manual:marks,frames:F,warning:'音色和声区是未校准的听感候选，分数不代表概率。'})));
on('train',()=>{let singer=$('singer').value.trim(),examples=marks.filter(z=>!z.id.startsWith('review.')&&z.end-z.start>=.35);if(!singer||!examples.length)return modalError('请输入歌手代号，并标注至少一个 0.35 秒以上的技巧片段。');download(title+'_样本.json',JSON.stringify({format:'voicelab.examples.v1',singer,mode,examples,frames:F}))});
on('report',()=>{
let table=rows=>'<table>'+rows.map(row=>'<tr>'+row.map(z=>'<td>'+esc(z)+'</td>').join('')+'</tr>').join('')+'</table>';
download(title+'_练习报告.html','<!doctype html><meta charset="utf-8"><title>声迹 · 练习报告</title><style>body{font:15px/1.7 system-ui;margin:4% auto;max-width:1150px;padding:20px;color:#18284c}td{padding:9px;border-bottom:1px solid #ddd;vertical-align:top}tr:first-child{background:#e2eaff}table{border-collapse:collapse;width:100%}h2{color:#3058e5}tr{break-inside:avoid}</style><h2>声迹　/　全曲练习报告</h2><h1>'+esc(file)+'</h1><p>'+esc($('meta').textContent)+' · 主要音域 '+esc(baseStats.range)+' · 全曲原始复听标记 '+baseStats.flags+' 处</p><p>'+esc($('quality').textContent)+' 声区与音色为未校准候选，喊感无法确认生理发力，原声优先。</p>'+reportIntro()+'<h2>全曲原始复听标记</h2>'+table(rowData.filter((z,i)=>i===0||evs[i-1].id.startsWith('review.')))+(highData.length>1?'<h2>全曲高音与混声</h2><p>起始音 '+nn(entryNote)+'，另含相对高音。支持帧比例不是分类概率。</p>'+table(highData):'')+'<h2>全部片段</h2>'+table(rowData)+(against.length?'<h2>对谱偏差</h2>'+table(nt):'')+'<h2>人工标注</h2>'+table([['开始','结束','特征','确认','笔记'],...marks.map(z=>[z.start,z.end,nameOf(z.id),z.present?'有':'无',z.memo])])+'<h2>研究参考</h2>'+papers.map(([t,u])=>'<p><a href="'+esc(u)+'">'+esc(t)+'</a></p>').join(''),'text/html;charset=utf-8')})});
newSlots();installSection();
openDemo();

// Redraw cached axes once the offline lettering has replaced fallback glyphs.
document.fonts?.ready.then(()=>{plotKey=null;draw()});
