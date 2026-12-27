'use strict';
// Real WAV decoding and section analysis. Only the spectrum changes in the
// middle of the first tone. The second section contains a real octave leap.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function checkShading() {
  const src = require('node:fs').readFileSync(__dirname + '/archive.js','utf8');
  const code = src.slice(src.indexOf('function practiceTrace('),src.indexOf('// One cursor per mounted')) +
    src.slice(src.indexOf('function tracePoints('),src.indexOf('let lastTrace;'));
  const host = {}, ui = {a:0,b:359,track:{mode:'dry'},devicePixelRatio:1,tm:String,
    midi:f => 69 + 12*Math.log2(f/440),bindTrace:(_,points) => {ui.points=points;}};
  require('node:vm').runInNewContext(code,ui);
  const render = frames => {
    ui.practiceTrace({frames},host);
    return host.innerHTML.match(/<path d="([^"]+)"/)?.[1];
  };
  const frames = Array.from({length:35900}, (_,i) => Object.freeze({
    t:i/100,f:220,conf:.9,octaveUncertain:i%2 === 1
  }));
  const line = render(frames.map(({t,f,conf}) => ({t,f,conf})));
  assert(line && !host.innerHTML.includes('trace-uncertain'));
  assert.equal(render(frames),line);
  const hatch = host.innerHTML.match(/class="trace-uncertain"[^>]*\sd="([^"]+)"/);
  assert(hatch && hatch[1].split('M').length-1 <= 500);
  assert.equal(ui.points.filter(p=>p.uncertain).length,17950);
  ui.track.mode='mix';
  assert.equal(render(frames),line);
  assert(!host.innerHTML.includes('trace-uncertain'));
  ui.track.mode='dry';
  render([{t:0,f:0,conf:0,octaveUncertain:true},{t:.01,f:220,conf:.2,octaveUncertain:true}]);
  assert(!host.innerHTML.includes('trace-uncertain') && !host.innerHTML.includes('斜纹'));
}
checkShading();

function fixture(kind) {
  const length = 10 * 16000, b = Buffer.alloc(44 + length * 2);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(length * 2, 40);
  const normal = [1,.62,.36,.21,.12], dominant = [.2,1,.09,.16];
  for (let i = 0; i < length; i++) {
    const t = i / 16000, phase = 2 * Math.PI * (t < 7.5 ? 220 : 440) * t;
    const weights = t >= 1.1 && t < 2.6 ? dominant : normal;
    const x = weights.reduce((sum,c,k) => sum + c * Math.sin((k+1)*phase + .31*k), 0);
    const env = Math.min(1,i/600,(length-i-1)/600);
    b.writeInt16LE(Math.round(5100 * env * x), 44 + i * 2);
  }
  return {name:'合成对照-' + kind + '.wav',mimeType:'audio/wav',buffer:b};
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'], chromiumSandbox: process.platform === 'win32'
  });
  try {
    const page = await browser.newPage({
      viewport:{width:390,height:844}, reducedMotion:'reduce', hasTouch:true, offline:true
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push('network'); return r.abort(); });
    await page.addInitScript(() => {
      window.traceProbe = {reports:[],starts:[],requests:0};
      const send = Worker.prototype.postMessage, start = AudioBufferSourceNode.prototype.start;
      Worker.prototype.postMessage = function (m,...args) {
        // Recommendations run independently from the current section.
        if (m.recheck && !m.ctx?.source?.startsWith('practice-pick-')) {
          traceProbe.requests++;
          this.addEventListener('message', e => {
            const f = e.data?.out?.frames;
            if (f) traceProbe.reports.push(f.filter(p => p.octaveUncertain).map(p => p.t));
          });
        }
        return send.call(this,m,...args);
      };
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.context instanceof AudioContext) traceProbe.starts.push(args[1]);
        return start.apply(this,args);
      };
    });
    page.setDefaultTimeout(20000);
    const el = s => page.locator(s).first();
    const load = async kind => {
      await page.goto('about:blank');
      await page.goto(pathToFileURL(__dirname + '/index.html').href + '#cover');
      await el('#startImport').click();
      await page.selectOption('#kind',kind);
      await page.setInputFiles('#choose', fixture(kind));
      await el('.result-evidence button').waitFor();
    };
    await load('dry');
    const plot = el('.result-plot'), slider = el('.trace-seek');
    const flagged = await page.evaluate(() => traceProbe.reports.at(-1));
    assert.equal(flagged.filter(t => t >= 1.2 && t < 2.5).length,130);
    assert.match(await el('.result-legend').innerText(),/斜纹.*可能没测准/);
    const marks = plot.locator('.trace-uncertain');
    assert.equal(await marks.count(),1);
    const span = await marks.evaluate(n => {const r = n.getBBox();return [r.x,r.x+r.width]});
    assert(span[0] >= 205 && span[0] < 240 && span[1] > 500 && span[1] <= 535);
    assert.match(await plot.locator('svg').getAttribute('aria-label'),/可能没测准/);
    const count = await page.evaluate(() => traceProbe.requests);
    for (const width of [1366,390,320]) {
      await page.setViewportSize({width,height:768});
      assert(await el('.result-legend').evaluate(e => e.scrollWidth <= e.clientWidth + 1));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await slider.press('Home');
    assert.doesNotMatch(await slider.getAttribute('aria-valuetext'), /可能没测准/);
    await slider.press('PageUp');
    await slider.press('PageUp');
    assert.match(await slider.getAttribute('aria-valuetext'), /00:02\.00.*可能没测准/);
    assert.equal(await page.evaluate(() => traceProbe.starts.length),0);
    await slider.press('Enter');
    await page.waitForFunction(() => traceProbe.starts.length === 1);
    assert.equal(await page.evaluate(() => traceProbe.starts[0]),2);
    assert.equal(await page.evaluate(() => traceProbe.requests),count);
    await slider.press('Space');
    await el('.result-nav [data-act=next]').click();
    await el('.result-evidence button').waitFor();
    assert.equal(await marks.count(),0);
    assert.doesNotMatch(await el('.result-legend').innerText(),/斜纹/);
    assert(await plot.locator('path').count() > 0);
    await el('.result-nav [data-act=prev]').click();
    await marks.waitFor({state:'attached'});
    const beforeTap = await page.evaluate(() => traceProbe.starts.length);
    const box = await slider.boundingBox();
    await page.touchscreen.tap(box.x + box.width*.4,box.y + box.height*.45);
    await page.waitForFunction(n => traceProbe.starts.length === n + 1,beforeTap);
    assert(Math.abs(await page.evaluate(() => traceProbe.starts.at(-1))-2) < .025);
    await load('mix');
    assert.equal(await marks.count(),0);
    assert.match(await el('.result-legend').innerText(),/伴奏/);
    assert.deepEqual(errors,[]);
    console.log('PASS flagged pitch, real leap, range changes, mixed input, keyboard and touch');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
