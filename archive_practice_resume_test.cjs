// Offline regression using Playwright and a Chromium browser.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'], chromiumSandbox: process.platform === 'win32',
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push('unexpected network request'); return r.abort(); });
    const go = hash => page.goto(pathToFileURL(__dirname + '/index.html').href + hash);
    const el = s => page.locator(s);
    const hit = s => el(s).click();
    function clip(name,seconds,mode='sweep'){
     const rate=16000,N=Math.round(rate*seconds),wav=Buffer.alloc(44+2*N);
     wav.write('RIFF');wav.writeUInt32LE(36+2*N,4); wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(2*rate,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2*N,40);
     for(let i=0;i<N;i++){
      const t=i/rate, f=mode==='tone'||mode==='clipped'?223*t:200*t+4*t*t;
      const val=mode==='silent'?0:(mode==='clipped'?1.48:.32)*Math.sin(2*Math.PI*f);
      wav.writeInt16LE(Math.round(32767*Math.min(1,Math.max(-1,val))),44+i*2);
     }
     return {name:name+'.wav',mimeType:'audio/wav',buffer:wav};
    }
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      window.played = [];
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.context instanceof AudioContext) {
          window.lastPcm = this.buffer;
          played.push({start:args[1], duration:args[2], speed:this.playbackRate.value});
        }
        return start.apply(this, args);
      };
    });
    for (const width of [1366,390]) {
      await page.setViewportSize({width,height:768});
      await page.goto('about:blank');
      await go('#cover');
      await hit('#cover #startImport');
      await page.setInputFiles('#choose',clip('take', 4));
      await el('.result-evidence button').waitFor();
      for (const key of ['resultListen','resultLoop']) {
        const button = el('.result-actions [data-act=' + key + ']');
        const last = () => page.evaluate(() => played.at(-1));
        await button.click();
        const first = await last();
        await page.evaluate(() => { window.originalPcm = window.lastPcm; });
        await page.waitForFunction(x => +document.querySelector('#progress').value > x + .2, first.start);
        await button.click();
        const paused = await el('#progress').evaluate(e => +e.value);
        assert.match(await button.innerText(), /继续/);
        assert.equal(await el('[data-act=resultMore]').getAttribute('aria-expanded'), 'false');
        await hit('[data-act=resultSpeed]');
        await button.press('Enter');
        await page.locator('body.running').waitFor();
        const resume = await last();
        assert.equal(resume.start, 0, 'only the remaining audio is rendered');
        assert.equal(resume.speed, 1);
        const resumedAt = first.start + first.duration - resume.duration * .75;
        assert(Math.abs(resumedAt - paused) < .015);
        assert(await page.evaluate(at => {
          const original = window.originalPcm.getChannelData(0);
          const resumed = window.lastPcm.getChannelData(0);
          const i = Math.round(at * 16000);
          return resumed.subarray(0, 128).every((v, j) => v === original[i + j]);
        }, resumedAt), 'resume starts at the same original samples and ends at the original boundary');
        await page.waitForFunction(t => +document.querySelector('#progress').value > t + .1, paused);
        await button.click();
        await hit('[data-act=resultSpeed]');
      }
      await hit('[data-act=resultListen]');
      assert.match(await el('[data-act=resultLoop]').innerText(), /循环练这句/);
      await page.waitForFunction(() => !document.body.classList.contains('running'));
      assert.doesNotMatch(await el('[data-act=resultListen]').innerText(), /暂停|继续/);
      await hit('[data-act=resultMore]');
      assert.equal(await el('[data-act=resultMore]').getAttribute('aria-expanded'), 'true');
    }
    assert.deepEqual(errors, []);
    console.log('PASS resume exact clip, original end, playback rate, controls and keyboard');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
