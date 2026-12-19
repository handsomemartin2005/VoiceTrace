// The compiled practice tool with synthetic alignment notifications and playback.
// No real recordings, microphone, files on disk or stored history.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {alignMelody,compareMelody}=require('./align.js');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const start=html.indexOf('// Confirmed phrase comparisons'),end=html.indexOf('function reviewRecording(){',start);
assert(start>0&&end>start,'rebuild index.html before this test');
const pitches=[60,64,62,67,63,69,66,62,65,70,65,61,66,68,63,71];
function frames(lead,bend=0,late=0,extra=0){
 return Array.from({length:1600},(_,i)=>{
   const j=Math.floor((i-lead)/84),n=i-lead-j*84;
   const ok=j>=0&&j<pitches.length&&n>=(j===8?late:0)&&n<49+(j===8?extra:0);
   return {t:i/100,f:ok?440*2**((pitches[j]+(j===8?bend:0)-69)/12):0};
 });
}
const ref={f0:frames(160).map(v=>v.f),workId:1,recordingId:5,title:'PRIVATE-TITLE',version:'PRIVATE-VERSION',source:'dry',
  featureVersion:'melody-1',sha256:'a'.repeat(64),sections:[[1.6,8],[8.32,15]]};
const box={isConnected:true,innerHTML:''},heard=[];
let notify,visible={},alignment=null,records=0,comparisons=0;
const window={
 VoiceDuet:{snapshot:()=>visible,registerTool:fn=>fn(box,visible)},
 VoiceAlignment:{current:()=>alignment,listen:async(...args)=>heard.push(args)},
 addEventListener:(name,fn)=>{assert.equal(name,'vtalignment');notify=fn}
};
const $=id=>id==='duetRecord'?{click:()=>records++}:{hidden:false};
vm.runInNewContext(html.slice(start,end),{window,$,time:x=>x.toFixed(2),compareMelody(...args){
 comparisons++;return compareMelody(...args);
}});
const click=async(id,dataset={})=>box.onclick({target:{closest:()=>({id,dataset})}});
const input=(id,value)=>box.onchange({target:{id,value}});
const noDelta=()=>assert.doesNotMatch(box.innerHTML,/更近|更远|持平/);
function set(recording,obj=ref){
 const reference=obj.f0.map((f,i)=>({t:i/100,f}));
 const take=new Float32Array(16000*16);
 visible={reference:obj,take,revision:(visible.revision||0)+1,attached:true};
 alignment={ref:obj,take,recording,reference,confirmed:true,manual:false,candidate:alignMelody(recording,reference)[0]};
 notify();
}
(async()=>{
 await Promise.resolve();assert.equal(comparisons,0);
 set(frames(50,.65,10,10));
 assert.equal(comparisons,1);assert.match(box.innerHTML,/覆盖率/);assert.match(box.innerHTML,/未评价/);
 assert.match(box.innerHTML,/达标/);assert.match(box.innerHTML,/优先复听/);
 assert.match(box.innerHTML,/8\.32/);assert.match(box.innerHTML,/7\.32/);
 assert.doesNotMatch(box.innerHTML,/PRIVATE-|NaN|undefined|总分/);
 await click('',{hear:'ref',row:'8'});await click('',{hear:'take',row:'8'});
 assert.deepEqual(heard,[['ref',8.32,8.81],['take',7.32,7.81]]);
 const stale=box.onclick;
 await click('phraseRepeat');assert.equal(records,1);noDelta();
 set(frames(70,.1));
 assert.match(box.innerHTML,/音高[^<]*更近/);assert.match(box.innerHTML,/入音[^<]*更近/);
 await stale({target:{closest:()=>({dataset:{hear:'take',row:'8'}})}});assert.equal(heard.length,2);
 set(frames(40,.9,18,30));assert.match(box.innerHTML,/音高[^<]*更远/);
 assert.match(box.innerHTML,/入音[^<]*更远/);assert.match(box.innerHTML,/时值[^<]*更远/);
 input('phraseMode','original');noDelta();input('phraseMode','relative');assert.match(box.innerHTML,/更远/);
 input('phraseGroup','0');noDelta();
 const gaps=frames(70,.1);for(let i=70+10*84;i<70+10*84+49;i++)gaps[i].f=0;
 set(gaps);noDelta();set(frames(70,.1));assert.match(box.innerHTML,/更近/);
 for(const key of ['workId','recordingId','version','sha256','featureVersion','source']){
   set(frames(70,.1),{...ref,[key]:key==='source'?'mix':key==='sha256'?'b'.repeat(64):888});noDelta();
 }
 set(frames(70,.1));
 await click('phraseSave');
 // Same take and note times. A new catalogue with the old version and WAV
 // fingerprint can shift the reference by 40 cents without a new performance.
 const shifted={...ref,f0:ref.f0.map(f=>f*2**(.4/12))};
 set(frames(70,.1),shifted);noDelta();assert.match(box.innerHTML,/重新记下一遍/);
 const reloaded=JSON.parse(JSON.stringify(ref));
 set(frames(70,.1),reloaded);noDelta();assert.match(box.innerHTML,/重新记下一遍/);
 // Re-select the second phrase containing the bent ninth note.
 input('phraseGroup','1');await click('phraseSave');
 set(frames(80,.7),reloaded);assert.match(box.innerHTML,/更远/);
 await click('phraseErase');noDelta();set(frames(80,.8));noDelta();
 const count=comparisons;
 alignment.manual=true;notify();alignment.manual=false;alignment.confirmed=false;notify();
 alignment.confirmed=true;visible.take=new Float32Array(8000);notify();
 visible.take=alignment.take;visible.reference=null;notify();
 alignment=null;notify();assert.equal(comparisons,count);
 assert.doesNotMatch(box.innerHTML,/优先复听|达标|8\.32|更近|更远/);
 set(frames(60));alignment.candidate={...alignment.candidate,offset:100};notify();
 assert.match(box.innerHTML,/未评价/);assert.doesNotMatch(box.innerHTML,/优先复听|达标/);
 console.log('PASS two-clock listening, confirmed only, better and worse retakes, mode, missing notes, switch, stale state and erasure.');
})().catch(e=>{console.error(e);process.exitCode=1});
