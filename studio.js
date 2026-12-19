/* Local status, guided listening, portable sessions and training. */
let guidance={issues:[],summary:'',drills:[]}, modelReport='', localTimer=0, preparing=false;
const localEndpoint=location.protocol==='http:'&&location.hostname==='127.0.0.1';
const isService=()=>!!backend?.ffmpeg;
function reviewRecording(){
 guidance=buildCoach({frames:F,events:evs,words,mode,against,highs,duration:dur,diagnostics:wholeCheck});
 for(const z of guidance.issues)z.points=wholeCheck.issues.find(v=>v.kind===z.kind&&Math.abs(v.start-z.start)<.001)?.points||[];
 guidance.checks=wholeCheck.checks;
 put('reviewCount',guidance.issues.length?String(guidance.issues.length):'');
 $('reviewCount').hidden=!guidance.issues.length;
}
function openClip(z,context=false){
 if(!z)return;
 go('desk');select({start:z.start,end:z.end},false);
 if(context)$('contextPlay')?.click();else playPart();
 $('desk').scrollIntoView({block:'start'});
}
let preferSection=true;
function reviewPanel(){
 const chosen=checkedSegment(),active=preferSection&&chosen;
 const result=active?chosen.guidance:guidance;
 const checks=active?chosen.checks:wholeCheck.checks;
 const issues=result.issues;
 const card=(z,i)=>'<article class="panel finding"><div class="flex spread"><small class="number">'+String(i+1).padStart(2,'0')+'　'+time(z.start,2)+' – '+time(z.end,2)+'</small><button class="plain small" data-loose="'+i+'">听前后句</button></div><h2>'+esc(z.title)+'</h2>'+pointLine(z)+
 [['判断依据',z.evidence],['可能原因',z.cause],['下一遍怎么改',z.advice],['如何验证',z.check]].map(([k,t])=>'<div class="facts"><b>'+k+'</b><span>'+esc(t)+'</span></div>').join('')+
 '<div class="wrapflex"><button data-focus="'+i+'" class="primary">'+icon('play')+'回听这段</button><button data-practice="'+i+'">存入 A 对比</button></div></article>';
 $('review').innerHTML='<div class="pagehead"><div><h1>演唱点评</h1><p class="muted">'+esc(file)+'　·　'+(mode==='dry'?'独唱':'带伴奏')+'　·　'+time(dur,0)+'</p></div><div class="wrapflex">'+button('reviewDesk','返回分析台')+button('reviewExport','导出报告','primary')+'</div></div>'+
 (selection?'<div class="wrapflex scopePick">'+button('scopeLocal',chosen?'选区　'+issueTime(chosen):segError?'选区复算失败':'选区重算中…',active?'primary':'')+button('scopeGlobal','全曲',active?'':'primary')+'</div>':'')+
 '<div class="reviewSummary"><h3>'+(isDemo?'合成练声 · 仅用于体验功能':'这次优先听哪里')+'</h3><p>'+esc(result.summary)+'</p>'+checkMarkup(checks)+(active?'<p class="note">'+esc(chosen.limitations.join(' '))+'</p>':'')+'</div>'+
 '<div class="cols">'+issues.map(card).join('')+'</div>'+
 '<h2 style="margin:24px 0 12px">本次练习</h2><div class="cols">'+result.drills.map(d=>'<article class="panel finding"><h3>'+esc(d.title)+'</h3><p>'+esc(d.text)+'</p></article>').join('')+'</div>'+
 '<div class="wrapflex" style="margin:18px 0">'+button('toLab','进入练习室','primary')+button('goLearn','训练我的模型')+'</div><p class="note">同一字可能包含多个技巧。相邻音、相近音高和另一遍录音能帮助排除伴奏及力度变化造成的误判。</p>';
 on('reviewDesk',()=>go('desk'));on('reviewExport',()=>active?exportSection(chosen):$('export').click());
 if(selection){
   $('scopeLocal').disabled=!chosen;
   on('scopeLocal',()=>{preferSection=true;reviewPanel()});
   on('scopeGlobal',()=>{preferSection=false;reviewPanel()});
 }
 on('toLab',()=>go('lab'));on('goLearn',showTrainer);
 $$('[data-focus]').forEach(b=>b.onclick=()=>openClip(issues[+b.dataset.focus]));
 $$('[data-loose]').forEach(b=>b.onclick=()=>openClip(issues[+b.dataset.loose],true));
 $$('[data-practice]').forEach(b=>b.onclick=()=>{let z=issues[+b.dataset.practice];if(z.end-z.start>30||z.end-z.start<.18)return notify('请在分析台拖选 0.2–30 秒的有声片段。');select(z,false);go('lab');$('setA').click()});
}
function reportIntro(){
 return '<h2>全曲优先点评</h2><p>'+esc(guidance.summary)+'</p>'+wholeCheck.checks.map(c=>'<p><b>'+esc(c.label)+'　'+checkLabel(c)+'</b>　'+esc(c.reason)+'</p>').join('')+guidance.issues.map((z,i)=>'<article style="border:1px solid #d6e3fd;border-radius:12px;padding:0 20px;margin:12px 0;break-inside:avoid"><h3>'+(i+1)+'　'+time(z.start,2)+' – '+time(z.end,2)+'　'+esc(z.title)+'</h3>'+pointLine(z)+'<p><b>依据　</b>'+esc(z.evidence)+'</p><p><b>可能原因　</b>'+esc(z.cause)+'</p><p><b>怎么改　</b>'+esc(z.advice)+'</p><p><b>如何验证　</b>'+esc(z.check)+'</p></article>').join('')+'<h2>本次练习</h2>'+guidance.drills.map(d=>'<p><b>'+esc(d.title)+'</b>　'+esc(d.text)+'</p>').join('')
}
function showTrainer(){
 modal('训练我的模型','<p>只用你手动确认过的正例和反例。自动候选不会当作训练答案。训练在本机运行，不上传音频。</p>'+
 '<div class="boxnote">同一技巧至少标注两段存在、两段明确不存在的样本。每段至少 0.35 秒，建议 0.8–3 秒。将清唱和带伴奏的样本分开训练。单人模型只供个人比较。</div>'+
 '<label><input type="checkbox" id="fromHere" '+(marks.length?'checked':'disabled')+'> 加入当前录音的 '+marks.length+' 条手工标注</label><label>当前歌手代号 <input id="localSinger" maxlength="60" placeholder="例如 singer01"></label>'+
 '<label>选择以前导出的样本 JSON（可多选）<input type="file" class="wide" id="packs" multiple accept=".json"></label>'+
 '<div class="wrapflex">'+button('doTrain','开始训练','primary')+button('modelBack','管理模型和范例')+button('modelDownload','保存模型')+'</div><div class="boxnote" id="outTrain" style="white-space:pre-wrap"></div>');
 $('modelDownload').disabled=!model;put('outTrain',modelReport||(model?'已载入模型。':'目前未启用监督模型。'));
 on('modelBack',()=>$('model').click());on('modelDownload',saveModel);
 on('doTrain',async()=>{
  const buttonEl=$('doTrain'),output=$('outTrain');buttonEl.disabled=true;output.textContent='正在检查样本与验证条件…';
  try{
   const packs=[],fs=[...$('packs').files],include=$('fromHere').checked,who=$('localSinger').value.trim();
   if(fs.reduce((a,f)=>a+f.size,0)>160*1024*1024)throw Error('样本总量大于 160 MB，可使用源码包中的 Python 训练器。');
   if(include){if(!who)throw Error('请填写当前歌手代号。');packs.push({format:'voicelab.examples.v1',singer:who,mode,frames:F,examples:marks.filter(z=>!z.id.startsWith('review.')&&z.end-z.start>=.35)})}
   for(const file of fs)packs.push(JSON.parse(await file.text()));
   if(!packs.length)throw Error('请添加手工标注或选择样本 JSON。');
   await new Promise(ok=>setTimeout(ok,15));
   if(!buttonEl.isConnected||!$('dialog').open)return;
   const trained=trainLocal(packs);validateTrainedModel(trained.model);model=trained.model;modelReport=trained.report;
   processTake();render();if(!$('review').hidden)reviewPanel();
   output.textContent='模型已启用。请保存模型供下次使用。'+(model.mode!==mode?' 本次录音模式与模型不匹配。':'')+'\n'+modelReport;$('modelDownload').disabled=false;
  }catch(e){output.textContent='未完成训练。'+e.message}finally{buttonEl.disabled=false}
 })
}
function saveModel(){if(model)download('声迹_个人模型.json',JSON.stringify(model));else modalError('当前未载入模型。')}
function statusText(){
 if(!backend)return '基础版 · 本地处理';
 if(backend.loading||backend.busy)return (backend.stage||'正在准备')+(Number.isFinite(backend.progress)?'　'+Math.round(backend.progress*100)+'%':'');
 return ['增强版',backend.ffmpeg?'音轨解码':'解码未启用',backend.separate?'人声分离':'',backend.lyrics?'歌词识别':''].filter(Boolean).join(' · ');
}
function statusModal(){
 modal('本机组件','<div id="componentInfo" class="boxnote"></div><p>在 Windows 启动器里勾选增强组件，点击「下载并开启增强」。设置完成后请使用新打开的本机页面。需要更换组件时，可先停止服务再重新选择。</p><p>在导入窗口中，可以单独决定本次是否分离人声、转写歌词。模型加载期间仍可选择基础分析。分析台的「人声增强」仅改变回听。</p>'+button('componentRetry','刷新状态'));
 on('componentRetry',()=>pollStatus(true));renderStatus();
}
function renderStatus(){
 put('engineState',statusText());
 if($('componentInfo'))$('componentInfo').innerHTML=esc(statusText())+(backend?.notes||[]).map(t=>'<p>'+esc(t)+'</p>').join('');
 if($('sep')&&backend){
  for(let [id,k] of [['sep','separate'],['asr','lyrics']]){
   if($(id).disabled&&backend[k])$(id).checked=id==='asr'||$('kind')?.value==='mix';
   $(id).disabled=!backend[k];put(id+'Text',backend[k]?'可用':backend.loading?'加载中':'未启用');
   if(!backend[k])$(id).checked=false;
  }
 }
 if(preparing&&backend?.busy&&backend.stage)busy(backend.stage,backend.progress);
 if($('liveLoad'))put('liveLoad',backend?(backend.loading||backend.busy?statusText():backend.notes?.slice(-1)[0]||'本机解码已就绪'):'当前使用浏览器解码');
}
async function pollStatus(force=false){
 clearTimeout(localTimer);
 if(!localEndpoint){renderStatus();return}
 try{
  const response=await fetch('/api/status',{cache:'no-store'});if(!response.ok)throw Error('offline');
  const state=await response.json();if(typeof state.ffmpeg!=='boolean')throw Error('invalid');backend=state;
 }catch{backend=null}
 renderStatus();
 if(backend||preparing||force)localTimer=setTimeout(pollStatus,(preparing||backend?.loading||backend?.busy)?850:8000)
}
function prepStatus(){preparing=true;pollStatus(true)}
function resetPrep(){preparing=false}

// A portable session contains only user-selected data and 16 kHz mono PCM.
function saveSession(){
 if(!samples)return;
 const metadata={format:'VoiceTrace.Project.2',name:file,entryNote,mode,beat,words,score,marks,offset,selection,refFormat,demo:isDemo};
 const head=new TextEncoder().encode(JSON.stringify(metadata));
 const size=new DataView(new ArrayBuffer(4));size.setUint32(0,head.length,true);
 download('声迹_练习工程.vtrace',new Blob(['VTR2',size.buffer,head,wav(samples)],{type:'application/octet-stream'}));
}
async function restoreSession(f){
 try{
  if(f.size>32000000)throw Error('工程文件超过容量限制。');
  const buf=await f.arrayBuffer(),v=new DataView(buf),n=v.getUint32(4,true),a=8+n;
  if(v.getUint32(0)!==0x56545232||n>10000000||a+44>f.size||v.getUint32(a)!==0x52494646||v.getUint32(a+8)!==0x57415645||v.getUint32(a+24,true)!==16000||v.getUint16(a+22,true)!==1||v.getUint16(a+34,true)!==16)throw Error('工程标头错误。');
  const data=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,8,n)));
  const len=(f.size-a-44)/2,seconds=len/16000;
  const range=(b,l,h)=>Number.isFinite(b)&&b>=l&&b<=h;
  if(!Number.isInteger(len)||!range(seconds,.25,600.02)||data.format!=='VoiceTrace.Project.2'||!['dry','mix'].includes(data.mode)||!range(data.offset,-1e4,1e4))throw Error('工程格式不匹配。');
  const list=(arr,check)=>Array.isArray(arr)&&arr.length<=6000&&arr.every(z=>z&&range(z.start,0,10000)&&range(z.end,z.start,10000)&&z.end>z.start&&check(z));
  const label=z=>typeof z.text==='string'&&z.text.length<1024;
  if(!list(data.words,z=>label(z)&&z.end<=seconds+.1)||!list(data.score,z=>Number.isFinite(z.midi)&&z.midi>=0&&z.midi<=127&&(!z.text||label(z)))||!list(data.marks,z=>Object.hasOwn(titles,z.id)&&z.end<=seconds+.1))throw Error('参考谱、标注或字界损坏。');
  if(data.beat?.bpm!=null&&(!range(data.beat.bpm,20,350)||!range(data.beat.offset,-601,601)))throw Error('节奏设置错误。');
  let x=new Float32Array(len);for(let i=0;i<len;i++)x[i]=v.getInt16(a+44+2*i,true)/32768;
  const {beat,words,score,marks,offset,selection:s,refFormat}=data;
  await loadTake(x,String(data.name).slice(0,200),data.mode,{entryNote:data.entryNote,words,score,marks,offset,refFormat,beat:beat?.manual?beat:null,demo:!!data.demo,after:()=>{
   if(Array.isArray(s)&&range(s[0],0,seconds)&&range(s[1],s[0]+.01,seconds))select({start:s[0],end:s[1]},false);
   notify('已打开工程，使用当前模型重新分析。');
  }});
 }catch(err){notify('无法打开此工程。'+err.message)}
}
function newSlots(){
 on('engineState',statusModal);on('deskTrain',showTrainer);on('openProject',()=>$('projectPick').click());on('saveProject',saveSession);
 $('projectPick').onchange=e=>{let f=e.target.files[0];e.target.value='';if(f)restoreSession(f)};
 pollStatus();
}
