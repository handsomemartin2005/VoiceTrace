'use strict';
// Synthetic audio through the real tracker, aligner, reference validation
// and editor. Simulate browser events, worker delivery and audio hardware.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),{alignMelody}=require('./align');
const app=fs.readFileSync(__dirname+'/app.js','utf8');
const {extract}=require('./dsp'),studio=fs.readFileSync(__dirname+'/studio.js','utf8');
const ui={},players=[],saved=[],events=[];
let delay=false,lastJob;
class Worker{
 constructor(){lastJob=this}
 postMessage(data){
   assert.equal(arguments.length,1);
   assert.equal(data.mode,'dry');assert(data.x instanceof Float32Array);
   this.onmessage({data:{p:.5}});
   if(!delay)this.onmessage({data:{out:{frames:extract(data.x,16000,'dry')}}});
 }
 terminate(){this.stopped=true}
}
function node(){
 return {value:'',isConnected:true,append(){},focus(){this.focused=true},scrollIntoView(){},
   get valueAsNumber(){return this.value===''?NaN:+this.value},
   click(){if(!this.disabled)return this.onclick?.()},
   set innerHTML(html){this.html=html;for(const m of html.matchAll(/\bid="([^"]+)"/g))ui[m[1]]=node();
     if(html.includes('id="alignVerdict"'))ui.alignVerdict.textContent=html.match(/id="alignVerdict"[^>]*>([^<]+)/)[1]},
   get innerHTML(){return this.html||''}};
}
ui.duetBox=node();ui.lab=node();ui.worker=node();
const notes=[60,64,58,70,61,65,67,63,66,60,61,64,69,66,68,61,64,71,66,60,63,66,59,62];
const contour=notes.flatMap(m=>Array(35).fill(440*2**((m-69)/12)));
const pcm=Float32Array.from({length:268800},(_,i)=>.4*Math.sin(2*Math.PI*contour[Math.floor(i/160)%840]*i/16000));
const audio={resume:async()=>{},createBuffer:()=>({copyToChannel(x){this.samples=x.slice()}}),
 createBufferSource(){return {connect(){},start(){players.push(this)},stop(){this.stopped=true}}}};
const box={abPlayer:null,Worker,URL,Event,TextEncoder,window:{dispatchEvent:e=>events.push(e.type)},document:{createElement:node},crypto:crypto.webcrypto,
 Uint8Array,Float32Array,Blob,context:()=>audio,audio:{pause(){}},recording:false,pendingRec:false,
 decode:async bytes=>Float32Array.from(new Int16Array(bytes,44),v=>v/32768),
 $:id=>ui[id],on:(id,fn)=>ui[id].onclick=fn,put:(id,t)=>ui[id].textContent=t,
 button:(id,t)=>'<button id="'+id+'">'+t+'</button>',opt:(v,t)=>'<option>'+t+'</option>',esc:String,time:t=>t.toFixed(2),
 download:(name,data)=>saved.push(data),rnd:(n,d)=>+n.toFixed(d),alignMelody,clamp:(n,a,b)=>Math.max(a,Math.min(b,n))};
vm.runInNewContext(app.slice(app.indexOf('function wav('),app.indexOf('let rejectJob='))+
 app.slice(app.indexOf('window.VoiceDuet='),app.indexOf('let manualPair=')),box);
vm.runInNewContext(studio.slice(studio.indexOf('window.VoiceAlignment='),studio.indexOf('function showTrainer()')),box);
const {VoiceDuet:duet,VoiceAlignment:api}=box.window;
const click=id=>ui[id].click();
const restore=async doc=>{
 ui.alignFile.files=[new Blob([JSON.stringify(doc)])];await ui.alignFile.onchange();
};
function edit(a,b,c,d){
 for(const [k,v] of Object.entries({referenceStart:a,referenceEnd:b,recordingStart:c,recordingEnd:d})){
   ui['align'+k].value=v;ui['align'+k].oninput();
 }
}
(async()=>{
 const file=box.wav(pcm);
 const hash=crypto.createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');
 const row=i=>({workId:i,recordingId:i,permission:'self_recorded',source:'dry',sha256:hash,
   title:'hidden/private.wav',version:'版本'+i,duration:16.8,featureVersion:'test',f0:contour.concat(contour),
   step:.01,sections:[],onsets:[]});
 const original=pcm.slice(0,134400);
 async function link(r=row(1),take=original){
   await duet.loadCatalog(new Blob([JSON.stringify({format:'VoiceTrace.Library.1',recordings:[r]})]));
   duet.select(1);duet.useTake(take);await duet.attach(file);
 }
 duet.mount();await link();
 const before=duet.snapshot();
 await click('alignFind');assert(lastJob.stopped);
 assert(!api.current().confirmed);
 assert.equal(api.current().candidate.intervals[0].referenceStart,0);
 assert.match(ui.alignVerdict.textContent,/相似旋律/);
 ui.alignChoice.value='1';ui.alignChoice.onchange();click('alignConfirm');
 const auto=api.current();
 const count=events.length;
 duet.leave();duet.mount();assert.equal(events.length,count+1);assert.equal(api.current().candidate,auto.candidate);
 await api.listen('ref',16.7,16.809);
 assert.equal(players.at(-1).buffer.samples.length,1600);
 await api.listen('take',8.375,8.401);
 assert.equal(players.at(-1).buffer.samples.length,400);
 assert.equal(players.at(-1).buffer.samples[0],original[134000]);
 await assert.rejects(api.listen('take',8.375,8.411));
 await assert.rejects(api.listen('take',8.401,8.402));
 assert.equal(auto.candidate.intervals[0].referenceStart,8.4);assert(auto.confirmed&&!auto.manual);
 edit(.35,.25,.2,.91);assert.equal(api.current(),null);
 click('alignApply');assert.match(ui.alignNotice.textContent,/先后顺序/);assert(ui.alignAB.disabled);
 edit(.35,1.55,.2,.91);click('alignApply');
 const correction=api.current();
 assert(correction.manual&&!correction.confirmed);
 assert(Math.abs(correction.candidate.rate*.2+correction.candidate.offset-.35)<1e-7);
 assert(Math.abs(correction.candidate.rate*.91+correction.candidate.offset-1.55)<1e-7);
 await click('alignAB');const a=players.at(-1);a.onended();const b=players.at(-1);
 assert.equal(a.buffer.samples.length,19200);assert.equal(b.buffer.samples.length,11360);
 assert.equal(a.buffer.samples[0],Math.trunc(pcm[5600]*32767)/32768);
 assert.equal(b.buffer.samples[0],original[3200]);
 assert.deepEqual(duet.snapshot(),before);assert.deepEqual(before.take,original);
 await assert.rejects(duet.play('ab'));
 await assert.rejects(api.listen('ref',0,20));
 await assert.rejects(api.listen('take',1,1));
 await assert.rejects(api.listen('ab',0,.1));
 await api.listen('take',0,1);assert.equal(players.at(-1).buffer.samples.length,16000);
 await click('alignSave');assert.equal(saved.length,1);
 assert.doesNotMatch(saved[0],/hidden|wav|版本|title|featureVersion|f0":|pcm|lyrics|path/);
 const doc=JSON.parse(saved[0]);assert.equal(doc.index,1);
 click('alignUndo');assert.equal(api.current().candidate,auto.candidate);assert(api.current().confirmed);
 click('alignReject');assert(!api.current().confirmed);
 await link();assert.equal(api.current(),null);
 await restore(doc);assert(api.current().manual);assert.equal(api.current().candidate.intervals[0].referenceStart,.35);
 click('alignUndo');assert.deepEqual(api.current().candidate,auto.candidate);
 assert(!api.current().confirmed);
 for(const invalid of [{...doc,index:0},{...doc,anchors:{...doc.anchors,referenceEnd:99}},{...doc,automatic:null}]){
   await restore(invalid);assert.equal(api.current(),null);
 }
 await link({...row(1),version:'其他版本'});await restore(doc);assert.equal(api.current(),null);
 await link(row(1),original.slice(0,-1));await restore(doc);assert.equal(api.current(),null);
 await link();await api.open(1);assert(api.current().confirmed);assert.deepEqual(api.current().candidate,auto.candidate);
 delay=true;
 const pending=api.open();const pendingJob=lastJob;
 duet.detach();assert(pendingJob.stopped);
 pendingJob.onmessage({data:{out:{frames:auto.recording}}});await pending;
 assert.equal(api.current(),null);assert(ui.alignFind.disabled);
 delay=false;await link(row(1),new Float32Array(48000));await api.open();
 assert.equal(api.current(),null);assert.match(ui.alignVerdict.textContent,/不评分/);
 edit(.1,1,.2,1.3);click('alignApply');assert(api.current().manual);
 await click('alignSave');await restore(JSON.parse(saved.at(-1)));assert(api.current().manual);
 click('alignUndo');assert.equal(api.current(),null);
 await link({...row(1),source:'instrumental'});assert(ui.alignFind.disabled);
 assert(events.length>8&&events.every(v=>v==='vtalignment'));
 console.log('PASS repeated phrase, correction, independent PCM spans, undo, reattach, fingerprints, stale worker and score gates.');
})().catch(e=>{console.error(e);process.exitCode=1});
