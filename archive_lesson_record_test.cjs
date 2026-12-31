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
    await page.addInitScript(() => {
      const mic = window.mic = {calls: 0, deny: true, sources: new Set(), tracks: []};
      const proto = AudioBufferSourceNode.prototype, start = proto.start, stop = proto.stop;
      proto.start = function (...args) {
        if (this.loop) mic.sources.add(this);
        return start.apply(this, args);
      };
      proto.stop = function (...args) {
        mic.sources.delete(this);
        return stop.apply(this, args);
      };
      const record = MediaRecorder.prototype.start;
      MediaRecorder.prototype.start = function (...args) {
        mic.startedAt = null;
        this.addEventListener('start', () => { mic.startedAt = mic.ctx.currentTime; }, {once: true});
        return record.apply(this, args);
      };
      Object.defineProperty(navigator, 'mediaDevices', {value: {
        async getUserMedia() {
          mic.calls++;
          mic.overlap ||= mic.sources.size > 0;
          if (mic.deny) throw new DOMException('', 'NotAllowedError');
          const ctx = mic.ctx ??= new AudioContext();
          await ctx.resume();
          const out = ctx.createMediaStreamDestination(), tone = ctx.createOscillator();
          const volume = ctx.createGain();
          volume.gain.value = .15;
          tone.frequency.value = 234;
          tone.connect(volume).connect(out);
          tone.start();
          mic.tracks.push(out.stream.getAudioTracks()[0]);
          return out.stream;
        },
      }});
    });
    for (const hash of ['#cover', '#archive']) {
      await page.goto('about:blank');
      await go(hash);
      const open = async () => {
        if (hash === '#cover') await hit('#cover #startDemo');
        else {
          await hit('header [data-act=settings]');
          await hit('#tryLesson');
        }
      };
      const record = el('#pitchLesson [data-lesson-record]');
      await open();
      assert.equal(await record.isVisible(), false);
      await hit('[data-step="2"]');
      await record.waitFor();
      await hit('#pitchLesson [data-listen]');
      assert.deepEqual(await page.evaluate(() => [mic.calls, mic.sources.size]), [0,1]);
      await record.press('Enter');
      await el('#popup [role=alert]').waitFor();
      assert.deepEqual(await page.evaluate(() => [mic.calls, mic.sources.size, mic.overlap]), [1,0,false]);
      await page.keyboard.press('Escape');
      assert(await el(hash === '#cover' ? '#cover' : '.identity h1').isVisible());
      await open();
      await hit('[data-step="2"]');
      await record.click();
      await el('#popup [role=alert]').waitFor();
      await page.evaluate(() => { mic.deny = false; });
      await hit('#popup [data-act=quickRecord]');
      await el('#quickFinish').waitFor();
      // Wall time includes any stall in the virtual microphone's audio graph.
      await page.waitForFunction(() => Number.isFinite(mic.startedAt) &&
        mic.ctx.currentTime - mic.startedAt >= 1.5 && !document.querySelector('#quickFinish')?.disabled);
      await hit('#quickFinish');
      await el('.local-result .result-evidence button').waitFor();
      assert.match(await el('.result-source').innerText(), /清唱录音/);
      assert.doesNotMatch(await el('.local-result').innerText(), /最后一个音往下滑了|暮色航线|对比两遍/);
      assert(await page.evaluate(() => mic.tracks.every(t => t.readyState === 'ended')));
    }
    assert.deepEqual(errors, []);
    console.log('PASS lesson handoff, explicit permission, no overlap, cancel, retry and independent recording');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
