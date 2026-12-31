'use strict';
// Keep measured pitches intact. Only change the plain-language guidance
// for a dense run of broken connections, never across a rest or missing time.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function checkBreaks() {
  const src = require('node:fs').readFileSync(__dirname + '/archive.js','utf8');
  const code = src.slice(src.indexOf('function practiceTrace('),src.indexOf('// One cursor per mounted')) +
    src.slice(src.indexOf('function tracePoints('),src.indexOf('let lastTrace;'));
  const host = {}, ui = {a:0,b:5,track:{mode:'dry'},devicePixelRatio:1,tm:String,
    midi:f => 69 + 12*Math.log2(f/440),bindTrace:()=>{}};
  require('node:vm').runInNewContext(code,ui);
  const render = (frames,noIssue=true) => {
    ui.practiceTrace({frames,noIssue},host);
    return host.innerHTML.includes('这次可能没测准');
  };
  const series = (pitch,step=1) => Array.from({length:180},(_,i) =>
    Object.freeze({t:step*i/100,f:pitch(i),conf:.94}));
  const alternating = series(i => i%4<2 ? 220 : 330);
  assert(render(alternating),'many short, disconnected lines');
  assert(!render(alternating,false),'keep specific advice');
  assert(!render(series(i => i<90 ? 220 : 440)),'a real leap');
  assert(!render(series(i => 220*2**(Math.floor(i/20)/12))),'a scale');
  assert(!render(series(i => [220,220,0,330,330,0][i%6])),'rests');
  assert(!render(series(i => i%4<2 ? 220 : 330,2)),'missing frames');
  ui.track.mode='mix';
  assert(!render(alternating),'keep the accompaniment warning');
}

function fixture() {
  const sr=16000, length=10*sr, b=Buffer.alloc(44+length*2);
  b.write('RIFF'); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
  b.writeUInt32LE(sr,24); b.writeUInt32LE(2*sr,28);
  b.writeUInt16LE(2,32); b.writeUInt16LE(16,34);
  b.write('data',36); b.writeUInt32LE(2*length,40);
  // Same pitch throughout. Add white noise to just the first five seconds.
  const weights=[1,.62,.36,.21,.12];
  let seed=345509;
  for (let i=0;i<length;i++) {
    const t=i/sr,phase=2*Math.PI*330*t;
    const y=weights.reduce((s,w,k)=>s+w*Math.sin((k+1)*phase+.31*k),0);
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const noise=t<5 ? .306*(seed/4294967296-.5) : 0;
    const env=Math.min(1,i/480,(length-1-i)/480);
    b.writeInt16LE(Math.round(32767*env*(.14*y+noise)),44+2*i);
  }
  return {name:'合成长音.wav',mimeType:'audio/wav',buffer:b};
}

(async () => {
  checkBreaks();
  const browser=await chromium.launch({
    channel:process.env.VT_CHANNEL || (process.platform==='win32'?'msedge':undefined),
    args:['--mute-audio'],chromiumSandbox:process.platform==='win32'
  });
  try {
    const page=await browser.newPage({
      viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:true,offline:true
    });
    page.setDefaultTimeout(18000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>{ errors.push('network');return r.abort(); });
    await page.addInitScript(()=>{
      window.heard=[];
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function (...args) {
        if (this.context instanceof AudioContext) heard.push(args[1]);
        return start.apply(this,args);
      };
    });
    const el=s=>page.locator(s).first();
    await page.goto(pathToFileURL(__dirname+'/index.html').href+'#cover');
    await el('#startImport').click();
    await page.selectOption('#kind','dry');
    await page.setInputFiles('#choose',fixture());
    const title=el('.result-top h1'),legend=el('.result-legend'),slider=el('.trace-seek');
    await el('.result-evidence button').waitFor();
    assert.match(await title.innerText(),/先听听这段录音/);
    assert.match(await el('.result-top p').innerText(),/线断得很碎.*再唱一次/);
    assert.match(await legend.innerText(),/这次可能没测准/);
    assert.doesNotMatch(await legend.innerText(),/线越高/);
    for (const width of [1366,390,320]) {
      await page.setViewportSize({width,height:740});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert(await el('.result-actions .result-retry').isVisible());
    }
    await slider.press('Home');
    await slider.press('PageUp');
    assert.deepEqual(await page.evaluate(()=>heard),[]);
    await slider.press('Enter');
    await page.waitForFunction(()=>heard.length===1);
    assert.equal(await page.evaluate(()=>heard[0]),1);
    await slider.press('Space');
    await el('.result-nav [data-act=next]').click();
    await el('.result-evidence button').waitFor();
    assert.doesNotMatch(await title.innerText(),/先听听这段录音/);
    assert.match(await legend.innerText(),/线越高/);
    await el('.result-nav [data-act=prev]').click();
    await el('.result-evidence button').waitFor();
    assert.match(await title.innerText(),/先听听这段录音/);
    const box=await slider.boundingBox(),count=await page.evaluate(()=>heard.length);
    await page.touchscreen.tap(box.x+box.width*.4,box.y+box.height*.5);
    await page.waitForFunction(n=>heard.length===n+1,count);
    assert(Math.abs(await page.evaluate(()=>heard.at(-1))-2)<.026);
    assert.deepEqual(errors,[]);
    console.log('PASS interrupted trace, normal leaps, rests, real section changes, keyboard and touch');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
