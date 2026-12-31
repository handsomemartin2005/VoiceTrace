// Offline Edge, a synthetic source and real MediaRecorder. No device access.
'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({
      offline: true, reducedMotion: 'no-preference', viewport: { width: 320, height: 568 },
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await page.addInitScript(() => {
      const mic = window.testMic = { fail: true, tracks: [], animations: [] };
      document.addEventListener('animationstart', e => mic.animations.push(e.animationName));
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
        async getUserMedia() {
          if (mic.fail) throw new DOMException('', 'NotAllowedError');
          const ctx = mic.ctx ??= new AudioContext();
          await ctx.resume();
          const out = ctx.createMediaStreamDestination();
          const wave = ctx.createOscillator(), volume = mic.volume = ctx.createGain();
          volume.gain.value = 0;
          wave.connect(volume);
          volume.connect(out);
          wave.start();
          mic.tracks.push(out.stream.getAudioTracks()[0]);
          return out.stream;
        },
      } });
      const decode = AudioContext.prototype.decodeAudioData;
      AudioContext.prototype.decodeAudioData = function (...args) {
        if (mic.badAudio) return Promise.reject(new Error('simulated audio error'));
        return decode.apply(this, args);
      };
      const now = performance.now.bind(performance);
      performance.now = () => now() + (mic.elapsed || 0);
    });
    await page.goto(pathToFileURL(__dirname + '/index.html').href + '#feedback');
    const el = s => page.locator(s);
    const popup = el('#popup[open]');
    const open = async () => {
      await el('header [data-act=import]').click();
      await popup.locator('[data-act=quickRecord]').click();
    };
    const finished = () => page.waitForFunction(() => testMic.tracks.every(t => t.readyState === 'ended'));
    const finish = el('#quickFinish');
    const cancel = async () => {
      if (await el('.quickCapture').isVisible()) {
        assert(await popup.evaluate(d => [...d.querySelectorAll('button:not([hidden])')].every(b => {
          const box = b.getBoundingClientRect();
          return box.width >= 44 && box.height >= 44;
        })));
        if (await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.classList.contains('quiet')))
          assert.equal(await glow(), 'none');
      }
      await popup.getByRole('button', { name: '取消', exact: true }).click();
      await finished();
    };
    const hearing = async () => {
      await page.evaluate(() => { testMic.volume.gain.value = .2; });
      await el('.quickCapture[data-input=signal]').waitFor();
      assert.match(await popup.innerText(), /收到声音/);
    };
    const hasAnimation = name => page.evaluate(n => testMic.animations.includes(n), name);
    const level = () => el('.quickCapture progress').evaluate(n => n.value);
    const glow = () => el('.quickMic').evaluate(n => getComputedStyle(n, '::before').transform);

    await open();
    await popup.getByText(/地址栏/).waitFor();
    assert(await popup.locator('[data-act=import]').isVisible());
    await page.evaluate(() => { testMic.fail = false; });
    await popup.locator('[data-act=quickRecord]').click();
    await finish.waitFor();
    await el('.quickCapture[data-input=quiet]').waitFor();
    assert.match(await popup.innerText(), /靠近麦克风/);
    assert.equal(await level(), 0);
    await page.evaluate(() => { testMic.volume.gain.value = .004; });
    await el('.quickCapture[data-input=signal]').waitFor();
    await page.waitForTimeout(360);
    const soft = await level();
    assert(soft > .17 && soft < .24, 'a quiet peak must fill more than one pixel');
    const dim = await glow();
    assert.notEqual(dim, 'none');
    await hearing();
    await page.waitForTimeout(400);
    const loud = await level();
    assert(loud > .71 && loud < .81 && loud > soft);
    assert.notEqual(await glow(), dim);
    await page.evaluate(() => { testMic.volume.gain.value = 0; });
    await page.waitForTimeout(420);
    assert.equal(await level(), 0);
    assert.equal(await el('.quickCapture').getAttribute('data-input'), 'signal', 'allow a short pause');
    await hearing();
    await page.waitForFunction(() => testMic.animations.includes('vt-input-ring'));
    await page.evaluate(() => {
      testMic.updates = 0;
      new MutationObserver(records => testMic.updates += records.length)
        .observe(document.querySelector('.micHint'), { childList: true });
    });
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => testMic.updates), 0, 'no live message on every tick');
    const interrupt = muted => page.evaluate(value => {
      const track = testMic.tracks.at(-1);
      Object.defineProperty(track, 'muted', {configurable: true, value});
      track.dispatchEvent(new Event(value ? 'mute' : 'unmute'));
    }, muted);
    // The track can be unavailable even with residual samples in the analyser.
    await interrupt(true);
    await page.waitForTimeout(420);
    assert.match(await el('.micHint').innerText(), /麦克风.*信号/);
    assert.equal(await el('.quickCapture progress').evaluate(m => m.value), 0);
    assert.equal(await page.evaluate(() => testMic.updates), 1);
    await page.evaluate(() => { testMic.volume.gain.value = 0; testMic.elapsed = 3200; });
    await page.waitForTimeout(420);
    assert.doesNotMatch(await popup.innerText(), /靠近|已收到/);
    assert.equal(await page.evaluate(() => testMic.updates), 1);
    assert(await finish.evaluate(n => n.getBoundingClientRect().bottom <= innerHeight));
    await interrupt(false);
    await el('.quickCapture[data-input=ready]').waitFor();
    assert.match(await popup.innerText(), /恢复/);
    assert.doesNotMatch(await popup.innerText(), /靠近|已收到/);
    await page.evaluate(() => { testMic.elapsed = 6100; });
    await el('.quickCapture[data-input=quiet]').waitFor();
    await hearing();
    assert(await popup.evaluate(p => p.scrollWidth <= p.clientWidth + 1));
    assert(await finish.evaluate(n => n.getBoundingClientRect().bottom <= innerHeight));
    await cancel();

    await open();
    await finish.click();
    await popup.getByText(/至少.*秒/).waitFor();
    await finished();
    await page.evaluate(() => { testMic.badAudio = true; });
    await popup.locator('[data-act=quickRecord]').click();
    await finish.waitFor();
    await page.waitForTimeout(1350);
    await finish.click();
    await popup.getByText(/没能读取这次录音/).waitFor();
    assert.doesNotMatch(await popup.innerText(), /WAV|MP3/);
    await finished();
    await page.keyboard.press('Escape');
    await page.evaluate(() => { testMic.badAudio = false; testMic.animations.length = 0; });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open();
    await finish.waitFor();
    await hearing();
    await page.waitForTimeout(300);
    assert(!await hasAnimation('vt-input-ring'));
    await interrupt(true);
    await el('.quickCapture[data-input=muted]').waitFor();
    assert.equal(await el('.quickMic').evaluate(n => n.getAnimations({subtree:true}).length), 0);
    await cancel();

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await el('header [data-act=settings]').click();
    await el('#prefMotion').check();
    await page.keyboard.press('Escape');
    await open();
    await finish.waitFor();
    await hearing();
    await page.waitForTimeout(300);
    assert(!await hasAnimation('vt-input-ring'));
    await cancel();
    await el('header [data-act=settings]').click();
    await el('#prefMotion').uncheck();
    await page.keyboard.press('Escape');

    await open();
    await finish.waitFor();
    await hearing();
    await page.waitForTimeout(1800);
    await interrupt(true);
    await el('.quickCapture[data-input=muted]').waitFor();
    await page.evaluate(() => { testMic.elapsed += 14500; });
    await el('.quickCapture[data-ending]').waitFor();
    assert.match(await popup.innerText(), /还剩 [1-5] 秒/);
    await page.evaluate(() => { testMic.elapsed += 6500; });
    await finished();
    await popup.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => testMic.animations.includes('vt-trace-in'));
    const listen = el('[data-act=resultListen]');
    await listen.click();
    await el('[data-act=resultListen][data-playing]').waitFor();
    await listen.click();
    assert.equal(await listen.getAttribute('data-playing'), null);
    assert.deepEqual(errors, []);
    console.log('PASS recording cues, short take, permission, recovery, autoclose, replay and reduced motion');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
