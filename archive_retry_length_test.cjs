// Offline browser regression. Use generated WAV files and replace only the
// microphone device. The recorder, analysis, comparisons and player are real.
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

function fixture(seconds) {
  const frames = Math.round(seconds * 16000), wav = Buffer.alloc(44 + frames * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++)
    wav.writeInt16LE(Math.round(7000 * Math.sin(440 * Math.PI * i / 16000)), 44 + 2 * i);
  return { name:'合成测试.wav', mimeType:'audio/wav', buffer:wav };
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.VT_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args: ['--mute-audio'], chromiumSandbox: process.platform === 'win32',
  });
  try {
    const page = await browser.newPage({viewport:{width:1366,height:768}, reducedMotion:'reduce', hasTouch:true});
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => { errors.push('network'); return r.abort(); });
    const el = s => page.locator(s).first(), hit = s => el(s).click();
    await page.addInitScript(() => {
      const m = window.audioProbe = {calls:0, tracks:[], playing:new Set(), played:[], pairs:[]};
      const audio = AudioBufferSourceNode.prototype, start = audio.start, stop = audio.stop;
      audio.start = function (...args) {
        if (this.context instanceof AudioContext) {
          m.played.push(this.buffer.duration);
          m.playing.add(this);
          this.addEventListener('ended', () => m.playing.delete(this));
        }
        return start.apply(this,args);
      };
      audio.stop = function (...args) {
        m.playing.delete(this);
        return stop.apply(this,args);
      };
      const record = MediaRecorder.prototype.start;
      MediaRecorder.prototype.start = function (...args) {
        m.began = null;
        this.addEventListener('start', () => { m.began = m.ctx.currentTime; }, {once:true});
        return record.apply(this,args);
      };
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (data, ...args) {
        if (data.retryCompare) m.pairs.push([data.previous[0].t, data.previous.at(-1).t, data.previous.length]);
        return send.call(this, data, ...args);
      };
      Object.defineProperty(navigator,'mediaDevices',{value:{
        async getUserMedia() {
          m.calls++;
          m.overlap ||= m.playing.size > 0;
          const ctx = m.ctx ??= new AudioContext();
          await ctx.resume();
          const out = ctx.createMediaStreamDestination(), tone = ctx.createOscillator(), gain = ctx.createGain();
          gain.gain.value = .16;
          tone.connect(gain).connect(out);
          tone.start();
          m.tracks.push(out.stream.getAudioTracks()[0]);
          return out.stream;
        },
      }});
    });
    const calls = () => page.evaluate(() => audioProbe.calls);
    const popup = el('#popup'), picker = el('.retry-picker'), slider = el('#retryFrom');
    const retry = el('.result-retry'), end = el('[data-boundary=end]');
    const times = () => el('.result-source .times').innerText();
    const wholeTake = async samples => {
      await hit('header [data-act=import]');
      await el('#importTarget input[value=home]').check();
      await page.setInputFiles('#choose',fixture(samples/16000));
      await popup.waitFor({state:'hidden'});
      await hit('header [data-act=studio]');
      if (await el('[data-layout=pro]').isVisible()) await hit('[data-layout=pro]');
      await end.press('End');
      await hit('.albumtop [data-act=feedback]');
      await retry.waitFor();
    };
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#archive');
    await wholeTake(320000);
    assert.equal(await retry.innerText(), '再唱一次');
    await retry.click();
    await el('#quickFinish').waitFor();
    assert.equal(await calls(), 1);
    await page.keyboard.press('Escape');
    await popup.waitFor({state:'hidden'});

    await wholeTake(320001);
    assert.equal(await retry.innerText(), '选一句再唱');
    await retry.click();
    await picker.waitFor();
    assert.equal(await slider.getAttribute('max'), '240001');
    assert.equal(await calls(), 1, 'no permission request to choose a phrase');
    assert.deepEqual(await page.evaluate(() => audioProbe.played), []);
    await page.keyboard.press('Escape');
    await popup.waitFor({state:'hidden'});

    await wholeTake(400000);
    const full = await times();
    await retry.click();
    await slider.press('End');
    assert.equal(await slider.getAttribute('aria-valuetext'), '00:20.00 – 00:25.00');
    await slider.press('ArrowLeft');
    assert.equal(await slider.getAttribute('aria-valuetext'), '00:19.90 – 00:24.90');
    await hit('[data-preview]');
    assert.equal(await page.evaluate(() => audioProbe.playing.size), 1);
    await page.keyboard.press('Escape');
    await popup.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(() => audioProbe.playing.size), 0);
    assert.equal(await times(), full, 'cancel preserves the original selection');
    await hit('[data-act=resultMore]');
    await hit('footer [data-act=mute]');
    await hit('[data-act=resultMore]');
    await retry.click();
    assert.match(await el('[data-preview]').innerText(), /恢复到/);
    await hit('[data-preview]');
    assert.deepEqual(await page.evaluate(() => audioProbe.played), [5], 'unmute is silent');
    assert.equal(await picker.evaluate(n => n.getAnimations({subtree:true}).length), 0);
    for (const [width,height] of [[1366,768], [390,844], [320,568]]) {
      await page.setViewportSize({width,height});
      assert(await picker.evaluate(n => {
        const d = n.closest('dialog');
        return d.scrollWidth <= d.clientWidth + 1 && n.querySelector('[data-record]').getBoundingClientRect().bottom <= innerHeight &&
          [...n.querySelectorAll('button, input')].every(b => b.getBoundingClientRect().height >= 44);
      }), 'usable controls at ' + width);
    }
    await slider.press('Home');
    await el('.retry-window [data-step="1"]').tap();
    assert.equal(await slider.getAttribute('aria-valuetext'), '00:05.00 – 00:10.00');
    await el('[data-preview]').tap();
    await el('.retry-window [data-step="-1"]').tap();
    assert.equal(await page.evaluate(() => audioProbe.playing.size), 0);
    await slider.press('End');
    await el('[data-preview]').tap();
    await el('[data-record]').tap();
    await el('#quickFinish').waitFor();
    assert.equal(await calls(), 2, 'one explicit request for this take');
    assert.match(await el('.quickCapture').innerText(), /00:20\.00 – 00:25\.00/);
    assert.equal(await page.evaluate(() => audioProbe.overlap), false);
    await page.waitForFunction(() => Number.isFinite(audioProbe.began) &&
      audioProbe.ctx.currentTime - audioProbe.began >= 1.6);
    await hit('#quickFinish');
    await popup.waitFor({state:'hidden'});
    await el('.retry-summary button:enabled').waitFor();
    assert.doesNotMatch(await el('.retry-summary').innerText(), /选段太长/);
    assert.deepEqual(await page.evaluate(() => audioProbe.pairs), [[20,24.99,500]]);
    assert(await page.evaluate(() => audioProbe.tracks.every(t => t.readyState === 'ended')));
    assert.deepEqual(errors, []);
    console.log('PASS 20s vs one more sample, preview, mute, cancel, 320px, exact retry bounds and no overlap');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
