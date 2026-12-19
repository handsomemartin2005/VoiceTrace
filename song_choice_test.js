'use strict';
// Exercise the real manual duet and melody search together. Stub the browser,
// sound device and final alignment UI. No microphone, private files or network.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),{identifyMelody,alignMelody}=require('./align');
const app=fs.readFileSync(__dirname+'/app.js','utf8');
const ui={},players=[],opened=[],listeners={};
const dispatch=(type,target)=>{for(const fn of listeners[type]||[])fn({target})};
let watcher;
function node(){
 return {value:'',isConnected:true,append(child){child.parent=this},focus(){this.focused=true},scrollIntoView(){},
   contains(el){return el===this||!!el?.parent&&this.contains(el.parent)},
   click(){if(!this.disabled)return this.onclick?.()},
   set innerHTML(html){this.html=html;for(const m of html.matchAll(/\bid="([^"]+)"/g))this.append(ui[m[1]]=node())},
   get innerHTML(){return this.html||''}};
}
ui.duetBox=node();ui.lab=node();
const notes=[60,64,58,70,61,65,67,63,66,60,61,64,69,66,68,61,64,71,66,60,63,66,59,62];
const contour=notes.flatMap(m=>Array(35).fill(440*2**((m-69)/12)));
const frames=contour.map((f,i)=>({t:i*.01,f}));
const pcm=Float32Array.from({length:268800},(_,i)=>.4*Math.cos(i*.071));
const audio={resume:async()=>{},createBuffer:()=>({copyToChannel(x){this.samples=x.slice()}}),
 createBufferSource(){return {connect(){},start(){players.push(this)},stop(){this.stopped=true}}}};
const api={frames:async()=>frames,clear(){this.confirmed=null},
 async open(index){this.confirmed=[duet.snapshot().reference.recordingId,index];opened.push(this.confirmed)}};
const box={window:{VoiceAlignment:api},document:{createElement:node,
   addEventListener(type,fn){(listeners[type]??=[]).push(fn)}},
 MutationObserver:class{constructor(fn){watcher=fn}observe(){}takeRecords(){}},crypto:crypto.webcrypto,
 Uint8Array,Float32Array,Blob,context:()=>audio,audio:{pause(){}},recording:false,pendingRec:false,
 decode:async bytes=>Float32Array.from(new Int16Array(bytes,44),v=>v/32768),
 $:id=>ui[id],on:(id,fn)=>ui[id].onclick=fn,put:(id,t)=>ui[id].textContent=t,
 button:(id,t)=>'<button id="'+id+'">'+t+'</button>',opt:(value,label)=>label,esc:String,time:t=>t.toFixed(2),
 identifyMelody,alignMelody,clamp:(n,a,b)=>Math.max(a,Math.min(b,n))};
vm.runInNewContext(app.slice(app.indexOf('function wav('),app.indexOf('let rejectJob='))+
 app.slice(app.indexOf('window.VoiceDuet='),app.indexOf('function lab(practice)')),box);
const duet=box.window.VoiceDuet;
const click=id=>ui[id].click();
const choose=async(id,file)=>{
 ui.songPermit.checked=true;
 click('songListen'+id);
 ui.songWav.files=[file];await ui.songWav.onchange();
};
(async()=>{
 const file=box.wav(pcm);
 const hash=crypto.createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');
 const row=i=>({workId:i,recordingId:i,permission:'self_recorded',source:'dry',sha256:hash,
   title:'同名作品',version:'版本'+i,duration:16.8,featureVersion:'test',f0:contour.concat(contour),
   step:.01,sections:[],onsets:[]});
 const rows=[row(1),row(2),row(3),row(4),{...row(2),recordingId:5,version:'hidden/path.wav'}];
 const catalog=rows=>new Blob([JSON.stringify({format:'VoiceTrace.Library.1',recordings:rows})]);
 duet.mount();duet.useTake(pcm.slice(0,134400));
 await duet.loadCatalog(catalog(rows));
 assert.match(ui.duetSong.innerHTML,/未显示路径/);
 assert.doesNotMatch(ui.duetSong.innerHTML,/hidden|path\.wav/);
 assert.match(ui.duetSong.innerHTML,/版本2/);
 await click('songFind');
 const cards=ui.songChoices.innerHTML;
 assert.match(cards,/候选 2 · 作品 #2/);assert.match(cards,/版本2/);
 assert.match(cards,/录音 #5/);assert.match(cards,/有多个相似位置/);assert.match(cards,/8.40/);
 assert.match(cards,/候选 3/);assert.doesNotMatch(cards,/候选 4|hidden|path\.wav|%/);
 click('songListen3');assert.match(ui.songStatus.textContent,/未确认授权/);
 assert.equal(players.length,0);
 await choose(3,box.wav(new Float32Array(64000)));
 assert.match(ui.songStatus.textContent,/无法播放/);
 await choose(3,{size:10,arrayBuffer:async()=>{throw Error('hidden/path.wav')}});
 assert.doesNotMatch(ui.songStatus.textContent,/hidden|path\.wav/);assert(ui.songConfirm3.disabled);
 await choose(3,file);
 assert(!duet.snapshot().reference&&!duet.snapshot().matched&&!opened.length);
 assert(ui.songConfirm3.disabled);const heard=players.at(-1);
 assert.equal(heard.buffer.samples.length,64000);
 assert.equal(heard.buffer.samples[0],Math.trunc(pcm[134400]*32767)/32768);
 heard.onended();assert(!ui.songConfirm3.disabled);
 await click('songConfirm3');assert.deepEqual(api.confirmed,[2,1]);assert(duet.snapshot().attached);
 click('songReject');assert.equal(api.confirmed,null);assert(!duet.snapshot().reference);
 assert(duet.snapshot().take);
 // A click, a tab change or a new preview can precede source creation.
 // Keep the browser waits explicit and resolve old jobs after the new one.
 {
   function deferred(){
     let resolve,reject;
     const wait=new Promise((yes,no)=>{resolve=yes;reject=no});
     return {wait,resolve,reject};
   }
   await click('songFind');
   const outside=node(),initial=players.length,originalDecode=box.decode,originalResume=audio.resume;
   ui.songPermit.checked=true;
   click('songListen0');
   ui.songWav.oncancel();assert.match(ui.songStatus.textContent,/停止/);
   click('songListen0');
   dispatch('click',outside);
   ui.songWav.files=[file];await ui.songWav.onchange();
   assert.equal(players.length,initial,'late file selection');
   const decoding=deferred(),started=deferred();
   box.decode=()=>{started.resolve();return decoding.wait};
   const stale=choose(0,file);await started.wait;
   dispatch('focusin',outside);dispatch('focusin',ui.songListen0);
   assert.match(ui.songStatus.textContent,/停止/);
   box.decode=originalDecode;
   await choose(1,file);
   const active=players.at(-1),message=ui.songStatus.textContent;
   decoding.reject(Error('private-error'));await stale;
   assert.equal(players.length,initial+1);assert(!active.stopped);
   assert.equal(ui.songStatus.textContent,message);
   const lateEnd=active.onended;
   dispatch('click',ui.songListen1);assert(!active.stopped);
   dispatch('click',outside);assert(active.stopped);
   lateEnd();assert(ui.songConfirm1.disabled);

   const previous=deferred(),latest=deferred();
   audio.resume=()=>previous.wait;
   const pending=click('songListen0');
   audio.resume=()=>latest.wait;
   const next=click('songListen1');
   previous.resolve();await pending;
   // A late finally block must not retire the newer cancellation guard.
   dispatch('click',outside);dispatch('click',ui.songListen0);
   latest.resolve();await next;
   assert.equal(players.length,initial+1,'reactivated after leaving during resume');
   assert.match(ui.songStatus.textContent,/停止/);
   assert(ui.songConfirm0.disabled&&ui.songConfirm1.disabled);

   // Both changes can be delivered after a quick hide-and-show.
   const hidden=deferred();
   audio.resume=()=>hidden.wait;
   const folded=click('songListen0');
   watcher([null,''].map(oldValue=>({target:ui.duetBox,type:'attributes',attributeName:'hidden',oldValue})));
   hidden.resolve();await folded;
   assert.equal(players.length,initial+1);

   const released=deferred();
   audio.resume=()=>released.wait;
   const obsolete=click('songListen0');
   audio.resume=originalResume;
   await click('songListen1');const current=players.at(-1);
   released.resolve();await obsolete;
   assert.equal(players.length,initial+2);assert(!current.stopped);
   current.onended();assert(!ui.songConfirm1.disabled&&ui.songConfirm0.disabled);
   assert.equal(opened.length,1);assert(!duet.snapshot().reference);
   click('songReject');
 }
 // Simulate a filtered-out first position. The single displayed position
 // must still open the second match in the unfiltered alignment.
 box.identifyMelody=(query,rows)=>{
   const result=identifyMelody(query,rows);
   result.candidates[0].versions[0].matches.shift();
   return result;
 };
 await click('songFind');await choose(0,file);players.at(-1).onended();
 await click('songConfirm0');assert.deepEqual(api.confirmed,[1,1]);
 await click('songFind');assert.equal(api.confirmed,null);
 let release;
 const pending=choose(0,{size:file.size,arrayBuffer:()=>new Promise(ok=>release=ok)});
 const played=players.length;
 duet.select(3);release(await file.arrayBuffer());await pending;
 assert.equal(players.length,played);assert.equal(duet.snapshot().reference.recordingId,3);
 await click('songFind');await choose(0,file);const old=players.at(-1),late=old.onended;
 duet.detach();late();assert(old.stopped);assert.equal(opened.length,2);
 api.frames=()=>new Promise(ok=>release=ok);
 const search=click('songFind');duet.useTake(pcm.slice(0,128000));release(frames);await search;
 assert.equal(ui.songChoices.innerHTML,'');
 api.frames=async()=>[];box.identifyMelody=identifyMelody;
 await click('songFind');assert.match(ui.songStatus.textContent,/证据不足/);
 api.frames=async()=>frames;
 await duet.loadCatalog(catalog([{...row(1),f0:Array(1680).fill(0)}]));
 await click('songFind');assert.match(ui.songStatus.textContent,/没有找到/);
 await duet.loadCatalog(catalog([{...row(1),source:'instrumental'}]));
 await click('songFind');assert.match(ui.songStatus.textContent,/授权/);
 click('songManual');assert(ui.duetSearch.focused);
 assert.equal(opened.length,2);
 console.log('PASS offline alternate works, versions, repeat positions, WAV preview before confirmation, stale answers and exits.');
})().catch(e=>{console.error(e);process.exitCode=1});
