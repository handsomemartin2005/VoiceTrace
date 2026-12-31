// Offline browser timing test with an in-memory stream and real MediaRecorder.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({
    channel:process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    chromiumSandbox:process.platform === 'win32', args:['--mute-audio']
  });
  try {
    const page = await browser.newPage({offline:true, reducedMotion:'reduce', viewport:{width:320,height:568}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(20000);
    await page.addInitScript(() => {
      const sim = window.captureTest = { shift:0, played:0, opens:0, stopped:0, tracks:[] };
      const now = performance.now.bind(performance);
      performance.now = () => now() + sim.shift;
      const connect = AudioContext.prototype.createMediaStreamSource;
      AudioContext.prototype.createMediaStreamSource = function (...args) {
        const input = connect.apply(this, args);
        // Only the elapsed clock observed by the UI is controlled.
        Object.defineProperty(this, 'currentTime', { configurable:true, get:() => sim.played });
        return input;
      };
      const start = MediaRecorder.prototype.start, stop = MediaRecorder.prototype.stop;
      MediaRecorder.prototype.start = function (...args) {
        this.addEventListener('start', () => {
          sim.started = sim.ctx.currentTime;
          sim.opens++;
        });
        return start.apply(this, args);
      };
      MediaRecorder.prototype.stop = function (...args) {
        sim.stopped++;
        return stop.apply(this, args);
      };
      Object.defineProperty(navigator, 'mediaDevices', { value:{
        async getUserMedia() {
          const ctx = sim.ctx ??= new AudioContext();
          await ctx.resume();
          const target = ctx.createMediaStreamDestination(), tone = ctx.createOscillator(), gain = ctx.createGain();
          gain.gain.value = .17;
          tone.connect(gain);
          gain.connect(target);
          tone.start();
          sim.tracks.push(target.stream.getAudioTracks()[0]);
          return target.stream;
        },
      }});
    });
    const open = async n => {
      await page.locator('#startRecord').click();
      await page.waitForFunction(n => captureTest.opens === n, n);
    };
    const clock = page.locator('.quickCapture time');
    const finish = page.locator('#quickFinish');
    const stopped = n => page.evaluate(n => captureTest.stopped === n &&
      captureTest.tracks.every(t => t.readyState === 'ended'), n);
    await page.goto(pathToFileURL(__dirname + '/index.html').href);
    await open(1);
    await page.evaluate(() => { captureTest.shift = 2200; captureTest.played = .63; });
    await page.waitForFunction(() => /还剩 (1[0-8]|[1-9]) 秒/.test(document.querySelector('.micLeft').textContent));
    assert.equal(await clock.innerText(), '00:00', 'a wall clock jump is not captured sound');
    await page.evaluate(() => { captureTest.played = 1.02; });
    await clock.filter({hasText:'00:01'}).waitFor();
    await page.waitForFunction(() => captureTest.ctx.currentTime - captureTest.started > 1.5);
    await finish.click();
    assert(await stopped(1));
    await page.locator('.result-evidence button').waitFor();
    await page.locator('.result-retry').click();
    await page.waitForFunction(() => captureTest.opens === 2);
    await page.evaluate(() => { captureTest.shift += 16500; });
    await page.locator('.quickCapture[data-ending]').waitFor();
    assert.equal(await clock.innerText(), '00:00');
    assert.match(await page.locator('.micLeft').innerText(), /还剩 [1-5] 秒/);
    await page.evaluate(() => { captureTest.shift += 5000; });
    await page.waitForFunction(() => captureTest.stopped === 2);
    assert(await stopped(2), 'the 20-second wall-clock limit must stop a stalled input');
    assert.deepEqual(errors, []);
    console.log('PASS independent recording time, immediate stop, retry and 20 s limit.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
