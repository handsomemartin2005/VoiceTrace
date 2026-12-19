// node voice_profile_test.js. Optional offline UI check with Playwright and Edge: add --edge.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync(__dirname+'/app.js','utf8'),ctx={};
const start=app.indexOf('function voiceProfileExclusion('),end=app.indexOf('function voiceProfileReport(',start);
assert(start>0&&end>start);
vm.runInNewContext(app.slice(start,end),ctx);
const profile=rows=>JSON.parse(JSON.stringify(ctx.voiceProfileSummary(rows)));
const name='<img alt="example">'+ 'x'.repeat(70);
const a={name,date:'2026-01-01T00:00:00Z',mode:'dry',ref:0,notes:'private-note',
 stats:{validSeconds:.1,lowHz:100,highHz:200,dynamic:0,cents:0,ms:null}};
const b={...a,date:'2026-01-02T00:00:00Z',stats:{validSeconds:12,lowHz:120,highHz:280,dynamic:14,cents:10,ms:20}};
const c={...b,ref:-9,stats:{validSeconds:1,lowHz:150,highHz:350,dynamic:null,cents:null,ms:null}};
const other={...a,name:'Other'},noRef={...b,ref:null},mix={...b,mode:'mix'},invalid={...a,stats:{...a.stats,validSeconds:0}};
const rows=[a,b,c,other,noRef,mix,invalid],before=JSON.stringify(rows);
const pair=profile([a,b,mix,invalid]);
assert.deepEqual(pair,{count:2,low:110,high:240,level:{value:7,count:2},scores:[
 {name,ref:0,count:2,cents:{value:5,count:2},ms:{value:20,count:1}}
]});
assert.equal(profile([c,a,b]).low,120);
assert.equal(profile([a,b,c]).high,280);
assert.deepEqual(profile(rows).scores.map(g=>[g.name,g.ref,g.count]),[[name,0,2],[name,-9,1],['Other',0,1]]);
assert.deepEqual(profile([noRef]).scores,[]);
assert.deepEqual(profile([c]).level,{value:null,count:0});
assert.deepEqual(profile([c]).scores[0].cents,{value:null,count:0});
assert.deepEqual(profile([c]).scores[0].ms,{value:null,count:0});
for(const stats of [null,{},...[{validSeconds:.09},{lowHz:0},{lowHz:Infinity},{highHz:99},{highHz:NaN}].map(s=>({...a.stats,...s}))]){
 assert.deepEqual(profile([{...a,stats}]),profile([]));
}
assert.deepEqual(profile([{...a,mode:null},mix,invalid]),profile([]));
assert.equal(profile([{...a,get notes(){throw Error('notes read')}}]).count,1);
assert.equal(JSON.stringify(rows),before);
console.log('PASS profile medians, counts, exclusions, missing values, grouping and no history changes.');

async function checkUI(browser){
 const ctx=await browser.newContext({offline:true,permissions:[],serviceWorkers:'block',
  acceptDownloads:false,viewport:{width:1366,height:850}});
 await ctx.route(/^https?:/i,r=>r.abort());
 const p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(9500);
 await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'index.html')).href+'#classic');
 await p.waitForSelector('#scopeStatus:has-text("已重算")');
 await p.evaluate(data=>{historyList=data},rows);
 await p.click('[data-page=history]');
 const state=()=>p.evaluate(()=>[JSON.stringify(historyList),JSON.stringify(localStorage)]);
 const initial=await state();
 const open=()=>p.locator('#voiceProfile').press('Enter'),close=()=>p.keyboard.press('Escape');
 const checks=p.locator('#voiceProfileForm input'),selected=p.locator('#voiceProfileForm :checked');
 const submit=p.locator('#showProfile'),report=p.locator('#profileReport');
 await open();
 assert.equal(await checks.count(),7);
 assert.equal(await selected.count(),0);
 assert(await submit.isDisabled());
 assert(await checks.nth(5).isDisabled()&&await checks.nth(6).isDisabled());
 assert.match(await p.innerText('#voiceProfileForm'),/有效 0\.1 秒[\s\S]*伴奏录音[\s\S]*缺少可靠音高/);
 for(let i=0;i<3;i++)await checks.nth(i).press('Space');
 await submit.press('Enter');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'profileReport');
 assert.match(await report.innerText(),/120 Hz.*280 Hz[\s\S]*7 dB · 2 条/);
 assert.match(await report.innerText(),/5 音分 · 2 条[\s\S]*20 ms · 1 条[\s\S]*参考谱编号 -9[\s\S]*缺失 · 0 条/);
 assert.equal(await p.locator('#voiceProfileForm img').count(),0);
 assert((await report.innerText()).includes(name));
 assert(!(await p.innerText('#voiceProfileForm')).includes('private-note'));
 await checks.first().uncheck();
 assert.equal(await report.innerText(),'');
 await close();
 assert.deepEqual(await state(),initial);
 await p.setViewportSize({width:390,height:844});
 await p.fill('#hfilter','IMG');
 await open();
 assert.equal(await checks.count(),6);
 assert.equal(await selected.count(),0);
 await checks.first().check();await submit.click();
 assert.match(await report.innerText(),/100 Hz.*200 Hz/);
 assert(await p.evaluate(()=>['dialog','voiceProfileForm','profileReport'].every(id=>{
  const el=document.getElementById(id);return el.scrollWidth<=el.clientWidth+1;
 })));
 await close();
 assert.deepEqual(await state(),initial);
 p.once('dialog',d=>d.accept());
 await p.locator('[data-remove]').first().click();
 await open();
 assert.equal(await checks.count(),5);
 assert.equal(await selected.count(),0);
 await checks.first().check();await submit.click();
 assert.match(await report.innerText(),/120 Hz.*280 Hz/);
 await close();
 await p.fill('#hfilter','none');
 await open();
 assert.match(await p.innerText('#mbody'),/没有记录/);
 assert.equal(await checks.count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS offline Edge profile keyboard, narrow view, escaping, filter, deletion and empty state.');
}
if(process.argv.includes('--edge')){
 const {chromium}=require('playwright');
 (async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking']});
  try{await checkUI(browser)}finally{await browser.close()}
 })().catch(e=>{console.error(e);process.exitCode=1});
}
