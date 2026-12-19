/* Test the compiled HTML logic with in-memory controls, worker and downloads.
   No browser, OS audio driver or external network is required. */
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const [workerScript,uiScript]=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
let downloads=[],blobs=new Map(),sequence=0;
let context=new Proxy({measureText:s=>({width:s.length*8}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(t,k)=>t[k]??(()=>{})});
let registry={};
function make(id){
 let node={id,style:{},dataset:{},classList:{toggle(){},add(){},remove(){}},isConnected:true,scrollIntoView(){},clientWidth:800,clientHeight:240,
  getContext:()=>context,value:id==='speed'?'1':'',files:[],textContent:'',hidden:false,paused:true,currentTime:0,
  click(){if(this.download)downloads.push([this.download,blobs.get(this.href)]);if(this.onclick)return this.onclick({target:this})},
  pause(){this.paused=true},async play(){this.paused=false},showModal(){this.open=true},close(){this.open=false},removeAttribute(){},append(){},
  set innerHTML(s){this.raw=s;for(let m of s.matchAll(/\bid="([a-zA-Z0-9_-]+)"/g))registry[m[1]]=make(m[1])},
  get innerHTML(){return this.raw||''}};
 return node;
}
for(let m of html.slice(0,html.indexOf('<script')).matchAll(/\bid="([a-zA-Z0-9_-]+)"/g))registry[m[1]]=make(m[1]);
registry.worker=make('worker');registry.worker.textContent=workerScript;
const document={getElementById:id=>registry[id]||null,querySelectorAll:()=>[],querySelector:()=>make('progress'),createElement:make};
const workerFunction=vm.runInThisContext('(function(self,postMessage){'+workerScript+'\n})');
const sandbox={console,TextEncoder,TextDecoder,Blob,Uint8Array,Uint8ClampedArray,Float32Array,atob,document,window:{},location:{protocol:'file:',hostname:''},devicePixelRatio:1,clearTimeout,
 setTimeout:(fn,n)=>n<50?setTimeout(fn,n):0,localStorage:{getItem:()=>null,setItem(){}},URL:{createObjectURL(blob){let id=++sequence;blobs.set(id,blob);return id},revokeObjectURL(){}},
 Worker:class{terminate(){} postMessage(data){let self={};workerFunction(self,data=>this.onmessage({data:structuredClone(data)}));self.onmessage({data:structuredClone(data)})}}};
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
   assert(!/undefined|NaN/.test(registry.details.innerHTML));
   if(kind!=='none')assert.match(registry.details.innerHTML,/下一遍怎么改/);
 }
 run('select(words[1],false)');
 registry.sectionReport.click();
 let text=await downloads.pop()[1].text();assert.match(text,/挤卡感/);assert.match(text,/声迹/);
 registry.export.click();
 registry.exportLocalCSV.click();assert.match(await downloads.pop()[1].text(),/同音突然加重/);
 registry.json.click();let d=JSON.parse(await downloads.pop()[1].text());
 assert.equal(d.selectionAnalysis.start,4.2);assert.equal(d.selectionAnalysis.end,7.8);
 assert(d.selectionAnalysis.guidance.issues[0].points[0]>4.2);
 run('close();reviewPanel()');assert.match(registry.review.innerHTML,/选区/);
 registry.scopeGlobal.click();assert.match(registry.review.innerHTML,/气息稳定性/);registry.scopeLocal.click();
 const count=run('segSeq');registry.rescan.click();assert(run('segSeq')>count);
 registry.sa.value='4.33';registry.sb.value='4.46';registry.sa.oninput();registry.sb.onkeydown({key:'Enter',preventDefault(){}});
 assert.equal(run('checkedSegment().metrics.sampleCount'),2080);
 assert(run("checkedSegment().checks.every(c=>c.state==='unknown')"));
 assert(!registry.details.innerHTML.includes('同音突然加重'));
 registry.sa.value='8';registry.sb.value='0';registry.rescan.click();assert.match(registry.scopeStatus.textContent,/时间无效/);
 // An already terminated worker's late answer must not replace a new selection.
 const prevWorker=sandbox.Worker, delayed=[];
 sandbox.Worker=class{terminate(){}postMessage(data){delayed.push({w:this,data})}};
 run('select(words[0],false);select(words[1],false)');
 assert.equal(delayed.length,2);assert.equal(delayed[0].data.x.length,57600);
 assert.equal(delayed[1].data.first,67200);assert(!delayed[1].data.frames);
 const reply=({w,data})=>{let self={};workerFunction(self,r=>w.onmessage({data:r}));self.onmessage({data})};
 reply(delayed[1]);assert.equal(run('checkedSegment().start'),4.2);reply(delayed[0]);assert.equal(run('checkedSegment().start'),4.2);
 run('select(words[0],false)');registry.allsel.click();reply(delayed[2]);assert.equal(run('checkedSegment()'),null);
 sandbox.Worker=prevWorker;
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
