'use strict';
// Optional offline browser test: node lyric_notes_test.cjs (Playwright + Edge).
// A fresh, disposable browser context holds only synthetic audio and test notes.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const url=require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'index.html')).href+'#classic';
const memo=i=>'[data-wordmemo="'+i+'"]';
const special='提醒 <b>& " \' </textarea><script>bad()</script>\n再来一次';
async function fixture(p,variant=0){
 const id=await p.evaluate(async variation=>{
   const x=Float32Array.from({length:25600},(_,i)=>.25*Math.sin(2*Math.PI*250*i/16000));
   x[254]+=variation*.01; // Same name, length and old sparse source ID.
   const demoWords=[.1,.8].map(start=>({text:'甲',source:'逐字时间',start,end:start+.7}));
   await loadTake(x,'合成同名.wav','dry',{demo:true,words:demoWords});
   return source;
 },variant);
 await p.locator('#tabs [data-tab="words"]').click();
 assert.equal(await p.locator('[data-wordmemo]').count(),2);
 return id;
}
async function edit(p,i,expected){
 await p.locator(memo(i)).press('Enter');
 await p.waitForFunction(()=>!!document.querySelector('#lyricMemo:enabled'));
 assert.equal(await p.locator('#lyricMemo').inputValue(),expected);
}
async function save(p,text){
 await p.fill('#lyricMemo',text);
 await p.click('#memoSave');await p.locator('#dialog').waitFor({state:'hidden'});
}
async function records(p){
 return p.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('VoiceTrace.LyricNotes.1');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
     const db=open.result,tx=db.transaction('notes'),store=tx.objectStore('notes');
     const keys=store.getAllKeys(),values=store.getAll();
     tx.oncomplete=()=>resolve({keys:keys.result,values:values.result});
     db.close();
   };
 }));
}
async function test(browser){
 const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:false});
 const errors=[];
 await ctx.route('**/*',r=>/^(file|blob|data):/.test(r.request().url())?r.continue():r.abort());
 await ctx.addInitScript(()=>{
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{throw Error('No microphone')};
 });
 async function fresh(){
   const p=await ctx.newPage();p.on('pageerror',err=>errors.push(String(err)));
   p.setDefaultTimeout(45000);await p.goto(url);
   await p.waitForFunction(()=>!!window.checkedSegment?.());
   return p;
 }
 const p=await fresh(),id=await fixture(p);
 assert.ok(await p.evaluate(()=>$('rows').scrollWidth<=$('rows').clientWidth));
 assert.ok(!(await p.evaluate(async()=>(await indexedDB.databases()).some(d=>d.name==='VoiceTrace.LyricNotes.1'))));
 await edit(p,0,'');await p.fill('#lyricMemo','未保存');await p.click('#memoCancel');
 assert.equal((await records(p)).keys.length,0);
 await edit(p,0,'');await save(p,special);
 await edit(p,1,'');await save(p,'第二个字');
 const data=await records(p);assert.deepEqual(data.values.sort(),[special,'第二个字'].sort());
 assert.ok(data.keys.every(k=>/^[a-f0-9]{64}:[a-f0-9]{64}$/.test(k)));
 assert.ok(await p.evaluate(()=>!JSON.stringify([words,historyList,marks,templates,localStorage]).includes('再来一次')));
 await p.waitForFunction(()=>!selection||!segTask);
 const exported=await p.evaluate(async()=>{
   const native=download,files=[];
   download=(name,data)=>files.push(new Blob([data]));
   try{
     saveSession();$('export').click();$('json').click();$('report').click();close();
     const texts=await Promise.all(files.map(f=>f.text()));
     return {count:files.length,leaked:texts.some(s=>s.includes('再来一次')||s.includes('第二个字'))};
   }finally{download=native}
 });
 assert.deepEqual(exported,{count:3,leaked:false});
 await p.close();
 const a=await fresh();await fixture(a);await edit(a,0,special);
 await save(a,'修改后');
 await a.evaluate(()=>{words[0].end=.71;rows()});
 await edit(a,0,'');await a.click('#memoCancel');
 await a.evaluate(()=>{words[0].end=.1+.7;rows()});
 await edit(a,0,'修改后');await a.click('#memoCancel');
 assert.equal(await fixture(a,1),id);
 await edit(a,0,'');await save(a,'同名另一轨');
 const b=await fresh();await b.setViewportSize({width:1366,height:768});await fixture(b,1);
 await edit(a,0,'同名另一轨');await edit(b,0,'同名另一轨');
 await save(a,'另一页的新内容');
 await b.fill('#lyricMemo','旧页草稿');await b.click('#memoSave');
 await b.waitForFunction(()=>$('lyricMemoStatus')?.textContent.includes('未覆盖'));
 assert.equal(await b.inputValue('#lyricMemo'),'旧页草稿');await b.click('#memoCancel');
 await edit(b,0,'另一页的新内容');
 b.once('dialog',dialog=>dialog.dismiss());await b.click('#memoDelete');await b.click('#memoCancel');
 await edit(b,0,'另一页的新内容');
 b.once('dialog',dialog=>dialog.accept());await b.click('#memoDelete');
 await edit(b,0,'');await save(b,'另一录音保留');
 await fixture(a);
 await edit(a,0,'修改后');
 await a.evaluate(()=>{
  const proto=IDBObjectStore.prototype;
  window.restorePut=proto.put;
  proto.put=function(){this.transaction.abort()};
 });
 await a.fill('#lyricMemo','失败草稿');await a.click('#memoSave');
 await a.waitForFunction(()=>$('lyricMemoStatus')?.textContent.includes('写入失败'));
 assert.equal(await a.inputValue('#lyricMemo'),'失败草稿');await a.click('#memoCancel');
 await a.evaluate(()=>{IDBObjectStore.prototype.put=window.restorePut});
 await edit(a,0,'修改后');
 a.once('dialog',dialog=>dialog.accept());await a.click('#memoClear');
 await a.locator('#dialog').waitFor({state:'hidden'});
 assert.deepEqual((await records(a)).values,['另一录音保留']);
 await a.evaluate(()=>{
   const proto=IDBFactory.prototype;
   window.restoreOpen=proto.open;
   proto.open=()=>{throw new DOMException('denied','SecurityError')};
 });
 await a.click(memo(0));
 await a.waitForFunction(()=>$('lyricMemoStatus')?.textContent.includes('无法读取'));
 assert.ok(await a.isDisabled('#memoSave'));await a.click('#memoCancel');
 await a.evaluate(()=>{IDBFactory.prototype.open=window.restoreOpen});
 await fixture(a,1);
 await a.evaluate(()=>{
   const real=crypto.subtle.digest.bind(crypto.subtle);
   crypto.subtle.digest=(...args)=>new Promise(resolve=>{window.releaseHash=()=>{crypto.subtle.digest=real;resolve(real(...args))}});
 });
 await a.click(memo(0));
 await a.waitForFunction(()=>!!window.releaseHash);
 await a.click('#memoCancel');await fixture(a);
 await a.evaluate(()=>window.releaseHash());
 await edit(a,0,'');await a.click('#memoCancel');
 assert.deepEqual((await records(a)).values,['另一录音保留']);
 assert.deepEqual(errors,[]);await ctx.close();
 console.log('PASS explicit notes, isolated recordings and words, reopen, concurrent edits, failures, clear and pending switch.');
}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']});
 try{await test(browser)}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
