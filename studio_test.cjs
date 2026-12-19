/* Test the compiled HTML logic with in-memory controls, worker and downloads.
   No browser, OS audio driver or external network is required. */
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const [workerScript,uiScript]=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const requests=[];
let downloads=[],blobs=new Map(),sequence=0;
let context=new Proxy({measureText:s=>({width:s.length*8}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(t,k)=>t[k]??(()=>{})});
let registry={};
function registerElements(html){
 for(const match of html.matchAll(/\bid="([a-zA-Z0-9_-]+)"/g))registry[match[1]]=make(match[1]);
}
function make(id){
 let node={id,setPointerCapture(){},style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},isConnected:true,scrollIntoView(){},clientWidth:800,clientHeight:240,
  getContext:()=>context,value:id==='speed'?'1':'',files:[],textContent:'',hidden:false,paused:true,currentTime:0,
  click(){if(this.download)downloads.push([this.download,blobs.get(this.href)]);if(this.onclick)return this.onclick({target:this})},
  pause(){this.paused=true},async play(){this.paused=false},showModal(){this.open=true},close(){this.open=false},removeAttribute(){},append(){},
  set innerHTML(s){this.raw=s;registerElements(s)},
  insertAdjacentHTML(position,markup){
   assert.equal(position,'beforeend','Only appending child markup is supported');
   this.raw=this.innerHTML+markup;
   // Register only the new markup. Re-parsing the host would discard existing handlers.
   registerElements(markup);
  },
  get innerHTML(){return this.raw||''}};
 return node;
}
{
 const host=make('testHost');
 host.innerHTML='<button id="originalButton"></button>';
 const original=registry.originalButton;
 original.onclick=()=>42;
 host.insertAdjacentHTML('beforeend','<button id="addedButton"></button>');
 assert.equal(host.innerHTML,'<button id="originalButton"></button><button id="addedButton"></button>');
 assert.equal(registry.originalButton,original);
 assert.equal(registry.originalButton.click(),42);
 registry.addedButton.onclick=()=>43;
 assert.equal(registry.addedButton.click(),43);
 delete registry.originalButton;
 delete registry.addedButton;
}
registerElements(html.slice(0,html.indexOf('<script')));
registry.worker=make('worker');registry.worker.textContent=workerScript;
const document={getElementById:id=>registry[id]||null,querySelectorAll:()=>[],querySelector:()=>make('progress'),createElement:make};
const workerFunction=vm.runInThisContext('(function(self,postMessage){'+workerScript+'\n})');
const sandbox={console,crypto:require("node:crypto").webcrypto,TextEncoder,TextDecoder,Blob,Uint8Array,Uint8ClampedArray,Float32Array,atob,document,window:{},location:{protocol:'file:',hostname:''},devicePixelRatio:1,clearTimeout,
 setTimeout:(fn,n)=>n<50?setTimeout(fn,n):0,localStorage:{getItem:()=>null,setItem(){}},URL:{createObjectURL(blob){let id=++sequence;blobs.set(id,blob);return id},revokeObjectURL(){}},
 Worker:class{terminate(){} postMessage(data){if(data.recheck)requests.push([data.first,data.x.length]);let self={};workerFunction(self,data=>this.onmessage({data:structuredClone(data)}));self.onmessage({data:structuredClone(data)})}}};
const run=s=>vm.runInContext(s,ctx);
const ctx=vm.createContext(sandbox);
(async()=>{
 await run(uiScript);
 const check=()=>{if(registry.notice.textContent.startsWith('处理失败'))throw Error(registry.notice.textContent)};
 check();assert(run('F.length')>1500);assert(run('words.length')>10);
 for(let page of ['review','dict','history','lab','desk'])run('go("'+page+'")');
 for(let t of ['highs','words','flags','score','marks','events'])run('tab="'+t+'";render()');
 for(let t of ['spec','db','pitch'])run('view="'+t+'";draw()');
 run('showTrainer()');await registry.doTrain.click();assert.match(registry.outTrain.textContent,/未完成训练/);
 run('close();statusModal();close();saveSession()');
 let [name,project]=downloads.pop();assert.match(name,/vtrace/);assert(project.size>500000);
 sandbox.session=project;
 await run('restoreSession(session)');check();assert(run('F.length')>1500);assert.match(registry.toast.textContent,/打开工程/);
 run('reviewPanel()');assert(!registry.review.innerHTML.includes('undefined'));
 registry.export.click();registry.report.click();assert.match(await downloads.pop()[1].text(),/优先点评/);
 registry.json.click();assert(JSON.parse(await downloads.pop()[1].text()).coaching.summary);
 run('close(); backend={ffmpeg:true,lyrics:false,separate:true,loading:true,stage:"下载中",progress:.42};chooseFile({name:"片段.mp4"})');
 assert(registry.asr.disabled);assert(!registry.sep.disabled);assert.match(registry.engineState.textContent,/42%/);
 run('backend.lyrics=true;backend.loading=false;renderStatus()');assert(!registry.asr.disabled);
 run('close();backend=null');
 if(!process.argv[2]){
 // Manual duet. Simulate only the device/decode boundary. Use real file bytes,
 // SHA-256, UI state transitions and scheduled audio slices from the built page.
 {
   run('go("lab")');
   const duet=sandbox.window.VoiceDuet, snap=()=>duet.snapshot();
   assert(duet&&registry.duetTools);
   const before=run('JSON.stringify([score,offset,against,historyList,manualPair,reviewPair])');
   const channels=[],players=[];
   sandbox.device={
     resume:async()=>{},createBuffer(n,length,rate){
       assert.equal(n,1);assert.equal(rate,16000);
       return {copyToChannel(x){assert.equal(length,x.length);this.pcm=x.slice()}};
     },
     createBufferSource(){const p={connect(){},start(){players.push(p);channels.push(p.buffer.pcm)},stop(){this.stopped=true}};return p}
   };
   sandbox.oldDecode=run('decode');
   run('actx=device;decode=async ab=>Float32Array.from(new Int16Array(ab,44),v=>v/32768)');
   const tone=(intro,f)=>Float32Array.from({length:64000},(_,i)=>i<16000*intro?0:.3*Math.cos(2*Math.PI*f*i/16000));
   const a=sandbox.duetPCM=tone(.75,330),b=tone(.25,440);
   const wav=run('wav(duetPCM)'),hash=require('node:crypto').createHash('sha256')
     .update(Buffer.from(await wav.arrayBuffer())).digest('hex');
   const row={workId:1,recordingId:1,title:'<b>合成曲</b>',version:'版本甲',permission:'authorized',
      source:'manual',featureVersion:'melody-1',duration:4,step:.01,f0:Array(400).fill(0),beat:null,
      sha256:hash,sections:[[.75,1.25],[2,3]],onsets:[.75,2]};
   const catalog=(...rows)=>new Blob([JSON.stringify({format:'VoiceTrace.Library.1',recordings:rows})]);
   const render=[];
   const unsubscribe=duet.registerTool((el,s)=>{assert(el);render.push(s.revision)});
   duet.useTake(b);
   await duet.play('take');assert.equal(channels.at(-1).length,64000);
   await duet.loadCatalog(catalog(row,{...row,version:'版本乙',recordingId:2,sha256:'0'.repeat(64)},
     {...row,workId:2,recordingId:3,title:'另一首',sha256:'1'.repeat(64)}));
   assert.equal(duet.catalog().length,3);assert.equal(snap().reference,null);
   assert.doesNotMatch(registry.duetSong.innerHTML,/<b>/);
   registry.duetSearch.value='版本乙';registry.duetSearch.oninput();
   assert.match(registry.duetSong.innerHTML,/版本乙/);assert.doesNotMatch(registry.duetSong.innerHTML,/版本甲/);
   registry.duetSearch.value='';registry.duetSearch.oninput();
   await assert.rejects(duet.loadCatalog(catalog({...row,permission:''})));
   await assert.rejects(duet.loadCatalog(catalog(row,row)));
   await assert.rejects(duet.loadCatalog(catalog({...row,sections:[[3,5]]})));
   await duet.loadCatalog(catalog(row,{...row,recordingId:2,sha256:'0'.repeat(64)}));
   duet.select(1);
   await assert.rejects(duet.attach(run('wav(new Float32Array(64000))')));
   assert(!snap().attached);await duet.attach(wav);
   assert(snap().attached);assert(!snap().matched);await assert.rejects(duet.play('ab'));
   assert.throws(()=>duet.anchor({refStart:2,takeStart:3,duration:1.1}));
   for(const [refStart,takeStart,duration] of [[.75,.25,.5],[2,1.5,1]]){
     duet.anchor({refStart,takeStart,duration,shift:-2});
     assert(snap().matched);assert.equal(snap().shift,-2);
     const count=render.length;
     await duet.play('ab',true);
     assert.equal(channels.at(-1).length,duration*16000);
     assert(Math.abs(channels.at(-1)[0]-a[refStart*16000])<.0001);
     players.at(-1).onended();assert.deepEqual(channels.at(-1),b.slice(takeStart*16000,(takeStart+duration)*16000));
     players.at(-1).onended();assert(Math.abs(channels.at(-1)[0]-a[refStart*16000])<.0001);
     assert.equal(render.length,count);
     const stale=players.at(-1).onended,n=players.length;
     duet.stop();stale();assert.equal(players.length,n);
   }
   registry.duetTakeStart.value='';registry.duetTakeStart.oninput();
   assert(!snap().matched);assert(registry.duetAB.disabled);
   duet.anchor({refStart:2,takeStart:1.5,duration:1});
   await duet.play('ab',true);duet.useTake(tone(.5,220));
   assert(!snap().matched&&players.at(-1).stopped&&snap().attached);
   duet.anchor({refStart:2,takeStart:1.75,duration:1});
   run('saveSession()');
   assert(!(await downloads.pop()[1].text()).includes(hash));
   duet.detach();assert(!snap().attached&&!snap().matched&&snap().take);
   await duet.play('take');duet.stop();
   let release;
   const late=duet.attach({size:wav.size,arrayBuffer:()=>new Promise(ok=>release=ok)});
   duet.select(2);release(await wav.arrayBuffer());await late;
   assert(!snap().attached&&!snap().matched&&snap().reference.recordingId===2);
   await assert.rejects(duet.attach(wav));duet.cancel();
   assert(snap().takeStart+snap().duration<=snap().take.length/16000,'cancel preserves playable B');
   assert(!snap().reference&&snap().take);
   await duet.play('take',true);run('go("desk")');assert(players.at(-1).stopped);
   assert(render.length>8);unsubscribe();
   assert.equal(run('JSON.stringify([score,offset,against,historyList,manualPair,reviewPair])'),before);
   run('decode=oldDecode;actx=null');
   console.log('PASS private manual duet, SHA-256, separate starts, A/B loop, retake, stale song switch and detach.');
 }
 // Selection re-extraction in the compiled app. No manually injected diagnoses.
 await run("demoReviewTrack()");check();
 assert.equal(run('words.length'),3);
 for(const [index,kind] of [[0,'breath'],[1,'pressed'],[2,'none']]){
   run('select(words['+index+'],false)');
   const s=run('checkedSegment()');assert(s);
   const flags=s.checks.filter(c=>c.state==='flag');
   if(kind==='none')assert(!flags.length);else assert(flags.some(c=>c.kind===kind));
   assert.equal(s.metrics.sampleCount,57600);
   assert.match(registry.details.innerHTML,/选区点评/);assert.match(registry.scopeStatus.textContent,/已重算/);
   assert.match(registry.details.innerHTML,/气息稳定性/);assert.match(registry.details.innerHTML,/挤卡感/);
   const markup=registry.details.innerHTML;
   assert(markup.indexOf('class="mixresult"')>=0 && markup.indexOf('class="mixresult"')<markup.indexOf('class="vocalPanel"'),'主段结论应在选区点评之前');
   assert(!/<details\b[^>]*\bopen\b/.test(markup),'初始不展开依据');
   assert(!markup.includes('✓'),'没有报警或出现混声都不是达标依据');
   if(kind!=='none')assert.match(markup,/优先复听[\s\S]*data-listenissue="0"/);
   assert(!/undefined|NaN/.test(registry.details.innerHTML));
   if(kind!=='none')assert.match(registry.details.innerHTML,/下一遍怎么改/);
 }
 // A second high or the strength field can contain the same words as the verdict.
 // Assert the lead itself, using a different result, strength and alternate.
 {
  const range=run('checkedSegment()'),prior=range.highs,seed=prior[0];
  const main={...seed,start:8.4,end:10.5,hz:440,mix:{...seed.mix,reg:'reg.mix',dyn:null,result:'混声倾向 · 强弱待定',strength:'强弱待定',color:'暂不细分'}};
  const alt={...seed,start:10.6,end:11.2,hz:490,mix:{...seed.mix,reg:'reg.head_mix',dyn:'dynamics.strong_mix',result:'强混倾向',strength:'强混倾向',color:'偏头色彩'}};
  range.highs=[alt,main];run('detail()');
  const html=registry.details.innerHTML,lead=html.split('class="mixaxes"')[0];
  assert.match(lead,/class="mixresult">混声倾向 · 强弱待定</);
  assert.match(lead,/00:08\.40 – 00:10\.50/);assert.match(lead,/id="hearHigh"/);
  assert(!lead.includes('强混倾向'));assert.match(html,/data-hi="0"/);
  assert.match(html,/仅指当前段/);assert(html.indexOf('data-hi="1"')<html.indexOf('data-hi="0"'));
  const jobs=requests.length;
  let enhanced=true;
  registry.isolate.classList.contains=k=>k==='active'&&enhanced;
  registry.isolate.classList.remove=k=>{if(k==='active')enhanced=false};
  run('audio.src="enhanced"');
  registry.hearPart0.click();assert(!enhanced);assert(run('audio.src===original'));assert.equal(run('audio.currentTime'),alt.start);assert.equal(run('stopAt'),alt.end);
  assert.equal(requests.length,jobs);assert.equal(run('checkedSegment()').highs[0],alt);run('audio.pause()');
  registry.hearHigh.click();assert.equal(run('audio.currentTime'),main.start);assert.equal(run('stopAt'),main.end);run('audio.pause()');
  range.highs=[alt];run('detail()');
  assert.match(registry.details.innerHTML,/class="mixresult">强混倾向<[\s\S]*混声强弱[\s\S]*强混倾向[\s\S]*音色线索[\s\S]*偏头色彩/);
  const priorEvents=range.events;
  range.events=[{id:'pitch.vibrato',start:8.4,end:9.8,evidence:'合成颤音依据',score:.9}];
  range.highs=[];run('detail()');
  assert.match(registry.details.innerHTML,/暂无可评估的持续高音/);
  assert(!registry.details.innerHTML.includes('未采用混声'));
  assert(!registry.details.innerHTML.includes('id="hearHigh"'));
  assert.match(registry.details.innerHTML,/<details><summary>查看技巧判断依据<\/summary><p>合成颤音依据/);
  const replay=registry.hearRange;
  replay.click();assert.equal(run('stopAt'),range.end);run('audio.pause()');
  assert.equal(registry.hearRange,replay,'回听时保留焦点和展开状态');
  const preview=run("replayPanel({start:4.94,end:5.05},'仅回听')");
  assert.match(preview,/neutral[\s\S]*仅回听[\s\S]*00:04\.94 – 00:05\.05[\s\S]*回听选区/);
  range.highs=prior;range.events=priorEvents;run('detail()');
 }
 run('select(words[1],false)');
 // Replay inside the phrase must not select a new PCM buffer.
 const originalPhrase=run('checkedSegment()'),jobs=requests.length;
 const changes=Array.from(originalPhrase.guidance.issues,(v,i)=>({v,i})).filter(({v})=>v.kind==='transition');
 assert.equal(changes.length,2);
 for(const {v,i} of changes){
   const markup=registry.details.innerHTML;
   assert.match(markup,/听这一处/);assert.match(markup,/带前后句重算/);assert.doesNotMatch(markup,/只分析这里/);
   registry['hearIssue'+i].click();
   assert.equal(run('audio.currentTime'),v.focus.start);assert.equal(run('stopAt'),v.focus.end);run('audio.pause()');
   assert(run('checkedSegment()')===originalPhrase);assert.equal(registry.details.innerHTML,markup);
   registry['contextIssue'+i].click();assert.match(registry['previewIssue'+i].innerHTML,/确认重算/);
   registry['cancelIssue'+i].click();assert.equal(registry['previewIssue'+i].innerHTML,'');
   assert.equal(requests.length,jobs);
 }
 const which=changes[0].i;
 registry['contextIssue'+which].click();registry['confirmIssue'+which].click();
 assert.equal(requests.length,jobs+1);assert(run('checkedSegment().start<4.2&&checkedSegment().end>7.8'));
 const query=document.querySelectorAll;
 let highlighted=false;
 document.querySelectorAll=q=>q==='#rows [data-row]'?[{dataset:{row:'1'},classList:{toggle:(k,v)=>{if(k==='chosen')highlighted=v}}}]:query(q);
 registry.returnScope.click();assert.equal(requests.length,jobs+1);
 assert.equal(run('checkedSegment()'),originalPhrase,'return reuses the original analysis');
 document.querySelectorAll=query;
 assert(highlighted);assert.match(registry.details.innerHTML,/更新字界/);
 assert.equal(run('checkedSegment().start'),4.2);assert.equal(run('checkedSegment().end'),7.8);
 assert.equal(run('checkedSegment().guidance.issues[0].evidence'),originalPhrase.guidance.issues[0].evidence);
 registry.sectionReport.click();
 let text=await downloads.pop()[1].text();assert.match(text,/挤卡感/);assert.match(text,/声迹/);
 registry.export.click();
 registry.exportLocalCSV.click();const localCSV=await downloads.pop()[1].text();assert.match(localCSV,/同音突然加重/);
 registry.json.click();let d=JSON.parse(await downloads.pop()[1].text());
 assert.equal(d.selectionAnalysis.start,4.2);assert.equal(d.selectionAnalysis.end,7.8);
 assert(d.selectionAnalysis.guidance.issues[0].points[0]>4.2);
 const headline='选区 · 00:04.20 – 00:07.80 · 清唱 · 无参考谱 · 需要复听';
 assert(text.includes(headline)&&localCSV.includes(headline)&&registry.details.innerHTML.includes(headline));
 assert.equal(d.selectionAnalysis.review.status,'需要复听');assert.equal(d.review.scope,'全曲');
 assert.equal(d.selectionAnalysis.review.issueCount,d.selectionAnalysis.guidance.issues.length);
 assert(!d.reference.length);
 registry.hcsv.click();assert.equal((await downloads.pop()[1].text()).split('\r\n').length-1,d.highNotes.length);
 registry.report.click();const wholeReport=await downloads.pop()[1].text();
 assert.match(wholeReport,/全曲优先点评/);assert.doesNotMatch(wholeReport,/选区复算|选区高音与混声/);
 run('close();reviewPanel()');assert.match(registry.review.innerHTML,/选区/);
 registry.scopeGlobal.click();assert.match(registry.review.innerHTML,/气息稳定性/);registry.scopeLocal.click();
 {
  const scope=run('checkedSegment()'),n=requests.length;
  assert.equal(+registry.reviewCount.textContent,scope.guidance.issues.length);
  run('tab="flags";rows()');
  assert(registry.rows.innerHTML.includes(headline)&&registry.review.innerHTML.includes(headline));
  assert.equal(run('displayed.length'),scope.guidance.issues.length);
  registry.focus0.click();assert.equal(run('stopAt'),scope.guidance.issues[0].end);run('audio.pause()');
  registry.rows.onclick({target:{closest:()=>({dataset:{row:'0'}})}});
  assert.equal(run('audio.currentTime'),scope.guidance.issues[0].start);run('audio.pause()');
  registry.reviewCompare.click();assert.equal(run('reviewPair[0].x.length'),57600);
  assert(!run('reviewPair[1]'));
  const record=run('record'),decode=run('decode');
  sandbox.record=done=>{sandbox.done=done};sandbox.decode=async()=>run('samples.slice(67200,124800)');
  try{
   registry.reviewRecord.click();await sandbox.done(new Blob([]));
   assert.equal(run('reviewPair[1].x.length'),57600);assert.match(registry.abbox.innerHTML,/B 相对 A/);
  }finally{sandbox.record=record;sandbox.decode=decode}
  assert.equal(requests.length,n);assert(run('checkedSegment()')===scope);
  run('go("desk");tab="words";rows()');
 }
 const count=run('segSeq'),scans=requests.length;
 registry.rescan.click();assert(run('segSeq')>count);assert.equal(requests.length,scans+1);
 assert.deepEqual(requests.at(-1),[67200,57600]);assert.notEqual(run('checkedSegment()'),originalPhrase);
 const clickRow=i=>registry.rows.onclick({target:{closest:()=>({dataset:{row:String(i)}})}});
 const pointer=(event,t)=>registry.plot['onpointer'+event]({offsetX:run('xp('+t+')'),offsetY:60,pointerId:1});
 const drag=(a,b)=>{pointer('down',a);pointer('move',b);pointer('up',b)};
 const chosen=run('checkedSegment()'),before=requests.length;
 drag(2,2);
 assert.equal(run('audio.currentTime'),2);
 assert(run('checkedSegment()')===chosen,'单击甲只移动游标，保留乙');
 assert.equal(registry.sa.value,4.2);assert.equal(registry.sb.value,7.8);
 pointer('down',2);pointer('move',3);pointer('up',2);
 pointer('down',2);pointer('move',4);pointer('cancel',3);
 assert(run('checkedSegment()')===chosen);assert.equal(requests.length,before);
 const input=(a,b)=>{registry.sa.value=String(a);registry.sb.value=String(b);registry.sa.oninput();registry.sb.onkeydown({key:'Enter',preventDefault(){}})};
 const shortAt=(a,b,n)=>{
   const s=run('checkedSegment()');assert.equal(requests.length,n,'短选区不发诊断请求');
   assert(s.eligibility.listenOnly);assert.equal(s.metrics.sampleCount,Math.round(b*16000)-Math.round(a*16000));
   assert.equal(s.start,a);assert.equal(s.end,b);
   assert(!s.checks.length&&!s.highs.length&&!s.events.length&&!s.guidance.issues.length&&!s.guidance.drills.length);
   assert.match(registry.details.innerHTML,/仅回听/);assert.doesNotMatch(registry.details.innerHTML,/证据不足|怎么练|选区点评|同音突然加重|正在重算|NaN|undefined/);
   assert.match(registry.scopeStatus.textContent,/仅回听/);
 };
 input(4.33,4.46);shortAt(4.33,4.46,before);
 assert.match(registry.details.innerHTML,/0\.13 秒/);assert.match(registry.details.innerHTML,/选整句/);
 registry.hearRange.click();assert.equal(run('audio.currentTime'),4.33);assert.equal(run('stopAt'),4.46);run('audio.pause()');
 registry.expandPhrase.click();shortAt(4.33,4.46,before);
 assert.match(registry.phrasePreview.innerHTML,/确认扩选/);
 registry.confirmPhrase.click();assert.equal(requests.length,before+1);
 const expanded=run('checkedSegment()');assert(expanded.start<=4.33&&expanded.end>=4.46&&!expanded.eligibility.listenOnly);
 drag(5.05,4.94);shortAt(4.94,5.05,before+1);
 registry.expandPhrase.click();const stale=registry.confirmPhrase;
 drag(7.8,4.2);stale.click();assert.equal(requests.length,before+1);
 assert.equal(run('checkedSegment()'),chosen);
 assert.equal(run('checkedSegment().start'),4.2);assert.equal(run('checkedSegment().end'),7.8);
 run('tab="words";rows()');clickRow(0);run('audio.pause()');assert.equal(requests.length,before+2);
 run('tab="highs";rows()');assert(run('displayed.length')>0);clickRow(0);run('audio.pause()');assert.equal(requests.length,before+3);
 input(4.331,4.46);shortAt(4.331,4.46,before+3);
 const p=run('F[434]'),neighbor=run('F[435]'),saved=[p.f,neighbor.f];
 p.f=440;neighbor.f=220;pointer('move',4.34);
 assert.match(registry.hover.textContent,/440 Hz/);[p.f,neighbor.f]=saved;
 input(4.33,4.46);shortAt(4.33,4.46,before+3);
 run('reviewPanel()');assert.match(registry.review.innerHTML,/仅供回听/);assert.doesNotMatch(registry.review.innerHTML,/证据不足|选区重算中/);
 registry.export.click();registry.exportLocalCSV.click();
 const shortCSV=await downloads.pop()[1].text();assert.match(shortCSV,/"4\.33","4\.46".*仅回听/);
 assert.equal(shortCSV.split('\r\n').length,2);
 registry.exportSection.click();assert.match(await downloads.pop()[1].text(),/选区仅回听/);
 registry.json.click();const only=JSON.parse(await downloads.pop()[1].text()).selectionAnalysis.review;
 assert.equal(only.status,'仅回听');assert.equal(only.issueCount,0);
 run('close();lab()');assert.doesNotMatch(registry.todo.innerHTML,/class="coach"/);
 assert(registry.reviewCount.hidden);
 registry.sa.value='8';registry.sb.value='0';registry.rescan.click();assert.match(registry.scopeStatus.textContent,/时间无效/);
 // A draft range must never authorize actions on the previous result.
 run('select(words[1],false)');
 const originalB=run('checkedSegment()'),priorCount=requests.length;
 const invalid=(a,b)=>{
   input(a,b);assert.match(registry.scopeStatus.textContent,/时间无效/);
   assert(registry.export.disabled&&registry.playSel.disabled&&registry.contextPlay.disabled);
   assert.equal(run('checkedSegment()'),null);assert.doesNotMatch(registry.details.innerHTML,/同音突然加重|选区已重算/);
   assert.match(registry.details.innerHTML,/恢复上次范围/);
 };
 for(const [a,b] of [[0,0],['',2],[1,''],[7.8,4.2],[-.1,.2],[1,12.001],[4,4.00002]]){
   invalid(a,b);drag(4,4);run('render()');
   assert.match(registry.scopeStatus.textContent,/时间无效/);assert.equal(registry.sa.value,String(a));
   assert.equal(registry.sb.value,String(b));assert(registry.export.disabled);
   registry.restoreScope.click();assert(run('checkedSegment()')===originalB);assert.equal(registry.sa.value,4.2);
   assert.equal(registry.sb.value,7.8);assert(!registry.export.disabled);
 }
 assert.equal(requests.length,priorCount);
 registry.sa.value='3';registry.sa.oninput();assert(registry.export.disabled);assert(run('editDirty'));
 registry.sa.onkeydown({key:'Escape',preventDefault(){}});assert.equal(registry.sa.value,4.2);
 assert(run('checkedSegment()')===originalB);
 input(4.2,5.1999375);assert(run('checkedSegment().eligibility.listenOnly'));
 assert.equal(+registry.sb.value,5.1999375);assert.equal(requests.length,priorCount);
 input(4.2,5.2);assert.equal(requests.length,priorCount+1);
 run('select(words[1],false)');
 // Start with a fresh analysis. Repeated clicks and alternating two completed
 // phrases each need just one request per distinct range, even after rounding.
 run('processTake()');
 const cold=requests.length;
 run('for(let i=0;i<20;i++)select(words[1],false)');
 assert.equal(requests.length,cold+1);
 const cachedB=run('checkedSegment()');
 run('for(let i=0;i<20;i++)select(words[i%2],false)');
 assert.equal(requests.length,cold+2);assert.equal(run('checkedSegment()'),cachedB);
 run('select({start:4.20000001,end:7.8},false);select(words[2],false);select(words[1],false)');
 assert.equal(requests.length,cold+3);assert.equal(run('checkedSegment()'),cachedB);
 run('select(words[0],false);select(words[1],false)');
 assert.equal(requests.length,cold+4,'the least recently used result was evicted');
 assert.equal(run('checkedSegment()'),cachedB);
 run('select({start:4.2,end:7.8000625},false);select(words[1],false)');
 assert.equal(requests.length,cold+5);assert.deepEqual(requests.at(-1),[67200,57601]);
 // An already terminated worker's late answer must not replace a new selection.
 const prevWorker=sandbox.Worker, delayed=[];
 sandbox.Worker=class extends prevWorker{
   terminate(){this.stopped=true}
   postMessage(data){if(data.recheck)delayed.push({w:this,data});else super.postMessage(data)}
 };
 const reply=({w,data})=>{let self={};workerFunction(self,r=>w.onmessage({data:r}));self.onmessage({data})};
 const okB=run('checkedSegment()');
 run('select(words[0],false)');assert(registry.export.disabled&&registry.playSel.disabled);
 invalid(0,0);
 const late=delayed.pop();reply(late);
 assert.equal(run('checkedSegment()'),null);assert(registry.export.disabled);
 assert.match(registry.scopeStatus.textContent,/时间无效/);
 registry.restoreScope.click();assert(run('checkedSegment()')===okB);
 assert.equal(run('audio.currentTime'),4.2);assert.equal(delayed.length,0);
 run('processTake();select(words[0],false);select(words[1],false);select(words[2],false)');
 assert.equal(delayed.length,3);assert.equal(delayed[0].data.x.length,57600);
 run('reviewPanel()');assert.doesNotMatch(registry.review.innerHTML,/气息稳定性|全曲优先点评/);
 assert(registry.reviewExport.disabled);
 assert.equal(delayed[1].data.first,67200);assert(!delayed[1].data.frames);
 reply(delayed[2]);assert.equal(run('checkedSegment().start'),8.2);
 const last=registry.details.innerHTML;assert.match(last,/丙/);
 reply(delayed[1]);reply(delayed[0]);assert.equal(run('checkedSegment().start'),8.2);assert.equal(registry.details.innerHTML,last);
 run('select(words[0],false)');registry.allsel.click();reply(delayed[3]);assert.equal(run('checkedSegment()'),null);
 run('select(words[0],false);select({start:4.33,end:4.46},false)');
 assert.equal(delayed.length,5);reply(delayed[4]);assert(run('checkedSegment().eligibility.listenOnly'));
 // Hold all segment replies. Coalesce only identical active requests.
 delayed.length=0;
 run('processTake();for(let i=0;i<20;i++)select(words[1],false)');
 assert.equal(delayed.length,1);assert(!delayed[0].w.stopped);
 run('for(let i=0;i<20;i++)select(words[i%2],false)');
 assert.equal(delayed.length,21);assert(delayed.slice(0,-1).every(t=>t.w.stopped));
 const active=delayed.at(-1);
 delayed[0].w.onmessage({data:{out:okB}});assert.equal(run('checkedSegment()'),null);
 active.w.onmessage({data:{error:'test error'}});
 run('select(words[1],false)');assert.equal(delayed.length,22,'failed results must retry');
 reply(delayed.at(-1));assert(run('checkedSegment()'));
 registry.rescan.click();assert.equal(delayed.length,23);assert.equal(run('checkedSegment()'),null);
 const forced=delayed.at(-1);
 assert.deepEqual(forced.data.x,run('samples.slice(67200,124800)'));
 // Switch recordings with an old job still pending at the very same endpoints.
 await run('loadTake(samples.map(x=>x*.75),"合成对照","dry",{demo:true,words,sel:words[1]})');check();
 assert(forced.w.stopped);assert.equal(delayed.length,24);
 assert.notDeepEqual(delayed.at(-1).data.x,forced.data.x);
 forced.w.onmessage({data:{out:okB}});assert.equal(run('checkedSegment()'),null);
 reply(delayed.at(-1));assert(run('checkedSegment()'));
 const change=script=>{
   const n=delayed.length;
   run(script+';select({start:4.2,end:7.8},false)');
   assert.equal(delayed.length,n+1,script);assert.equal(run('checkedSegment()'),null);
   return delayed.at(-1);
 };
 const shifted=change('words[1].start=4.25;refresh("words")');
 assert.equal(shifted.data.words[0].start,4.25);reply(shifted);
 const scored=change('score=[{start:4.3,end:7.7,midi:67}];refresh("score")');
 assert.equal(scored.data.score.length,1);reply(scored);
 const offsetJob=change('offset=.05;refresh("score")');
 assert.equal(offsetJob.data.offset,.05);reply(offsetJob);
 const raised=change('entryNote=69;processTake()');
 assert.equal(raised.data.entryNote,69);reply(raised);
 // Marker only, with inference stubbed. The delayed job must carry it.
 sandbox.savedPredict=run('predictTrained');
 const modeled=change('predictTrained=()=>[];model={marker:1};refresh()');
 assert.equal(modeled.data.model.marker,1);
 const detached=change('model=null;predictTrained=savedPredict;refresh()');
 assert(modeled.w.stopped);assert.equal(detached.data.model,null);
 modeled.w.onmessage({data:{out:okB}});assert.equal(run('checkedSegment()'),null);
 reply(detached);assert(run('checkedSegment()'));
 await run('loadTake(samples,"合成对照","mix",{demo:true,words,sel:{start:4.2,end:7.8}})');check();
 assert.equal(delayed.at(-1).data.mode,'mix');assert.equal(run('checkedSegment()'),null);
 reply(delayed.at(-1));assert.equal(run('checkedSegment().mode'),'mix');
 sandbox.Worker=prevWorker;
 // HTMLAudio clock simulation, including 1.5x outside the real menu.
 sandbox.requestAnimationFrame=()=>1;
 for(const speed of [.5,1,1.25,1.5]){
   registry.speed.value=String(speed);registry.speed.onchange();
   run('select({start:1,end:2},false);playPart();audio.currentTime=1.3');
   registry.play.click();assert(registry.audio.paused);
   registry.play.click();assert(!registry.audio.paused);assert.equal(run('stopAt'),2);
   assert.equal(registry.audio.currentTime,1.3);
   run('audio.currentTime=2.01;tick()');assert(registry.audio.paused);assert.equal(registry.audio.currentTime,2);
   registry.repeat.click();assert(run('repeat'));run('seek(1.5)');assert.equal(run('stopAt'),2);
   run('audio.currentTime=1.98;tick()');assert.equal(registry.audio.currentTime,1.98);
   for(let lap=0;lap<10;lap++){
     run('audio.currentTime=2.01;tick()');assert.equal(registry.audio.currentTime,1);assert.equal(run('stopAt'),2);
   }
   run('audio.currentTime=1.4;audio.pause()');
   registry.contextPlay.click();assert.equal(registry.audio.currentTime,0);assert.equal(run('stopAt'),3);assert(!run('repeat'));
   run('audio.currentTime=3.02;tick()');
   assert(registry.audio.paused);assert(run('repeat'));assert.equal(registry.audio.currentTime,1.4);assert.equal(run('stopAt'),2);
   registry.play.click();run('playWindow(1.6,1.8);audio.currentTime=1.81;tick()');
   assert(run('repeat&&!audio.paused'));assert.equal(registry.audio.currentTime,1.4);
   run('seek(2.1)');assert(!run('repeat'));assert.equal(run('stopAt'),null);assert.match(registry.toast.textContent,/退出循环/);
   run('audio.pause()');
 }
 registry.speed.value='1';registry.speed.onchange();
 const synth=require('./probes.cjs').note('steady',609);
 for(const n of [15999,16000,16001]){
   sandbox.pcm=synth.slice(4800,4800+n);
   await run('loadTake(pcm,"边界","dry",{demo:true,words:[{start:0,end:.5,text:"短"}],score:[{start:0,end:.5,midi:75}]})');check();
   run('tab="words";rows()');const prior=requests.length;
   clickRow(0);shortAt(0,.5,prior);assert.equal(run('stopAt'),.5);run('audio.pause()');
   assert.match(registry.details.innerHTML,/更新字界/);assert(run('checkedSegment().frames.length>0'));
   assert(run('checkedSegment().comparisons.length===1'));
   registry.cutWord.click();assert.equal(run('words[0].source'),'人工校正');assert.equal(requests.length,prior);
   run('tab="highs";rows()');
   assert.equal(run('displayed.length'),n<16000?0:1);assert.match(registry.rows.innerHTML,n<16000?/共 0 段/:/共 1 段/);
   run('select({start:0,end:dur},false)');
   assert.equal(requests.length,prior+(n<16000?0:1));
   if(n<16000){
     registry.allsel.click();assert.doesNotMatch(registry.details.innerHTML,/混声倾向|怎么练/);
     registry.export.click();registry.json.click();const data=JSON.parse(await downloads.pop()[1].text());
     assert.equal(data.review.status,'仅回听');assert(!data.highNotes.length&&!data.review.issueCount);
     run('close()');
   }
 }
 await run('loadTake(new Float32Array(32000),"长静音","dry",{demo:true})');check();
 const silence=requests.length;input(.1,1.6);
 assert.equal(requests.length,silence+1);assert(run("checkedSegment().checks.every(c=>c.state==='unknown')"));
 assert.match(registry.details.innerHTML,/证据不足/);
 registry.export.click();registry.json.click();const quiet=JSON.parse(await downloads.pop()[1].text());
 assert.equal(quiet.selectionAnalysis.review.status,'证据不足');assert.equal(quiet.selectionAnalysis.review.issueCount,0);
 run('close()');
 input(.1,.3);shortAt(.1,.3,silence+1);assert.doesNotMatch(registry.details.innerHTML,/id="expandPhrase"/);
 // Two independent listeners on one device. Never use real file names or audio.
 {
   const before=run('JSON.stringify([marks,historyList,model])'),click=id=>registry[id].click();
   const page=()=>registry.mbody.innerHTML;
   const setup=(split='dev',start=.2,end=1.65)=>{
     run('records()');click('blind');
     registry.blindSplit.value=split;
     registry.blindstart.value=start;registry.blindend.value=end;
     click('blindStart');
   };
   const finish=()=>{click('blindExit');assert(registry.dialog.open);click('blindExit');assert(!registry.dialog.open)};
   const readVote=async()=>{
     click('blindExport');
     const [filename,blob]=downloads.pop(),txt=await blob.text();
     assert.match(filename,/^blind-[a-f0-9]{12}-(dev|holdout)\.json$/);
     assert.doesNotMatch(txt,/private-test|unused lyric|file|source|samples|frames|pcm|audio|words|model|path|wav/i);
     return JSON.parse(txt);
   };
   const lock=(mix,strength='',color='')=>{
     // The in-memory controls do not parse initial input values as a browser does.
     for(const [,id,v] of page().matchAll(/id="(blindstart|blindend)" value="([^"]+)"/g)){
       if(registry[id].value==='')registry[id].value=v;
     }
     registry.blindMix.value=mix;registry.blindMix.onchange();
     registry.blindStrength.value=strength;registry.blindColor.value=color;click('blindLock');
   };
   const hidden=()=>assert.doesNotMatch(page(),/机器候选|blindExport|private-test|unused lyric|强混倾向|弱混倾向|偏头色彩|明确分歧/);
   run('file="private-test.wav";words=[{text:"unused lyric",start:.2,end:1.65}];processTake();render()');
   setup('holdout',1,0);assert.match(registry.blindError.textContent,/起止时间/);
   registry.blindstart.value=.2;registry.blindend.value=1.65;click('blindStart');hidden();
   let blocked=false;registry.dialog.oncancel({preventDefault(){blocked=true}});assert(blocked);
   registry.blindstart.value=0;registry.blindend.value=1.5;lock('yes','strong','head');
   assert.match(registry.blindError.textContent,/起止时间/);
   registry.blindstart.value=.25;lock('yes');
   assert.match(registry.blindError.textContent,/分别选择/);
   registry.blindDispute.checked=true;lock('yes','strong','head');
   hidden();assert.doesNotMatch(page(),/strong|head"|blindMix|blindLock/);
   const oldLock=registry.blindLock;click('blindNext');hidden();oldLock.click();hidden();
   assert.equal(registry.blindMix.value,'');assert(!registry.blindDispute.checked);
   registry.blindstart.value=.3;registry.blindend.value=1.6;
   lock('yes','light','chest');
   assert.match(page(),/明确分歧　力度、色彩/);assert.match(page(),/机器候选/);
   const saved=await readVote(),[first,second]=saved.reviews;
   assert.equal(saved.split,'holdout');assert.equal(saved.start,3200);assert.equal(saved.end,26400);
   assert.equal(saved.sampleRate,16000);assert(saved.valid);
   assert.deepEqual(saved.differences,['strength','color']);assert.notEqual(first.reviewer,second.reviewer);
   assert.equal(first.start,4000);assert.equal(first.end,24000);assert(first.disputed);
   assert.equal(second.start,4800);assert.equal(second.end,25600);
   assert.deepEqual(first.ratings,[{clip:saved.clip,mix:'yes',strength:'strong',color:'head'}]);
   assert.deepEqual(second.ratings,[{clip:saved.clip,mix:'yes',strength:'light',color:'chest'}]);
   click('blindUndo0');click('blindKeep');assert.deepEqual(await readVote(),saved);
   const oldExport=registry.blindExport;click('blindUndo0');click('blindWithdraw');assert.doesNotMatch(page(),/机器候选|听甲的范围|有争议/);
   const removed=await readVote();assert(!removed.valid);assert.deepEqual(removed.reviews[1],second);
   assert.deepEqual(removed.reviews[0],{reviewer:first.reviewer,status:'withdrawn',ratings:[]});
   finish();
   setup();hidden();registry.blindPoor.checked=true;registry.blindPoor.onchange();
   assert(registry.blindMix.disabled&&registry.blindStrength.disabled);lock('yes','light','head');
   click('blindNext');hidden();lock('missing');
   const empty=await readVote();assert.equal(empty.split,'dev');assert.notEqual(empty.clip,saved.clip);
   assert.equal(empty.reviews[0].quality,'low');assert.equal(empty.reviews[1].status,'missing');
   assert.deepEqual(empty.reviews[0].ratings,[{clip:empty.clip,mix:'unknown',strength:'unknown',color:'unknown'}]);
   assert.deepEqual(empty.reviews[1].ratings,[]);assert.deepEqual(empty.differences,[]);
   finish();setup();lock('no');click('blindUndoA');click('blindWithdraw');hidden();finish();
   assert.equal(run('JSON.stringify([marks,historyList,model])'),before);
   setup();lock('no');click('blindNext');lock('yes','unknown','balanced');
   assert.match(page(),/明确分歧　混声/);
   const staleExport=registry.blindExport,prior=downloads.length;
   await run('loadTake(new Float32Array(32000),"private-test.wav","dry",{demo:true})');check();
   hidden();assert.match(page(),/本轮判断/);oldExport.click();staleExport.click();assert.equal(downloads.length,prior);
   finish();
   console.log('PASS two listener blind review, masking, disagreement, quality, missing votes, withdrawal and anonymous export.');
 }
 console.log('PASS controls, new PCM for each selection, competing workers, absolute seconds, vocal prompts, selected HTML/JSON/CSV, full/selection review and tiny ranges.');

 }
 // Optional raw PCM fixtures use the same worker/UI as uploaded audio.
 for(const fileArg of process.argv.slice(2)){
   const pcm=fs.readFileSync(fileArg);
   sandbox.track=new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4);
   const lng=sandbox.track.length>160000;
   const ws=lng?[[1.24,2.24,'无'],[2.62,4.71,'所'],[4.71,8.35,'谓']]:[[0,.79,'无'],[1.26,3.6,'所'],[3.6,6.82,'谓']];
   for(const dry of [false,true]){
     if(process.env.VT_MODE&&process.env.VT_MODE!==(dry?'dry':'mix'))continue;
     sandbox.w=ws.map(([start,end,text])=>({start,end,text,source:'估时'}));
     sandbox.modeName=dry?'dry':'mix';
     await run('loadTake(track,"录音",modeName,{words:w})');check();
     assert.equal(run('tab'),'highs');
     assert.match(registry.details.innerHTML,/强混倾向/);
     assert.match(registry.details.innerHTML,/C5/);
     for(const sel of ['select(words[1],false)','select(words[2],false)','select({start:.17,end:dur},false)','select({start:4.95,end:6.23},false)','select({start:2.9,end:6.3},false)']){
       run(sel);const html=registry.details.innerHTML;
       assert.match(html,/高音 · 混声分析/);assert.match(html,/class="mixchoice">强混倾向/);
       assert.match(html,/H1−H2/);assert(!html.includes('undefined'));assert(!html.includes('NaN'));
     }
     registry.allsel.click();assert.match(registry.details.innerHTML,/强混倾向/);
     registry.highEntry.value='65';registry.highEntry.onchange();assert.equal(run('entryNote'),65);
     run("tab='words';render();select(words[2],false)");
     assert.match(registry.details.innerHTML,/class="mixchoice">强混倾向/);
     run("comparedFrames=F;comparedAudio=samples;rawReference=VoiceHigh.reference(F,'mix',entryNote);compareOriginal();resetSegment();detail()");
     assert.match(registry.details.innerHTML,/分离前对照/);
     assert.match(registry.details.innerHTML,/听原音轨/);
     assert.match(registry.details.innerHTML,/两轨候选一致/);
     run("comparedAudio=Float32Array.from({length:samples.length},(_,i)=>.22*Math.sin(523*2*Math.PI*i/16000));resetSegment();detail()");
     assert.match(registry.details.innerHTML,/两轨判断不同/);
     run('saveSession()');const clip=downloads.pop()[1];sandbox.savedClip=clip;
     await run('restoreSession(savedClip)');check();
     assert.match(registry.details.innerHTML,/class="mixchoice">强混倾向/);assert.equal(run('entryNote'),65);
     registry.export.click();
     for(const id of ['report','hcsv','ecsv','json']){
       registry[id].click();let [filename,payload]=downloads.pop();
       const text=await payload.text();assert.match(text,/强混倾向/);
       if(id==='json'){
         const info=JSON.parse(text);
         assert(info.highNotes.every(r=>r.mix.result));
         assert(info.highNotes.some(r=>r.hz>=510&&r.hz<534&&r.mix.dyn==='dynamics.strong_mix'));
         assert(info.events.some(r=>r.id==='dynamics.strong_mix'&&r.start<5&&r.end>6));
         console.log('PASS',modeNameForTest(),info.highNotes.filter(z=>z.text&&z.end-z.start>.65).map(z=>[z.start,z.end,z.hz,z.mix.result]));
       }
     }
     run("close();entryNote=67");
   }
   function modeNameForTest(){return (lng?'long ':'short ')+sandbox.modeName}
 }

 console.log('PASS compiled app, synthetic recording, analysis tabs, review, training guard, local component progress, session save/load, HTML and JSON reports.');
})().catch(e=>{console.error(String(e.stack).slice(0,300), String(e.stack).slice(-350));process.exitCode=1});
