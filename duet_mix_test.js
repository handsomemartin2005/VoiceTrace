'use strict';
// node duet_mix_test.js · only synthetic PCM and an in-memory Web Audio clock.
const assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const app=require('node:fs').readFileSync(__dirname+'/app.js','utf8');
const dom={},$=id=>dom[id]??={value:'',hidden:false};
const nodes=[];
const ac={
 currentTime:3,destination:{},resume:async()=>{},
 createBuffer(channels,length,rate){
   assert.equal(channels,1);assert.equal(rate,16000);
   return {copyToChannel(data){assert.equal(data.length,length);this.pcm=data.slice()}};
 },
 createBufferSource(){
   const node={
     connect(out){this.out=out},disconnect(){this.out=null},
     start(when){this.when=when;ac.currentTime+=.001},
     stop(){this.stopped=true}
   };
   nodes.push(node);return node;
 },
 createGain(){
   return {gain:{setValueAtTime(value,t){this.value=value;this.at=t}},
     connect(dest){assert.equal(dest,ac.destination)},disconnect(){this.disconnected=true}};
 }
};
const state={window:{},document:{},$,put:(id,s)=>$(id).textContent=s,on:(id,fn)=>$(id).onclick=fn,
 songLabel:s=>s,button:id=>id,opt:()=>'',time:t=>t,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),
 context:()=>ac,audio:{pause(){}},abPlayer:null,recording:false,pendingRec:false,
 crypto:crypto.webcrypto,Float32Array,decode:async raw=>new Float32Array(raw,44)};
vm.runInNewContext(app.match(/^window\.VoiceDuet=\(\(\)=>\{[\s\S]*?^\}\)\(\);/m)[0],state);
const d=state.window.VoiceDuet;
const range={refStart:.5,takeStart:.25,duration:.4,shift:-2};
async function test(){
 d.mount();
 assert.ok($('duetBalance').disabled&&$('duetMix').disabled);
 await assert.rejects(d.play('mix'));
 const ref=Float32Array.from({length:16000},(_,i)=>.25*Math.cos(i*.12)),take=ref.map(x=>x/2);
 const raw=Buffer.alloc(44);raw.write('RIFF');raw.write('WAVE',8);
 const file=new Blob([raw,ref]),sha256=crypto.createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');
 const row={workId:1,recordingId:1,title:'合成',version:'甲',featureVersion:'test',source:'manual',
   permission:'self_recorded',sha256,duration:1,step:.01,f0:Array(100).fill(0),sections:[],onsets:[]};
 await d.loadCatalog(new Blob([JSON.stringify({format:'VoiceTrace.Library.1',recordings:[row]})]));
 d.select(1);await d.attach(file);
 await assert.rejects(d.play('mix'));
 d.useTake(take);
 await assert.rejects(d.play('mix'));
 assert.throws(()=>d.anchor({...range,takeStart:.7}));
 const before=d.anchor(range);
 assert.ok(!$('duetMix').disabled&&!$('duetBalance').disabled);
 const region={referenceStart:0,referenceEnd:.3,recordingStart:.2,recordingEnd:.7};
 await assert.rejects(d.play('mix',false,region)); // Independent local spans are not a manual match.
 assert.equal(nodes.length,0);
 $('duetLoop').checked=true;await $('duetMix').onclick();
 assert.equal(nodes.length,2);
 const [a,b]=nodes,stale=a.onended,gains=[a.out,b.out];
 assert.equal(a.when,b.when);assert.ok(a.when>3&&a.loop&&b.loop);
 assert.deepEqual(a.buffer.pcm,ref.slice(8000,14400));
 assert.deepEqual(b.buffer.pcm,take.slice(4000,10400));
 assert.deepEqual(gains.map(g=>g.gain.value),[.5,.5]);
 for(const percent of [100,0,37,50]){
   $('duetBalance').value=percent;$('duetBalance').oninput();
   assert.equal($('duetMixLevels').textContent,'原唱 '+percent+'% · 我的录音 '+(100-percent)+'%');
   assert.deepEqual(gains.map(g=>g.gain.value),[percent/100,(100-percent)/100]);
   assert.equal(gains[0].gain.at,gains[1].gain.at);
 }
 assert.deepEqual(d.snapshot(),before);assert.equal(nodes.length,2);
 await d.play('ab',false,region);
 assert.ok(a.stopped&&b.stopped&&!a.out&&!b.out&&gains.every(g=>g.disconnected));
 stale();assert.equal(nodes.length,3);
 assert.deepEqual(nodes[2].buffer.pcm,ref.slice(0,4800));
 nodes[2].onended();assert.deepEqual(nodes[3].buffer.pcm,take.slice(3200,11200));
 const old=nodes[3].onended;
 await d.play('mix');old();assert.equal(nodes.length,6);
 assert.ok(!nodes[4].loop&&!nodes[5].loop);
 nodes[5].onended();assert.equal($('duetPlaying').textContent,'');
 assert.ok(nodes[4].stopped&&nodes[5].stopped);
 await d.play('mix',true);$('duetRefStart').value=.9;$('duetRefStart').oninput();
 assert.ok(nodes.slice(-2).every(n=>n.stopped)&&$('duetMix').disabled);
 await assert.rejects(d.play('mix'));await $('duetMatch').onclick();
 assert.ok(!d.snapshot().matched);
 d.anchor(range);await d.play('mix',true);d.detach();
 assert.ok(nodes.slice(-2).every(n=>n.stopped));await assert.rejects(d.play('mix'));
 await d.attach(file);d.anchor(range);
 let release;ac.resume=()=>new Promise(ok=>release=ok);
 const pending=d.play('mix',true),count=nodes.length;
 d.leave();release();assert.equal(await pending,false);assert.equal(nodes.length,count);
 console.log('PASS manual duet: complementary gains, sample windows, synced loops, A/B, detach and stale callbacks.');
}
test().catch(err=>{console.error(err);process.exitCode=1});
