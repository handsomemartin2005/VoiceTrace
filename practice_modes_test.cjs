// Optional browser regression. Run node practice_modes_test.cjs with Playwright
// and Edge available locally. Only synthetic samples and an isolated session.
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');

function reference(){
  const n=48000,wav=Buffer.alloc(44+2*n);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2*n,40);
  for(let i=0;i<n;i++)wav.writeInt16LE(Math.round(8000*Math.sin(2*Math.PI*330*i/16000)),44+2*i);
  const row={workId:1,recordingId:1,title:'合成参考',version:'甲',permission:'self_recorded',
    source:'manual',featureVersion:'test',duration:3,step:.01,f0:Array(300).fill(330),
    sha256:createHash('sha256').update(wav).digest('hex'),sections:[[.2,1.3]],onsets:[.2]};
  const json=JSON.stringify({format:'VoiceTrace.Library.1',recordings:[row]});
  return [{name:'catalog.json',mimeType:'application/json',buffer:Buffer.from(json)},
    {name:'tone.wav',mimeType:'audio/wav',buffer:wav}];
}
async function check(browser){
  const ctx=await browser.newContext({offline:true,permissions:[],serviceWorkers:'block',
    acceptDownloads:false,viewport:{width:1366,height:850}});
  await ctx.route(/^https?:/i,r=>r.abort());
  const p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    window.micRequests=0;
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{
      window.micRequests++;throw Error('Unexpected recording request');
    }}});
    // Observe real Web Audio source lifetimes, without an audio device.
    window.liveSources=new Set();
    for(const factory of ['createBufferSource','createOscillator']){
      const original=AudioContext.prototype[factory];
      AudioContext.prototype[factory]=function(...args){
        const node=original.apply(this,args);
        window.liveSources.add(node);
        node.addEventListener('ended',()=>window.liveSources.delete(node),{once:true});
        return node;
      };
    }
  });
  p.setDefaultTimeout(9000);
  const click=s=>p.locator(s).click(),tab=id=>p.locator('#labTab-'+id);
  const quiet=()=>p.waitForFunction(()=>!liveSources.size&&document.querySelector('#audio').paused);
  const active=async id=>{
    assert.equal(await p.locator('#lab [role=tab][aria-selected=true]').count(),1);
    assert.equal(await tab(id).getAttribute('aria-selected'),'true');
    assert.equal(await tab(id).getAttribute('tabindex'),'0');
    assert.equal(await p.locator('#lab [role=tabpanel]:visible').count(),1);
    assert(await p.locator('#labPanel-'+id).isVisible());
  };
  await p.goto(pathToFileURL(join(__dirname,'index.html')).href+'#classic');
  await p.waitForSelector('#scopeStatus:has-text("已重算")');
  const selection=()=>p.locator('#sa,#sb').evaluateAll(nodes=>nodes.map(n=>n.value));
  const initial=await selection();
  const samples=Math.round((+initial[1]-+initial[0])*16000);
  await click('[data-page=lab]');await active('free');
  await click('#labListen');await p.waitForFunction(()=>!document.querySelector('#audio').paused);
  await tab('free').press('ArrowRight');await active('duet');await quiet();
  assert(await p.locator('#duetPlayRef').isDisabled());
  assert(await p.locator('#duetAB').isDisabled());
  await click('#duetCopy');
  await click('#duetPlayTake');await p.waitForFunction(()=>liveSources.size>0);
  await tab('duet').press('End');await active('drill');await quiet();
  await p.locator('#refPitch').selectOption('62');
  await click('#refTone');assert(await p.evaluate(()=>liveSources.size)>0);
  await tab('drill').press('Home');await active('free');await quiet();
  await click('#setA');await click('#setB');const pair=await p.locator('#abbox').textContent();
  await click('[data-ab="0"]');await p.waitForFunction(()=>liveSources.size>0);
  await tab('free').press('ArrowLeft');await active('drill');await quiet();
  await tab('duet').press('Enter');await active('duet');
  const [catalog,wav]=reference();
  await p.locator('#duetFileIndex').setInputFiles(catalog);
  await p.locator('#duetSong').selectOption('1');
  await p.locator('#duetFileRef').setInputFiles(wav);
  await p.waitForFunction(()=>window.VoiceDuet.snapshot().attached);
  await p.locator('#duetPart').selectOption('0');
  await p.locator('#duetTakeStart').fill('.1');
  await p.locator('#duetShift').selectOption('2');
  await click('#duetMatch');await p.locator('#duetLoop').check();
  const identity=()=>p.evaluate(()=>{
    const s=window.VoiceDuet.snapshot();
    return [s.reference?.recordingId,s.attached,s.take?.length,s.refStart,s.takeStart,s.duration,s.shift,s.matched];
  });
  const before=await identity();
  assert.deepEqual(before,[1,true,samples,.2,.1,1.1,2,true]);
  await click('#duetAB');await p.waitForFunction(()=>liveSources.size>0);
  await tab('free').click();await quiet();
  assert.equal(await p.locator('#abbox').textContent(),pair);
  assert.deepEqual(await identity(),before);
  assert(await p.evaluate(()=>window.VoiceDuet.play('ab').then(()=>false,()=>true)));
  await tab('duet').click();
  // Simulate a delayed browser audio resume, then leave before it resolves.
  await p.evaluate(()=>{
    const resume=AudioContext.prototype.resume;
    AudioContext.prototype.resume=()=>new Promise(resolve=>{
      AudioContext.prototype.resume=resume;window.finishResume=resolve;
    });
    window.pendingPlay=window.VoiceDuet.play('ab');
  });
  await tab('free').click();
  assert.equal(await p.evaluate(()=>{finishResume();return pendingPlay}),false);
  await quiet();await tab('duet').click();
  await click('#duetAB');await click('#return');await quiet();
  assert.deepEqual(await selection(),initial);
  await click('[data-page=lab]');await active('duet');
  assert.deepEqual(await identity(),before);
  assert(await p.locator('#duetLoop').isChecked());
  assert.equal(await p.locator('#duetPart').inputValue(),'0');
  await tab('drill').click();assert.equal(await p.locator('#refPitch').inputValue(),'62');
  await click('#return');await click('#voiceExamples');
  await p.waitForSelector('#sectionCompare');await click('#sectionCompare');
  assert.equal(await p.locator('#lab [role=tab]').count(),0);
  assert.match(await p.locator('#lab .pagehead').innerText(),/本次对比/);
  assert(await p.locator('#abrec').isVisible());
  assert.equal(await p.locator('#abbox [data-ab]').count(),1);
  await click('#return');await click('[data-page=lab]');await active('drill');
  await p.setViewportSize({width:390,height:844});
  for(const mode of ['free','duet','drill']){
    await tab(mode).click();await active(mode);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),mode);
  }
  assert.deepEqual(await identity(),before);
  assert.equal(await p.locator('#abbox').textContent(),pair);
  assert.equal(await p.evaluate(()=>micRequests),0);assert.deepEqual(errors,[]);
  console.log('PASS offline practice modes, no reference, keyboard, playback, retained A/B and review.');
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking']});
  try{await check(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
